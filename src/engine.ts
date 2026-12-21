// Rules of Up and Down, plus the computer players. Pure functions on a plain JSON state.

export type Card = string; // rank + suit, e.g. "QH", "TS" (T = 10)

export interface Seat {
  k: 'h' | 'b'; // human or bot (computer)
  n: string; // display name
  id?: string; // player id, for humans
  was?: string; // player id of a human whose seat a bot is covering
}

export interface HandRecord {
  k: number;
  t: Card;
  b: number[];
  w: number[];
  p: number[];
}

export type Phase = 'lobby' | 'bid' | 'play' | 'trick' | 'hand' | 'over';

export interface Game {
  status: 'lobby' | 'playing' | 'done';
  phase: Phase;
  seats: Seat[];
  max: number; // the top hand size
  sizes: number[]; // cards per hand: 1..max..1
  hi: number; // index into sizes
  dealer: number;
  scores: number[];
  history: HandRecord[];
  hands: Card[][];
  trump: Card | null;
  bids: (number | null)[];
  won: number[];
  turn: number;
  leader: number;
  trick: { s: number; c: Card }[];
  win: number | null; // winner of the completed trick, during the 'trick' pause
  blind: boolean; // the final hand: you see everyone's card but your own
}

const RK = '23456789TJQKA';
export const rv = (c: Card) => RK.indexOf(c[0]);
export const su = (c: Card) => c[1];
export const maxFor = (n: number) => Math.floor(51 / Math.max(n, 2)); // one card must stay for trump
export const BOT_NAMES = ['Ada', 'Bo', 'Cy', 'Dot', 'Eli', 'Fay', 'Gus'];

