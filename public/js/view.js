// Which screen shows (home, lobby or the table) and drawing it from the latest view.
import { $, esc, maxFor } from './util.js';
import { V, code, pend } from './net.js';
import { renderMenu } from './scores.js';
import { syncPop } from './popout.js';
import { chip, renderGame } from './table.js';

export function show(id) {
  for (const s of ['home', 'lobby', 'game']) $('#' + s).hidden = s !== id;
  $('#leaveBtn').hidden = id === 'home';
  document.body.classList.toggle('ingame', id !== 'home');
  document.body.classList.toggle('atgame', id === 'game');
  if (id === 'home' && $('#menu').open) $('#menu').close();
}
export const nm = (i) => (V.seats[i].mine ? 'You' : esc(V.seats[i].name));
export function render() {
  draw();
  if ($('#menu').open) renderMenu();
  syncPop();
}

export function draw() {
  if (!code) {
    show('home');
    return;
  }
  if (!V) {
    show('game');
    for (const id of ['pods', 'spots', 'hand', 'bidbar', 'watch', 'handinfo']) $('#' + id).innerHTML = '';
    $('#dchip').hidden = true;
    chip.key = null;
    const j = `<div class="status">Joining table ${esc(code)}…</div>`;
    $('#center').innerHTML = j;
    $('#infobar').innerHTML = j;
    return;
  }
  if (V.status === 'lobby') {
    show('lobby');
    renderLobby();
    return;
  }
  show('game');
  renderGame();
}

export function renderLobby() {
  const n = V.seats.length,
    seated = V.me >= 0;
  $('#lobCode').textContent = V.code;
  $('#lobSeats').innerHTML =
    V.seats
      .map(
        (s, i) =>
          `<div class="seat"><div><b>${nm(i)}</b> <small>${s.bot ? 'computer' : s.online ? 'here' : 'away'}</small></div>${seated && !s.mine ? `<button class="ghost" data-rm="${i}" type="button" ${pend ? 'disabled' : ''}>Remove</button>` : ''}</div>`,
      )
      .join('') || '<div class="note">No one is seated yet.</div>';
  $('#lobHost').hidden = !seated;
  const m = maxFor(n);
  $('#lobMax').innerHTML = Array.from(
    { length: m },
    (_, i) =>
      `<option value="${i + 1}" ${i + 1 === Math.min(V.max, m) ? 'selected' : ''}>${i + 1} card${i ? 's' : ''}</option>`,
  ).join('');
  $('#addBot').disabled = n >= 7 || pend;
  $('#startBtn').disabled = n < 2 || pend;
  $('#lobGuest').innerHTML = seated
    ? `<button class="ghost" id="leaveSeat" type="button" ${pend ? 'disabled' : ''}>Give up my seat</button>`
    : `<button id="sitBtn" type="button" ${pend || n >= 7 ? 'disabled' : ''}>Take a seat</button>`;
  $('#lobNote').textContent = seated
    ? "Anyone seated can add computer players or start the game. Share the code, or this page's address, with the other players."
    : 'Take a seat to play.';
}
