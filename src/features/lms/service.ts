import { InputFile } from 'grammy';
import { computeDripStatus, generateCertificateCode, scoreQuizAttempt } from '../../shared/domain.ts';
import { buildCertificatePdf } from '../../shared/pdf.ts';
import { formatDateOnly } from '../../shared/utils.ts';
import type { LmsRepository } from './repository.ts';
import type { CertificateRow, CourseSummary, LessonWithProgress } from './types.ts';

export function createLmsService(repository: LmsRepository, academyName: string, timeZone: string) {
  return {
    async getCourseDetails(studentId: number, courseId: number, nowEpoch = Math.floor(Date.now() / 1000)): Promise<{
      summary: CourseSummary;
      lessons: LessonWithProgress[];
    } | null> {
      const course = await repository.getCourse(courseId);
      if (!course) return null;
      const [enrollment, rawLessons, progressRows, certificate] = await Promise.all([
        repository.getEnrollment(studentId, courseId),
        repository.listLessons(courseId),
        repository.listLessonProgress(studentId, courseId),
        repository.getCertificate(studentId, courseId),
      ]);
      const progressMap = new Map(progressRows.map((p) => [p.lesson_id, p]));
      let completedLessons = 0;
      let unlockedLessons = 0;

      const lessons: LessonWithProgress[] = rawLessons.map((lesson) => {
        const progress = progressMap.get(lesson.id) ?? null;
        if (progress?.passed) completedLessons += 1;
        if (!enrollment) {
          return { lesson, progress, unlocked: false, unlockAt: 0, remainingSeconds: 0 };
        }
        const drip = computeDripStatus(enrollment.enrolled_at, lesson.day_offset, nowEpoch);
        if (drip.unlocked) unlockedLessons += 1;
        return {
          lesson,
          progress,
          unlocked: drip.unlocked,
          unlockAt: drip.unlockAt,
          remainingSeconds: drip.remainingSeconds,
        };
      });

      return {
        summary: {
          course,
          enrollment,
          totalLessons: rawLessons.length,
          completedLessons,
          unlockedLessons,
          certificate,
        },
        lessons,
      };
    },

    async getStudentProgress(studentId: number): Promise<CourseSummary[]> {
      const [courses, enrollments] = await Promise.all([
        repository.listCourses(false),
        repository.listStudentEnrollments(studentId),
      ]);
      const enrolledIds = new Set(enrollments.map((e) => e.course_id));
      const nowEpoch = Math.floor(Date.now() / 1000);
      const summaries: CourseSummary[] = [];

      for (const course of courses) {
        if (!enrolledIds.has(course.id)) continue;
        const details = await this.getCourseDetails(studentId, course.id, nowEpoch);
        if (details) summaries.push(details.summary);
      }
      return summaries;
    },

    async completeQuiz(
      studentId: number,
      lessonId: number,
      correctCount: number,
      totalQuestions: number,
      passScore: number,
      nowEpoch = Math.floor(Date.now() / 1000),
    ): Promise<{ score: number; passed: boolean; courseCompleted: boolean; courseId: number }> {
      const lesson = await repository.getLesson(lessonId);
      if (!lesson) throw new Error('Lesson not found');
      const result = scoreQuizAttempt(correctCount, totalQuestions, passScore);
      await repository.upsertLessonProgress(studentId, lessonId, result.score, result.passed, nowEpoch);

      let courseCompleted = false;
      if (result.passed) {
        const [lessons, progressRows] = await Promise.all([
          repository.listLessons(lesson.course_id),
          repository.listLessonProgress(studentId, lesson.course_id),
        ]);
        const passedIds = new Set(progressRows.filter((p) => p.passed).map((p) => p.lesson_id));
        if (lessons.length > 0 && lessons.every((l) => passedIds.has(l.id))) {
          await repository.markEnrollmentCompleted(studentId, lesson.course_id, nowEpoch);
          courseCompleted = true;
        }
      }
      return {
        score: result.score,
        passed: result.passed,
        courseCompleted,
        courseId: lesson.course_id,
      };
    },

    async issueCertificatePdf(
      studentId: number,
      courseId: number,
      studentName: string,
      nowEpoch = Math.floor(Date.now() / 1000),
    ): Promise<{ certificate: CertificateRow; file: InputFile } | null> {
      const details = await this.getCourseDetails(studentId, courseId, nowEpoch);
      if (!details || !details.summary.enrollment) return null;
      const { course, totalLessons, completedLessons } = details.summary;
      if (totalLessons === 0 || completedLessons < totalLessons) return null;

      let cert = await repository.getCertificate(studentId, courseId);
      if (!cert) {
        const code = generateCertificateCode();
        cert = await repository.createCertificate(studentId, courseId, code, studentName, course.title, nowEpoch);
        await repository.markEnrollmentCompleted(studentId, courseId, nowEpoch);
      }

      const completionDate = formatDateOnly(cert.issued_at, timeZone);
      const pdfBytes = buildCertificatePdf({
        academyName,
        studentName: cert.student_name,
        courseTitle: cert.course_title,
        completionDate,
        code: cert.code,
      });
      return {
        certificate: cert,
        file: new InputFile(pdfBytes, `certificate-${cert.code}.pdf`),
      };
    },
  };
}

export type LmsService = ReturnType<typeof createLmsService>;
