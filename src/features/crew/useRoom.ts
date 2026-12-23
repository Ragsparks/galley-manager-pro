import { crewEnabled } from './enabled';
import { useEffect, useState } from 'react';
import type { DistributionResult } from '../../types';

interface Session {
  code: string; id: string; token: string; name: string; host: boolean; expires: number;
}
interface Snapshot {
  version: number;
  members: { id: string; name: string; host: boolean; online: boolean }[];
  messages: { id: string; name: string; text: string; at: number; author: string }[];
  plan: (DistributionResult & { names: Record<number,string>; rows: Record<number,string>; at: number }) | null;
}
const key = 'galley.room.v1';
export const invite = crewEnabled && location.hash.match(/^#room=([A-HJ-NP-Z2-9]{6})$/)?.[1] || '';
if (invite) history.replaceState(null, '', location.pathname);

function restore(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(key) || 'null');
    return s?.token && s.expires > Date.now() ? s : null;
  } catch { return null; }
}

class RoomError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request(action: string, code: string, token: string, body: object = {}) {
  const response = await fetch('/api/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Room': code, 'X-Session': token },
    body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
  });
  const data = await response.json();
  if (!response.ok) throw new RoomError(data.error, response.status);
  return data;
}

export function useRoom() {
  const [session, setSession] = useState(restore);
  const [room, setRoom] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState('Connecting');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function reset(reason = '') {
    try { sessionStorage.removeItem(key); } catch { /* session only */ }
    setSession(null);
    setRoom(null);
    setStatus('Connecting');
    setError(reason);
  }

  function update(next: Snapshot) {
    setRoom(old => old && old.version > next.version ? old : next);
  }

  useEffect(() => {
    if (!session) return;
    const { code, token, expires } = session;
    let ended = false;
    let ws: WebSocket | undefined;
    let retry = 0;
    let attempts = 0;
    let handshake = 0;
    const close = () => reset('This room has closed or expired.');
    const expiry = window.setTimeout(close, Math.max(0, expires - Date.now()));

    async function reconnect() {
      if (ended) return;
      if (!navigator.onLine) { setStatus('Offline'); return; }
      try {
        const data = await request('sync', code, token);
        if (ended || ws?.readyState === WebSocket.OPEN) return;
        update(data);
        setStatus('Sync every 30s');
      } catch (e) {
        if (ended) return;
        if (e instanceof RoomError && e.status === 410) return close();
        setStatus('Disconnected');
      }
      retry = window.setTimeout(attempts >= 3 ? reconnect : connect, attempts >= 3 ? 30000 : 3000);
    }
    function disconnect() {
      clearTimeout(retry);
      clearTimeout(handshake);
      if (ws) { ws.onclose = null; ws.onmessage = null; ws.close(); }
      setStatus('Offline');
    }
    function connect() {
      if (ended || !navigator.onLine) return disconnect();
      if (ws && ws.readyState <= 1) return;
      clearTimeout(retry);
      attempts++;
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/live',
        ['crew', token, code]);
      handshake = window.setTimeout(() => {
        if (!ws) return;
        ws.onclose = null;
        ws.onmessage = null;
        ws.close();
        void reconnect();
      }, 10000);
      ws.onmessage = e => {
        clearTimeout(handshake);
        attempts = 0;
        setStatus('Live');
        const data = JSON.parse(e.data);
        if (data.message) {
          // Ordered deltas follow a full snapshot on each new connection.
          setRoom(prev => !prev || prev.version >= data.version ? prev : {
            ...prev, version: data.version, messages: [...prev.messages, data.message].slice(-60),
          });
        } else update(data);
      };
      ws.onclose = e => {
        clearTimeout(handshake);
        if (ended) return;
        if (e.code === 4001) return close();
        setStatus('Reconnecting');
        void reconnect();
      };
    }
    function resume() {
      if (document.hidden) return;
      if (Date.now() >= expires) return close();
      attempts = 0;
      connect();
    }
    connect();
    window.addEventListener('online', resume);
    window.addEventListener('offline', disconnect);
    document.addEventListener('visibilitychange', resume);
    return () => {
      ended = true;
      clearTimeout(expiry);
      clearTimeout(retry);
      clearTimeout(handshake);
      if (ws) { ws.onclose = null; ws.onmessage = null; ws.close(); }
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', disconnect);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [session]);

  async function act(action: string, body = {}, code = '') {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      const data = await request(action, session?.code ?? code, session?.token ?? '', body);
      if (action === 'create' || action === 'join') {
        setSession(data);
        try { sessionStorage.setItem(key, JSON.stringify(data)); }
        catch { setError('Keep this tab open. Session storage unavailable.'); }
      } else if (action === 'close' || action === 'leave') reset();
      else update(data);
      return true;
    } catch (e) {
      if (session && e instanceof RoomError && e.status === 410) reset(e.message);
      else setError(e instanceof RoomError ? e.message : 'Could not confirm. Check your connection and the room before retrying.');
      return false;
    } finally { setBusy(false); }
  }
  return { session, room, status, error, busy, act, setError };
}
