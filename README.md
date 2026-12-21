# LMS Course Bot

Online course Telegram bot with drip-content lessons, auto-graded quizzes, progress tracking, and pure-TypeScript PDF certificates on Cloudflare Workers + D1.

## Features

- Course catalog, enrollment, and day-based drip lesson unlocking (`day_offset`)
- Lesson view with formatted text and validated video/material links
- Multiple-choice quizzes with auto-grading, best-score tracking, and completion gates
- Visual progress bar and student progress overview
- Pure-TypeScript PDF 1.4 certificate generator with unique verification code (`SFA-XXXX-XXXX`)
- Hourly cron drip/stall reminders with atomic claims and admin course/lesson/broadcast panel

## Tech Stack

- **Runtime:** Cloudflare Workers (`compatibilityDate: 2026-12-06`)
- **Language:** Strict TypeScript (`<= 200` lines per source module)
- **Bot Framework:** [grammY](https://grammy.dev/)
- **Database:** Cloudflare D1 (parameterized SQL)
- **Tests:** Node.js native test runner (`node --test`)
- **CI:** GitHub Actions (`.github/workflows/ci.yml`)
- **Scheduled Trigger:** `0 * * * *`

## Architecture

```text
src/
├── config
│   └── env.ts
├── features
│   └── lms
│       ├── admin-handlers.ts
│       ├── admin-repo.ts
│       ├── handlers.ts
│       ├── reminders.ts
│       ├── repository.ts
│       ├── service.ts
│       ├── student-handlers.ts
│       ├── types.ts
│       └── views.ts
├── shared
│   ├── domain.ts
│   ├── pdf.ts
│   └── utils.ts
└── index.ts
```

## Environment Variables & Secrets

Copy `.dev.vars.example` to `.dev.vars` for local development. **Never commit `.dev.vars` or real tokens.**

| Name | Type | Description |
|---|---|---|
| `BOT_TOKEN` | Secret | Required secret configured via Cloudflare Dashboard / `cf deploy --secrets-file` |
| `WEBHOOK_SECRET` | Secret | Required secret configured via Cloudflare Dashboard / `cf deploy --secrets-file` |
| `BOT_ID` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `PUBLIC_URL` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `ACADEMY_NAME` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `ADMIN_IDS` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `TIME_ZONE` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |

## Quick Start

**Prerequisites:** Node.js >= 22.18 and a Cloudflare account.

```bash
npm install
cp .dev.vars.example .dev.vars
# Fill in your secrets in .dev.vars
npm run typecheck
npm test
npm run dev
```

## Database Migrations

Migrations are stored in `migrations/`:

- `migrations/6000_lms_course.sql`

Replace `YOUR_D1_DATABASE_ID` in `cloudflare.config.ts` and `package.json` (or configure the `DB` binding in the Cloudflare Dashboard), then run:

```bash
npm run db:migrate:local
npm run db:migrate:remote
```

## Deployment & Webhook

Deploy via Cloudflare Workers (Dashboard GitHub integration or CLI):

```bash
npx cf deploy --secrets-file .dev.vars
```

Register your Telegram webhook using **your own** deployed Worker URL:

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<YOUR_WORKER_DOMAIN>/webhook","secret_token":"<WEBHOOK_SECRET>"}'
```

Health check endpoint:

```text
GET https://<YOUR_WORKER_DOMAIN>/health
```

Returns `200 OK` with `{"ok": true, "botId": "...", "db": "ok", "timestamp": "..."}` (or `503` if D1 is unreachable).

## Testing

Unit tests (`tests/lms.test.ts`):

```bash
npm test
```

## License

[MIT](./LICENSE)
