# Up and Down

The family card game, as a Cloudflare Worker. Play against the computer, or open a table that
everyone joins from their own browser, with computer players filling empty seats.

## How it fits together

```
browser ──wss /ws/ABCD──▶ Worker (src/index.ts) ──▶ GameTable Durable Object "ABCD" (src/table.ts)
browser ──GET /──────────▶ static page (public/index.html)
```

- **One Durable Object per table code.** It holds the game state (saved in its SQLite storage),
  checks every move with the rules in `src/engine.ts`, runs the computer players, and sends each
  player a view with only their own hand. There is no host: closing any browser doesn't stop the game.
- **Timing** (the pause after a trick, the hand results, computer moves) uses Durable Object alarms,
  and the WebSocket Hibernation API keeps the object from being billed while it waits.
- **Players** are identified by a random id kept in the browser's localStorage, so a reload or a
  dropped connection puts you back in your seat. There are no accounts.
- **Idle tables** delete themselves a week after their last move.

## Run it locally

```bash
npm install
npm run dev          # http://127.0.0.1:8787
npm test             # in a second terminal: plays a short online game and a solo game against the dev server
npm run typecheck
```

## Deploy

```bash
npx wrangler login   # once
npm run deploy
```

This creates a Worker named `upanddown` and serves it at `upanddown.jds4.dev` (set in `wrangler.jsonc`
under `routes`). Wrangler adds the DNS record and certificate itself. It doesn't change any other
Worker or DNS record in the account. To use a different hostname, change the `pattern` there.

Share `https://upanddown.jds4.dev/#ABCD` to send someone straight to table ABCD.
