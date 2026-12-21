import { $, SY, rl, su, esc, cardHTML, NARROW, REDUCE } from './util.js';
import { V, pend } from './net.js';
import { nm } from './view.js';

/* ---------- the table ---------- */
// Seats go clockwise around the oval in playing order, starting with you at the bottom.
// Positions are percentages of the table, so they scale with it. sx/sy: seats, tx/ty: played cards.
export const geo = () =>
  NARROW.matches ? { sx: 35, sy: 42, tx: 14, ty: 20 } : { sx: 44, sy: 41, tx: 21, ty: 23 };
export const rad = (a) => (a * Math.PI) / 180;
export const at = (a, rx, ry) =>
  `left:${(50 + rx * Math.cos(rad(a))).toFixed(2)}%;top:${(50 + ry * Math.sin(rad(a))).toFixed(2)}%`;
export const seatAngle = (i) => {
  const n = V.seats.length,
    base = V.me >= 0 ? V.me : 0;
  return 90 + (360 * ((i - base + n) % n)) / n;
};
export const seen = new Set(); // played cards already shown, so each one slides in only once
export const chip = { a: null, key: null, raf: 0 };

export function pod(i, pos) {
  const s = V.seats[i],
    turn = (V.phase === 'bid' || V.phase === 'play') && V.turn === i,
    b = V.bids[i],
    w = V.won[i];
  const wc = b == null ? '' : w === b ? 'on' : w > b ? 'over' : '';
  const pts =
    (V.phase === 'hand' || V.phase === 'over') && V.history.length
      ? `<span class="pill pts" title="Points this hand">+${V.history[V.history.length - 1].p[i]}</span>`
      : '';
  const pills =
    `<div class="pills full"><span class="pill">Bid <b>${b == null ? '–' : b}</b></span><span class="pill ${wc}">Won <b>${w}</b></span>${pts}</div>` +
    `<div class="pills compact"><span class="pill ${wc}">Bid <b>${b == null ? '–' : b}</b> · Won <b>${w}</b></span>${pts}</div>`;
  let st = '';
  if (i !== V.me)
    st = `${V.counts[i]} card${V.counts[i] === 1 ? '' : 's'}${!s.bot && !s.online ? ' · away' : ''}`;
  let ctl = '';
  if (V.me >= 0 && V.status === 'playing' && !s.bot && !s.mine)
    ctl = `<button class="ghost" data-take="${i}" type="button">Computer plays</button>`;
  if (V.reclaim === i) ctl = `<button data-reclaim="1" type="button">Take my seat back</button>`;
  return `<div class="pod ${turn ? 'turn' : ''} ${i === V.me ? 'me' : ''}" style="${pos}"><div class="nm"><span title="${nm(i)}">${nm(i)}</span><span class="sc" title="Score">${V.scores[i]}</span></div>${pills}${st ? `<div class="st">${st}</div>` : ''}${ctl}</div>`;
}

