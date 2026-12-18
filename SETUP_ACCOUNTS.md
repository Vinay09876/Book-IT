# Account Setup Guide — what to create, when, and where to paste keys

Create each account **only when its step comes up**. Claude will remind you.
**Never paste secret keys into chat, code, or GitHub.** Put them only in the files listed below;
those files are gitignored.

| # | Service | When | Cost |
|---|---|---|---|
| 1 | GitHub repo | **Now** | Free |
| 2 | Neon (Postgres database) | Start of Phase 1 | Free |
| 3 | TMDB (demo movie data) | Start of Phase 1 (seed data) | Free |
| 4 | Google OAuth (Sign in with Google) | Phase 1, auth step | Free |
| 5 | Resend (emails) | Phase 1, ticket email step | Free |
| 6 | Razorpay (payments, test mode) | Phase 1, checkout step | Free |
| 7 | Cloudflare deploy + subdomain | End of Phase 1 (first deploy) | Free |
| 8 | Razorpay KYC (live payments) | Phase 3, before launch | Free (2% per transaction) |
| 9 | Google Search Console | Phase 3, after launch | Free |

---

## 1. GitHub repository — NOW
1. Go to https://github.com/new
2. Repository name: e.g. `bookit`. Choose **Private** (recommended for a business).
3. **Do not** tick "Add README", ".gitignore" or "license" (we already have them).
4. Click **Create repository** and send Claude the URL (e.g. `https://github.com/<you>/bookit.git`).

Claude will then run `git remote add origin <url>` and push.

---

## 2. Neon (PostgreSQL) — start of Phase 1
1. Go to https://neon.tech and **Sign up** with GitHub or Google.
2. Create project:
   - Project name: `bookit`
   - Postgres version: latest
   - **Region: AWS Asia Pacific (Singapore)** (closest to India)
3. On the project dashboard click **Connect** → copy the **connection string**
   (starts with `postgresql://…`, ends with `?sslmode=require`).
4. **Paste it here:** create `packages/db/.env` (copy `packages/db/.env.example`):
   ```
   DATABASE_URL="postgresql://...your string..."
   ```
5. Tell Claude "Neon done". Claude runs the migrations and creates the Hyperdrive config.

---

## 3. TMDB (demo movie data) — start of Phase 1
1. Go to https://www.themoviedb.org/signup, create an account and verify your email.
2. Profile picture (top right) → **Settings** → **API** → **Create** → choose **Developer**.
3. Fill the form: type "Website", URL `https://bookit.vinaycode.com`, short description
   "Movie ticket booking app in development".
4. Copy the **API Read Access Token** (the long one, starts with `eyJ…`).
5. **Paste it here:** in `packages/db/.env`, add:
   ```
   TMDB_TOKEN="eyJ..."
   ```
> Note: TMDB is free for non-commercial use. Before going commercial we'll switch to an
> admin-entered catalogue or request a commercial agreement (PLAN.md §1).

---

## 4. Google OAuth (Sign in with Google) — Phase 1, auth step
1. Go to https://console.cloud.google.com, sign in, and click **Select a project → New project** → name `bookit`.
2. Left menu → **APIs & Services → OAuth consent screen** (also called "Google Auth Platform"):
   - User type **External**, app name, support email, developer email → Save.
   - Audience: add your own Gmail as a **test user** for now.
3. **Clients → Create client** → Application type **Web application**:
   - Authorized JavaScript origins: `http://localhost:3000`, `https://bookit.vinaycode.com`
   - Authorized redirect URIs: Claude will give you the exact URLs at that step.
4. Copy the **Client ID** and **Client secret**.
5. **Paste them here:** `apps/api/.dev.vars`:
   ```
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```

---

## 5. Resend (ticket emails) — Phase 1, email step
1. Go to https://resend.com and sign up.
2. **Domains → Add domain** → `vinaycode.com` (or `mail.vinaycode.com`). Region: closest available.
3. Resend shows DNS records (MX, TXT/SPF, DKIM). Open **Cloudflare dashboard → vinaycode.com → DNS →
   Records → Add record** and add each one exactly as shown (set Proxy to **DNS only** / grey cloud).
4. Back in Resend click **Verify** (can take a few minutes).
5. **API Keys → Create API key** (permission: Sending access) → copy it.
6. **Paste it here:** `apps/api/.dev.vars`:
   ```
   RESEND_API_KEY=re_...
   ```

---

## 6. Razorpay (test mode) — Phase 1, checkout step
1. Go to https://dashboard.razorpay.com/signup and sign up with email and phone.
2. You'll land in **Test Mode** (toggle at the top). No KYC is needed for test mode.
3. **Account & Settings → API Keys → Generate Test Key** → copy **Key ID** (`rzp_test_…`) and **Key Secret**.
4. **Webhooks** (Account & Settings → Webhooks) → Claude will give you the URL and secret at that step.
5. **Paste them here:** `apps/api/.dev.vars`:
   ```
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=...
   ```

---

## 7. Cloudflare deploy + subdomain — end of Phase 1
You already have Cloudflare with `vinaycode.com`.
1. In a terminal in this project run `npx wrangler login`. A browser opens; click **Allow**.
2. Claude runs the deploys. Subdomains (`bookit.vinaycode.com`, `api.bookit.vinaycode.com`) are
   attached automatically through `routes` in `wrangler.jsonc`. No manual DNS needed.
3. Production secrets are set with `npx wrangler secret put NAME` (Claude gives you the exact commands;
   you paste the value into the terminal prompt, not into any file).

---

## 8. Razorpay KYC (live payments) — Phase 3
Start gathering these early (approval can take days to weeks):
- PAN (personal, or business PAN if registered)
- Bank account (current account preferred for a business)
- Business proof: **Udyam registration** (free, online at udyamregistration.gov.in) and/or GST
- Website live with **Terms, Privacy, Refund/Cancellation, Contact** pages (we build these in Phase 3)

Then: Razorpay Dashboard → **Activate account** → fill the forms → after approval, generate **Live keys**.

---

## 9. Google Search Console — Phase 3
1. Go to https://search.google.com/search-console → **Add property** → **Domain** → `vinaycode.com`.
2. Google gives a TXT record. Add it in **Cloudflare → DNS → Add record (TXT)**. Cloudflare may
   offer to add it automatically; accept.
3. Verify → **Sitemaps** → submit `https://bookit.vinaycode.com/sitemap.xml`.

---

## Where every secret lives (summary)
| File | Used by | Contains |
|---|---|---|
| `packages/db/.env` | migrations, seed (your PC) | `DATABASE_URL`, `TMDB_TOKEN` |
| `apps/api/.dev.vars` | local API | Google, Resend, Razorpay keys |
| `apps/web/.env.local` | local website | `NEXT_PUBLIC_API_URL` (not secret) |
| Cloudflare (`wrangler secret put`) | production | same keys as `.dev.vars` |
