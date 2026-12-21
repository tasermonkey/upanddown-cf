// End-to-end check against `npm run dev` (http://127.0.0.1:8787):
// two people and one computer player play a short game "up to 2" (hands of 1, 2, 1 cards),
// then a solo game against the computer. Run: npm run dev, then in another terminal: npm test
const BASE = process.env.BASE ?? 'ws://127.0.0.1:8787';
const code = () =>
  Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (c, m) => {
  if (!c) throw new Error('FAIL: ' + m);
};

function player(name, tableCode, params = '') {
  const pid = 'test' + Math.random().toString(36).slice(2, 12);
  const ws = new WebSocket(`${BASE}/ws/${tableCode}${params}`);
  const p = { name, pid, ws, v: null, errors: [], send: (o) => ws.send(JSON.stringify(o)) };
  ws.onopen = () => p.send({ t: 'hello', pid, name });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'state') p.v = m.v;
    else p.errors.push(m);
  };
  p.open = new Promise((r) => ws.addEventListener('open', r));
  return p;
}

// Each human acts when it is their turn: a legal bid, then the first legal card.
function autoplay(p) {
  let last = '';
  return setInterval(() => {
    const v = p.v;
    if (!v || v.me < 0) return;
    // Cards left in hand tell two tricks apart when the same player leads both.
    const key = JSON.stringify([v.phase, v.turn, v.hi, v.trick.length, v.bids, v.hand.length]);
    if (key === last) return;
    if (v.phase === 'bid' && v.turn === v.me) {
      last = key;
      const b = [0, 1, 2].find((x) => x !== v.forbidden && x <= v.sizes[v.hi]);
      p.send({ t: 'bid', v: b });
    } else if (v.phase === 'play' && v.turn === v.me && v.legal.length) {
      last = key;
      if (v.blind) {
        assert(
          v.hand.every((c) => c === 'XX'),
          'own card is hidden in the blind hand',
        );
        assert(v.shown[v.me] === null, 'own card not shown in the blind hand');
        assert(
          v.shown.every((c, i) => i === v.me || v.counts[i] === 0 || c),
          "others' cards are shown in the blind hand",
        );
      }
      p.send({ t: 'play', c: v.legal[0] });
    }
  }, 50);
}

async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (fn()) return;
    await sleep(50);
  }
  throw new Error('Timed out waiting for ' + what);
}

// 1. a code nobody created
const ghost = player('Ghost', code());
await waitFor(() => ghost.errors.some((e) => e.code === 'notfound'), 5000, 'notfound');
ghost.ws.close();
console.log('ok  unknown table code is rejected');

// 2. online table: Ann creates, Ben joins, a computer fills the third seat
const c = code();
const ann = player('Ann', c, '?create=table');
await ann.open;
ann.send({ t: 'sit', name: 'Ann' });
await waitFor(() => ann.v?.seats.length === 1, 5000, 'Ann seated');
const ben = player('Ben', c);
await ben.open;
ben.send({ t: 'sit', name: 'Ben' });
await waitFor(() => ann.v?.seats.length === 2, 5000, 'Ben seated');
ann.send({ t: 'addBot' });
ann.send({ t: 'setMax', v: 2 });
await waitFor(() => ann.v?.seats.length === 3 && ann.v.max === 2, 5000, 'bot added');
const again = player('Copycat', c, '?create=table');
await waitFor(() => again.errors.some((e) => e.code === 'taken'), 5000, 'taken');
again.ws.close();
console.log('ok  lobby: create, join, add computer player; an existing code cannot be re-created');

ann.send({ t: 'start' });
await waitFor(() => ann.v?.status === 'playing', 5000, 'start');
assert(ann.v.hand.length === 1 && ben.v.hand.length === 1, 'one card each in hand 1');
assert(
  !JSON.stringify(ann.v).includes(JSON.stringify(ben.v.hand)) || ann.v.blind,
  "Ann's view doesn't carry Ben's hand",
);
const ta = autoplay(ann),
  tb = autoplay(ben);
await waitFor(() => ann.v?.phase === 'hand' || ann.v?.history.length > 0, 20000, 'first hand to finish');
ann.send({ t: 'next' });
await waitFor(() => ann.v?.status === 'done', 60000, 'game over');
clearInterval(ta);
clearInterval(tb);
const v = ann.v;
assert(v.history.length === 3, 'three hands played (1, 2, 1 cards)');
for (const h of v.history) {
  assert(h.w.reduce((a, b) => a + b, 0) === h.k, 'tricks won add up to the hand size');
  assert(h.b.reduce((a, b) => a + b, 0) !== h.k, "bids never add up to the tricks (dealer's rule)");
  h.p.forEach((p, i) =>
    assert(p === h.w[i] + (h.w[i] === h.b[i] ? 10 : 0), 'scoring: tricks + 10 for an exact bid'),
  );
}
assert(JSON.stringify(v.scores) === JSON.stringify(ben.v.scores), 'both players see the same scores');
console.log('ok  online game finished, scores', v.seats.map((s, i) => `${s.name} ${v.scores[i]}`).join(', '));

// 3. reconnect: Ben drops and comes back with the same id, and gets his seat
ben.ws.close();
await waitFor(() => ann.v.seats[ben.v.me] && !ann.v.seats[ben.v.me].online, 5000, 'Ben shown away');
const back = new WebSocket(`${BASE}/ws/${c}`);
let bv = null;
back.onopen = () => back.send(JSON.stringify({ t: 'hello', pid: ben.pid, name: 'Ben' }));
back.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.t === 'state') bv = m.v;
};
await waitFor(() => bv && bv.me >= 0, 5000, 'Ben back in his seat');
back.close();
ann.ws.close();
console.log('ok  a returning player gets their seat back');

// 4. solo against two computer players, up to 1 (a single blind hand)
const solo = player('Sam', code(), '?create=solo&n=3&max=1');
await waitFor(() => solo.v?.status === 'playing', 5000, 'solo start');
assert(
  solo.v.seats.length === 3 && solo.v.me === 0 && solo.v.blind,
  'solo seats you first; a 1-card game is the blind hand',
);
const ts = autoplay(solo);
await waitFor(() => solo.v?.status === 'done', 30000, 'solo game over');
clearInterval(ts);
solo.ws.close();
console.log('ok  solo game against the computer finished');
console.log('\nAll checks passed.');
process.exit(0);
