import { bindings, defineConfig, triggers } from 'cf/config';

const d1Name = process.env.D1_DATABASE_NAME ?? 'YOUR_D1_DATABASE_NAME';
const d1Id = process.env.D1_DATABASE_ID ?? 'YOUR_D1_DATABASE_ID';
const botId = process.env.BOT_ID ?? 'your-bot-id';
const publicUrl = process.env.PUBLIC_URL ?? 'https://bot.example.com';
const botDomain = process.env.BOT_DOMAIN;
const adminIds = process.env.ADMIN_IDS ?? 'YOUR_TELEGRAM_USER_ID';

export default defineConfig({
  worker: {
    name: 'lms-course-bot',
    entrypoint: './src/index.ts',
    compatibilityDate: '2026-12-06',
    ...(botDomain ? { domains: [botDomain] } : {}),
    triggers: [triggers.scheduled({ schedule: '0 * * * *' })],
    observability: {
      enabled: true,
      traces: { enabled: true, headSamplingRate: 0.1 },
      logs: { enabled: true, invocationLogs: true },
    },
    env: {
      DB: bindings.d1({ name: d1Name, id: d1Id }),
      BOT_ID: bindings.text(botId),
      PUBLIC_URL: bindings.text(publicUrl),
      BOT_TOKEN: bindings.secret(),
      WEBHOOK_SECRET: bindings.secret(),
      ACADEMY_NAME: bindings.text('SkillFlow Academy'),
      ADMIN_IDS: bindings.text(adminIds),
      TIME_ZONE: bindings.text('Europe/Kyiv'),
    },
  },
});
