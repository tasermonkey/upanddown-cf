import { $, toast } from './util.js';
import { V, code } from './net.js';
import { render } from './view.js';
import { menuHTML } from './scores.js';

/* ---------- pop-out scoresheet ----------
   The pop-out is this same page opened as ?pop=ABCD. The game window sends it the scoresheet over a
   BroadcastChannel on every update, so it survives either window being reloaded. */
export let chan = null,
  chanCode = null,
  popOpen = false;
export function syncPop() {
  if (!('BroadcastChannel' in window)) return;
  if (chanCode !== code) {
    if (chan) chan.close();
    chan = null;
    popOpen = false;
    chanCode = code;
    if (code) {
      chan = new BroadcastChannel('ud-score-' + code);
      chan.onmessage = (e) => {
        const t = e.data && e.data.t;
        if (t === 'hello' || t === 'bye') {
          popOpen = t === 'hello';
          render();
        }
      };
      chan.postMessage({ t: 'ping' });
    }
  }
  $('#popBtn').textContent = popOpen ? 'Close pop-out' : 'Pop out ↗';
  if (chan && V) chan.postMessage({ t: 'state', html: menuHTML(false) });
}
export function openPop() {
  if (!code) return;
  const w = open(location.pathname + '?pop=' + code, 'ud-score-' + code, 'popup,width=780,height=720');
  if (!w) toast('Your browser blocked the pop-out window. Allow pop-ups for this site and try again.');
}
export function startPop(c) {
  document.body.classList.add('pop');
  $('#popout').hidden = false;
  $('#popCode').textContent = c;
  document.title = 'Scoresheet · ' + c + ' · Up & Down';
  if (!('BroadcastChannel' in window)) {
    $('#popBody').innerHTML = '<p class="note">This browser cannot show a pop-out scoresheet.</p>';
    return;
  }
  const ch = new BroadcastChannel('ud-score-' + c);
  ch.onmessage = (e) => {
    const m = e.data || {};
    if (m.t === 'state') $('#popBody').innerHTML = m.html;
    else if (m.t === 'ping') ch.postMessage({ t: 'hello' });
    else if (m.t === 'close') close();
  };
  ch.postMessage({ t: 'hello' });
  addEventListener('pagehide', () => ch.postMessage({ t: 'bye' }));
}
// The Pop out button in the side panel: opens the pop-out, or closes it when it is already open.
export function togglePop() {
  if (popOpen) {
    if (chan) chan.postMessage({ t: 'close' });
    popOpen = false;
    render();
  } else {
    $('#menu').close();
    openPop();
  }
}
