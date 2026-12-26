# Book It: full project guide (KT)

For the owner. Written 25 December 2026, in simple words. For the task list see [PLAN.md](../PLAN.md).

## 1. What it is

A website where people book movie tickets, and where theatres manage their screens, shows and ticket window.

- Website: https://bookit.vinaycode.com
- API (the backend): https://api.bookit.vinaycode.com

**How you earn:** the customer pays the ticket price plus a small convenience fee. The theatre gets the full ticket
price. You keep the fee, and pay Razorpay's charge (about 2%) from it.

## 2. The big picture

```
Customer's phone or laptop
        |
        v
FRONTEND  apps/web   the pages people see
        |
        v
BACKEND   apps/api   the rules: login, seats, payments, refunds
        |
        +--> Seat keeper (Durable Object)   one per show, decides who gets a seat
        +--> DATABASE (Neon PostgreSQL)     permanent records
        +--> Razorpay (payments), Resend (emails), R2 (poster images)
```

The frontend never talks to the database. It always asks the backend. A mobile app could later use the same backend.

## 3. What we used, and why

Everything is written in **TypeScript** (JavaScript that catches mistakes before running).

### Frontend (`apps/web`)
| Package | What it does |
|---|---|
| Next.js 16 | The website framework: pages, links, Google-friendly HTML |
| React 19 | Builds the interactive parts, such as the seat map |
| Tailwind CSS 4 | Colours, spacing and layout |
| `@opennextjs/cloudflare` | Lets Next.js run on Cloudflare |
| `uqr` | Draws the QR code on the ticket |
| `jsqr` | Reads QR codes with the phone camera at the gate |

### Mobile app (`apps/mobile`)
React Native with Expo: one TypeScript codebase for Android and iPhone. It uses the same backend as the website.
It does everything a customer can do on the website: movies, login (Google or email code), live seats, payment, my bookings, and QR tickets
that open without internet. Payment opens a small page of our website (`/pay/...`) in the phone's browser, with the same Razorpay window.

### Backend (`apps/api`)
| Package | What it does |
|---|---|
| Hono | Small, fast framework that receives requests and sends replies |
| Drizzle ORM | Talks to the database using TypeScript |
| Zod | Checks that incoming data is valid |
| `uqr` | Makes the QR image for ticket emails |
| `wrangler` | Cloudflare's tool to run and deploy the code |
| PGlite, `tsx` | Used only for automated tests |

Razorpay is called directly over HTTPS, without its library, to keep the backend small.

### Database (`packages/db`)
PostgreSQL, hosted by Neon in Singapore. `postgres` connects to it, and `drizzle-kit` creates table changes (migrations).

There are **two databases**:
- **Test** (`bookit-dev`): used on your computer. Safe to play with.
- **Live**: real customers. Changed only with `npm run db:live -- ...`.

### Outside services
| Service | Used for |
|---|---|
| Cloudflare | Hosts the website, backend, seat keeper and images (R2) |
| Neon | Database |
| Razorpay | Payments and refunds (test mode until KYC is approved) |
| Resend | Login codes, tickets and other emails |
| Google | "Continue with Google" sign-in |
| Wikidata, Wikipedia | Free movie details and descriptions |
| UptimeRobot | Emails you if the site goes down |
| GitHub | Stores the code |

## 4. Folder structure

It is one repository with five parts ("monorepo", using npm workspaces).

```
bookit/
  apps/
    web/                    FRONTEND
      src/app/              every page (folder name = web address)
        [city]/             city home, coming soon, movie page
        shows/[showId]/     seat selection
        bookings/           my bookings and ticket
        login/              sign in
        partner/            theatre owner and staff pages
        admin/              your admin pages
        (info)/             about, contact, terms, privacy, refunds...
      src/components/       reusable pieces: header, footer, poster, search
      src/lib/              helpers; business.ts holds your name, address and phone
      scripts/deploy.mjs    deploy script, with the Google indexing switch
    api/                    BACKEND
      src/index.ts          starting point
      src/routes/           auth, catalog, bookings, partner, admin, posters
      src/show-seats.ts     the seat keeper
      src/razorpay.ts       payments
      src/email.ts          emails
      src/cleanup.ts, alerts.ts, daily-report.ts   automatic jobs
      test/                 automated tests
    mobile/                 MOBILE APP for customers (not published)
      src/app/              the app's screens
  packages/
    db/                     DATABASE
      src/schema.ts         all tables
      migrations/           history of table changes
    shared/                 rules and types used by both frontend and backend
  docs/                     this guide and the theatre pitch kit
  logs/                     log files on your computer
  PLAN.md                   what is done and what is left
  CLAUDE.md                 rules for AI assistants
  SETUP_ACCOUNTS.md         how each account was set up
```

**Where do I change...?**
| To change | Open |
|---|---|
| Your address, phone, support email | `apps/web/src/lib/business.ts` |
| Seat hold time, max seats per booking | `packages/shared/src/constants.ts` |
| Email text | `apps/api/src/email.ts` |
| Terms or refund policy | `apps/web/src/app/(info)/` |
| A database table | `packages/db/src/schema.ts`, then create a migration |

## 5. Pages

**Customer**
| Address | Page |
|---|---|
| `/` | Choose city |
| `/mumbai` | Movies with shows in that city |
| `/mumbai/coming-soon` | Movies not released yet |
| `/mumbai/movies/<name>` | Movie details and showtimes |
| `/shows/<id>` | Seat map and payment |
| `/bookings`, `/bookings/<id>` | My bookings, and the ticket with QR |
| `/login` | Email code or Google |

