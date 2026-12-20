import type { AdminStats, BroadcastRecipient, DripCandidate, StalledCandidate } from './types.ts';

export function createAdminRepository(db: D1Database) {
  return {
    async getStats(): Promise<AdminStats> {
      const [students, enrollments, completed, certs, courses, lessons] = await Promise.all([
        db.prepare('SELECT COUNT(*) AS cnt FROM lms_students').first<{ cnt: number }>(),
        db.prepare('SELECT COUNT(*) AS cnt FROM lms_enrollments').first<{ cnt: number }>(),
        db.prepare('SELECT COUNT(*) AS cnt FROM lms_enrollments WHERE completed_at IS NOT NULL').first<{ cnt: number }>(),
        db.prepare('SELECT COUNT(*) AS cnt FROM lms_certificates').first<{ cnt: number }>(),
        db.prepare('SELECT COUNT(*) AS cnt FROM lms_courses WHERE is_active = 1').first<{ cnt: number }>(),
        db.prepare('SELECT COUNT(*) AS cnt FROM lms_lessons').first<{ cnt: number }>(),
      ]);
      return {
        totalStudents: students?.cnt ?? 0,
        totalEnrollments: enrollments?.cnt ?? 0,
        completedEnrollments: completed?.cnt ?? 0,
        certificatesIssued: certs?.cnt ?? 0,
        activeCourses: courses?.cnt ?? 0,
        totalLessons: lessons?.cnt ?? 0,
      };
    },

    async toggleCourseActive(courseId: number): Promise<number | null> {
      await db
        .prepare('UPDATE lms_courses SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END WHERE id = ?')
        .bind(courseId)
        .run();
      const row = await db.prepare('SELECT is_active FROM lms_courses WHERE id = ?').bind(courseId).first<{ is_active: number }>();
      return row ? row.is_active : null;
    },

    async addLesson(input: {
      courseId: number;
      title: string;
      content: string;
      dayOffset: number;
      videoUrl: string | null;
    }): Promise<number> {
      const maxRow = await db
        .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM lms_lessons WHERE course_id = ?')
        .bind(input.courseId)
        .first<{ max_order: number }>();
      const nextOrder = (maxRow?.max_order ?? 0) + 1;
      const result = await db
        .prepare(
          `INSERT INTO lms_lessons (course_id, sort_order, title, content, day_offset, video_url, pass_score)
           VALUES (?, ?, ?, ?, ?, ?, 100)`,
        )
        .bind(
          input.courseId,
          nextOrder,
          input.title.slice(0, 120),
          input.content.slice(0, 2000),
          Math.max(0, Math.floor(input.dayOffset)),
          input.videoUrl,
        )
        .run();
      return Number(result.meta.last_row_id ?? 0);
    },

    async listBroadcastRecipients(courseId: number, limit = 50): Promise<BroadcastRecipient[]> {
      const { results } = await db
        .prepare(
          `SELECT e.student_id AS telegram_id
           FROM lms_enrollments e
           INNER JOIN lms_students s ON s.telegram_id = e.student_id
           WHERE e.course_id = ? AND s.is_blocked = 0
           ORDER BY e.enrolled_at DESC
           LIMIT ?`,
        )
        .bind(courseId, limit)
        .all<BroadcastRecipient>();
      return results ?? [];
    },

    async markStudentBlocked(telegramId: number): Promise<void> {
      await db.prepare('UPDATE lms_students SET is_blocked = 1 WHERE telegram_id = ?').bind(telegramId).run();
    },

    async findDripCandidates(nowEpoch: number, limit = 25): Promise<DripCandidate[]> {
      const claimCutoff = nowEpoch - 3600;
      const { results } = await db
        .prepare(
          `SELECT e.id AS enrollment_id,
                  e.student_id,
                  e.course_id,
                  c.title AS course_title,
                  e.enrolled_at,
                  e.last_unlocked_day_notified,
                  MIN(l.day_offset) AS next_day_offset,
                  l.title AS next_lesson_title
           FROM lms_enrollments e
           INNER JOIN lms_students s ON s.telegram_id = e.student_id
           INNER JOIN lms_courses c ON c.id = e.course_id
           INNER JOIN lms_lessons l ON l.course_id = e.course_id
           WHERE e.completed_at IS NULL
             AND s.is_blocked = 0
             AND c.is_active = 1
             AND e.last_drip_claimed_at < ?
             AND l.day_offset > e.last_unlocked_day_notified
             AND (e.enrolled_at + l.day_offset * 86400) <= ?
           GROUP BY e.id
           ORDER BY e.enrolled_at ASC
           LIMIT ?`,
        )
        .bind(claimCutoff, nowEpoch, limit)
        .all<DripCandidate>();
      return results ?? [];
    },

    async claimDripReminder(enrollmentId: number, nowEpoch: number): Promise<boolean> {
      const claimCutoff = nowEpoch - 3600;
      const result = await db
        .prepare(
          `UPDATE lms_enrollments
           SET last_drip_claimed_at = ?
           WHERE id = ? AND last_drip_claimed_at < ?`,
        )
        .bind(nowEpoch, enrollmentId, claimCutoff)
        .run();
      return (result.meta.changes ?? 0) > 0;
    },

    async markDripNotified(enrollmentId: number, dayOffset: number): Promise<void> {
      await db
        .prepare(
          `UPDATE lms_enrollments
           SET last_unlocked_day_notified = MAX(last_unlocked_day_notified, ?)
           WHERE id = ?`,
        )
        .bind(dayOffset, enrollmentId)
        .run();
    },

    async findStalledCandidates(nowEpoch: number, limit = 20): Promise<StalledCandidate[]> {
      const inactiveBefore = nowEpoch - 3 * 86_400;
      const remindCooldown = nowEpoch - 7 * 86_400;
      const claimCutoff = nowEpoch - 3600;
      const { results } = await db
        .prepare(
          `SELECT e.id AS enrollment_id,
                  e.student_id,
                  e.course_id,
                  c.title AS course_title,
                  (SELECT COUNT(*) FROM lms_lesson_progress lp
                     INNER JOIN lms_lessons l2 ON l2.id = lp.lesson_id
                     WHERE lp.student_id = e.student_id AND l2.course_id = e.course_id AND lp.passed = 1) AS completed_lessons,
                  (SELECT COUNT(*) FROM lms_lessons l3 WHERE l3.course_id = e.course_id) AS total_lessons
           FROM lms_enrollments e
           INNER JOIN lms_students s ON s.telegram_id = e.student_id
           INNER JOIN lms_courses c ON c.id = e.course_id
           WHERE e.completed_at IS NULL
             AND s.is_blocked = 0
             AND c.is_active = 1
             AND s.last_active_at < ?
             AND e.last_stalled_reminder_at < ?
             AND e.stalled_claimed_at < ?
           ORDER BY s.last_active_at ASC
           LIMIT ?`,
        )
        .bind(inactiveBefore, remindCooldown, claimCutoff, limit)
        .all<StalledCandidate>();
      return results ?? [];
    },

    async claimStalledReminder(enrollmentId: number, nowEpoch: number): Promise<boolean> {
      const claimCutoff = nowEpoch - 3600;
      const result = await db
        .prepare(
          `UPDATE lms_enrollments
           SET stalled_claimed_at = ?
           WHERE id = ? AND stalled_claimed_at < ?`,
        )
        .bind(nowEpoch, enrollmentId, claimCutoff)
        .run();
      return (result.meta.changes ?? 0) > 0;
    },

    async markStalledReminded(enrollmentId: number, nowEpoch: number): Promise<void> {
      await db
        .prepare('UPDATE lms_enrollments SET last_stalled_reminder_at = ? WHERE id = ?')
        .bind(nowEpoch, enrollmentId)
        .run();
    },
  };
}

export type AdminRepository = ReturnType<typeof createAdminRepository>;
