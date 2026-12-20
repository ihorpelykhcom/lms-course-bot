import { Bot, InlineKeyboard } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { isBlockedUserError, safeHtmlText } from '../../shared/utils.ts';
import { createAdminRepository } from './admin-repo.ts';

export async function runScheduledReminders(config: AppConfig): Promise<{ dripSent: number; stalledSent: number }> {
  const adminRepo = createAdminRepository(config.db);
  const bot = new Bot(config.botToken);
  const nowEpoch = Math.floor(Date.now() / 1000);
  let dripSent = 0;
  let stalledSent = 0;

  const dripCandidates = await adminRepo.findDripCandidates(nowEpoch, 25);
  for (const item of dripCandidates) {
    const claimed = await adminRepo.claimDripReminder(item.enrollment_id, nowEpoch);
    if (!claimed) continue;
    try {
      const kb = new InlineKeyboard().text('📖 Відкрити курс', `course:${item.course_id}`);
      const text = [
        `🔓 <b>Відкрито новий урок!</b>`,
        `Курс: <b>${safeHtmlText(item.course_title, 80)}</b>`,
        `Урок: <b>${safeHtmlText(item.next_lesson_title, 100)}</b>`,
        '',
        'Переходьте до навчання та закріпіть матеріал тестом.',
      ].join('\n');
      await bot.api.sendMessage(item.student_id, text, { parse_mode: 'HTML', reply_markup: kb });
      await adminRepo.markDripNotified(item.enrollment_id, item.next_day_offset);
      dripSent += 1;
    } catch (error: unknown) {
      if (isBlockedUserError(error)) {
        await adminRepo.markStudentBlocked(item.student_id);
      } else {
        console.error(JSON.stringify({ event: 'drip_reminder_failed', enrollmentId: item.enrollment_id, error: String(error) }));
      }
    }
  }

  const stalledCandidates = await adminRepo.findStalledCandidates(nowEpoch, 20);
  for (const item of stalledCandidates) {
    const claimed = await adminRepo.claimStalledReminder(item.enrollment_id, nowEpoch);
    if (!claimed) continue;
    try {
      const kb = new InlineKeyboard().text('▶️ Продовжити курс', `course:${item.course_id}`);
      const text = [
        `👋 <b>Час повернутися до навчання!</b>`,
        `Ви пройшли <b>${item.completed_lessons}/${item.total_lessons}</b> уроків у курсі <b>${safeHtmlText(item.course_title, 80)}</b>.`,
        '',
        'Кілька хвилин сьогодні — і ви на крок ближче до сертифіката 🎓',
      ].join('\n');
      await bot.api.sendMessage(item.student_id, text, { parse_mode: 'HTML', reply_markup: kb });
      await adminRepo.markStalledReminded(item.enrollment_id, nowEpoch);
      stalledSent += 1;
    } catch (error: unknown) {
      if (isBlockedUserError(error)) {
        await adminRepo.markStudentBlocked(item.enrollment_id);
      } else {
        console.error(JSON.stringify({ event: 'stalled_reminder_failed', enrollmentId: item.enrollment_id, error: String(error) }));
      }
    }
  }

  return { dripSent, stalledSent };
}
