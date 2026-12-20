import { InlineKeyboard } from 'grammy';
import type { Bot, Context } from 'grammy';
import { isAdmin } from '../../config/env.ts';
import type { AppConfig } from '../../config/env.ts';
import { isBlockedUserError, isSafeHttpsUrl, safeAnswerCallback, safeEditOrReply, safeHtmlText } from '../../shared/utils.ts';
import type { AdminRepository } from './admin-repo.ts';
import type { LmsRepository } from './repository.ts';
import { renderAdminDashboard } from './views.ts';

interface LessonDraft {
  courseId?: number;
  title?: string;
  content?: string;
  dayOffset?: number;
}

function parseDraft(raw: string): LessonDraft {
  try {
    return JSON.parse(raw) as LessonDraft;
  } catch {
    return {};
  }
}

export function registerAdminHandlers(
  bot: Bot,
  deps: { repository: LmsRepository; adminRepo: AdminRepository; config: AppConfig },
): void {
  const { repository, adminRepo, config } = deps;

  async function renderHome(ctx: Context, edit: boolean): Promise<void> {
    const [stats, courses] = await Promise.all([adminRepo.getStats(), repository.listCourses(false)]);
    const view = renderAdminDashboard(stats, courses);
    await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard }, { edit });
  }

  bot.command('admin', async (ctx) => {
    if (!isAdmin(config, ctx.from?.id)) {
      await ctx.reply('⛔ Доступ лише для адміністраторів.');
      return;
    }
    await repository.clearSession(ctx.from!.id);
    await renderHome(ctx, false);
  });

  bot.callbackQuery('adm:home', async (ctx) => {
    if (!isAdmin(config, ctx.from?.id)) return safeAnswerCallback(ctx, { text: '⛔ Немає доступу' });
    await safeAnswerCallback(ctx);
    await repository.clearSession(ctx.from!.id);
    await renderHome(ctx, true);
  });

  bot.callbackQuery(/^adm:toggle:(\d+)$/, async (ctx) => {
    if (!isAdmin(config, ctx.from?.id)) return safeAnswerCallback(ctx, { text: '⛔ Немає доступу' });
    const nextState = await adminRepo.toggleCourseActive(Number(ctx.match[1]));
    await safeAnswerCallback(ctx, { text: nextState === 1 ? 'Курс активовано' : 'Курс приховано' });
    await renderHome(ctx, true);
  });

  bot.callbackQuery('adm:add_lesson', async (ctx) => {
    if (!isAdmin(config, ctx.from?.id)) return safeAnswerCallback(ctx, { text: '⛔ Немає доступу' });
    await safeAnswerCallback(ctx);
    const courses = await repository.listCourses(false);
    const kb = new InlineKeyboard();
    for (const c of courses) {
      kb.text(`📘 ${c.title.slice(0, 32)}`, `adm:lesson_course:${c.id}`).row();
    }
    kb.text('⬅️ Назад', 'adm:home');
    await safeEditOrReply(ctx, '➕ <b>Додавання уроку</b>\nОберіть курс:', { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.callbackQuery(/^adm:lesson_course:(\d+)$/, async (ctx) => {
    if (!isAdmin(config, ctx.from?.id)) return safeAnswerCallback(ctx, { text: '⛔ Немає доступу' });
    await safeAnswerCallback(ctx);
    const courseId = Number(ctx.match[1]);
    await repository.setSession(ctx.from!.id, 'adm_add_lesson', 'title', { courseId });
    await ctx.reply('Введіть <b>назву нового уроку</b> (або /cancel для скасування):', { parse_mode: 'HTML' });
  });

  bot.callbackQuery('adm:broadcast', async (ctx) => {
    if (!isAdmin(config, ctx.from?.id)) return safeAnswerCallback(ctx, { text: '⛔ Немає доступу' });
    await safeAnswerCallback(ctx);
    const courses = await repository.listCourses(false);
    const kb = new InlineKeyboard();
    for (const c of courses) {
      kb.text(`📣 ${c.title.slice(0, 32)}`, `adm:bc_course:${c.id}`).row();
    }
    kb.text('⬅️ Назад', 'adm:home');
    await safeEditOrReply(ctx, '📣 <b>Розсилка студентам</b>\nОберіть курс:', { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.callbackQuery(/^adm:bc_course:(\d+)$/, async (ctx) => {
    if (!isAdmin(config, ctx.from?.id)) return safeAnswerCallback(ctx, { text: '⛔ Немає доступу' });
    await safeAnswerCallback(ctx);
    const courseId = Number(ctx.match[1]);
    await repository.setSession(ctx.from!.id, 'adm_broadcast', 'message', { courseId });
    await ctx.reply('Надішліть <b>текст розсилки</b> для студентів курсу (до 50 одержувачів за батч, або /cancel):', { parse_mode: 'HTML' });
  });

  bot.on('message:text', async (ctx, next) => {
    const userId = ctx.from?.id;
    const text = ctx.message.text.trim();
    if (!userId || text.startsWith('/') || !isAdmin(config, userId)) return next();

    const session = await repository.getSession(userId);
    if (!session) return next();

    if (session.flow === 'adm_add_lesson') {
      const draft = parseDraft(session.payload_json);
      if (session.step === 'title') {
        await repository.setSession(userId, 'adm_add_lesson', 'content', { ...draft, title: text.slice(0, 120) });
        await ctx.reply('Тепер надішліть <b>текст уроку</b>:', { parse_mode: 'HTML' });
        return;
      }
      if (session.step === 'content') {
        await repository.setSession(userId, 'adm_add_lesson', 'day_offset', { ...draft, content: text.slice(0, 2000) });
        await ctx.reply('Вкажіть <b>день відкриття (day_offset)</b>: число 0, 1, 2...', { parse_mode: 'HTML' });
        return;
      }
      if (session.step === 'day_offset') {
        const day = Number(text);
        if (!Number.isInteger(day) || day < 0 || day > 365) {
          await ctx.reply('Введіть ціле число від 0 до 365.');
          return;
        }
        await repository.setSession(userId, 'adm_add_lesson', 'video_url', { ...draft, dayOffset: day });
        await ctx.reply('Надішліть <b>https:// посилання на відео/матеріал</b> або <code>-</code>, щоб пропустити:', { parse_mode: 'HTML' });
        return;
      }
      if (session.step === 'video_url') {
        const videoUrl = text === '-' ? null : text;
        if (videoUrl && !isSafeHttpsUrl(videoUrl)) {
          await ctx.reply('Посилання має починатися з https:// або надішліть <code>-</code>.', { parse_mode: 'HTML' });
          return;
        }
        const lessonId = await adminRepo.addLesson({
          courseId: Number(draft.courseId),
          title: draft.title || 'Новий урок',
          content: draft.content || '',
          dayOffset: Number(draft.dayOffset ?? 0),
          videoUrl,
        });
        await repository.clearSession(userId);
        await ctx.reply(`✅ Урок створено (#${lessonId}). Відкрити адмінку: /admin`);
        return;
      }
    }

    if (session.flow === 'adm_broadcast' && session.step === 'message') {
      const draft = parseDraft(session.payload_json);
      const recipients = await adminRepo.listBroadcastRecipients(Number(draft.courseId), 50);
      await repository.clearSession(userId);
      const message = `📣 <b>Оголошення ${safeHtmlText(config.academyName, 60)}</b>\n\n${safeHtmlText(text, 3500)}`;
      let delivered = 0;
      for (const r of recipients) {
        try {
          await bot.api.sendMessage(r.telegram_id, message, { parse_mode: 'HTML' });
          delivered += 1;
        } catch (error: unknown) {
          if (isBlockedUserError(error)) await adminRepo.markStudentBlocked(r.telegram_id);
        }
      }
      await ctx.reply(`✅ Розсилку завершено: доставлено <b>${delivered}/${recipients.length}</b>.`, { parse_mode: 'HTML' });
      return;
    }

    return next();
  });
}
