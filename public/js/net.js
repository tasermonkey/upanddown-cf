// The connection to a table: one WebSocket to the table's Durable Object, which sends the whole view (V) on every change.
// V, code and pend are only changed here; other modules read them through live imports.
import { $, esc, store, toast, myName } from './util.js';
import { render } from './view.js';

// A random id per browser identifies you at a table, so a reload or a dropped connection puts you back in your seat.
export let pid = store.get('ud.pid');
if (!pid || !/^[a-z0-9]{8,40}$/.test(pid)) {
  pid = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
  store.set('ud.pid', pid);
}

export let V = null,
  ws = null,
  code = null,
  want = false,
  retry = 0,
  pend = false,
  createParams = null;
export function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c = '';
  for (let i = 0; i < 4; i++) c += A[(Math.random() * A.length) | 0];
  return c;
}
export function setHash(h) {
  try {
    history.replaceState(null, '', h ? '#' + h : location.pathname);
  } catch (e) {}
}

export function connect(c, params) {
  if (ws) {
    want = false;
    try {
      ws.close();
    } catch (e) {}
  }
  code = c;
  want = true;
  V = null;
  pend = false;
  createParams = params || null;
  setHash(c);
  render();
  const q = params ? '?' + new URLSearchParams(params) : '';
  const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${c}${q}`);
  ws = s;
  s.onopen = () => {
    retry = 0;
    s.send(JSON.stringify({ t: 'hello', pid, name: myName() }));
    if (params && params.create === 'table') s.send(JSON.stringify({ t: 'sit', name: myName() }));
  };
  s.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch (x) {
      return;
    }
    if (m.t === 'state') {
      V = m.v;
      pend = false;
      remember(code);
      render();
    } else if (m.t === 'error') {
      if (m.code === 'taken' && createParams) {
        connect(newCode(), createParams);
        return;
      }
      if (m.code === 'notfound') {
        want = false;
        toast('No table with code ' + code + '.');
        leave();
        return;
      }
      pend = false;
      render();
      if (m.msg) toast(m.msg);
    }
  };
  s.onclose = () => {
    if (ws !== s || !want) return;
    // reconnect as a returning player, never re-create the table
    const t = Math.min(8000, 800 * 2 ** retry++);
    document.querySelectorAll('.status').forEach((e) => (e.textContent = 'Reconnecting…'));
    setTimeout(() => {
      if (ws === s && want) connect(code, null);
    }, t);
  };
}
export function send(o) {
  if (ws && ws.readyState === 1) {
    pend = true;
    render();
    ws.send(JSON.stringify(o));
  }
}
export function leave() {
  want = false;
  if (ws)
    try {
      ws.close();
    } catch (e) {}
  ws = null;
  V = null;
  code = null;
  setHash('');
  render();
  showRecent();
}
export function remember(c) {
  const r = (store.get('ud.recent') || '').split(',').filter((x) => x && x !== c);
  r.unshift(c);
  store.set('ud.recent', r.slice(0, 5).join(','));
}
export function showRecent() {
  const r = (store.get('ud.recent') || '').split(',').filter(Boolean);
  $('#recent').innerHTML = r.length
    ? 'Recent tables: ' +
      r
        .map(
          (c) =>
            `<button class="ghost" type="button" data-join="${esc(c)}" style="min-height:36px;margin:4px 4px 0 0">${esc(c)}</button>`,
        )
        .join('')
    : '';
}
