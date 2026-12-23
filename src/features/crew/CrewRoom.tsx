import { useEffect, useRef, useState } from 'react';
import { ArrowRight, QrCode, Send, Users, Plus, MessageCircle, ClipboardList } from 'lucide-react';
import QRCode from 'qrcode';
import { ResultsSummary } from '../../components/ResultsSummary';
import { invite, useRoom } from './useRoom';
import './crew.css';

const time = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const local = ['localhost','127.0.0.1'].includes(location.hostname);

export function CrewRoom({ onUnread, visible, plan, calculate }: { onUnread: (value: boolean) => void; visible: boolean; plan: object | null; calculate: () => void }) {
  const { session, room, status, error, busy, act, setError } = useRoom();
  const [mode, setMode] = useState(invite ? 'join' : '');
  const [name, setName] = useState('');
  const [code, setCode] = useState(invite);
  const [tab, setTab] = useState('Meal plan');
  const [qr, setQr] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [draft, setDraft] = useState('');
  const [seen, setSeen] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const last = room?.messages[room.messages.length - 1];
  const shared = room?.plan;
  const connected = status === 'Live' || status.startsWith('Sync');
  const disabled = busy || !connected;
  const title = session?.host ? 'Close room' : 'Leave room';

  useEffect(() => {
    onUnread(Boolean(last && last.author !== session?.id && seen !== last.id));
  }, [last, seen, session, onUnread]);
  useEffect(() => {
    if (visible && tab === 'Chat' && log.current) {
      log.current.scrollTop = log.current.scrollHeight;
      setSeen(last?.id ?? '');
    }
  }, [visible, tab, last?.id, showInvite]);
  useEffect(() => {
    if (!session) {
      setDraft(''); setShowInvite(false); setTab('Meal plan'); setQr('');
      return;
    }
    let current = true;
    QRCode.toDataURL(location.origin + '/#room=' + session.code, { width: 240, margin: 3 })
      .then(url => { if (current) setQr(url); }).catch(() => {});
    return () => { current = false; };
  }, [session]);

  return <section className="crew" hidden={!visible}>
    {!session ? <>
      <div className="crew-line t-label"><Users size={16}/> PRIVATE SERVICE · 24 HOURS</div>
      <h1 className="t-title">Crew <em>Room</em></h1>
      <p className="crew-intro">Share the meal plan and chat with your crew during service.</p>
      {!mode ? <>
        <button className="calc-btn" onClick={() => {setMode('create'); setError('');}}><Plus size={17}/> Create room</button>
        <button className="ghost-btn" onClick={() => {setMode('join'); setError('');}}><ArrowRight size={17}/> Join room</button>
      </> : <form onSubmit={async e => {
        e.preventDefault();
        if (await act(mode, { name }, code)) { setMode(''); setCode(''); setShowInvite(mode === 'create'); }
      }}>
        <label>Nickname or position<input autoComplete="off" value={name} required maxLength={24}
          placeholder="e.g. L3" onChange={e => setName(e.target.value)} /></label>
        {mode === 'join' && <label>Room code<input required value={code} autoComplete="off" placeholder="6 characters"
          onChange={e => setCode(e.target.value.toUpperCase().replace(/[ -]/g,'').slice(0,6))}/></label>}
        <button disabled={busy || !name.trim() || (mode === 'join' && code.length !== 6)} className="calc-btn">
          {busy ? 'Connecting…' : mode === 'create' ? 'Create room' : 'Join room'}</button>
        <button type="button" className="ghost-btn" disabled={busy} onClick={() => {setMode(''); setError('');}}>Cancel</button>
      </form>}
      <p className="crew-note">Anyone with the code can join. Keep it within your crew. Use a nickname and leave out passenger details and confidential information.</p>
      <p className="crew-note">Keep this tab open to stay in the room. Crew Room needs a connection. The calculator works offline.</p>
    </> : <>
      <header className="crew-head">
        <div><span className="t-label">CREW ROOM · {session.host ? 'HOST' : 'CREW'}</span>
          <h1 className="t-title">{session.name}</h1></div>
        <button className="back-btn crew-line" aria-expanded={showInvite} onClick={() => setShowInvite(!showInvite)}>
          <QrCode size={18}/>{showInvite ? 'Hide code' : 'Invite'}</button>
      </header>
      <details className="crew-presence">
        <summary><span className={connected ? 'crew-live' : ''}>{status}</span> · {room?.members.length ?? 0} joined · Ends {time(session.expires)}</summary>
        {room?.members.map(m => <p key={m.id}>{m.name}{m.host && ' · Host'}{m.online && ' · Live'}</p>)}
      </details>
      {showInvite && <div className="crew-invite">
        <span className="t-label">ROOM CODE</span>
        <strong data-testid="room-code">{session.code}</strong>
        {!local && qr && <img alt="Join room QR code" src={qr}/>}
        {local ? <>
          <p>Local preview · Test with a second tab on this Mac.</p>
          <a className="ghost-btn" href={'/#room=' + session.code} target="_blank" rel="noopener noreferrer">Open guest tab <ArrowRight size={15}/></a>
        </> : <p>Scan with your camera or enter the code. Only share with your crew.</p>}
      </div>}
      <div className="crew-tabs">
        {['Meal plan','Chat'].map(t => <button key={t} aria-pressed={tab === t} onClick={() => {setTab(t); setShowInvite(false);}}>
          {t === 'Chat' ? <MessageCircle size={16}/> : <ClipboardList size={16}/>}{t}
          {t === 'Chat' && last && seen !== last.id && <span aria-hidden="true">●</span>}
        </button>)}
      </div>
      {!connected && <p className="crew-note" role="status">Waiting for connection. Displayed information may be out of date.</p>}
      {tab === 'Meal plan' ? <>
        {session.host && (plan ? <button disabled={disabled} className="calc-btn" onClick={async () => {
          if (!shared || confirm('Replace the shared meal plan for all crew?')) {
            if (await act('plan', plan)) setShowInvite(false);
          }
        }}>{shared ? 'Update shared plan' : 'Share meal plan'}</button> :
          <button className="ghost-btn" onClick={calculate}>Go to calculator <ArrowRight size={15}/></button>)}
        {!shared ? <p className="crew-note">{session.host ? 'Calculate a distribution, then share it here. Only you can publish changes.' : 'Waiting for the host to share the meal plan.'}</p> :
          <div className="crew-plan">
            <p className="t-label">SHARED AT {time(shared.at)} · {shared.carts.length} CARTS</p>
            {shared.carts.map(c => <article key={c.id}>
              <div className="crew-head"><h2>{shared.names[c.id]}</h2><span>{shared.rows[c.id] && 'Rows ' + shared.rows[c.id]}</span>
              <b>{c.normalAssigned + c.specialCount} meals</b></div>
              <p>{[...c.content.filter(o => o.count).map(o => o.count + ' ' + o.name), c.specialCount ? c.specialCount + ' SPML' : ''].filter(Boolean).join(' · ') || 'Empty'}</p>
            </article>)}
            {shared.excess && <p className="crew-note">By hand · {shared.excess.details.map(o => o.count + ' ' + o.name).join(', ')}</p>}
            <ResultsSummary carts={shared.carts} excess={shared.excess}/>
          </div>}
      </> : <>
        <div className="crew-log" role="log" ref={log}>
          {!last && <p className="crew-note">No messages yet. Say hello to your crew.</p>}
          {room?.messages.map(m => <article className={session.id === m.author ? 'mine' : ''} key={m.id}>
            <small>{m.name} · {time(m.at)}</small><p>{m.text}</p>
          </article>)}
        </div>
        <form className="crew-compose" onSubmit={async e => {
          e.preventDefault();
          if (await act('chat', { text: draft })) setDraft('');
        }}>
          <input aria-label="Message" placeholder="Message your crew" value={draft} maxLength={400}
            readOnly={busy} onChange={e => setDraft(e.target.value)} />
          <button aria-label="Send" className="calc-btn" disabled={disabled || !draft.trim()}><Send size={18}/></button>
        </form>
      </>}
      <button className="ghost-btn" disabled={busy} onClick={() => {
        if (confirm(session.host ? 'Delete the plan and chat for everyone?' : 'Leave this room?')) void act(session.host ? 'close' : 'leave');
      }}>{title}</button>
    </>}
    {error && <div className="error-box" role="alert">{error}</div>}
  </section>;
}
