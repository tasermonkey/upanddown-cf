// The scores side panel (the Scores button, or the menu on phones) and the pop-out window's contents.
import { $, SY, su, esc } from './util.js';
import { V, code } from './net.js';
import { nm } from './view.js';
import { overUnder } from './table.js';

export function scoreHTML() {
  let h = `<thead><tr><th>Hand</th>${V.seats.map((_, i) => `<th>${nm(i)}</th>`).join('')}</tr></thead><tbody>`;
  V.sizes.forEach((k, r) => {
    const H = V.history[r],
      cur = r === V.hi && !H;
    h +=
      `<tr><td>${k} card${k > 1 ? 's' : ''}${H ? ' ' + SY[su(H.t)] : ''}${r === V.sizes.length - 1 ? ' (blind)' : ''}</td>` +
      V.seats
        .map((_, i) => {
          if (H)
            return `<td class="${H.w[i] === H.b[i] ? 'made' : ''}">${H.b[i]} / ${H.w[i]} &nbsp;+${H.p[i]}</td>`;
          if (cur) return `<td>${V.bids[i] == null ? '·' : V.bids[i] + ' / ' + V.won[i]}</td>`;
          return '<td></td>';
        })
        .join('') +
      '</tr>';
  });
  h += `</tbody><tfoot><tr><td>Total</td>${V.scores.map((s) => `<td>${s}</td>`).join('')}</tr></tfoot>`;
  return h;
}
// The menu: hand info, standings, the scoresheet, rules and leaving. On phones this is where everything but the table lives.
export function renderMenu() {
  $('#menuBody').innerHTML = menuHTML(true);
}
// Hand info, standings and the scoresheet: shown in the phone menu and in the pop-out scoresheet window.
// Buttons only where they can be used (not in the pop-out window).
export function menuHTML(controls) {
  if (!V) return code ? `<p class="minfo">Joining table ${esc(code)}…</p>` : '';
  if (V.status === 'lobby')
    return `<p class="minfo">Table <b>${esc(V.code)}</b>: waiting for the game to start.</p>`;
  const k = V.sizes[V.hi],
    last =
      (V.phase === 'hand' || V.phase === 'over') && V.history.length ? V.history[V.history.length - 1] : null;
  const rows = V.seats
    .map((s, i) => {
      const b = V.bids[i],
        w = V.won[i],
        wc = b == null ? '' : w === b ? 'on' : w > b ? 'over' : '';
      const who = s.bot ? 'computer' : !s.online && !s.mine ? 'away' : '';
      const take =
        controls && V.me >= 0 && V.status === 'playing' && !s.bot && !s.mine
          ? `<br><button class="ghost" data-take="${i}" type="button">Computer plays</button>`
          : '';
      return `<tr><td><b>${nm(i)}</b>${V.dealer === i ? ' <small style="display:inline">· dealer</small>' : ''}${who ? `<small>${who}</small>` : ''}${take}</td><td>${b == null ? '–' : b}</td><td class="${wc}">${w}</td><td>${V.counts[i]}</td><td>${V.scores[i]}${last ? `<small>+${last.p[i]} this hand</small>` : ''}</td></tr>`;
    })
    .join('');
  return `<p class="minfo"><b>${k} card${k > 1 ? 's' : ''}</b> · Hand ${V.hi + 1} of ${V.sizes.length}${V.blind ? ' (blind)' : ''} · Table ${esc(V.code)}${V.trump ? ` · Trump ${SY[su(V.trump)]}` : ''}${V.phase === 'play' || V.phase === 'trick' ? '<br>' + overUnder(k) : ''}</p>
    <h3>Standings</h3><table class="stand"><thead><tr><th>Player</th><th>Bid</th><th>Won</th><th>Cards</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>
    <h3>Scoresheet</h3><p class="note" style="margin-top:0">Bid / won and the points scored. Gold means the bid was made.</p><div class="scroll"><table class="scoretbl">${scoreHTML()}</table></div>`;
}
