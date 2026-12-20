import { bindings, defineConfig, triggers } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'lms-course-bot',
    entrypoint: './src/index.ts',
    compatibilityDate: '2026-12-06',
    triggers: [triggers.scheduled({ schedule: '0 * * * *' })],
    observability: {
      enabled: true,
      traces: { enabled: true, headSamplingRate: 0.1 },
      logs: { enabled: true, invocationLogs: true },
    },
    env: {
      DB: bindings.d1({ name: 'salon-booking-db', id: 'YOUR_D1_DATABASE_ID' }),
      BOT_ID: bindings.text('your-bot-id'),
      PUBLIC_URL: bindings.text('https://bot.example.com'),
      BOT_TOKEN: bindings.secret(),
      WEBHOOK_SECRET: bindings.secret(),
      ACADEMY_NAME: bindings.text('SkillFlow Academy'),
      ADMIN_IDS: bindings.text('YOUR_TELEGRAM_USER_ID'),
      TIME_ZONE: bindings.text('Europe/Kyiv'),
    },
  },
});
