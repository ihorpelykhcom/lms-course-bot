import { InlineKeyboard } from 'grammy';
import { formatRemainingTime, renderProgressBar } from '../../shared/domain.ts';
import { formatDateTime, isSafeHttpsUrl, safeHtmlText } from '../../shared/utils.ts';
import type { AdminStats, CourseRow, CourseSummary, LessonRow, LessonWithProgress, QuizQuestionRow } from './types.ts';

export function renderWelcomeView(academyName: string, courses: CourseRow[]): { text: string; keyboard: InlineKeyboard } {
  const lines = [
    `🎓 <b>${safeHtmlText(academyName, 80)}</b>`,
    '',
    'Ласкаво просимо на навчальну платформу!',
    'Обирайте курс, проходьте уроки за розкладом, складайте тести та отримуйте персональний PDF-сертифікат.',
    '',
    courses.length ? '📚 <b>Доступні курси:</b>' : 'Наразі активних курсів немає. Загляньте пізніше!',
  ];
  const kb = new InlineKeyboard();
  for (const course of courses) {
    lines.push(`• <b>${safeHtmlText(course.title, 80)}</b> — ${safeHtmlText(course.description, 160)}`);
    kb.text(`📘 ${course.title.slice(0, 32)}`, `course:${course.id}`).row();
  }
  kb.text('📊 Мій прогрес', 'my_progress');
  return { text: lines.join('\n'), keyboard: kb };
}

export function renderCourseView(
  summary: CourseSummary,
  lessons: LessonWithProgress[],
  timeZone: string,
): { text: string; keyboard: InlineKeyboard } {
  const { course, enrollment, totalLessons, completedLessons, certificate } = summary;
  const lines = [
    `📘 <b>${safeHtmlText(course.title, 100)}</b>`,
    safeHtmlText(course.description, 320),
    '',
  ];
  const kb = new InlineKeyboard();

  if (!enrollment) {
    lines.push(`Уроків у курсі: <b>${totalLessons}</b>`);
    lines.push('Урок 1 відкривається одразу після запису, наступні — поступово (drip-доступ).');
    kb.text('✅ Записатися на курс', `enroll:${course.id}`).row();
    kb.text('⬅️ До курсів', 'home');
    return { text: lines.join('\n'), keyboard: kb };
  }

  lines.push(`Прогрес: <code>${renderProgressBar(completedLessons, totalLessons)}</code>`);
  lines.push('');

  for (const item of lessons) {
    const num = item.lesson.sort_order;
    const title = safeHtmlText(item.lesson.title, 80);
    if (item.progress?.passed) {
      lines.push(`✅ ${num}. ${title} <i>(${item.progress.best_score}%)</i>`);
      kb.text(`✅ ${num}. ${item.lesson.title.slice(0, 28)}`, `lesson:${item.lesson.id}`).row();
    } else if (item.unlocked) {
      lines.push(`🔓 ${num}. ${title}`);
      kb.text(`🔓 ${num}. ${item.lesson.title.slice(0, 28)}`, `lesson:${item.lesson.id}`).row();
    } else {
      const when = formatDateTime(item.unlockAt, timeZone);
      const left = formatRemainingTime(item.remainingSeconds);
      lines.push(`🔒 ${num}. ${title} <i>(відкриється ${when}, через ${left})</i>`);
      kb.text(`🔒 ${num}. ${item.lesson.title.slice(0, 28)}`, `locked:${item.lesson.id}`).row();
    }
  }

  if (totalLessons > 0 && completedLessons >= totalLessons) {
    kb.text(certificate ? '🎓 Завантажити сертифікат (PDF)' : '🎓 Отримати сертифікат (PDF)', `cert:${course.id}`).row();
  }
  kb.text('📊 Мій прогрес', 'my_progress').text('⬅️ До курсів', 'home');
  return { text: lines.join('\n'), keyboard: kb };
}

