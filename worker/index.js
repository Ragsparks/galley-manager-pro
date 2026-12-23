import { DurableObject } from 'cloudflare:workers';
import { calculateDistribution, parseWholeCount } from '../src/utils/distribution.ts';
import { INITIAL_OPTIONS, MPC_OPTIONS } from '../src/constants.ts';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => alphabet[n % 32]).join('');
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const error = (message, status = 400) => json({ error: message }, status);
const clean = (s, max) => typeof s === 'string' && s.length <= max ? s.trim() : '';
const expired = () => error('Room closed, expired or unavailable. Check the code.', 410);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin');
    if (origin !== url.origin && origin !== 'https://galleypro.vercel.app') return error('Invalid origin.', 403);
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'Content-Type, X-Room, X-Session',
      'Access-Control-Max-Age': '3600',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const result = await this.route(req, env, url);
    if (result.status === 101 || origin === url.origin) return result;
    const response = new Response(result.body, result);
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
    return response;
  },
  async route(req, env, url) {
    const socket = req.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    const action = url.pathname.split('/').pop();
    if (!['create','join','live','sync','chat','plan','leave','close'].includes(action)
      || socket !== (action === 'live') || (!socket && req.method !== 'POST')) return error('Unknown request.');
    const limiter = action === 'create' ? env.CREATE : action === 'join' ? env.ENTRY : env.REQUESTS;
    const key = req.headers.get('CF-Connecting-IP') || 'local';
    if (!(await limiter.limit({ key })).success) return error('Too many requests. Wait a minute.', 429);
    const id = action === 'create' ? code() : req.headers.get('X-Room') || req.headers.get('Sec-WebSocket-Protocol')?.split(',')[2]?.trim();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(id || '')) return error('Enter the six-character code.');
    if (!socket && (!req.headers.get('Content-Length') || Number(req.headers.get('Content-Length')) > 8192))
      return error('Request too large.', 413);
    const headers = new Headers(req.headers);
    headers.set('X-Room', id);
    return env.ROOMS.getByName(id).fetch(new Request(req, { headers }));
  }
};

// Rebuild the shared result from bounded inputs using the calculator's own rules.
function buildPlan(p) {
  if (!MPC_OPTIONS.includes(p.capacity) || !Array.isArray(p.options) || p.options.length !== INITIAL_OPTIONS.length
    || !Number.isInteger(p.numCarts) || p.numCarts < 2 || p.numCarts > 10) throw Error();
  const options = INITIAL_OPTIONS.map((o,i) => {
    const { name, value } = p.options[i];
    if (typeof name !== 'string' || name.length > 50 || typeof value !== 'string') throw Error();
    return { ...o, name, value };
  });
  const specials = {}, names = {}, rows = {};
  for (let i = 1; i <= p.numCarts; i++) {
    specials[i] = parseWholeCount(p.cartSpecials[i] ?? '', 'SPML');
    names[i] = clean(p.cartNames[i], 14) || 'Cart ' + i;
    rows[i] = clean(p.cartRows[i], 50);
    if (p.cartRows[i]?.length > 50 || p.cartNames[i]?.length > 14) throw Error();
  }
  return { ...calculateDistribution(options, specials, p.numCarts, p.strategy, p.capacity), names, rows, at: Date.now() };
}

export class Room extends DurableObject {
  async fetch(req) {
    const action = new URL(req.url).pathname.split('/').pop();
    const live = action === 'live';
    const body = live ? {} : await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return error('Invalid request.');
    const kv = this.ctx.storage.kv;
    let room = kv.get('room');
    const now = Date.now();
    if (action === 'create') {
      if (room) return error('Please try again.', 409);
      const ttl = this.env.SHORT_TEST_ROOM === '1' ? 3000 : 86400000;
      room = { expires: now + ttl, members: [], messages: [], plan: null, version: 0 };
    }
    if (!room || now >= room.expires) return expired();
    if (action === 'create' || action === 'join') {
      const name = clean(body.name, 24);
      if (!name) return error('Enter a nickname or position.');
      if (room.members.length >= 24) return error('Room full.');
      if (room.members.some(m => m.name.toLowerCase() === name.toLowerCase())) return error('That name is taken.');
      const me = { id: crypto.randomUUID(), token: crypto.randomUUID(), name, host: action === 'create', last: 0 };
      room.members.push(me);
      const alarm = me.host && this.ctx.storage.setAlarm(room.expires);
      this.commit(room);
      if (alarm) await alarm;
      return json({ code: req.headers.get('X-Room'), ...me, expires: room.expires });
    }

    const token = live ? req.headers.get('Sec-WebSocket-Protocol')?.split(',')[1]?.trim() : req.headers.get('X-Session');
    const me = room.members.find(m => m.token === token);
    if (!me) return expired();
    if (live) {
      if (this.ctx.getWebSockets(me.id).length >= 3) return error('Too many tabs.', 429);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server, [me.id]);
      this.broadcast(room);
      return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'crew' } });
    }
    if (action === 'sync') return json(this.snapshot(room));
    if ((action === 'close' || action === 'plan') && !me.host) return error('Host only.', 403);
    if (action === 'close') {
      await this.erase();
      return json({ done: true });
    }
    if (action === 'leave') {
      if (me.host) return error('Close the room as host.');
      room.members = room.members.filter(m => m !== me);
      for (const ws of this.ctx.getWebSockets(me.id)) ws.close(4001, 'Left');
    } else if (action === 'chat') {
      const text = clean(body.text, 400);
      if (!text) return error('Enter a message of up to 400 characters.');
      if (now - me.last < 900) return error('Wait a moment before sending again.', 429);
      me.last = now;
      room.messages.push({ id: crypto.randomUUID(), author: me.id, name: me.name, text, at: now });
      room.messages = room.messages.slice(-60);
    } else if (action === 'plan') {
      try { room.plan = buildPlan(body); }
      catch { return error('Review quantities and shorten meal names to 50 characters.'); }
    }
    this.commit(room, action === 'chat');
    return json(this.snapshot(room));
  }

  snapshot(room) {
    const members = room.members.map(({ id, name, host }) => ({
      id, name, host, online: this.ctx.getWebSockets(id).some(ws => ws.readyState === 1)
    }));
    return { members, messages: room.messages, plan: room.plan, version: room.version };
  }
  commit(room, chat = false) {
    room.version++;
    this.ctx.storage.kv.put('room', room);
    this.broadcast(room, chat);
  }
  broadcast(room, chat = false) {
    const data = JSON.stringify(chat
      ? { version: room.version, message: room.messages.at(-1) }
      : this.snapshot(room));
    for (const ws of this.ctx.getWebSockets()) if (ws.readyState === 1) ws.send(data);
  }
  webSocketMessage(ws) { ws.close(1008, 'Read only'); }
  webSocketClose(ws) {
    ws.close();
    const room = this.ctx.storage.kv.get('room');
    if (room && Date.now() < room.expires) this.broadcast(room);
  }
  async erase() {
    for (const ws of this.ctx.getWebSockets()) ws.close(4001, 'Room closed');
    await this.ctx.storage.deleteAll();
  }
  alarm() { return this.erase(); }
}
