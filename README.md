# Book It

Movie ticket booking platform: customer booking site, theatre partner panel and box-office counter, on Cloudflare.

- **Plan & architecture:** [PLAN.md](PLAN.md)
- **Accounts & keys setup:** [SETUP_ACCOUNTS.md](SETUP_ACCOUNTS.md)
- **Instructions for AI assistants:** [CLAUDE.md](CLAUDE.md)

## Quick start
```bash
npm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
cp apps/web/.env.example apps/web/.env.local
npm run dev:api     # http://localhost:8787
npm run dev:web     # http://localhost:3100
npm run dev         # both together (slower: compiles pages on demand)
npm run preview     # production build, real speed: http://localhost:3100
```

## Structure
```
apps/web          Next.js: customer site, partner panel, admin  (Cloudflare via OpenNext)
apps/api          Hono API + ShowSeats Durable Object           (Cloudflare Workers)
packages/db       Drizzle schema & migrations                   (Neon PostgreSQL)
packages/shared   Shared types, Zod schemas, constants
```