// The dealer chip rests on top of the dealer's seat, at the end nearest the middle of the table, clear of the name and score.
// When the deal passes, it travels clockwise around the rail to the next dealer.
export function placeChip() {
  const el = $('#dchip'),
    g = geo(),
    n = V.seats.length,
    R = $('#tbl').getBoundingClientRect(),
    P = $('#pods').children[V.dealer];
  const pw = P ? P.offsetWidth : 120,
    ph = P ? P.offsetHeight : 50,
    a1 = seatAngle(V.dealer) % 360;
  const cr = el.offsetWidth / 2 || 20,
    off = { x: (Math.cos(rad(a1)) > 0.3 ? -1 : 1) * (pw / 2 - cr), y: -ph / 2 - cr + 4 };
  const set = (a, o) => {
    el.style.left = ((50 + g.sx * Math.cos(rad(a))) / 100) * R.width + o.x + 'px';
    el.style.top = ((50 + g.sy * Math.sin(rad(a))) / 100) * R.height + o.y + 'px';
  };
  const key = [V.code, V.me, n, Math.round(R.width), Math.round(R.height)].join('|');
  el.hidden = false;
  el.title = (V.dealer === V.me ? 'You are' : V.seats[V.dealer].name + ' is') + ' the dealer';
  if (chip.key !== key || chip.a == null || REDUCE.matches) {
    cancelAnimationFrame(chip.raf);
    chip.raf = 0;
    chip.key = key;
    chip.a = a1;
    chip.o = off;
    set(a1, off);
    return;
  }
  if (chip.a === a1) {
    if (!chip.raf) {
      chip.o = off;
      set(a1, off);
    }
    return;
  }
  const a0 = chip.a,
    o0 = chip.o,
    delta = (((a1 - a0) % 360) + 360) % 360,
    t0 = performance.now(),
    dur = 500 + delta * 5;
  chip.a = a1;
  chip.o = off;
  cancelAnimationFrame(chip.raf);
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur),
      e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    set(a0 + delta * e, { x: o0.x + (off.x - o0.x) * e, y: o0.y + (off.y - o0.y) * e });
    chip.raf = p < 1 ? requestAnimationFrame(step) : 0;
  };
  chip.raf = requestAnimationFrame(step);
}

// Where played cards go: a ring in front of the seats, pushed out toward the seats (and the cards shrunk if
// that is not enough) until no two cards overlap each other or the trump card and status in the middle.
// With many players on a small screen they cover part of the seats.
export function trickLayout(W, H, g) {
  const n = V.seats.length,
    A = V.seats.map((_, i) => rad(seatAngle(i))),
    C = $('#center'),
    cx = C.offsetWidth / 2,
    cy = C.offsetHeight / 2;
  const P = $('#pods').firstElementChild,
    pw = P ? P.offsetWidth / 2 : 0,
    ph = P ? P.offsetHeight / 2 : 0,
    SX = (g.sx / 100) * W,
    SY = (g.sy / 100) * H;
  const big = NARROW.matches ? 44 : Math.max(44, Math.min(66, innerWidth * 0.066)),
    mx = SX * 0.85,
    my = SY * 0.85;
  let cw, rx, ry;
  // How badly the cards collide: covering a seat or the middle counts more than two cards touching. 0 is clear.
  const bad = () => {
      const hw = cw / 2 + 4,
        hh = cw * 0.7 + 4;
      let b = 0;
      for (let i = 0; i < n; i++) {
        const x = rx * Math.cos(A[i]),
          y = ry * Math.sin(A[i]);
        if (cx && Math.abs(x) < cx + hw && Math.abs(y) < cy + hh) b += 3;
        for (let j = 0; j < n; j++) {
          if (
            j > i &&
            Math.abs(x - rx * Math.cos(A[j])) < 2 * hw - 4 &&
            Math.abs(y - ry * Math.sin(A[j])) < 2 * hh - 4
          )
            b += 1;
          if (
            pw &&
            Math.abs(x - SX * Math.cos(A[j])) < pw + hw &&
            Math.abs(y - SY * Math.sin(A[j])) < ph + hh
          )
            b += 3;
        }
      }
      return b;
    },
    clear = () => bad() === 0;
  // Largest card first; for each size, try rings of every width and height and keep the clear one closest to the usual ring.
  const rx0 = (g.tx / 100) * W,
    ry0 = (g.ty / 100) * H,
    N = 18;
  for (cw = big; cw >= 32; cw -= 2) {
    let best = null,
      bd = 1e9;
    for (let u = 0; u <= N; u++)
      for (let v = 0; v <= N; v++) {
        rx = W * 0.06 + ((mx - W * 0.06) * u) / N;
        ry = H * 0.06 + ((my - H * 0.06) * v) / N;
        const d = Math.abs(rx - rx0) / W + Math.abs(ry - ry0) / H;
        if (d < bd && clear()) {
          bd = d;
          best = [rx, ry];
        }
      }
    if (best) return { tx: (best[0] / W) * 100, ty: (best[1] / H) * 100, cw };
  }
  // Nothing fits (a very small window): smallest cards, on the ring where they collide least.
  cw = 32;
  let best = [rx0, ry0],
    bb = 1e9;
  for (let u = 0; u <= N; u++)
    for (let v = 0; v <= N; v++) {
      rx = W * 0.06 + ((mx - W * 0.06) * u) / N;
      ry = H * 0.06 + ((my - H * 0.06) * v) / N;
      const k = bad() * 10 + Math.abs(rx - rx0) / W + Math.abs(ry - ry0) / H;
      if (k < bb) {
        bb = k;
        best = [rx, ry];
      }
    }
  [rx, ry] = best;
  return { tx: (rx / W) * 100, ty: (ry / H) * 100, cw };
}

