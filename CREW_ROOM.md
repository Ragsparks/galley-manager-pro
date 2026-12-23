# Crew Room · local preview

Use Node 22.12+ or 24 LTS, npm and Chrome. Run `npm ci`, then `npm run crew`.
Wrangler emulates the server on http://127.0.0.1:4430. No Cloudflare login,
payment details or deployment required. Keep the local development server on loopback.
Re-run the command after changing the frontend. Close existing preview tabs to refresh the PWA.

In Crew Room, create a room using an alias. Open guest tab launches a separate
session with the invitation code filled in. Enter a different alias.
Calculate a plan as host, open Crew Room and share. Editing or resetting the
calculator leaves the published plan intact until the host replaces it or closes
the room. Session credentials are tab-scoped. Reloading works but closing the
host tab can lose host access. Close the room explicitly after testing.

Run `npm run test:crew` in a second terminal while the preview is running.
For accelerated expiry testing start a separate local process using
`npx wrangler dev --local --ip 127.0.0.1 --port 4431 --inspector-port 9241 --var SHORT_TEST_ROOM:1 --persist-to .wrangler/testing`
and run `node tests/permissions.mjs --short`. The normal TTL is 24 hours.

## Boundaries

- The static build (`npm run build`) enables Crew Room on https://galleypro.vercel.app only, with HTTPS and WSS to https://galley-crew.galleypro-crew.workers.dev. Preview deployments hide the tab. The crew build
  (`npm run build:crew`) needs the same-origin Worker, SQLite Durable Objects
  and rate limit bindings defined in wrangler.jsonc. Both builds write dist.
- Room codes grant entry. Aliases do not verify identities. No end-to-end
  encryption. Do not use passenger information or operationally sensitive data.
- Up to 24 participants, one plan, last 60 messages, 400 characters each.
  Expiry denies access and schedules deletion. Local simulator storage is in
  .wrangler. Plan snapshots saved by the calculator are independent of room deletion.
- WebSockets carry live updates. If blocked, HTTPS polling every 30 seconds
  consumes about 2,400 requests per hour for 20 devices, plus joins, retries,
  messages and plan changes. IP limits can affect users behind a shared connection.
  Free quotas can interrupt service. Test on approved inflight Wi-Fi before use.
- No deployment configured in npm scripts. Before publishing, verify the
  account is Free with no billing method, test QR entry on a second physical
  device over HTTPS, and review airline approval and privacy requirements.
