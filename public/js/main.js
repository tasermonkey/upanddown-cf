// Start-up: the home screen, every button and key handler, and what to open first (#ABCD joins a table,
// ?pop=ABCD is the pop-out scoresheet window).
import { $, store, toast, cardHTML, maxFor, myName, NARROW } from './util.js';
import { V, connect, send, leave, newCode, showRecent } from './net.js';
import { render, draw } from './view.js';
import { renderMenu } from './scores.js';
import { togglePop, startPop } from './popout.js';

$('#myName').value = store.get('ud.name') || '';
$('#myName').addEventListener('change', () => store.set('ud.name', $('#myName').value.trim()));

/* ---------- home ---------- */
function fillSolo() {
  const n = +$('#soloN').value || 4,
    m = maxFor(n),
    cur = +$('#soloMax').value || 5;
  $('#soloMax').innerHTML = Array.from(
    { length: m },
    (_, i) =>
      `<option value="${i + 1}" ${i + 1 === Math.min(cur, m) ? 'selected' : ''}>${i + 1} card${i ? 's' : ''}</option>`,
  ).join('');
}
$('#soloN').innerHTML = [2, 3, 4, 5, 6, 7]
  .map((v) => `<option value="${v}" ${v === 4 ? 'selected' : ''}>${v}</option>`)
  .join('');
fillSolo();
$('#fan').innerHTML = ['AS', 'KH', 'QD', 'JC', 'TH']
  .map((c, i) =>
    cardHTML(c).replace(
      'class="card',
      'style="transform:translateX(-50%) rotate(' + (i - 2) * 12 + 'deg)" class="card',
    ),
  )
  .join('');

/* ---------- events ---------- */
const needName = () => {
  if ($('#myName').value.trim()) return false;
  toast('Enter your name first.');
  $('#myName').focus();
  return true;
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (['soloGo', 'createBtn', 'joinBtn'].includes(b.id) || d.join) {
    if (needName()) return;
    store.set('ud.name', $('#myName').value.trim());
  }
  if (b.id === 'rulesBtn') $('#rules').showModal();
  else if (b.id === 'menuBtn') {
    renderMenu();
    $('#menu').showModal();
  } else if (b.id === 'popBtn') togglePop();
  else if (b.id === 'menuClose') $('#menu').close();
  else if (b.id === 'mRules') {
    $('#menu').close();
    $('#rules').showModal();
  } else if (b.id === 'mLeave') {
    $('#menu').close();
    leave();
  } else if (b.id === 'leaveBtn') leave();
  else if (b.id === 'soloGo')
    connect(newCode(), { create: 'solo', n: $('#soloN').value, max: $('#soloMax').value });
  else if (b.id === 'createBtn') connect(newCode(), { create: 'table' });
  else if (b.id === 'joinBtn') {
    const c = $('#joinCode')
      .value.toUpperCase()
      .replace(/[^A-Z]/g, '');
    if (c.length === 4) connect(c);
    else toast('Table codes are 4 letters.');
  } else if (d.join) connect(d.join);
  else if (d.bid != null) send({ t: 'bid', v: +d.bid });
  else if (d.card && b.classList.contains('ok')) send({ t: 'play', c: d.card });
  else if (d.act === 'next') send({ t: 'next' });
  else if (d.act === 'again') send({ t: 'again' });
  else if (b.id === 'sitBtn') send({ t: 'sit', name: myName() });
  else if (b.id === 'leaveSeat') send({ t: 'leave' });
  else if (b.id === 'addBot') send({ t: 'addBot' });
  else if (b.id === 'startBtn') send({ t: 'start' });
  else if (d.rm != null) send({ t: 'remove', i: +d.rm });
  else if (d.take != null) send({ t: 'takeover', i: +d.take });
  else if (d.reclaim) send({ t: 'reclaim' });
});
$('#soloN').addEventListener('change', fillSolo);
NARROW.addEventListener('change', () => {
  if (V) render();
});
// The table's size follows the window, so lay the felt out again when the window changes.
let rsz = 0;
addEventListener('resize', () => {
  if (rsz || !V || V.status === 'lobby') return;
  rsz = requestAnimationFrame(() => {
    rsz = 0;
    draw();
  });
});
$('#menu').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) $('#menu').close();
});
$('#lobMax').addEventListener('change', () => send({ t: 'setMax', v: +$('#lobMax').value }));
$('#joinCode').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('#joinBtn').click();
});

// Opening https://<site>/#ABCD joins table ABCD.
const m = /^#([A-Z]{4})$/.exec(location.hash);
// Without a saved name, fill in the code and ask for a name first.
const popCode = /^[A-Z]{4}$/.test(new URLSearchParams(location.search).get('pop') || '')
  ? new URLSearchParams(location.search).get('pop')
  : null;
if (popCode) startPop(popCode);
else if (m && store.get('ud.name')) connect(m[1]);
else {
  if (m) $('#joinCode').value = m[1];
  render();
  showRecent();
  if (m)
    setTimeout(() => {
      toast('Enter your name, then press Join.');
      $('#myName').focus();
    }, 300);
}
