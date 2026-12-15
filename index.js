const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim().length > 0;
const level = (value) => Number.isInteger(value) && value >= 0 && value <= 100;
const identifier = (value) => text(value) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

function check(valid) {
  if (!valid) throw new TypeError('Invalid Auvallo response');
}

function readState(site, data) {
  check(record(data) && data.site === site && text(data.revision));
  const { revision, shadow, limits, snapshot, canControl } = data;
  check(typeof shadow === 'boolean' && record(limits) && record(snapshot));
  check(canControl === undefined || typeof canControl === 'boolean');
  const rooms = Object.keys(limits);
  check(rooms.length > 0 && typeof snapshot.playing === 'boolean');
  check(['online', 'offline'].includes(snapshot.link));
  check(snapshot.owner === null || text(snapshot.owner));
  check(Number.isSafeInteger(snapshot.epoch) && snapshot.epoch >= 0);
  const { playing, link, owner, epoch } = snapshot;
  const confirmed = { playing, link, owner, epoch };
  for (const room of rooms) {
    check(identifier(room) && !Object.hasOwn(confirmed, room) && level(limits[room]));
    const state = snapshot[room];
    check(record(state) && level(state.level) && typeof state.mute === 'boolean');
    check(state.source === null || text(state.source));
    confirmed[room] = Object.freeze({ level: state.level, mute: state.mute, source: state.source });
  }
  return {
    site, revision, shadow, canControl,
    limits: Object.freeze({ ...limits }),
    snapshot: Object.freeze(confirmed),
  };
}

function command(state, intent) {
  if (!record(intent)) throw new TypeError('Expected a Room control');
  const { room, action, value } = intent;
  if (!identifier(room) || !Object.hasOwn(state.limits, room)) throw new TypeError('Unknown Room');
  const valid =
    (action === 'level' && level(value)) ||
    (action === 'mute' && typeof value === 'boolean') ||
    (['play', 'stop'].includes(action) && value === undefined);
  if (!valid || Object.keys(intent).some((key) => !['room', 'action', 'value'].includes(key)))
    throw new TypeError('Invalid Room control');
  const body = { revision: state.revision, room, action };
  if (value !== undefined) body.value = value;
  return body;
}

export function createSiteClient(site, transport) {
  if (!identifier(site) || typeof transport !== 'function') throw new TypeError('Invalid Site or transport');
  const path = '/api/v1/sites/' + site;
  const states = new WeakSet();

  async function request(body) {
    const response = await transport(body ? { method: 'POST', path, body } : { method: 'GET', path });
    check(record(response) && Number.isInteger(response.status));
    const { status, body: data } = response;
    if (status !== 200 && !(body && status === 409))
      throw Object.assign(new Error('Auvallo request failed (' + status + ')'), { status });
    const state = readState(site, data);
    if (body) {
      const { outcome, writes } = data;
      check(status === 409 ? outcome === 'stale' : ['applied', 'blocked', 'observed'].includes(outcome));
      check(Array.isArray(writes) && (outcome === 'applied' || writes.length === 0));
      if (outcome !== 'stale') check(state.shadow === (outcome === 'observed'));
      check(state.revision !== body.revision);
      state.outcome = outcome;
      state.writes = Object.freeze(writes.map((write) => {
        check(Array.isArray(write) && write.length === 3 && write[0] === body.room);
        const [, key, value] = write;
        check(['level', 'mute', 'source'].includes(key) && state.snapshot[body.room]?.[key] === value);
        return Object.freeze([...write]);
      }));
    } else {
      check(data.outcome === undefined && data.writes === undefined);
    }
    states.add(state);
    return Object.freeze(state);
  }

  return {
    read: () => request(),
    async control(state, intent) {
      if (!states.has(state)) throw new TypeError('Expected state from this Site client');
      if (state.canControl === false) throw new Error('Room control denied');
      return request(command(state, intent));
    },
  };
}
