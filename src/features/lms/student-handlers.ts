import { InlineKeyboard } from 'grammy';
import type { Bot, Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { computeDripStatus, formatRemainingTime } from '../../shared/domain.ts';
import { formatDateTime, safeAnswerCallback, safeEditOrReply, safeHtmlText } from '../../shared/utils.ts';
import type { LmsRepository } from './repository.ts';
import type { LmsService } from './service.ts';
import {
  renderCourseView, renderLessonView, renderProgressView, renderQuizQuestionView, renderWelcomeView,
} from './views.ts';

function getDisplayName(ctx: Context): string {
  const from = ctx.from;
  if (!from) return 'Студент';
  const combined = [from.first_name, from.last_name].filter(Boolean).join(' ').trim();
  return combined || from.username || 'Студент';
}

export function registerStudentHandlers(
  bot: Bot,
  deps: { repository: LmsRepository; service: LmsService; config: AppConfig },
): void {
  const { repository, service, config } = deps;

  async function ensureStudent(ctx: Context): Promise<number | null> {
    const id = ctx.from?.id;
    if (!id) return null;
    await repository.upsertStudent(id, getDisplayName(ctx), ctx.from?.username ?? null);
    return id;
  }

  bot.command('start', async (ctx) => {
    const studentId = await ensureStudent(ctx);
    if (!studentId) return;
    await repository.clearSession(studentId);
    const courses = await repository.listCourses(true);
    const view = renderWelcomeView(config.academyName, courses);
    await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });

  bot.command('progress', async (ctx) => {
    const studentId = await ensureStudent(ctx);
    if (!studentId) return;
    const summaries = await service.getStudentProgress(studentId);
    const view = renderProgressView(summaries);
    await ctx.reply(view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });

  bot.command('cancel', async (ctx) => {
    const studentId = await ensureStudent(ctx);
    if (!studentId) return;
    await repository.clearSession(studentId);
    await ctx.reply('Поточну дію скасовано. Поверніться до меню через /start.');
  });

  bot.callbackQuery('home', async (ctx) => {
    await ensureStudent(ctx);
    await safeAnswerCallback(ctx);
    const courses = await repository.listCourses(true);
    const view = renderWelcomeView(config.academyName, courses);
    await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });

  bot.callbackQuery('my_progress', async (ctx) => {
    const studentId = await ensureStudent(ctx);
    await safeAnswerCallback(ctx);
    if (!studentId) return;
    const summaries = await service.getStudentProgress(studentId);
    const view = renderProgressView(summaries);
    await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });

  bot.callbackQuery(/^course:(\d+)$/, async (ctx) => {
    const studentId = await ensureStudent(ctx);
    await safeAnswerCallback(ctx);
    if (!studentId) return;
    const details = await service.getCourseDetails(studentId, Number(ctx.match[1]));
    if (!details) return;
    const view = renderCourseView(details.summary, details.lessons, config.timeZone);
    await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });
  bot.callbackQuery(/^enroll:(\d+)$/, async (ctx) => {
    const studentId = await ensureStudent(ctx);
    if (!studentId) return;
    const courseId = Number(ctx.match[1]);
    await repository.createEnrollment(studentId, courseId, Math.floor(Date.now() / 1000));
    await safeAnswerCallback(ctx, { text: 'Ви успішно записані на курс! 🎉' });
    const details = await service.getCourseDetails(studentId, courseId);
    if (!details) return;
    const view = renderCourseView(details.summary, details.lessons, config.timeZone);
    await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });
  bot.callbackQuery(/^locked:(\d+)$/, async (ctx) => {
    const studentId = await ensureStudent(ctx);
    if (!studentId) return;
    const lesson = await repository.getLesson(Number(ctx.match[1]));
    if (!lesson) return safeAnswerCallback(ctx);
    const enrollment = await repository.getEnrollment(studentId, lesson.course_id);
    if (!enrollment) return safeAnswerCallback(ctx, { text: 'Спочатку запишіться на курс.' });
    const drip = computeDripStatus(enrollment.enrolled_at, lesson.day_offset, Math.floor(Date.now() / 1000));
    const when = formatDateTime(drip.unlockAt, config.timeZone);
    const left = formatRemainingTime(drip.remainingSeconds);
    await safeAnswerCallback(ctx, { text: `Урок відкриється ${when} (через ${left}).`, show_alert: true });
  });

  bot.callbackQuery(/^lesson:(\d+)$/, async (ctx) => {
    const studentId = await ensureStudent(ctx);
    await safeAnswerCallback(ctx);
    if (!studentId) return;
    const lesson = await repository.getLesson(Number(ctx.match[1]));
    if (!lesson) return;
    const enrollment = await repository.getEnrollment(studentId, lesson.course_id);
    if (!enrollment) return safeAnswerCallback(ctx, { text: 'Спочатку запишіться на курс.' });
    const drip = computeDripStatus(enrollment.enrolled_at, lesson.day_offset, Math.floor(Date.now() / 1000));
    if (!drip.unlocked) {
      await ctx.reply(`🔒 Цей урок відкриється ${formatDateTime(drip.unlockAt, config.timeZone)}.`);
      return;
    }
    const [questions, progressRows] = await Promise.all([
      repository.listQuizQuestions(lesson.id),
      repository.listLessonProgress(studentId, lesson.course_id),
    ]);
    const progress = progressRows.find((p) => p.lesson_id === lesson.id) ?? null;
    const view = renderLessonView(lesson, questions.length > 0, progress ? progress.best_score : null, Boolean(progress?.passed));
    await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
    if (lesson.file_id) await ctx.replyWithDocument(lesson.file_id).catch(() => {});
  });
  bot.callbackQuery(/^quiz:(\d+):(\d+):(\d+)$/, async (ctx) => {
    await ensureStudent(ctx);
    await safeAnswerCallback(ctx);
    const lesson = await repository.getLesson(Number(ctx.match[1]));
    if (!lesson) return;
    const questions = await repository.listQuizQuestions(lesson.id);
    const qIndex = Number(ctx.match[2]);
    const correctSoFar = Number(ctx.match[3]);
    const question = questions[qIndex];
    if (!question) return;
    const view = renderQuizQuestionView(lesson, question, qIndex, questions.length, correctSoFar);
    await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
  });

  bot.callbackQuery(/^ans:(\d+):(\d+):(\d+):(\d+)$/, async (ctx) => {
    const studentId = await ensureStudent(ctx);
    if (!studentId) return;
    const lesson = await repository.getLesson(Number(ctx.match[1]));
    if (!lesson) return safeAnswerCallback(ctx);
    const questions = await repository.listQuizQuestions(lesson.id);
    const qIndex = Number(ctx.match[2]);
    const correctSoFar = Number(ctx.match[3]);
    const selected = Number(ctx.match[4]);
    const question = questions[qIndex];
    if (!question) return safeAnswerCallback(ctx);

    const isRight = selected === question.correct_index;
    const nextCorrect = correctSoFar + (isRight ? 1 : 0);
    await safeAnswerCallback(ctx, { text: isRight ? '✅ Правильно!' : '❌ Не зовсім, спробуйте далі!' });

    if (qIndex + 1 < questions.length) {
      const view = renderQuizQuestionView(lesson, questions[qIndex + 1], qIndex + 1, questions.length, nextCorrect);
      await safeEditOrReply(ctx, view.text, { parse_mode: 'HTML', reply_markup: view.keyboard });
      return;
    }

    const result = await service.completeQuiz(studentId, lesson.id, nextCorrect, questions.length, lesson.pass_score);
    const lines = [
      result.passed ? '🎉 <b>Тест складено!</b>' : '😔 <b>Тест не складено</b>',
      `Ваш результат: <b>${result.score}%</b> (${nextCorrect}/${questions.length})`,
      question.explanation ? `\n💡 <i>${safeHtmlText(question.explanation, 300)}</i>` : '',
    ];
    const kb = new InlineKeyboard();
    if (result.courseCompleted) {
      lines.push('', '🏆 Вітаємо! Ви завершили всі уроки курсу. Ваш PDF-сертифікат готовий!');
      kb.text('🎓 Отримати сертифікат (PDF)', `cert:${result.courseId}`).row();
    } else if (!result.passed) {
      kb.text('🔁 Спробувати ще раз', `quiz:${lesson.id}:0:0`).row();
    }
    kb.text('⬅️ До курсу', `course:${result.courseId}`);
    await safeEditOrReply(ctx, lines.filter(Boolean).join('\n'), { parse_mode: 'HTML', reply_markup: kb });
  });

  bot.callbackQuery(/^cert:(\d+)$/, async (ctx) => {
    const studentId = await ensureStudent(ctx);
    await safeAnswerCallback(ctx, { text: 'Генеруємо PDF-сертифікат...' });
    if (!studentId) return;
    const issued = await service.issueCertificatePdf(studentId, Number(ctx.match[1]), getDisplayName(ctx));
    if (!issued) {
      await ctx.reply('Завершіть усі уроки курсу, щоб отримати сертифікат.');
      return;
    }
    const caption = [
      '🎓 <b>Ваш сертифікат готовий!</b>',
      `Курс: <b>${safeHtmlText(issued.certificate.course_title, 100)}</b>`,
      `Код перевірки: <code>${safeHtmlText(issued.certificate.code, 24)}</code>`,
    ].join('\n');
    await ctx.replyWithDocument(issued.file, { caption, parse_mode: 'HTML' });
  });
}
