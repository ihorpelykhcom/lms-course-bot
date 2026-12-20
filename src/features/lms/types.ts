export interface StudentRow {
  telegram_id: number;
  full_name: string;
  username: string | null;
  is_blocked: number;
  created_at: number;
  last_active_at: number;
}

export interface CourseRow {
  id: number;
  slug: string;
  title: string;
  description: string;
  is_active: number;
  created_at: number;
}

export interface LessonRow {
  id: number;
  course_id: number;
  sort_order: number;
  title: string;
  content: string;
  day_offset: number;
  video_url: string | null;
  file_id: string | null;
  pass_score: number;
  created_at: number;
}

export interface QuizQuestionRow {
  id: number;
  lesson_id: number;
  question_text: string;
  options_json: string;
  correct_index: number;
  explanation: string;
}

export interface EnrollmentRow {
  id: number;
  student_id: number;
  course_id: number;
  enrolled_at: number;
  last_unlocked_day_notified: number;
  last_drip_claimed_at: number;
  last_stalled_reminder_at: number;
  stalled_claimed_at: number;
  completed_at: number | null;
}

export interface LessonProgressRow {
  student_id: number;
  lesson_id: number;
  best_score: number;
  attempts: number;
  passed: number;
  completed_at: number | null;
  updated_at: number;
}

export interface CertificateRow {
  id: number;
  student_id: number;
  course_id: number;
  code: string;
  student_name: string;
  course_title: string;
  issued_at: number;
}

export interface SessionRow {
  telegram_id: number;
  flow: string;
  step: string;
  payload_json: string;
  updated_at: number;
}

export interface LessonWithProgress {
  lesson: LessonRow;
  progress: LessonProgressRow | null;
  unlocked: boolean;
  unlockAt: number;
  remainingSeconds: number;
}

export interface CourseSummary {
  course: CourseRow;
  enrollment: EnrollmentRow | null;
  totalLessons: number;
  completedLessons: number;
  unlockedLessons: number;
  certificate: CertificateRow | null;
}

export interface AdminStats {
  totalStudents: number;
  totalEnrollments: number;
  completedEnrollments: number;
  certificatesIssued: number;
  activeCourses: number;
  totalLessons: number;
}

export interface BroadcastRecipient {
  telegram_id: number;
}

export interface DripCandidate {
  enrollment_id: number;
  student_id: number;
  course_id: number;
  course_title: string;
  enrolled_at: number;
  last_unlocked_day_notified: number;
  next_day_offset: number;
  next_lesson_title: string;
}

export interface StalledCandidate {
  enrollment_id: number;
  student_id: number;
  course_id: number;
  course_title: string;
  completed_lessons: number;
  total_lessons: number;
}
