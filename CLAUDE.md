# CLAUDE.md — instructions for AI assistants (Claude, Antigravity/Gemini, etc.)

Read **PLAN.md** first: it holds the architecture, booking flow, and phase checklist.
When you finish a task, tick it in PLAN.md so the next assistant knows where we are.

## Project
Movie ticket booking platform intended as a **real business** (not a demo). Hosted on Cloudflare at
`bookit.vinaycode.com`. Must stay on free tiers until there's real traffic, and must handle
thousands of concurrent users.

## Monorepo layout (npm workspaces)
| Path | What | Runs on |
|---|---|---|
| `apps/web` | Next.js (App Router, TS, Tailwind): customer site, partner panel, admin | Cloudflare Workers via `@opennextjs/cloudflare` |
| `apps/api` | Hono REST API + `ShowSeats` Durable Object | Cloudflare Workers (wrangler) |
| `apps/mobile` | Expo (React Native) customer app. NOT an npm workspace: own node_modules, because its React version must match Expo's | Android / iPhone |
| `packages/db` | Drizzle ORM schema, migrations, seed | Neon PostgreSQL (via Hyperdrive in prod) |
| `packages/shared` | Zod schemas, types, constants shared by web + api | — |

## Commands (run from repo root)
```
npm install              # install everything
npm run dev:web          # Next.js on http://localhost:3100
npm run dev              # API + web together (dev mode: slower, compiles on demand)
npm run preview          # production build on :3100, to judge real speed
npm run dev:api          # API on http://localhost:8787
npm run typecheck        # all workspaces (not the app: npm run typecheck:app)
npm run app:install      # install the mobile app's packages (separate from npm install)
npm run dev:app          # API + website (payment page) + mobile app in the browser at http://localhost:8081
npm run dev:app:phone    # same, but reachable by a phone on the same Wi-Fi (Expo Go); opens the API to that network
npm test                 # API tests (in-memory database, fake Razorpay; never touches real data)
npm run db:generate      # create SQL migration from schema changes
npm run db:migrate       # apply migrations (needs DATABASE_URL in packages/db/.env)
npm run db:seed          # demo data; `npm run db:seed -- --reset` wipes and reseeds (dev only)
npm run db:extend-shows  # add sample shows for the next 7 days (never deletes)
npm run db:cities        # add/update the city list from packages/db/src/india-cities.ts (never deletes)
npm run db:demo-theatres # add missing sample theatres from demo-theatres.ts (then run db:extend-shows)
npm run db:synopses      # fill missing movie descriptions from Wikipedia, credited (`-- --dry` to preview)
npm run db:make-admin -- you@example.com  # give an account the admin role (approve theatres at /admin)
npm run db:live -- migrate          # same scripts, but on the LIVE database (migrate, make-admin, cities, synopses, ...)
npm run db:live -- live-demo        # LIVE: labelled Demo Theatre in Hyderabad + next 7 days of shows (run again to extend; pause-demo removes it)
npm run logs:live         # record LIVE api+web logs into logs/live/*.log while it runs (`-- api` for API only)
npm run logs:failures     # write saved LIVE failures (last 14 days) to logs/live/failures-DATE.log (`-- test` for test DB)
npm run posters          # attach images from posters-inbox/ (dev only)
npm run deploy:api       # deploy the API to api.bookit.vinaycode.com
npm run deploy:web       # build with the live API URL, deploy to bookit.vinaycode.com
```

## Rules
- Logs: `npm run dev`/`dev:api`/`dev:web` also write `logs/<api|web>-DATE.log` and failures to
  `logs/<api|web>-errors-DATE.log`. Every API request prints one line with status, error code, reason and request id
  (`x-request-id` header). The `logs/` folder is gitignored.
- **Business logic and data access live in `apps/api`**, not in Next.js route handlers. The web app
  calls the API, and the future mobile app will reuse the same API.
- **Never sell a seat without a Durable Object hold**, and keep the DB unique constraint
  `booked_seats(show_id, seat_id)`.
- Money is integer **paise**. Times are UTC in the DB, displayed in `Asia/Kolkata`.
- Validate every request body with Zod schemas from `packages/shared`.
- Payment webhooks must be idempotent (`payment_events.event_id` unique).
- Keep the Worker bundle small and CPU light (free plan: 10 ms CPU per request). No heavy libraries in `apps/api`.
- Cache public GET endpoints (movies, shows list) with `Cache-Control` and Next.js ISR.
- Two Neon databases (both Singapore). Local work (`DATABASE_URL` in packages/db/.env and apps/api/.dev.vars)
  uses the TEST database `bookit-dev`. The LIVE one (real customers) is `LIVE_DATABASE_URL` in packages/db/.env
  and production reaches it through Hyperdrive. Touch live only via `npm run db:live -- <script>` (seed is refused).
  After deploying a schema change: `npm run db:migrate` (test) AND `npm run db:live -- migrate` (live), before the API deploy.
- Never commit secrets. Use `.dev.vars` (api), `.env.local` (web) and `.env` (db). All are gitignored.
- Auth: `c.get("userId")` is set by `readSession` (signature check only). Re-check the session in the DB
  (`loadSessionUser`) before payments or account changes. Login codes show on screen only in development.
- Mobile app: signs in with `Authorization: Bearer` (token only returned when `app: true`; browsers never see it). It pays on the
  website's `/pay/:orderId`, opened in the phone's browser; `/pay` API routes need no login and must never return personal data.
- Payments: `confirmBooking` (apps/api/src/routes/bookings.ts) is the only path to a confirmed booking.
  It must stay idempotent (browser verify + webhook can race) and refund if seats can't be given.
- Use original branding. Do not copy BookMyShow/District names, logos, or designs.
