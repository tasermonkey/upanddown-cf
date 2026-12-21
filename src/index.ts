import type { Env } from './table';
export { GameTable } from './table';

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    // wss://<host>/ws/ABCD → the GameTable Durable Object for table ABCD.
    const m = /^\/ws\/([A-Z]{4})$/.exec(url.pathname);
    if (m) return env.TABLES.get(env.TABLES.idFromName(m[1])).fetch(req);
    // Everything else is the static page in ./public.
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
