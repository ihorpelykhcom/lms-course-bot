import type {
  CertificateRow,
  CourseRow,
  EnrollmentRow,
  LessonProgressRow,
  LessonRow,
  QuizQuestionRow,
  SessionRow,
} from './types.ts';

export function createLmsRepository(db: D1Database) {
  return {
    async tryRecordUpdate(updateId: number): Promise<boolean> {
      const result = await db
        .prepare('INSERT OR IGNORE INTO lms_processed_updates (update_id) VALUES (?)')
        .bind(updateId)
        .run();
      return (result.meta.changes ?? 0) > 0;
    },

    async upsertStudent(telegramId: number, fullName: string, username: string | null): Promise<void> {
      const now = Math.floor(Date.now() / 1000);
      await db
        .prepare(
          `INSERT INTO lms_students (telegram_id, full_name, username, is_blocked, created_at, last_active_at)
           VALUES (?, ?, ?, 0, ?, ?)
           ON CONFLICT(telegram_id) DO UPDATE SET
             full_name = excluded.full_name,
             username = excluded.username,
             is_blocked = 0,
             last_active_at = excluded.last_active_at`,
        )
        .bind(telegramId, fullName.slice(0, 120), username, now, now)
        .run();
    },

    async listCourses(onlyActive: boolean): Promise<CourseRow[]> {
      const sql = onlyActive
        ? 'SELECT * FROM lms_courses WHERE is_active = 1 ORDER BY id ASC'
        : 'SELECT * FROM lms_courses ORDER BY id ASC';
      const { results } = await db.prepare(sql).all<CourseRow>();
      return results ?? [];
    },

    async getCourse(courseId: number): Promise<CourseRow | null> {
      return db.prepare('SELECT * FROM lms_courses WHERE id = ?').bind(courseId).first<CourseRow>();
    },

    async listLessons(courseId: number): Promise<LessonRow[]> {
      const { results } = await db
        .prepare('SELECT * FROM lms_lessons WHERE course_id = ? ORDER BY sort_order ASC, day_offset ASC, id ASC')
        .bind(courseId)
        .all<LessonRow>();
      return results ?? [];
    },

    async getLesson(lessonId: number): Promise<LessonRow | null> {
      return db.prepare('SELECT * FROM lms_lessons WHERE id = ?').bind(lessonId).first<LessonRow>();
    },

    async listQuizQuestions(lessonId: number): Promise<QuizQuestionRow[]> {
      const { results } = await db
        .prepare('SELECT * FROM lms_quiz_questions WHERE lesson_id = ? ORDER BY id ASC')
        .bind(lessonId)
        .all<QuizQuestionRow>();
      return results ?? [];
    },

    async getEnrollment(studentId: number, courseId: number): Promise<EnrollmentRow | null> {
      return db
        .prepare('SELECT * FROM lms_enrollments WHERE student_id = ? AND course_id = ?')
        .bind(studentId, courseId)
        .first<EnrollmentRow>();
    },

    async listStudentEnrollments(studentId: number): Promise<EnrollmentRow[]> {
      const { results } = await db
        .prepare('SELECT * FROM lms_enrollments WHERE student_id = ? ORDER BY enrolled_at DESC')
        .bind(studentId)
        .all<EnrollmentRow>();
      return results ?? [];
    },

    async createEnrollment(studentId: number, courseId: number, nowEpoch: number): Promise<EnrollmentRow> {
      await db
        .prepare(
          `INSERT OR IGNORE INTO lms_enrollments (student_id, course_id, enrolled_at)
           VALUES (?, ?, ?)`,
        )
        .bind(studentId, courseId, nowEpoch)
        .run();
      const row = await this.getEnrollment(studentId, courseId);
      if (!row) throw new Error('Failed to create enrollment');
      return row;
    },

    async markEnrollmentCompleted(studentId: number, courseId: number, nowEpoch: number): Promise<void> {
      await db
        .prepare(
          `UPDATE lms_enrollments
           SET completed_at = COALESCE(completed_at, ?)
           WHERE student_id = ? AND course_id = ?`,
        )
        .bind(nowEpoch, studentId, courseId)
        .run();
    },

    async listLessonProgress(studentId: number, courseId: number): Promise<LessonProgressRow[]> {
      const { results } = await db
        .prepare(
          `SELECT lp.* FROM lms_lesson_progress lp
           INNER JOIN lms_lessons l ON l.id = lp.lesson_id
           WHERE lp.student_id = ? AND l.course_id = ?`,
        )
        .bind(studentId, courseId)
        .all<LessonProgressRow>();
      return results ?? [];
    },

    async upsertLessonProgress(
      studentId: number,
      lessonId: number,
      score: number,
      passed: boolean,
      nowEpoch: number,
    ): Promise<void> {
      await db
        .prepare(
          `INSERT INTO lms_lesson_progress (student_id, lesson_id, best_score, attempts, passed, completed_at, updated_at)
           VALUES (?, ?, ?, 1, ?, ?, ?)
           ON CONFLICT(student_id, lesson_id) DO UPDATE SET
             best_score = MAX(lms_lesson_progress.best_score, excluded.best_score),
             attempts = lms_lesson_progress.attempts + 1,
             passed = MAX(lms_lesson_progress.passed, excluded.passed),
             completed_at = CASE
               WHEN excluded.passed = 1 AND lms_lesson_progress.completed_at IS NULL THEN excluded.completed_at
               ELSE lms_lesson_progress.completed_at
             END,
             updated_at = excluded.updated_at`,
        )
        .bind(studentId, lessonId, score, passed ? 1 : 0, passed ? nowEpoch : null, nowEpoch)
        .run();
    },

    async getCertificate(studentId: number, courseId: number): Promise<CertificateRow | null> {
      return db
        .prepare('SELECT * FROM lms_certificates WHERE student_id = ? AND course_id = ?')
        .bind(studentId, courseId)
        .first<CertificateRow>();
    },

    async createCertificate(
      studentId: number,
      courseId: number,
      code: string,
      studentName: string,
      courseTitle: string,
      nowEpoch: number,
    ): Promise<CertificateRow> {
      await db
        .prepare(
          `INSERT OR IGNORE INTO lms_certificates (student_id, course_id, code, student_name, course_title, issued_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(studentId, courseId, code, studentName.slice(0, 120), courseTitle.slice(0, 120), nowEpoch)
        .run();
      const row = await this.getCertificate(studentId, courseId);
      if (!row) throw new Error('Failed to persist certificate');
      return row;
    },

    async getSession(telegramId: number): Promise<SessionRow | null> {
      return db.prepare('SELECT * FROM lms_sessions WHERE telegram_id = ?').bind(telegramId).first<SessionRow>();
    },

    async setSession(telegramId: number, flow: string, step: string, payload: Record<string, unknown>): Promise<void> {
      const now = Math.floor(Date.now() / 1000);
      await db
        .prepare(
          `INSERT INTO lms_sessions (telegram_id, flow, step, payload_json, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(telegram_id) DO UPDATE SET
             flow = excluded.flow,
             step = excluded.step,
             payload_json = excluded.payload_json,
             updated_at = excluded.updated_at`,
        )
        .bind(telegramId, flow, step, JSON.stringify(payload), now)
        .run();
    },

    async clearSession(telegramId: number): Promise<void> {
      await db.prepare('DELETE FROM lms_sessions WHERE telegram_id = ?').bind(telegramId).run();
    },
  };
}

export type LmsRepository = ReturnType<typeof createLmsRepository>;
