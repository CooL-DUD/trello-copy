import type { Priority } from '@/api/types';

export const PRIORITY_LABEL: Record<Priority, string> = {
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

export function formatDue(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** yyyy-mm-dd for <input type="date"> */
export function toDateInput(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((p) => p.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
