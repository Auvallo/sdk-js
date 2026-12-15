import { createSiteClient } from './index.js';

const site = 'site-0123456789abcdef';
const initial = {
  site, revision: 'r1', canControl: true, shadow: false,
  limits: { kitchen: 40 },
  snapshot: {
    playing: false, link: 'online', owner: 'agent-1', epoch: 1,
    kitchen: { source: null, level: 25, mute: false },
  },
};

// Two synthetic responses for this example. No connection or device is required.
const client = createSiteClient(site, async ({ method }) => {
  if (method === 'GET') return { status: 200, body: initial };
  const updated = structuredClone(initial);
  updated.snapshot.kitchen.level = 40;
  return {
    status: 200,
    body: { ...updated, revision: 'r2', outcome: 'applied', writes: [['kitchen', 'level', 40]] },
  };
});

const before = await client.read();
const result = await client.control(before, { room: 'kitchen', action: 'level', value: 60 });
console.log(result.outcome, result.snapshot.kitchen.level); // applied 40
