# Logs

Log files are written here automatically. They are **not** uploaded to GitHub (only this README is),
so each person sees the logs of their own computer.

## While developing (local)
Run `npm run dev` (or `npm run dev:api` / `npm run dev:web`) and these files fill up, one per day:

| File | What is in it |
|---|---|
| `api-YYYY-MM-DD.log` | every API request: status, method, path, error code, reason, user, request id, time taken |
| `api-errors-YYYY-MM-DD.log` | only the failures (4xx / 5xx, crashes with their stack) |
| `web-YYYY-MM-DD.log` | the website (Next.js) output |
| `web-errors-YYYY-MM-DD.log` | only the website's errors |

Example line: `16:58:02  400 POST /auth/email/start  invalid_email  id=5757544a-369f-49  6 ms`

## Live site (logs/live/)
| Command | What it writes |
|---|---|
| `npm run logs:live` | records the live API + website as it happens into `live/api-DATE.log`, `live/web-DATE.log` (+ `-errors-` files). Ctrl+C to stop. `-- api` or `-- web` for just one. Needs `npx wrangler login`. |
| `npm run logs:failures` | every failed live request of the last 14 days → `live/failures-DATE.log`. `-- test` reads the test database instead. Needs `packages/db/.env`. |

## Finding one problem
Every API response has an `x-request-id` header. Search that id (or the error code) in these files.
