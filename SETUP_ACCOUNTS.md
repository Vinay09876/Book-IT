# Account Setup Guide — what to create, when, and where to paste keys

Create each account **only when its step comes up**. Claude will remind you.
**Never paste secret keys into chat, code, or GitHub.** Put them only in the files listed below;
those files are gitignored.

| # | Service | When | Cost |
|---|---|---|---|
| 1 | GitHub repo | **Now** | Free |
| 2 | Neon (Postgres database) | Start of Phase 1 | Free |
| 3 | ~~TMDB~~ not needed (movie data comes from Wikidata) | — | — |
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

## 3. Movie data: no account needed
TMDB was dropped: commercial use costs $149/month. Movie details come from **Wikidata**
(free, public-domain data, commercial use allowed) and admin entry. Posters are uploaded by us or the theatres.

---

## 4. Google OAuth (Sign in with Google) — Phase 1, auth step (free, ~10 minutes)
Email-code login already works without this. This adds the "Continue with Google" button.
Google's screens get renamed often; look for the same words if the layout differs.

1. Go to https://console.cloud.google.com and sign in with your Gmail.
   If asked, accept the terms. **No billing account or card is needed** for sign-in.
2. Top bar → project picker → **New project** → name `bookit` → **Create**. Make sure `bookit` is selected.
3. Left menu (☰) → **APIs & Services → OAuth consent screen** (it may open as **Google Auth Platform**) → **Get started**:
   - App name: `Book It` · User support email: your Gmail → Next
   - Audience: **External** → Next
   - Contact email: your Gmail → Next → tick the agreement → **Create**
4. **Audience** (left menu) → **Test users → Add users** → add your own Gmail (and anyone testing with you) → Save.
   While the app is in "Testing", only these people (max 100) can use Google sign-in. That's fine until launch.
5. **Clients** (left menu) → **Create client**:
   - Application type: **Web application** · Name: `Book It web`
   - **Authorised redirect URIs → Add URI**, add both, exactly:
     ```
     http://localhost:8787/auth/google/callback
     https://api.bookit.vinaycode.com/auth/google/callback
     ```
   - (Authorised JavaScript origins: leave empty, not needed.)
   - **Create**. A box shows the **Client ID** and **Client secret**. Copy both (or download the JSON).
6. **Paste them** into `apps/api/.dev.vars` (never into chat or GitHub):
   ```
   GOOGLE_CLIENT_ID=1234567890-abc...apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   ```
7. Restart `npm run dev` (or `npm run preview`) and click **Continue with Google** on http://localhost:3100/login.

**Before public launch** (Phase 3): we "Publish app" in the same screen. Google then asks for a home page,
privacy policy and terms URL on bookit.vinaycode.com (Claude writes those pages). We only ask for name,
email and photo, so no paid security review is needed.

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

## 6. Razorpay (payments, test mode) — Phase 1, checkout step (free)
1. Go to https://dashboard.razorpay.com/signup and sign up with email + phone (OTP on each).
2. If it asks for business details / KYC ("Activate account"), **skip it for now**: only live payments need it.
   Make sure the **Test Mode** switch at the top is on.
3. **Account & Settings → API Keys → Generate Key** → copy the **Key Id** (`rzp_test_…`) and **Key Secret**
   (the secret is shown once: download it).
4. **Paste them** into `apps/api/.dev.vars` (the file WITHOUT `.example`; it never goes to GitHub):
   ```
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   ```
5. Restart `npm run dev` / `npm run preview`. Pay with Razorpay's test methods, e.g. UPI ID `success@razorpay`
   or a test card from https://razorpay.com/docs/payments/payments/test-card-details/ (any future expiry, any CVV).

**Webhook (at the first deploy, not now):** Razorpay can't reach your computer, so locally the payment is confirmed
from the browser. In production we add a webhook as a backup (it confirms even if the customer closes the tab):
Account & Settings → Webhooks → Add → URL `https://api.bookit.vinaycode.com/payments/razorpay/webhook`,
events `payment.captured` and `order.paid`, a random secret → `wrangler secret put RAZORPAY_WEBHOOK_SECRET`.

---

## 7. Cloudflare deploy + subdomain — DONE (21 Dec 2026)
Live: **https://bookit.vinaycode.com** (website) and **https://api.bookit.vinaycode.com** (API).
- Logged in once with `npx wrangler login` (Allow in the browser).
- Created (all free tier): KV namespace `bookit-web-cache` (page cache), Hyperdrive `bookit-db`
  (pooled Neon connection, **query caching disabled**), custom domains for both Workers. `*.workers.dev` URLs are off.
- API secrets live in Cloudflare (encrypted): AUTH_SECRET (production-only), GOOGLE_CLIENT_ID/SECRET,
  RAZORPAY_KEY_ID/SECRET (test keys for now). Change one with `npx wrangler secret put NAME` in `apps/api`.

**Deploy again after changes** (from the repo root; API first if both changed):
```
npm run deploy:api
npm run deploy:web
```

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
| `packages/db/.env` | migrations, seed (your PC) | `DATABASE_URL` |
| `apps/api/.dev.vars` | local API | Google, Resend, Razorpay keys |
| `apps/web/.env.local` | local website | `NEXT_PUBLIC_API_URL` (not secret) |
| Cloudflare (`wrangler secret put`) | production | same keys as `.dev.vars` |