export function deck(): Card[] {
  const d: Card[] = [];
  for (const s of 'SHDC') for (const r of RK) d.push(r + s);
  return d;
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sizesFor(m: number): number[] {
  const a: number[] = [];
  for (let i = 1; i <= m; i++) a.push(i);
  for (let i = m - 1; i >= 1; i--) a.push(i);
  return a;
}

export function lobby(max = 5): Game {
  return {
    status: 'lobby',
    phase: 'lobby',
    seats: [],
    max,
    sizes: [],
    hi: 0,
    dealer: 0,
    scores: [],
    history: [],
    hands: [],
    trump: null,
    bids: [],
    won: [],
    turn: 0,
    leader: 0,
    trick: [],
    win: null,
    blind: false,
  };
}

export function startGame(g: Game, max: number): void {
  const n = g.seats.length;
  g.max = Math.max(1, Math.min(max, maxFor(n)));
  g.status = 'playing';
  g.sizes = sizesFor(g.max);
  g.hi = 0;
  g.dealer = Math.floor(Math.random() * n);
  g.scores = Array(n).fill(0);
  g.history = [];
  deal(g);
}

function deal(g: Game): void {
  const n = g.seats.length,
    k = g.sizes[g.hi],
    d = shuffle(deck());
  g.hands = g.seats.map((_, i) => d.slice(i * k, i * k + k));
  g.trump = d[n * k];
  g.bids = Array(n).fill(null);
  g.won = Array(n).fill(0);
  g.phase = 'bid';
  g.turn = g.leader = (g.dealer + 1) % n;
  g.trick = [];
  g.win = null;
  g.blind = g.hi === g.sizes.length - 1;
}

export const handSize = (g: Game) => g.sizes[g.hi];

/** The one bid the dealer may not make (it would let the bids add up to the tricks), or null. */
export function forbidden(g: Game): number | null {
  if (g.phase !== 'bid' || g.turn !== g.dealer) return null;
  let s = 0;
  g.bids.forEach((b, i) => {
    if (i !== g.dealer) s += b ?? 0;
  });
  const f = handSize(g) - s;
  return f >= 0 && f <= handSize(g) ? f : null;
}

export function legal(g: Game, s: number): Card[] {
  const h = g.hands[s];
  if (!g.trick.length) return h.slice();
  const led = su(g.trick[0].c),
    f = h.filter((c) => su(c) === led);
  return f.length ? f : h.slice();
}

export const beats = (a: Card, b: Card, T: string) => (su(a) === su(b) ? rv(a) > rv(b) : su(a) === T);

export function bestOf(t: { s: number; c: Card }[], T: string) {
  let b = t[0];
  for (const p of t) if (beats(p.c, b.c, T)) b = p;
  return b;
}

/** Apply a bid or a card for seat s. Returns false (and changes nothing) if it isn't allowed. */
export function act(g: Game, s: number, k: 'bid' | 'play', v: unknown): boolean {
  if (g.status !== 'playing' || s < 0) return false;
  const n = g.seats.length;
  if (k === 'bid') {
    const b = Number(v);
    if (g.phase !== 'bid' || g.turn !== s) return false;
    if (!Number.isInteger(b) || b < 0 || b > handSize(g) || b === forbidden(g)) return false;
    g.bids[s] = b;
    if (s === g.dealer) {
      g.phase = 'play';
      g.turn = g.leader = (g.dealer + 1) % n;
    } else g.turn = (s + 1) % n;
    return true;
  }
  if (k === 'play') {
    const c = String(v);
    if (g.phase !== 'play' || g.turn !== s || !legal(g, s).includes(c)) return false;
    g.hands[s] = g.hands[s].filter((x) => x !== c);
    g.trick.push({ s, c });
    if (g.trick.length === n) {
      g.phase = 'trick';
      g.win = bestOf(g.trick, su(g.trump!)).s;
    } else g.turn = (s + 1) % n;
    return true;
  }
  return false;
}

/** Advance past a pause: collect a finished trick, or move on from a finished hand. */
export function step(g: Game): void {
  const n = g.seats.length;
  if (g.phase === 'trick') {
    const w = g.win!;
    g.won[w]++;
    g.trick = [];
    g.win = null;
    if (g.hands.every((h) => !h.length)) {
      const pts = g.won.map((x, i) => x + (x === g.bids[i] ? 10 : 0));
      pts.forEach((p, i) => (g.scores[i] += p));
      g.history.push({ k: handSize(g), t: g.trump!, b: g.bids.map((b) => b ?? 0), w: g.won.slice(), p: pts });
      g.phase = 'hand';
    } else {
      g.phase = 'play';
      g.turn = g.leader = w;
    }
    return;
  }
  if (g.phase === 'hand') {
    if (g.hi >= g.sizes.length - 1) {
      g.phase = 'over';
      g.status = 'done';
      return;
    }
    g.hi++;
    g.dealer = (g.dealer + 1) % n;
    deal(g);
  }
}

// ---------- computer players ----------

export function botBid(g: Game, s: number): number {
  const k = handSize(g),
    T = su(g.trump!),
    n = g.seats.length;
  let e = 0;
  if (g.blind) {
    // Can't see own card: try every unseen card against the cards that are visible.
    const seen = new Set<Card>([g.trump!]);
    g.hands.forEach((h, i) => {
      if (i !== s) h.forEach((c) => seen.add(c));
    });
    const unseen = deck().filter((c) => !seen.has(c));
    let w = 0;
    for (const u of unseen) {
      const t = [];
      for (let j = 0; j < n; j++) {
        const p = (g.leader + j) % n;
        t.push({ s: p, c: p === s ? u : g.hands[p][0] });
      }
      if (bestOf(t, T).s === s) w++;
    }
    e = unseen.length ? w / unseen.length : 0;
  } else {
    for (const c of g.hands[s]) {
      const r = rv(c);
      if (su(c) === T) e += 0.3 + (0.65 * r) / 12;
      else if (r === 12) e += Math.max(0.45, 0.9 - 0.06 * n);
      else if (r === 11) e += k >= 4 ? 0.4 : 0.2;
      else if (r === 10 && k >= 7) e += 0.15;
    }
  }
  let b = Math.min(k, Math.round(e));
  const f = forbidden(g);
  if (b === f) b = (e >= b && b + 1 <= k) || b === 0 ? b + 1 : b - 1;
  return b;
}

export function botPlay(g: Game, s: number): Card {
  const T = su(g.trump!);
  const key = (c: Card) => (su(c) === T ? 100 : 0) + rv(c);
  const L = legal(g, s).sort((a, b) => key(a) - key(b));
  const want = (g.bids[s] ?? 0) > g.won[s];
  if (!g.trick.length) {
    if (want) return L.find((c) => su(c) !== T && rv(c) === 12) ?? L[L.length - 1];
    return L.find((c) => su(c) !== T) ?? L[0];
  }
  const best = bestOf(g.trick, T).c;
  const W = L.filter((c) => beats(c, best, T)),
    X = L.filter((c) => !beats(c, best, T));
  if (want) return W.length ? W[0] : X[0];
  return X.length ? X[X.length - 1] : W[W.length - 1];
}
