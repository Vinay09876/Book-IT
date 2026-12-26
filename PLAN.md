# Project Plan — Movie Ticket Booking Platform

> Brand: **Book It** (navy blue / black theme). Live at `bookit.vinaycode.com` for now.
> Goal: a real business. Start with movie bookings for small / single-screen theatres in
> tier-2/3 cities; add events later.

---

## 1. Business model

- There is **no public API** for Indian showtimes or seat availability. Theatres manage their own
  screens, shows and prices in our **Partner Panel**, so our system is the source of truth for seats.
- The **box-office counter** uses the same system (counter mode), so online and offline sales
  share one seat inventory and a seat can never be sold twice.
- Revenue: a convenience fee per ticket (covers the payment gateway's ~2%, plus margin).
- Movie metadata: **Wikidata** (CC0, free for commercial use) for auto-fill, plus admin entry. Posters are uploaded by us or theatres (from distributors).
- Theatre discovery (to approach for sales): OpenStreetMap Overpass API (`amenity=cinema`).

## 2. Roles

| Role | Can do |
|---|---|
| Customer | Browse, book, pay, view and cancel tickets |
| Partner (owner) | Manage their theatre(s): screens, seat layouts, shows, prices, staff, reports |
| Partner (staff) | Counter sales, scan QR tickets at the gate |
| Super admin | Approve theatres, manage movies and cities, platform settings |

## 3. Architecture

```
Browser / future mobile app
        │
        ▼
Cloudflare edge (CDN cache, DDoS protection, rate limiting)
        │
 ┌──────┴────────────────────┐
 │ apps/web  (Next.js)        │  SSR/ISR pages for SEO, customer site, partner panel, admin
 │  → Cloudflare Workers      │  (via OpenNext)
 └──────┬────────────────────┘
        │ fetch / WebSocket
 ┌──────▼────────────────────┐
 │ apps/api  (Hono)           │  REST API, auth, payments webhook
 │  → Cloudflare Workers      │
 │  ├─ ShowSeats Durable Obj. │  one per show: seat holds, live seat updates
 │  └─ Hyperdrive ───────────►│  Neon PostgreSQL (Drizzle ORM)
 └───────────────────────────┘
 R2 (posters/images) · Resend (email) · Razorpay (payments)
```

### Why this scales to thousands of concurrent users
1. **Browsing (~90% of traffic)** is cached at the edge, so the DB is barely touched.
2. **Seat selection** goes to a per-show Durable Object. Different shows run fully in
   parallel. Within one show, requests are processed one at a time, so no double booking is possible.
3. **DB writes happen only on confirmed payment**, which is low volume. A DB unique constraint on
   `(show_id, seat_id)` is a second guard.
4. **Hyperdrive** pools Postgres connections.
5. Payment webhooks are **idempotent** (event id stored, duplicates ignored).

### Free-tier limits and the first costs
| Service | Free | First upgrade |
|---|---|---|
| Cloudflare Workers | ~100k requests/day, 10 ms CPU/request | $5/mo Workers Paid |
| Neon Postgres | 0.5 GB, auto-suspend when idle | ~$19/mo |
| R2 | 10 GB, no egress fees | pay per GB |
| Resend | ~3k emails/mo | $20/mo |
| Razorpay | No setup fee | ~2% per transaction (passed on as convenience fee) |

## 4. Booking flow

1. Customer opens a show and receives the seat map (layout from DB + live status from the Durable Object).
2. Selects seats, then `POST /shows/:id/hold`. The DO holds the seats for **8 minutes** and returns a `holdId`.
3. API creates a `bookings` row (status `pending`) and a Razorpay order, and the client opens checkout.
4. The Razorpay webhook `payment.captured` (or a client-side verify) triggers:
   DB transaction: insert `booked_seats` (unique guard), booking → `confirmed`, generate ticket code.
   DO `confirm(holdId)` marks the seats sold.
5. Ticket email with QR. The theatre scans the QR at the gate and sets `checked_in_at`.
6. If the hold expires, the DO alarm releases the seats and the booking goes to `expired`.

## 5. Phases & tasks

### Phase 0 — Foundation ✅
- [x] Monorepo (npm workspaces): `apps/web`, `apps/api`, `packages/db`, `packages/shared`
- [x] Docs: PLAN.md, CLAUDE.md, SETUP_ACCOUNTS.md
- [x] DB schema (Drizzle)
- [x] API skeleton (Hono) + ShowSeats Durable Object (hold / release / confirm / expiry)
- [x] Next.js app + OpenNext Cloudflare config
- [x] Push to GitHub
- [x] First migration generated (`packages/db/migrations/0000_init.sql`), validated in Postgres
- [x] Neon DB created (Singapore), migration applied
- [x] Seed script `npm run db:seed` (cities, theatres, screens, Wikidata or sample movies, 5 days of shows)
- [x] Seed run against Neon with real recent Indian releases from Wikidata
- [x] TMDB rejected: commercial use costs $149/month

### Phase 1 — Customer MVP
- [x] **First deploy (21 Dec 2026):** bookit.vinaycode.com + api.bookit.vinaycode.com on Workers free plan
  (KV page cache, Hyperdrive, custom domains; site marked noindex until launch)
- [x] City selector (city in the URL, remembered in localStorage)
- [x] All major Indian cities (~116) with coordinates; "Detect my location" picks the nearest city; cities without theatres show "coming soon" + nearest cities with shows
- [x] Language chips: city language first, no scroll bar over chips; "You already have tickets" popup on a movie page
- [x] "About the movie" on the movie page (Read more); descriptions auto-filled from Wikipedia with credit (`db:synopses`). Admins can now write/edit descriptions in /admin/movies
- [x] Movie search (header; on phones beside the tabs): title, language or genre; now showing + coming soon in the city; "/" shortcut on desktop
- [x] About, Contact, Terms, Privacy, Refund & Cancellation pages + footer links (no cancellation policy). business.ts filled (24 Dec 2026, Thane jurisdiction, support@vinaycode.com via Cloudflare Email Routing → owner Gmail; all emails reply-to support@). Shipping & Delivery page added. TODO: have a CA or lawyer review the Terms and Refund policy
- [x] Razorpay webhook (Test Mode): payment.captured + order.paid to /payments/razorpay/webhook; secret in Cloudflare. TODO at go-live: add the same webhook again in Razorpay **Live Mode**, with the same URL and a new secret
- [x] Error 1101 (2026-12-21/22): re-building pre-built pages hangs on Workers (Next Cache Components + OpenNext). Pages now render per visit (`await connection()`); only data is cached (15 min). Remove `no_handle_cross_request_promise_resolution` from apps/web/wrangler.jsonc once opennextjs-cloudflare#1550 is fixed.
- [ ] BEFORE LAUNCH: each page render uses ~15-55 ms CPU, but the Workers free plan limit is 10 ms. It works today, but under real traffic we either move to Workers Paid ($5/month: 30 s CPU, plus 1M KV writes) or make the website static (pages served as files, data loaded from the API). Decide before launch.
- [x] Web page cache moved from Workers KV (1,000 writes/day) to R2 bucket `bookit-web-cache` (APAC; 1M writes + 10M reads/month free; objects expire after 30 days) with the regional Cache API in front. R2 enabled 2026-12-23 (personal account, card on file, $0 plan). Old KV namespace 34733f2d84c445fc8166899dd29bd2a9 unused; delete once R2 is proven live.
- [x] Coming soon lists only movies not released yet (India date, automatic); a released movie appears only in cities where a theatre has shows for it (25 Dec 2026)
- [x] Home: spotlight + Now Showing with language filter; separate Coming Soon page
- [x] Speed: API response cache (Cache API), parallel queries, static city pages, skeleton screens
- [x] Movie detail page + showtimes grouped by theatre & date
- [x] Seat map UI + holds (refreshes every 5 s)
- [x] Hand-entered films Wikidata lacks (`packages/db/src/catalog-extra.ts`, Telugu releases)
- [x] Dev posters: `posters-inbox/` + `npm run posters` (gitignored; real posters via R2 in Phase 2)
- [x] Brand mark + favicon, Apple icon, PWA manifest icons (`apps/web/brand/`)
- [x] Live seat updates via WebSocket from the Durable Object (hibernation; polling only as fallback)
- [ ] Faster holds: the hold request reads the show from the DB each time (~0.6 s locally; cache layout in the DO)
- [x] Auth: email code login, signed session cookie (no DB call per request), Bearer token for the app later
- [x] Google sign-in (published: In production, no logo so no Google review needed)
- [x] Per-IP rate limit on login codes: 5 per email + 20 per IP per hour
- [x] Checkout with Razorpay (order → Checkout popup → signature verify; webhook backup; auto-refund if seats lost)
- [x] Test-mode payment in the browser on the live site (25 Dec 2026)
- [x] Expire stale pending bookings: hourly cron (apps/api/src/cleanup.ts), plus deleting old login codes and sessions
- [x] Separate production database: done 2026-12-23 (see Phase 3)
- [x] Sample showtimes: test database only now (`npm run db:extend-shows`)
- [x] Ticket page with QR code (BOOKIT:<code>) + booking code
- [x] Ticket email via Resend (needs Resend account + DNS records) (QR inline, sent exactly once; refund notice too)
- [x] My bookings (upcoming / past & refunded)
- [ ] Cancellation rules (decide policy with theatres first)

### Phase 2 — Partner panel
- [x] Partner sign-up → admin approval (/partner/apply, /admin; owner emailed on approve/reject/pause; fee set on approval)
- [x] Theatre profile, screens, **seat-layout builder** (/partner/theatre, /partner/screen; seats lock while shows are scheduled)
- [x] Admin movies (/admin/movies): Wikidata search + auto-fill, Wikipedia description with credit, add/edit, status (now showing / coming soon / hidden / archived); running time locked while shows are scheduled.
- [x] Poster upload (admin movie edit page): browser shrinks to 600x900 WebP, API stores it in R2 bucket `bookit-posters` and serves `/posters/movies/<slug>-<id>.webp` cached for a year (edge cache); replacing or removing deletes the old file. Only official posters (distributor/producer press kits)
- [x] Shows scheduler (bulk create: movie × screen × times × dates), pricing per seat type (/partner/shows; clash check with 15-min gap; cancelling a booked show refunds every customer in full + emails them: panel sends refunds in batches of 10, hourly cron finishes the rest; edit prices for one show or all later shows of that movie on that screen)
- [x] Counter mode (/partner/counter, owner + staff): same seat object as online, sells until 30 min after start, no convenience fee, cash/UPI/card recorded, optional name/phone, "checked in now", ticket code + QR on screen. Counter sales are left out of payouts (theatre already has the money); Sales page splits online/counter; cancelling a show tells the owner to refund counter customers themselves
- [x] Demand pricing (optional per show): up to 3 steps "at X% sold add ₹Y" + a max price. Price fixed at seat-hold time (seat object records seats sold when the hold was made); the booking that crosses a step pays the old price; bookings store prices_paid. Customers see "prices go up by ₹X after N more seats". Note: showtimes "from ₹" still shows the base price
- [x] QR scanner check-in (works in a phone browser) (/partner/scan; camera via BarcodeDetector or jsQR, or typed code; one admit per ticket)
- [x] Reports: sales by show/day (/partner/sales). Staff accounts (/partner/staff: owner adds by email; staff see shows + scan only). Daily 8 AM report email to owners (cron 30 2 * * *; Resend free = 100 emails/day). Payouts: theatre gets 100% of ticket price, Book It keeps the convenience fee and pays gateway charges; weekly (Mon–Sun shows, paid Monday); owner adds bank account at /partner/payouts, admin transfers and records the UTR at /admin/payouts. Razorpay Route needs ₹40 lakh GST-3B turnover (RBI 2025 rules), so manual weekly transfers stay for now

### Phase 3 — Go live
- [x] Theatre sign-up kit: /for-theatres landing page (footer "For theatres", About, Partner Panel link, sitemap) + docs/pitch/ (A4 flyer PDF/PNG with QR, flyer.html source, HOW_TO_PITCH.md visit guide)
- [ ] Razorpay KYC → live keys. KYC submitted 24 Dec 2026 as Individual (CKYC + bank verified); billing/statement name must be the PAN name (STATEMENT_NAME in packages/shared/src/constants.ts, shown at checkout and in ticket emails). Support ticket #22528761 asks whether ticketing as an individual is allowed. On activation: first `npm run db:live -- pause-demo` (the Demo Theatre must never take real money), then live keys as Cloudflare secrets + Live Mode webhook
- [x] Legal pages: Terms, Privacy, Refund & Cancellation, Contact, Shipping (CA/lawyer review still to do, see Phase 1)
- [x] Webhook retry fix (25 Dec 2026): an event whose processing crashed is finished on Razorpay's retry instead of being skipped as a duplicate; an already-made refund is recorded as refunded. Tests: `npm test` (in-memory Postgres + fake Razorpay).
- [x] Sample theatres paused on the live site (25 Dec 2026, `npm run db:live -- pause-demo`; nothing deleted, test tickets kept). Shows of a paused theatre can't be booked from a direct link either. The site's only shows are the Demo Theatre's until the first real theatre joins
- [x] Demo Theatre (not a real cinema) in Hyderabad on the live site, for people trying it out (26 Dec 2026). Shows last 7 days: `npm run db:live -- live-demo` adds the next days
- [x] SEO: metadata, canonical URLs, Open Graph, sitemap.xml, robots.txt, Movie JSON-LD. Hidden from Google until launch: flip ALLOW_INDEXING in apps/web/scripts/deploy.mjs
- [ ] Google Search Console verification + sitemap submission
- [x] Final KT for the owner: [docs/KT.md](docs/KT.md) (25 Dec 2026). Keep it up to date when the structure changes
- [x] Separate databases (2026-12-23): local = test project `bookit-dev` (seeded sample data); live = `LIVE_DATABASE_URL`, only via `npm run db:live -- <script>`
- [x] External uptime: UptimeRobot (free, 5 min) watches the website and api /health (keyword "production"), emails the owner
- [x] Request logs: every API request → one JSON line in Cloudflare logs (x-request-id header = Cloudflare Ray id); failures (4xx except 401 and GET 404, all 5xx with stack) saved 14 days in `request_logs` → `npm run logs:failures` writes them to a file. Website render errors → "web_error" lines in bookit-web logs. API uploads source maps
- [x] File logs: `npm run dev` writes logs/api|web-DATE.log + *-errors-DATE.log; `npm run logs:live` records production logs to logs/live/; `npm run logs:failures` exports saved live failures to a file
- [x] Monitoring: API crashes recorded in `app_errors`; hourly health cron ("47 * * * *") checks the website, Razorpay keys, paid-but-refund-failed bookings (auto-closes once refunded by hand) and stuck show-cancel refunds; one email to admins, same problem at most once a day. Cloudflare Workers logs for details. Optional: external uptime monitor (e.g. UptimeRobot free)
- [ ] Onboard the first 1–3 theatres

### Phase 4 — Growth
- [ ] Customer mobile app (`apps/mobile`, Expo / React Native, Android first; not published until there is budget: Play Store is $25 once)
  - [x] Step 1 (25 Dec 2026): choose city (or detect it), movies, coming soon, search, movie details, showtimes. Checked in a browser at phone size; not yet on a real phone
  - [x] Step 2 (26 Dec 2026): email login (token in the phone's secure storage), live seat map, seat hold
  - [x] Step 3 (26 Dec 2026): payment. The app opens the website's `/pay/:orderId` in the phone's browser (same Razorpay Checkout); the server confirms, the app shows the ticket by itself
  - [x] Step 4 (26 Dec 2026): my bookings, QR ticket that opens offline, account screen
  - [ ] Try it on a real phone (needs the API and website with these changes deployed)
  - [x] Google sign-in in the app (26 Dec 2026): Google's page in the phone's browser, back to the app with a 2-minute code only this app can use (PKCE)
- [ ] PWA (installable) → Play Store via TWA ($25 one-time)
- [ ] Offers / coupons, reviews & ratings
- [ ] Settlements to theatres (Razorpay Route)
- [ ] Events (concerts, standup, etc.)
- [ ] SMS / WhatsApp notifications

## 6. Conventions
- Money is stored as **integer paise** (₹150.00 = `15000`). Never use floats.
- Times are stored as UTC `timestamptz` and displayed in `Asia/Kolkata`.
- IDs are UUIDs; public URLs use slugs.
- Seat ids are `"<row><number>"`, e.g. `A1`, `K12`, unique within a screen layout.
