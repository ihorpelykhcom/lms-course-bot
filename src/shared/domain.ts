export const SECONDS_PER_DAY = 86_400;

export interface DripStatus {
  unlocked: boolean;
  unlockAt: number;
  remainingSeconds: number;
  daysElapsed: number;
}

export function getDripUnlockAt(enrolledAt: number, dayOffset: number): number {
  const safeOffset = Math.max(0, Math.floor(dayOffset));
  return enrolledAt + safeOffset * SECONDS_PER_DAY;
}

export function computeDripStatus(enrolledAt: number, dayOffset: number, nowEpoch: number): DripStatus {
  const unlockAt = getDripUnlockAt(enrolledAt, dayOffset);
  const remainingSeconds = Math.max(0, unlockAt - nowEpoch);
  const daysElapsed = Math.max(0, Math.floor((nowEpoch - enrolledAt) / SECONDS_PER_DAY));
  return {
    unlocked: nowEpoch >= unlockAt,
    unlockAt,
    remainingSeconds,
    daysElapsed,
  };
}

export function formatRemainingTime(remainingSeconds: number): string {
  if (remainingSeconds <= 0) return 'доступно зараз';
  const days = Math.floor(remainingSeconds / SECONDS_PER_DAY);
  const hours = Math.ceil((remainingSeconds % SECONDS_PER_DAY) / 3600);
  if (days > 0) {
    return hours > 0 && hours < 24 ? `${days} дн. ${hours} год.` : `${days} дн.`;
  }
  if (hours > 0) return `${hours} год.`;
  return `${Math.max(1, Math.ceil(remainingSeconds / 60))} хв.`;
}

export function computeProgressPercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  const clamped = Math.min(Math.max(0, completed), total);
  return Math.round((clamped / total) * 100);
}

export function renderProgressBar(completed: number, total: number, width = 10): string {
  const percent = computeProgressPercent(completed, total);
  const filled = Math.round((percent / 100) * width);
  const bar = '▓'.repeat(filled) + '░'.repeat(Math.max(0, width - filled));
  return `${bar} ${completed}/${total} уроків · ${percent}%`;
}

export interface QuizScoreResult {
  score: number;
  passed: boolean;
  correctCount: number;
  totalQuestions: number;
}

export function scoreQuizAttempt(correctCount: number, totalQuestions: number, passScore: number): QuizScoreResult {
  if (totalQuestions <= 0) {
    return { score: 100, passed: true, correctCount: 0, totalQuestions: 0 };
  }
  const safeCorrect = Math.min(Math.max(0, Math.floor(correctCount)), totalQuestions);
  const score = Math.round((safeCorrect / totalQuestions) * 100);
  const normalizedPass = Math.min(100, Math.max(0, Math.floor(passScore)));
  return {
    score,
    passed: score >= normalizedPass,
    correctCount: safeCorrect,
    totalQuestions,
  };
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCertificateCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]);
  return `SFA-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}
