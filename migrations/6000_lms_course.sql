-- SkillFlow Academy LMS Course Bot schema (prefix: lms_*)

CREATE TABLE IF NOT EXISTS lms_processed_updates (
  update_id INTEGER PRIMARY KEY,
  processed_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS lms_students (
  telegram_id INTEGER PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_active_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS lms_courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS lms_lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  day_offset INTEGER NOT NULL DEFAULT 0,
  video_url TEXT,
  file_id TEXT,
  pass_score INTEGER NOT NULL DEFAULT 100,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_lms_lessons_course_order
  ON lms_lessons(course_id, sort_order, day_offset);

CREATE TABLE IF NOT EXISTS lms_quiz_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id INTEGER NOT NULL REFERENCES lms_lessons(id) ON DELETE CASCADE,
  question_text TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  explanation TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_lms_quiz_lesson
  ON lms_quiz_questions(lesson_id, id);

CREATE TABLE IF NOT EXISTS lms_enrollments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES lms_students(telegram_id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE CASCADE,
  enrolled_at INTEGER NOT NULL DEFAULT (unixepoch()),
  last_unlocked_day_notified INTEGER NOT NULL DEFAULT 0,
  last_drip_claimed_at INTEGER NOT NULL DEFAULT 0,
  last_stalled_reminder_at INTEGER NOT NULL DEFAULT 0,
  stalled_claimed_at INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  UNIQUE(student_id, course_id)
);

CREATE INDEX IF NOT EXISTS idx_lms_enrollments_student
  ON lms_enrollments(student_id);

CREATE INDEX IF NOT EXISTS idx_lms_enrollments_drip
  ON lms_enrollments(completed_at, enrolled_at, last_drip_claimed_at);

CREATE TABLE IF NOT EXISTS lms_lesson_progress (
  student_id INTEGER NOT NULL REFERENCES lms_students(telegram_id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lms_lessons(id) ON DELETE CASCADE,
  best_score INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  passed INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (student_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS lms_certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES lms_students(telegram_id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES lms_courses(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  student_name TEXT NOT NULL,
  course_title TEXT NOT NULL,
  issued_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(student_id, course_id)
);

CREATE TABLE IF NOT EXISTS lms_sessions (
  telegram_id INTEGER PRIMARY KEY,
  flow TEXT NOT NULL,
  step TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- Seed demo course: Основи автоматизації та Telegram-ботів
INSERT OR IGNORE INTO lms_courses (id, slug, title, description, is_active)
VALUES (
  1,
  'telegram-bots-basics',
  'Основи Telegram-ботів',
  'Практичний 3-денний мінікурс про архітектуру ботів, воронки, UX та запуск на Cloudflare Workers.',
  1
);

INSERT OR IGNORE INTO lms_lessons (id, course_id, sort_order, title, content, day_offset, video_url, pass_score)
VALUES
  (
    1, 1, 1,
    'День 1: Архітектура Telegram-бота',
    'У цьому уроці розбираємо, як Telegram надсилає оновлення через webhook, чому важлива ідемпотентність (update_id) та як розділяти код на handlers, services і repository.',
    0,
    'https://core.telegram.org/bots/api',
    100
  ),
  (
    2, 1, 2,
    'День 2: Сценарії, кнопки та збереження стану',
    'Інлайн-клавіатури скорочують кількість помилок користувача і підвищують конверсію. Усі багатокрокові сценарії варто зберігати у БД (D1), а не в оперативній памʼяті worker-а.',
    1,
    'https://grammy.dev/guide/',
    100
  ),
  (
    3, 1, 3,
    'День 3: Безпека, Cron та запуск у продакшн',
    'Перед запуском перевірте три речі: перевірку X-Telegram-Bot-Api-Secret-Token, екранування HTML та захист від дублювання нагадувань за допомогою атомарних claim-колонок.',
    2,
    'https://developers.cloudflare.com/workers/',
    100
  );

INSERT OR IGNORE INTO lms_quiz_questions (id, lesson_id, question_text, options_json, correct_index, explanation)
VALUES
  (
    1, 1,
    'Навіщо зберігати оброблені update_id у базі даних?',
    '["Щоб прискорити CSS","Щоб не обробляти повторні webhook-и двічі","Щоб збільшити ліміт повідомлень"]',
    1,
    'Telegram може повторно надіслати той самий update_id при затримці відповіді, тому дедуплікація захищає від дублів.'
  ),
  (
    2, 2,
    'Де найкраще зберігати стан багатокрокового майстра (wizard) у serverless-боті?',
    '["У глобальній змінній JS","У браузерному localStorage","У базі даних (наприклад, Cloudflare D1)"]',
    2,
    'Serverless інстанси перезапускаються, тому стан має жити в персистентному сховищі.'
  ),
  (
    3, 3,
    'Який заголовок Telegram надсилає для підтвердження автентичності webhook-запиту?',
    '["X-Telegram-Bot-Api-Secret-Token","X-Bot-Signature-V1","Authorization: Bearer"]',
    0,
    'Секрет задається через setWebhook(secret_token) і перевіряється у constant-time режимі.'
  );
