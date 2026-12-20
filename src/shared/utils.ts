import type { Context } from 'grammy';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

export async function constantTimeEqual(expected: unknown, received: unknown): Promise<boolean> {
  const encoder = new TextEncoder();
  const [expectedHash, receivedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(String(expected ?? ''))),
    crypto.subtle.digest('SHA-256', encoder.encode(String(received ?? ''))),
  ]);
  const left = new Uint8Array(expectedHash);
  const right = new Uint8Array(receivedHash);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left[i] ^ right[i];
  }
  return diff === 0;
}

export function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

export function safeHtmlText(value: unknown, maxPlainLength: number): string {
  const plain = String(value ?? '');
  const sliced = plain.length > maxPlainLength ? `${plain.slice(0, Math.max(0, maxPlainLength - 1)).trimEnd()}…` : plain;
  return escapeHtml(sliced);
}

export function isSafeHttpsUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function truncateTelegramText(text: string, maxLength = TELEGRAM_MAX_MESSAGE_LENGTH): string {
  if (text.length <= maxLength) return text;
  if (maxLength <= 1) return text.slice(0, maxLength);
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

export function formatDateTime(epochSeconds: number, timeZone: string): string {
  const date = new Date(epochSeconds * 1000);
  try {
    return new Intl.DateTimeFormat('uk-UA', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('uk-UA', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
}

export function formatDateOnly(epochSeconds: number, timeZone: string): string {
  const date = new Date(epochSeconds * 1000);
  try {
    return new Intl.DateTimeFormat('uk-UA', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('uk-UA', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);
  }
}

type ReplyOptions = Parameters<Context['reply']>[1];
type EditOptions = Parameters<Context['editMessageText']>[1];
type AnswerCallbackOptions = Parameters<Context['answerCallbackQuery']>[0];

function getErrorText(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const err = error as { description?: unknown; message?: unknown };
    if (err.description) return String(err.description);
    if (err.message) return String(err.message);
  }
  return String(error);
}

export function isBlockedUserError(error: unknown): boolean {
  const msg = getErrorText(error).toLowerCase();
  return (
    msg.includes('bot was blocked by the user') ||
    msg.includes('user is deactivated') ||
    msg.includes('chat not found') ||
    msg.includes('forbidden: 403')
  );
}

export async function safeEditOrReply(
  ctx: Context,
  text: string,
  options: ReplyOptions = {},
  { edit = true }: { edit?: boolean } = {},
): Promise<unknown> {
  const safeText = truncateTelegramText(text);
  if (edit && ctx.callbackQuery?.message) {
    try {
      return await ctx.editMessageText(safeText, options as EditOptions);
    } catch (error: unknown) {
      const msg = getErrorText(error);
      if (msg.includes('message is not modified')) return ctx.callbackQuery.message;
      if (!msg.includes("message can't be edited") && !msg.includes('message to edit not found')) {
        throw error;
      }
    }
  }
  return ctx.reply(safeText, options);
}

export async function safeAnswerCallback(ctx: Context, options?: AnswerCallbackOptions): Promise<void> {
  if (!ctx.callbackQuery) return;
  try {
    await ctx.answerCallbackQuery(options);
  } catch {
    // Ignore expired callback queries.
  }
}
