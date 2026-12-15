import assert from 'node:assert/strict';
import test from 'node:test';
import { createSiteClient } from '../index.js';

const site = 'site-1111111111111111';
const other = 'site-2222222222222222';
const level = { room: 'kitchen', action: 'level', value: 70 };

function sample(overrides = {}) {
  return {
    site, revision: 'v1', shadow: false, canControl: true,
    limits: { kitchen: 40 },
    snapshot: {
      playing: false, link: 'online', owner: 'agent-1', epoch: 1,
      kitchen: { source: null, level: 30, mute: false },
    },
    ...overrides,
  };
}

function fixture(...responses) {
  const requests = [];
  const client = createSiteClient(site, (request) => {
    requests.push(request);
    return responses.shift();
  });
  return { client, requests };
}

test('the controller caps the requested level and a replay returns fresh state without retrying', async () => {
  const current = sample({ revision: 'v2' });
  current.snapshot.kitchen.level = 40;
  const { client, requests } = fixture(
    { status: 200, body: sample({ members: ['unrelated'] }) },
    { status: 200, body: { ...current, outcome: 'applied', writes: [['kitchen', 'level', 40]] } },
    { status: 409, body: { ...current, outcome: 'stale', writes: [] } },
  );
  const initial = await client.read();
  assert.equal('members' in initial, false);
  const applied = await client.control(initial, level);
  assert.equal(applied.snapshot.kitchen.level, 40);
  assert.deepEqual(applied.writes, [['kitchen', 'level', 40]]);
  const stale = await client.control(initial, level);
  assert.equal(stale.outcome, 'stale');
  assert.deepEqual(stale.writes, []);
  assert.equal(stale.revision, 'v2');
  const path = '/api/v1/sites/' + site;
  const post = { method: 'POST', path, body: { revision: 'v1', ...level } };
  assert.deepEqual(requests, [{ method: 'GET', path }, post, post]);
});

test('matching Room IDs and revisions do not permit controls across Sites', async () => {
  const { client, requests } = fixture({ status: 200, body: sample() });
  const elsewhere = createSiteClient(other, () => ({ status: 200, body: sample({ site: other }) }));
  const local = await client.read();
  await assert.rejects(client.control(await elsewhere.read(), level), /Site client/);
  await assert.rejects(client.control({ ...local }, level), /Site client/);
  assert.throws(() => { local.revision = 'v3'; }, TypeError);
  for (const patch of [
    { site: other }, { revision: 'v3' }, { room: 'constructor' }, { value: 101 },
    { value: 1.5 }, { action: 'mute' }, { action: 'grant' }, { action: 'play' },
  ]) await assert.rejects(client.control(local, { ...level, ...patch }), TypeError);
  assert.equal(requests.length, 1);
  assert.throws(() => createSiteClient('../other', () => {}), TypeError);
});

test('blocked and observed controls return no writes and a usable revision', async () => {
  for (const outcome of ['blocked', 'observed']) {
    const state = sample({ shadow: outcome === 'observed' });
    if (outcome === 'blocked') Object.assign(state.snapshot, { link: 'offline', owner: null });
    const reply = (revision) => ({ status: 200, body: { ...state, revision, outcome, writes: [] } });
    const { client, requests } = fixture({ status: 200, body: state }, reply('v2'), reply('v3'));
    const result = await client.control(await client.read(), { room: 'kitchen', action: 'mute', value: false });
    assert.equal(result.outcome, outcome);
    assert.deepEqual(result.writes, []);
    await client.control(result, { room: 'kitchen', action: 'stop' });
    assert.deepEqual(requests[2].body, { room: 'kitchen', action: 'stop', revision: 'v2' });
  }
});

test('viewer controls are denied locally, controller errors are surfaced once', async () => {
  const viewer = fixture({ status: 200, body: sample({ canControl: false }) });
  await assert.rejects(viewer.client.control(await viewer.client.read(), level), /denied/);
  assert.equal(viewer.requests.length, 1);
  for (const status of [401, 403, 503]) {
    const { client, requests } = fixture({ status: 200, body: sample() }, { status });
    await assert.rejects(client.control(await client.read(), level), { status });
    assert.equal(requests.length, 2);
  }
});

test('invalid snapshots, mismatched Sites and contradictory command replies fail closed', async () => {
  for (const body of [
    null, sample({ revision: '' }), sample({ site: other }), sample({ limits: { kitchen: -1 } }),
    sample({ snapshot: { ...sample().snapshot, kitchen: { level: 110, mute: false, source: null } } }),
  ]) await assert.rejects(fixture({ status: 200, body }).client.read(), /Invalid Auvallo response/);
  const success = sample({ revision: 'v2', outcome: 'applied', writes: [] });
  for (const patch of [
    { site: other }, { revision: 'v1' }, { outcome: 'stale' }, { outcome: 'unknown' },
    { shadow: true }, { writes: [['patio', 'level', 30]] }, { writes: [['kitchen', 'level', 38]] },
    { outcome: 'blocked', writes: [['kitchen', 'level', 30]] },
    { outcome: 'observed', shadow: true, writes: [['kitchen', 'level', 30]] },
  ]) {
    const { client } = fixture({ status: 200, body: sample() }, { status: 200, body: { ...success, ...patch } });
    await assert.rejects(client.control(await client.read(), level), /Invalid Auvallo response/);
  }
});
