import { z } from './zod.js';

const SCRIPT_STYLE = /<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const TAG = /<\/?[a-zA-Z][^<>]*>/g;
const COMMENT = /<!--[\s\S]*?-->/g;
// Control characters except tab, LF and CR.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Defence-in-depth XSS sanitisation for user-supplied plain text: removes HTML tags,
 * comments, dangerous elements with their content and control characters. Text like
 * "a < b" is preserved. The primary defence is still output encoding (Vue escapes
 * interpolations; `v-html` is never used) plus a strict CSP.
 */
export function sanitizeText(value: string): string {
  return value.replace(SCRIPT_STYLE, '').replace(COMMENT, '').replace(TAG, '').replace(CONTROL, '');
}

/** Trimmed, sanitised single-line text. */
export const safeLine = (max: number, min = 1) =>
  z
    .string()
    .transform((v) => sanitizeText(v).replace(/\s+/g, ' ').trim())
    .pipe(
      z
        .string()
        .min(min, min > 0 ? 'Must not be empty' : undefined)
        .max(max),
    );

/** Sanitised multi-line text (line breaks kept). */
export const safeText = (max: number) =>
  z
    .string()
    .transform((v) => sanitizeText(v).trim())
    .pipe(z.string().max(max));
