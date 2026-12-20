import type { Bot } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import type { AdminRepository } from './admin-repo.ts';
import { registerAdminHandlers } from './admin-handlers.ts';
import type { LmsRepository } from './repository.ts';
import type { LmsService } from './service.ts';
import { registerStudentHandlers } from './student-handlers.ts';

export function registerLmsHandlers(
  bot: Bot,
  deps: { repository: LmsRepository; adminRepo: AdminRepository; service: LmsService; config: AppConfig },
): void {
  bot.use(async (ctx, next) => {
    if (ctx.chat?.type !== 'private') return;
    await next();
  });

  registerAdminHandlers(bot, deps);
  registerStudentHandlers(bot, deps);
}
