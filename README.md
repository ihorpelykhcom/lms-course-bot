# SkillFlow Academy — LMS Course Bot (`lms-course-bot`)

Production-grade Telegram LMS bot built with **grammY**, **TypeScript (strict)**, **Cloudflare Workers**, and **D1** (author: `ihorpelykh`).

BotFather handle: **`@ihorp_lms_bot`**

## Features

- **Student catalog & enrollment** (`/start`): browse active courses and enroll in one tap.
- **Drip content schedule**: lessons unlock by `day_offset` (Day 0 immediately, Day 1 next day, etc.) with clear unlock timestamps.
- **Lessons & attachments**: structured text, optional validated `https://` video/material link or Telegram `file_id`.
- **Auto-checked quizzes**: inline multiple-choice questions, instant feedback, best-score tracking, and automatic completion.
- **Visual progress** (`/progress`): `▓▓▓▓▓▓▓░░░ 2/3 уроків · 67%`.
- **Real PDF certificates**: zero-dependency pure-TS PDF 1.4 generator (`src/shared/pdf.ts`) with student name, course title, completion date, and unique code (`SFA-XXXX-XXXX`) stored in `lms_certificates`.
- **Hourly cron reminders** (`0 * * * *`): drip-unlock notifications and gentle stalled-student reminders using atomic claim columns.
- **Admin panel** (`/admin`): overview metrics, course active/inactive toggle, add-lesson wizard, capped broadcast (50 recipients/batch), and `/cancel`.

## Security Baseline

- SHA-256 constant-time webhook secret verification (`X-Telegram-Bot-Api-Secret-Token`).
- `update_id` deduplication via `lms_processed_updates`.
- Private chat guard (`ctx.chat?.type !== 'private'`).
- Plain-text-before-escape HTML sanitization (`safeHtmlText`), strict `https://` URL validation, and 4096-char truncation.

## Local Setup & Verification

```bash
export PATH="$HOME/.local/share/mise/shims:$PATH"
export CI=true

npm install --no-audit --no-fund
cp .dev.vars.example .dev.vars
npm run typecheck
npm test
```

## Database Migration & Deploy

```bash
# Local D1 migration
npm run db:migrate:local

# Remote D1 migration (when ready to publish)
npm run db:migrate:remote

# Deploy Worker
npx cf secret put BOT_TOKEN
npx cf secret put WEBHOOK_SECRET
npm run deploy
```

Set the Telegram webhook to `https://<worker-url>/webhook` with the same `secret_token` as `WEBHOOK_SECRET`.
