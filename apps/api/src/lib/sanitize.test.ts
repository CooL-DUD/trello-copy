import { describe, expect, it } from 'vitest';
import { safeLine, safeText, sanitizeText } from './sanitize.js';

describe('sanitizeText', () => {
  it('removes script tags together with their content', () => {
    expect(sanitizeText('hi<script>alert(1)</script>!')).toBe('hi!');
  });

  it('removes tags and event-handler payloads but keeps text', () => {
    expect(sanitizeText('<img src=x onerror=alert(1)>Bold <b>text</b>')).toBe('Bold text');
  });

  it('keeps comparison operators in plain text', () => {
    expect(sanitizeText('a < b && c > d')).toBe('a < b && c > d');
  });

  it('strips control characters but keeps newlines', () => {
    expect(sanitizeText('a\u0000b\nc')).toBe('ab\nc');
  });
});

describe('safe text schemas', () => {
  it('safeLine collapses whitespace and rejects text that becomes empty', () => {
    expect(safeLine(10).parse('  a   b ')).toBe('a b');
    expect(safeLine(10).safeParse('<b></b>').success).toBe(false);
  });

  it('safeText keeps line breaks and enforces max length', () => {
    expect(safeText(20).parse('line1\nline2')).toBe('line1\nline2');
    expect(safeText(3).safeParse('abcd').success).toBe(false);
  });
});
