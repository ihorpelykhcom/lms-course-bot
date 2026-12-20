export interface Env {
  DB?: D1Database;
  BOT_TOKEN?: string;
  WEBHOOK_SECRET?: string;
  ACADEMY_NAME?: string;
  ADMIN_IDS?: string;
  TIME_ZONE?: string;
}

export interface AppConfig {
  readonly botToken: string;
  readonly webhookSecret: string;
  readonly academyName: string;
  readonly adminIds: ReadonlySet<string>;
  readonly timeZone: string;
  readonly db: D1Database;
}

export function loadConfig(env: Env): AppConfig {
  const missing: string[] = [];
  if (!env.BOT_TOKEN) missing.push('BOT_TOKEN');
  if (!env.WEBHOOK_SECRET) missing.push('WEBHOOK_SECRET');
  if (!env.DB) missing.push('DB binding');
  if (missing.length) {
    throw new Error(`Missing configuration: ${missing.join(', ')}`);
  }

  return Object.freeze({
    botToken: env.BOT_TOKEN!,
    webhookSecret: env.WEBHOOK_SECRET!,
    academyName: env.ACADEMY_NAME?.trim() || 'SkillFlow Academy',
    adminIds: new Set(
      (env.ADMIN_IDS || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    ),
    timeZone: env.TIME_ZONE?.trim() || 'Europe/Kyiv',
    db: env.DB!,
  });
}

export function isAdmin(config: AppConfig, userId: number | undefined): boolean {
  if (!userId) return false;
  return config.adminIds.has(String(userId));
}
