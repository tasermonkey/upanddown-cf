import { DurableObject } from 'cloudflare:workers';
import {
  type Game,
  type Seat,
  act,
  botBid,
  botPlay,
  forbidden,
  legal,
  lobby,
  maxFor,
  startGame,
  step,
  BOT_NAMES,
} from './engine';

export interface Env {
  TABLES: DurableObjectNamespace<GameTable>;
  ASSETS: Fetcher;
}

interface Stored {
  g: Game;
  code: string;
  solo: boolean;
  updated: number;
}
interface Attachment {
  pid: string | null;
}

const PAUSE_TRICK = 1500; // ms to show a finished trick
const PAUSE_HAND = 9000; // ms to show hand results before the next deal
const PAUSE_BOT = 800; // ms before a computer player moves
const IDLE_DELETE = 7 * 24 * 3600 * 1000; // forget a table a week after its last move

const PID = /^[a-z0-9]{8,40}$/;
const cleanName = (s: unknown) =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20) || 'Player';

/**
 * One table. Every move for the table goes through this single object, so there is no
 * host to elect: it holds the state, checks each move, runs the computer players, and
 * pushes each player a view that shows only their own hand.
 */
export class GameTable extends DurableObject<Env> {
  s: Stored | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get<Stored>('s')) ?? null;
    });
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket')
      return new Response('Expected a WebSocket', { status: 426 });
    const url = new URL(req.url);
    const code = url.pathname.split('/').pop() ?? '';
    const create = url.searchParams.get('create'); // "table" | "solo" | null

    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ pid: null } satisfies Attachment);

    if (create && this.s) {
      server.send(JSON.stringify({ t: 'error', code: 'taken' }));
      server.close(4000, 'taken');
    } else if (!create && !this.s) {
      server.send(JSON.stringify({ t: 'error', code: 'notfound' }));
      server.close(4004, 'not found');
    } else if (create) {
      const max = Number(url.searchParams.get('max')) || 5;
      const g = lobby(max);
      const solo = create === 'solo';
      if (solo) {
        const n = Math.min(7, Math.max(2, Number(url.searchParams.get('n')) || 4));
        for (let i = 1; i < n; i++) g.seats.push({ k: 'b', n: BOT_NAMES[i - 1] });
      }
      this.s = { g, code, solo, updated: Date.now() };
      await this.save();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.s || typeof raw !== 'string' || raw.length > 2000) return;
    // Untrusted JSON from the client: each field is checked where it is used.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let m: any;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const att = ws.deserializeAttachment() as Attachment;
    const g = this.s.g;

    if (m.t === 'hello') {
      if (typeof m.pid !== 'string' || !PID.test(m.pid)) return this.err(ws, 'Bad player id');
      att.pid = m.pid;
      ws.serializeAttachment(att);
      const name = cleanName(m.name);
      for (const s of g.seats) if (s.k === 'h' && s.id === m.pid) s.n = name;
      // A solo table seats its creator at the first hello and deals straight away.
      if (this.s.solo && g.status === 'lobby' && !g.seats.some((s) => s.k === 'h')) {
        g.seats.unshift({ k: 'h', id: m.pid, n: name });
        startGame(g, g.max);
      }
      return this.changed();
    }

    const pid = att.pid;
    if (!pid) return this.err(ws, 'Say hello first');
    const me = g.seats.findIndex((s) => s.k === 'h' && s.id === pid);
    const seated = me >= 0;
    let ok = false;

    switch (m.t) {
      case 'sit':
        if (g.status === 'lobby' && !seated && g.seats.length < 7) {
          g.seats.push({ k: 'h', id: pid, n: cleanName(m.name) });
          ok = true;
        }
        break;
      case 'leave':
        if (g.status === 'lobby' && seated) {
          g.seats.splice(me, 1);
          ok = true;
        }
        break;
      case 'addBot':
        if (g.status === 'lobby' && seated && g.seats.length < 7) {
          const used = new Set(g.seats.map((s) => s.n));
          g.seats.push({ k: 'b', n: BOT_NAMES.find((x) => !used.has(x)) ?? 'Computer' });
          ok = true;
        }
        break;
      case 'remove': {
        const i = Number(m.i);
        if (
          g.status === 'lobby' &&
          seated &&
          Number.isInteger(i) &&
          i >= 0 &&
          i < g.seats.length &&
          i !== me
        ) {
          g.seats.splice(i, 1);
          ok = true;
        }
        break;
      }
      case 'setMax': {
        const v = Number(m.v);
        if (g.status === 'lobby' && seated && Number.isInteger(v) && v >= 1) {
          g.max = v;
          ok = true;
        }
        break;
      }
      case 'start':
        if (g.status === 'lobby' && seated && g.seats.length >= 2) {
          startGame(g, g.max);
          ok = true;
        }
        break;
      case 'bid':
        ok = act(g, me, 'bid', m.v);
        break;
      case 'play': {
        // In the blind hand the player can't see their card, so they send "XX".
        const c = g.blind && m.c === 'XX' && seated ? g.hands[me][0] : m.c;
        ok = act(g, me, 'play', c);
        break;
      }
      case 'next':
        if (g.phase === 'hand' && seated) {
          step(g);
          ok = true;
        }
        break;
      case 'again':
        if (g.status === 'done' && seated) {
          g.seats = g.seats.map((s) =>
            s.k === 'b' && s.was ? { k: 'h', id: s.was, n: s.n.replace(/ \(computer\)$/, '') } : s,
          );
          startGame(g, g.max);
          ok = true;
        }
        break;
      case 'takeover': {
        // Let the computer play for someone who has dropped out.
        const i = Number(m.i),
          s = g.seats[i];
        if (g.status === 'playing' && seated && s && s.k === 'h' && s.id !== pid) {
          g.seats[i] = { k: 'b', n: s.n + ' (computer)', was: s.id };
          ok = true;
        }
        break;
      }
      case 'reclaim': {
        const i = g.seats.findIndex((s) => s.k === 'b' && s.was === pid);
        if (i >= 0) {
          const s = g.seats[i];
          g.seats[i] = { k: 'h', id: pid, n: s.n.replace(/ \(computer\)$/, '') };
          ok = true;
        }
        break;
      }
      default:
        return;
    }
    if (ok) await this.changed();
    else this.err(ws, "That move isn't allowed right now");
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try {
      ws.close(code === 1005 ? 1000 : code, 'bye');
    } catch {}
    this.broadcast(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.broadcast(ws);
  }

  /** Timed steps: computer moves and the pauses after a trick and a hand. Also tidies up idle tables. */
  async alarm() {
    if (!this.s) return;
    const g = this.s.g;
    if (Date.now() - this.s.updated > IDLE_DELETE && this.ctx.getWebSockets().length === 0) {
      await this.ctx.storage.deleteAll();
      this.s = null;
      return;
    }
    if (g.status !== 'playing') return this.schedule();
    if (g.phase === 'trick' || g.phase === 'hand') step(g);
    else {
      const seat = g.seats[g.turn];
      if (seat?.k !== 'b') return this.schedule();
      if (g.phase === 'bid') act(g, g.turn, 'bid', botBid(g, g.turn));
      else act(g, g.turn, 'play', botPlay(g, g.turn));
    }
    await this.changed();
  }

  // ---------- helpers ----------

  private async save() {
    await this.ctx.storage.put('s', this.s);
  }

  private async changed() {
    this.s!.updated = Date.now();
    await this.save();
    await this.schedule();
    this.broadcast();
  }

  private async schedule() {
    const g = this.s!.g;
    let delay: number | null = null;
    if (g.status === 'playing') {
      if (g.phase === 'trick') delay = PAUSE_TRICK;
      else if (g.phase === 'hand') delay = PAUSE_HAND;
      else if (g.seats[g.turn]?.k === 'b') delay = PAUSE_BOT;
    }
    await this.ctx.storage.setAlarm(Date.now() + (delay ?? IDLE_DELETE));
  }

  private err(ws: WebSocket, msg: string) {
    try {
      ws.send(JSON.stringify({ t: 'error', msg }));
    } catch {}
  }

  private broadcast(except?: WebSocket) {
    if (!this.s) return;
    const sockets = this.ctx.getWebSockets().filter((w) => w !== except);
    const online = new Set(
      sockets.map((w) => (w.deserializeAttachment() as Attachment)?.pid).filter(Boolean),
    );
    for (const ws of sockets) {
      const pid = (ws.deserializeAttachment() as Attachment)?.pid;
      if (!pid) continue;
      try {
        ws.send(JSON.stringify({ t: 'state', v: this.view(pid, online as Set<string>) }));
      } catch {}
    }
  }

  /** What one player may see: their own hand only (or, in the blind hand, everyone's but their own). */
  private view(pid: string, online: Set<string>) {
    const { g, code, solo } = this.s!;
    const me = g.seats.findIndex((s) => s.k === 'h' && s.id === pid);
    const playing = g.status !== 'lobby';
    const hideOwn = g.blind && g.phase !== 'hand' && g.phase !== 'over';
    return {
      code,
      solo,
      status: g.status,
      phase: g.phase,
      max: g.max,
      maxFor: maxFor(g.seats.length),
      seats: g.seats.map((s: Seat) => ({
        name: s.n,
        bot: s.k === 'b',
        online: s.k === 'h' && online.has(s.id!),
        mine: s.id === pid,
      })),
      me,
      reclaim: g.seats.findIndex((s) => s.k === 'b' && s.was === pid),
      dealer: g.dealer,
      turn: g.turn,
      hi: g.hi,
      sizes: g.sizes,
      trump: g.trump,
      bids: g.bids,
      won: g.won,
      scores: g.scores,
      trick: g.trick,
      win: g.win,
      blind: g.blind,
      history: g.history,
      counts: playing ? g.hands.map((h) => h.length) : [],
      shown: playing && g.blind ? g.hands.map((h, i) => (i === me && hideOwn ? null : (h[0] ?? null))) : null,
      hand: me >= 0 && playing ? (hideOwn ? g.hands[me].map(() => 'XX') : g.hands[me]) : [],
      legal: me >= 0 && g.phase === 'play' && g.turn === me ? (hideOwn ? ['XX'] : legal(g, me)) : [],
      forbidden: me >= 0 && g.turn === me ? forbidden(g) : null,
    };
  }
}
