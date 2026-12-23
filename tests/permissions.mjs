import assert from 'node:assert/strict';

const short = process.argv.includes('--short');
const origin = 'http://127.0.0.1:' + (short ? 4431 : 4430);
async function api(action, session = {}, body = {}, status = 200) {
  const response = await fetch(origin + '/api/' + action, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
      'X-Room': session.code || '', 'X-Session': session.token || '' },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, status, action);
  return response.json();
}
const host = await api('create', {}, { name: 'L3' });
assert(Math.abs(host.expires - Date.now() - (short ? 3000 : 86400000)) < 1000);
const guest = await api('join', {code:host.code}, {name:'R3'});
await api('close', guest, {}, 403);
await api('plan', guest, {}, 403);
await api('chat', guest, {text:'Preparing'});
await api('chat', guest, {text:'Duplicate'}, 429);
const state = await api('sync', host);
assert.equal(state.messages.length,1);
assert(!JSON.stringify(state).includes(host.token));
await api('leave', guest);
await api('sync', guest, {}, 410);
if (short) await new Promise(r=>setTimeout(r,3600));
else await api('close', host);
await api('sync', host, {}, 410);
await api('join', {code:host.code}, {name:'New'}, 410);
console.log('PASS: role checks, message rate, revocation and ' + (short ? 'expiration' : 'closure'));
