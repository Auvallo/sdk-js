# Auvallo JavaScript SDK

Read the confirmed audio state of a Site and control one Room at a time. This is a private development preview for Node.js 24 with no dependencies. Run the offline example and tests from the checkout.

```sh
npm run example
npm test
```

The [example](./example.js) requests level 60. Its synthetic controller caps the Room at 40, so the example prints `applied 40`.

## Use the client

```js
import { createSiteClient } from './index.js';

async function muteKitchen(transport) {
  const client = createSiteClient('site-0123456789abcdef', transport);
  const before = await client.read();
  const result = await client.control(before, {
    room: 'kitchen', action: 'mute', value: true,
  });
  return { outcome: result.outcome, muted: result.snapshot.kitchen.mute };
}
```

Supply a transport function that takes a request object and returns or resolves to `{ status, body }` with a numeric HTTP status and a parsed JSON body. Both methods use `/api/v1/sites/{site}`. A read passes `{ method: 'GET', path }`. A control passes `{ method: 'POST', path, body }` with a JSON command including the revision of the supplied state. The host application manages connectivity and access. This package opens no connections and stores no credentials.

Use the exact state object returned by the same client. Copies and state from another client are rejected, even when Rooms share names. A state contains `site`, `revision`, `shadow`, `limits`, `snapshot` and optional `canControl`. Use Room IDs from `limits` and read confirmed `level`, `mute` and `source` from `snapshot[room]`.

| Action | Value |
| --- | --- |
| `level` | Integer from 0 through 100. The controller enforces the Room limit. |
| `mute` | Boolean |
| `play`, `stop` | Omit the value |

## Handle the result

Controls return the latest state plus `outcome` and `writes`. Writes are triples of Room ID, property and confirmed value. Use the returned state for subsequent decisions.

| Outcome | Meaning |
| --- | --- |
| `applied` | The controller accepted the change. A Room already at the requested setting may need no writes. |
| `stale` | HTTP 409. Another change superseded the revision. Review the returned state before deciding whether to try again. |
| `blocked` | The controller could not apply the command. Check the Agent and link before trying again. |
| `observed` | Shadow mode evaluated the command without writing. |

Only `applied` can include writes. The SDK never retries automatically. Invalid inputs and malformed responses reject with `TypeError`. A read-only state prevents controls locally. HTTP failures reject with an error carrying `status`, and transport errors propagate. If a request fails after submission, read the Site again before assuming the change took effect.

## License

[Apache License 2.0](LICENSE). See the [license text](https://www.apache.org/licenses/LICENSE-2.0) for the terms.