**Theatre (Partner Panel)**
| Address | Page |
|---|---|
| `/partner/apply` | Register a theatre |
| `/partner` | Panel home |
| `/partner/theatre`, `/partner/screen` | Theatre details, and the seat-layout builder |
| `/partner/shows`, `/partner/shows/new` | See, cancel and create shows, and set prices |
| `/partner/counter` | Sell at the ticket window |
| `/partner/scan` | Scan tickets at the gate |
| `/partner/sales`, `/partner/payouts` | Sales, bank account and weekly payments |
| `/partner/staff` | Add staff |

**Admin (you)**
| Address | Page |
|---|---|
| `/admin` | Approve, reject or pause theatres, and set their fee |
| `/admin/movies` | Add and edit movies, upload posters |
| `/admin/payouts` | Record the weekly bank transfers you made |

## 6. Who can do what

| Role | Can do |
|---|---|
| Customer | Browse, book, see tickets |
| Theatre staff | See shows, sell at the counter, scan tickets |
| Theatre owner | All of that, plus screens, shows, prices, staff, sales, bank details |
| Admin (you) | Approve and pause theatres, manage movies, record payouts |

To make someone admin on the live site, they sign in once, then you run `npm run db:live -- make-admin their@email.com`.

## 7. How a booking works

1. The customer picks seats. The **seat keeper** holds them for **8 minutes**.
2. The backend saves a "pending" booking and creates a Razorpay order.
3. The customer pays in the Razorpay window.
4. The backend checks that the payment is genuine, marks the seats sold and creates a ticket code.
5. The customer sees the QR ticket and gets it by email. The theatre scans it at the gate.

**What protects you**
- **Same seat sold twice:** the seat keeper handles one request at a time, and the database refuses a duplicate seat.
- **Customer closes the browser after paying:** Razorpay also tells our backend directly (the "webhook").
- **Paid, but the seats are gone:** refunded automatically.
- **Theatre cancels a show:** every online customer is refunded in full and emailed.
- **Rounding mistakes:** money is stored in paise as whole numbers (Rs 150 = 15000).

## 8. Database tables (15)

| Table | Stores |
|---|---|
| `users`, `sessions`, `email_otps` | Accounts, logins, login codes |
| `cities`, `theatres`, `theatre_members`, `screens` | Places, who runs them, seat layouts |
| `movies`, `shows` | Movies, and each show with its prices |
| `bookings`, `booked_seats` | Bookings, and one row for every sold seat |
| `payment_events` | Messages from Razorpay |
| `payouts` | Weekly payments to theatres |
| `app_errors`, `request_logs` | Problems and failed requests |

## 9. What runs by itself

| When | What |
|---|---|
| Every hour | Clears unpaid bookings and old login codes, finishes pending refunds |
| Every hour | Health check. Emails you if the site, Razorpay or a refund has a problem |
| 8 AM daily | Emails each theatre owner their sales and today's shows |

## 10. Commands (run in the `bookit` folder)

| Command | Use |
|---|---|
| `npm run dev` | Run everything on your computer: http://localhost:3100 |
| `npm run dev:app` | Run the mobile app in the browser: http://localhost:8081 |
| `npm test` | Run the automated tests |
| `npm run typecheck` | Check the code for mistakes |
| `npm run deploy:api` / `npm run deploy:web` | Put the backend / website live |
| `npm run logs:failures` | Save the live site's failed requests to a file |
| `npm run db:generate`, `npm run db:migrate` | Create a table change, apply it to the test database |
| `npm run db:live -- live-demo` | Live site: Demo Theatre in Hyderabad with shows for the next 7 days. Run it again each week |
| `npm run db:live -- pause-demo` | Take the Demo Theatre off the live site |
| `npm run db:live -- migrate` | Apply it to the live database (before deploying the API) |

Passwords and keys are never in the code. They are in `.env`, `.dev.vars` and Cloudflare. Never share those files.

## 11. Your work once theatres join

- **When a theatre registers:** check it is genuine, then approve it in Admin and set the fee.
- **Every week:** add new movies and posters. Use only official posters.
- **Every Monday:** transfer last week's ticket money to each theatre, then enter the bank reference in Admin > Payouts.
- **When an alert email comes:** read it; it says what to do.

## 12. Cost

The site runs on free plans, so waiting costs nothing beyond renewing your domain. Razorpay has no setup fee and takes
its share only from real payments.

The first likely cost is **Cloudflare Workers Paid, $5 a month**. The free plan allows 10 ms of processing per request,
and our pages use about 15-55 ms. It works today with few visitors, but heavy traffic could cause errors.

Other free limits: about 100,000 requests a day, 100 emails a day, and 0.5 GB of database.

## 13. What is left before real launch

1. Razorpay approves the KYC and confirms an individual can sell tickets.
2. Take the Demo Theatre off the live site (`npm run db:live -- pause-demo`), so it can never take real money.
   Then put the live Razorpay keys in Cloudflare, and add the webhook in Razorpay Live Mode.
3. Sign up the first theatre, and set up its screens and shows.
4. Make one small real payment and refund it.
5. Have a CA or lawyer review the Terms and Refund policy, and your tax duties.
6. Turn on Google indexing (`ALLOW_INDEXING` in `apps/web/scripts/deploy.mjs`), deploy, and set up Search Console.
7. Decide on the $5 Cloudflare plan when traffic grows.

## 14. Words to know

| Word | Meaning |
|---|---|
| Frontend / backend | What people see / the part that applies the rules |
| API | The way the frontend asks the backend for things |
| Deploy | Put new code on the live site |
| Migration | A recorded change to the database tables |
| Webhook | A message another service sends us automatically |
| Durable Object | Cloudflare's small always-consistent program; ours guards one show's seats |
| Cache | A saved copy, so pages load faster (changes can take about 15 minutes to show) |
