import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SECONDS_PER_DAY,
  computeDripStatus,
  computeProgressPercent,
  formatRemainingTime,
  generateCertificateCode,
  getDripUnlockAt,
  renderProgressBar,
  scoreQuizAttempt,
} from '../src/shared/domain.ts';
import { buildCertificatePdf, toPdfAscii } from '../src/shared/pdf.ts';
import {
  constantTimeEqual,
  escapeHtml,
  isSafeHttpsUrl,
  safeHtmlText,
  truncateTelegramText,
} from '../src/shared/utils.ts';

describe('drip unlock math', () => {
  const enrolledAt = 1_700_000_000;

  it('unlocks day 0 lessons immediately upon enrollment', () => {
    const status = computeDripStatus(enrolledAt, 0, enrolledAt);
    assert.equal(status.unlocked, true);
    assert.equal(status.remainingSeconds, 0);
    assert.equal(status.unlockAt, enrolledAt);
  });

  it('locks day 1 and day 2 lessons until exact day offset', () => {
    const locked = computeDripStatus(enrolledAt, 1, enrolledAt + 3600);
    assert.equal(locked.unlocked, false);
    assert.equal(locked.unlockAt, enrolledAt + SECONDS_PER_DAY);
    assert.equal(locked.remainingSeconds, SECONDS_PER_DAY - 3600);

    const unlocked = computeDripStatus(enrolledAt, 1, enrolledAt + SECONDS_PER_DAY);
    assert.equal(unlocked.unlocked, true);
    assert.equal(unlocked.remainingSeconds, 0);
    assert.equal(unlocked.daysElapsed, 1);
  });

  it('clamps negative day offsets to 0 and formats remaining time', () => {
    assert.equal(getDripUnlockAt(enrolledAt, -3), enrolledAt);
    assert.equal(formatRemainingTime(0), 'доступно зараз');
    assert.equal(formatRemainingTime(3600), '1 год.');
    assert.equal(formatRemainingTime(SECONDS_PER_DAY + 7200), '1 дн. 2 год.');
  });
});

describe('progress bar and quiz scoring', () => {
  it('computes progress percentages and renders bar accurately', () => {
    assert.equal(computeProgressPercent(0, 0), 0);
    assert.equal(computeProgressPercent(2, 3), 67);
    assert.equal(computeProgressPercent(5, 3), 100);
    assert.equal(renderProgressBar(2, 3, 10), '▓▓▓▓▓▓▓░░░ 2/3 уроків · 67%');
  });

  it('scores quiz attempts against pass_score', () => {
    const passed = scoreQuizAttempt(3, 3, 100);
    assert.equal(passed.score, 100);
    assert.equal(passed.passed, true);

    const partialPass = scoreQuizAttempt(2, 3, 60);
    assert.equal(partialPass.score, 67);
    assert.equal(partialPass.passed, true);

    const failed = scoreQuizAttempt(1, 3, 67);
    assert.equal(failed.score, 33);
    assert.equal(failed.passed, false);

    const empty = scoreQuizAttempt(0, 0, 100);
    assert.equal(empty.passed, true);
    assert.equal(empty.score, 100);
  });
});

describe('PDF certificate generator', () => {
  it('generates valid SFA-XXXX-XXXX verification codes', () => {
    const code = generateCertificateCode();
    assert.match(code, /^SFA-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const set = new Set(Array.from({ length: 20 }, () => generateCertificateCode()));
    assert.ok(set.size >= 19);
  });

  it('transliterates Ukrainian Cyrillic to PDF-safe ASCII', () => {
    assert.equal(toPdfAscii('Ігор Пелих'), 'Ihor Pelykh');
    assert.equal(toPdfAscii('Основи Telegram-ботів'), 'Osnovy Telegram-botiv');
  });

  it('produces valid PDF 1.4 binary with xref, trailer, code, and EOF', () => {
    const code = 'SFA-TEST-2026';
    const pdfBytes = buildCertificatePdf({
      academyName: 'SkillFlow Academy',
      studentName: 'Ігор Пелих',
      courseTitle: 'Основи Telegram-ботів',
      completionDate: '20.12.2026',
      code,
    });
    const text = new TextDecoder().decode(pdfBytes);
    assert.ok(pdfBytes instanceof Uint8Array);
    assert.ok(pdfBytes.byteLength > 500);
    assert.ok(text.startsWith('%PDF-1.4\n'));
    assert.ok(text.includes('xref\n'));
    assert.ok(text.includes('trailer\n'));
    assert.ok(text.includes('startxref\n'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
    assert.ok(text.includes(`Code: ${code}`));
    assert.ok(text.includes('Ihor Pelykh'));
    assert.ok(text.includes('Osnovy Telegram-botiv'));
  });
});

describe('security and formatting helpers', () => {
  it('escapes HTML and slices plain text BEFORE escaping', () => {
    assert.equal(escapeHtml('<script>"a"&\'b\'</script>'), '&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;');
    const safe = safeHtmlText('12345<>67890', 7);
    assert.equal(safe, '12345&lt;…');
    assert.ok(!safe.endsWith('&l') && !safe.endsWith('&'));
  });

  it('truncates long Telegram messages at 4096 chars', () => {
    const longText = 'а'.repeat(5000);
    const truncated = truncateTelegramText(longText);
    assert.equal(truncated.length, 4096);
    assert.ok(truncated.endsWith('…'));
  });

  it('validates HTTPS URLs strictly', () => {
    assert.equal(isSafeHttpsUrl('https://grammy.dev/guide/'), true);
    assert.equal(isSafeHttpsUrl('http://example.com'), false);
    assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpsUrl('https://example.com/with space'), false);
    assert.equal(isSafeHttpsUrl(''), false);
  });

  it('compares secrets in constant time', async () => {
    assert.equal(await constantTimeEqual('secret-token-1', 'secret-token-1'), true);
    assert.equal(await constantTimeEqual('secret-token-1', 'secret-token-2'), false);
    assert.equal(await constantTimeEqual('secret', ''), false);
  });
});