export function renderLessonView(
  lesson: LessonRow,
  hasQuiz: boolean,
  bestScore: number | null,
  passed: boolean,
): { text: string; keyboard: InlineKeyboard } {
  const lines = [
    `📖 <b>${safeHtmlText(lesson.title, 120)}</b>`,
    '',
    safeHtmlText(lesson.content, 2400),
  ];
  if (bestScore !== null) {
    lines.push('', passed ? `✅ Урок складено (найкращий результат: <b>${bestScore}%</b>).` : `ℹ️ Найкраща спроба: <b>${bestScore}%</b> (потрібно ${lesson.pass_score}%).`);
  }
  const kb = new InlineKeyboard();
  if (lesson.video_url && isSafeHttpsUrl(lesson.video_url)) {
    kb.url('🎥 Матеріал / відео', lesson.video_url).row();
  }
  if (hasQuiz) {
    kb.text(passed ? '🔁 Пройти тест ще раз' : '📝 Пройти тест', `quiz:${lesson.id}:0:0`).row();
  }
  kb.text('⬅️ До курсу', `course:${lesson.course_id}`);
  return { text: lines.join('\n'), keyboard: kb };
}

export function renderQuizQuestionView(
  lesson: LessonRow,
  question: QuizQuestionRow,
  qIndex: number,
  total: number,
  correctSoFar: number,
): { text: string; keyboard: InlineKeyboard } {
  let options: string[] = [];
  try {
    const parsed = JSON.parse(question.options_json);
    if (Array.isArray(parsed)) options = parsed.map((v) => String(v));
  } catch {
    options = [];
  }
  const lines = [
    `📝 <b>Тест · ${safeHtmlText(lesson.title, 80)}</b>`,
    `Питання ${qIndex + 1} з ${total}`,
    '',
    safeHtmlText(question.question_text, 600),
  ];
  const kb = new InlineKeyboard();
  options.forEach((opt, idx) => {
    lines.push(`${idx + 1}. ${safeHtmlText(opt, 180)}`);
    kb.text(`${idx + 1}. ${opt.slice(0, 32)}`, `ans:${lesson.id}:${qIndex}:${correctSoFar}:${idx}`).row();
  });
  kb.text('⬅️ Назад до уроку', `lesson:${lesson.id}`);
  return { text: lines.join('\n'), keyboard: kb };
}

export function renderProgressView(summaries: CourseSummary[]): { text: string; keyboard: InlineKeyboard } {
  const enrolled = summaries.filter((s) => s.enrollment !== null);
  const lines = ['📊 <b>Мій прогрес</b>', ''];
  const kb = new InlineKeyboard();
  if (!enrolled.length) {
    lines.push('Ви ще не записані на жоден курс. Оберіть курс у каталозі!');
  } else {
    for (const s of enrolled) {
      lines.push(`📘 <b>${safeHtmlText(s.course.title, 80)}</b>`);
      lines.push(`<code>${renderProgressBar(s.completedLessons, s.totalLessons)}</code>`);
      if (s.certificate) {
        lines.push(`🎓 Сертифікат: <code>${safeHtmlText(s.certificate.code, 24)}</code>`);
      }
      lines.push('');
      kb.text(`📘 ${s.course.title.slice(0, 28)}`, `course:${s.course.id}`).row();
    }
  }
  kb.text('⬅️ До курсів', 'home');
  return { text: lines.join('\n'), keyboard: kb };
}

export function renderAdminDashboard(stats: AdminStats, courses: CourseRow[]): { text: string; keyboard: InlineKeyboard } {
  const rate = stats.totalEnrollments > 0 ? Math.round((stats.completedEnrollments / stats.totalEnrollments) * 100) : 0;
  const lines = [
    '🛠 <b>Панель адміністратора</b>',
    '',
    `👥 Студентів: <b>${stats.totalStudents}</b>`,
    `📝 Записів на курси: <b>${stats.totalEnrollments}</b>`,
    `✅ Завершено: <b>${stats.completedEnrollments}</b> (${rate}%)`,
    `🎓 Сертифікатів видано: <b>${stats.certificatesIssued}</b>`,
    `📚 Активних курсів: <b>${stats.activeCourses}</b> · Уроків: <b>${stats.totalLessons}</b>`,
  ];
  const kb = new InlineKeyboard()
    .text('➕ Додати урок', 'adm:add_lesson')
    .text('📣 Розсилка', 'adm:broadcast')
    .row();
  for (const c of courses) {
    const icon = c.is_active ? '🟢' : '⚪';
    kb.text(`${icon} ${c.title.slice(0, 28)}`, `adm:toggle:${c.id}`).row();
  }
  kb.text('🔄 Оновити', 'adm:home');
  return { text: lines.join('\n'), keyboard: kb };
}