// The line under the status: while bidding, the total bid so far ("3 to you" on your turn, "3 total bid" otherwise);
// while playing, whether the table bid over or under the number of tricks.
export const bidSum = () => V.bids.reduce((a, b) => a + (b ?? 0), 0);
export function overUnder(k) {
  const t = bidSum(),
    d = t - k;
  return `<span class="ou">${d > 0 ? 'Overbid by ' + d : d < 0 ? 'Underbid by ' + -d : 'Bid even'}</span> · ${t} bid, ${k} trick${k === 1 ? '' : 's'}`;
}
export function bidLine(k) {
  if (V.phase === 'bid')
    return V.turn === V.me ? `<b>${bidSum()}</b> to you` : `<b>${bidSum()}</b> total bid`;
  if (V.phase === 'play' || V.phase === 'trick') return overUnder(k);
  return '';
}

export function renderGame() {
  const me = V.me,
    k = V.sizes[V.hi],
    g = geo();
  $('#pods').innerHTML = V.seats.map((_, i) => pod(i, at(seatAngle(i), g.sx, g.sy))).join('');
  let st = '';
  if (V.phase === 'bid') st = V.turn === me ? 'Your bid' : nm(V.turn) + ' is bidding…';
  else if (V.phase === 'play')
    st =
      V.turn === me
        ? V.blind
          ? 'Your turn: play your hidden card'
          : 'Your turn: play a card'
        : nm(V.turn) + ' to play';
  else if (V.phase === 'trick') st = (V.win === me ? 'You win' : nm(V.win) + ' wins') + ' the trick';
  else if (V.phase === 'hand') st = 'Hand over';
  else if (V.phase === 'over') {
    const top = Math.max(...V.scores),
      w = V.scores.map((s, i) => (s === top ? i : -1)).filter((i) => i >= 0);
    st =
      w.length > 1
        ? 'Tie: ' + w.map(nm).join(' & ') + ' win!'
        : w[0] === me
          ? 'You win!'
          : nm(w[0]) + ' wins!';
  }
  $('#handinfo').innerHTML =
    `<b>${k} card${k > 1 ? 's' : ''}</b><span>Hand ${V.hi + 1} of ${V.sizes.length}${V.blind ? ' (blind)' : ''}</span><span>Table ${esc(V.code)}</span>`;
  const tr = `<div class="trumpslot">${V.trump ? `<figure>${cardHTML(V.trump)}<figcaption>Trump</figcaption></figure>` : ''}</div>`;
  const ctl =
    me < 0
      ? ''
      : V.phase === 'over'
        ? `<div class="ctl"><button data-act="again" type="button" ${pend ? 'disabled' : ''}>Play again</button></div>`
        : V.phase === 'hand'
          ? `<div class="ctl"><button data-act="next" type="button" ${pend ? 'disabled' : ''}>Next hand</button><span class="note">or it deals in a few seconds</span></div>`
          : '';
  const sub = bidLine(k),
    subH = sub ? `<div class="sub">${sub}</div>` : '';
  // Your bid buttons: in the middle of the table on desktop (so no room is kept for them under it), under the table on phones.
  let bids = '';
  if (V.phase === 'bid' && V.turn === me) {
    const f = V.forbidden;
    bids =
      `<div class="bidbar">` +
      Array.from(
        { length: k + 1 },
        (_, v) => `<button type="button" data-bid="${v}" ${v === f || pend ? 'disabled' : ''}>${v}</button>`,
      ).join('') +
      (f != null
        ? `<div class="note" style="flex-basis:100%;text-align:center">As dealer, you can't bid ${f}.</div>`
        : '') +
      '</div>';
  }
  const mid = (b) => tr + `<div class="ib"><div class="status">${st}</div>${subH}${ctl}${b}</div>`;
  $('#center').innerHTML = mid(NARROW.matches ? '' : bids);
  $('#infobar').innerHTML = mid('');
  // Cards on the felt in front of each seat: the card they played, or on the blind hand the card they hold up.
  const r = $('#tbl').getBoundingClientRect(),
    playing = V.phase === 'play' || V.phase === 'trick',
    L = trickLayout(r.width, r.height, g);
  $('#spots').style.setProperty('--scw', L.cw + 'px');
  if (seen.size > 200) seen.clear();
  $('#spots').innerHTML = V.seats
    .map((_, i) => {
      const a = seatAngle(i),
        pos = at(a, L.tx, L.ty),
        t = playing && V.trick.find((p) => p.s === i);
      if (t) {
        const key = V.code + V.hi + t.c,
          fresh = !seen.has(key);
        seen.add(key);
        const dx = (((g.sx - L.tx) / 100) * r.width * Math.cos(rad(a))).toFixed(1),
          dy = (((g.sy - L.ty) / 100) * r.height * Math.sin(rad(a))).toFixed(1);
        return `<div class="spot ${V.phase === 'trick' && V.win === i ? 'win' : ''} ${fresh ? 'in' : ''}" style="${pos};--dx:${dx}px;--dy:${dy}px">${cardHTML(t.c)}</div>`;
      }
      if (V.shown && V.shown[i] && i !== me)
        return `<div class="spot held" style="${pos}" title="${nm(i)}: card held up">${cardHTML(V.shown[i])}</div>`;
      return '';
    })
    .join('');
  placeChip();
  $('#watch').innerHTML =
    me < 0 && V.reclaim < 0 ? '<div class="note">You are watching this table.</div>' : '';
  $('#bidbar').innerHTML = NARROW.matches ? bids : '';
  const H = $('#hand'),
    T = V.trump ? su(V.trump) : 'S';
  if (me < 0) {
    H.innerHTML = '';
    H.className = 'hand';
  } else {
    const my = V.legal.length > 0 && !pend;
    const ord = ['S', 'H', 'C', 'D'].sort((a, b) => (b === T) - (a === T)),
      RK = '23456789TJQKA';
    const cs = V.hand
      .slice()
      .sort((a, b) =>
        a === 'XX' ? 0 : ord.indexOf(su(a)) - ord.indexOf(su(b)) || RK.indexOf(b[0]) - RK.indexOf(a[0]),
      );
    H.className = 'hand' + (my ? ' myturn' : '');
    H.innerHTML = cs
      .map((c) => {
        const ok = my && V.legal.includes(c);
        if (c === 'XX')
          return `<button type="button" class="card back ${ok ? 'ok' : ''}" data-card="XX" aria-label="Your hidden card"></button>`;
        return `<button type="button" class="card ${'HD'.includes(c[1]) ? 'red' : ''} ${ok ? 'ok' : ''}" data-card="${c}" ${ok ? '' : 'tabindex="-1"'} aria-label="${rl(c)} of ${c[1]}"><span class="r">${rl(c)}<i>${SY[c[1]]}</i></span><span class="s">${SY[c[1]]}</span></button>`;
      })
      .join('');
  }
  fitHand();
}

// On phones the hand stays on one row: when it is wider than the screen, the cards overlap like a fanned hand.
export function fitHand() {
  const H = $('#hand'),
    n = H.children.length;
  if (!NARROW.matches || n < 2) {
    H.style.removeProperty('--hg');
    return;
  }
  const cw = H.children[0].offsetWidth;
  H.style.setProperty('--hg', Math.min(6, (H.clientWidth - n * cw) / (n - 1)) + 'px');
}
