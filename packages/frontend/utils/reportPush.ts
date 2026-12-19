import { PeriodType } from '@/db/types';
import { toPeriodKey } from './period';

/**
 * Where tapping a "report is ready" push should take the user.
 *
 * Pure on purpose (no expo imports) so it can be unit-tested; the listener
 * that calls it lives in `hooks/useReportPushNavigation.ts`.
 *
 * The push `data` is set by `_report_ready_data` in the backend's
 * `src/rag/scheduler.py`: `{ type: 'report_ready', period, period_start, period_end }`.
 * Pushes sent before `period_start` / `period_end` were added carry only
 * `type` and `period`; those open the reports overview on that period's tab.
 *
 * Returns `null` for anything that is not a report push (e.g. the local
 * daily reminder), which keeps the default behaviour: the app just opens.
 */
export function reportHrefFromPush(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.type !== 'report_ready') return null;

  const period = isPeriodType(d.period) ? d.period : null;
  if (!period) return '/summaryList';

  const start = isIsoDate(d.period_start) ? d.period_start : null;
  const end = isIsoDate(d.period_end) ? d.period_end : null;
  if (!start || !end) return `/summaryList?period=${period}`;

  const key = toPeriodKey(period, start);
  return (
    `/summary/${period}/${encodeURIComponent(key)}` +
    `?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`
  );
}

export function isPeriodType(value: unknown): value is PeriodType {
  return value === 'week' || value === 'month' || value === 'year';
}

/** 'YYYY-MM-DD' — the only date shape the reports API speaks. */
export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * True when the push names a user and it is not the one signed in now.
 *
 * Pushes carry `user_id` since it was added alongside the dates; older ones
 * (and an unknown signed-in user) are never rejected on this ground.
 */
export function pushIsForAnotherUser(data: unknown, signedInUserId: number | null): boolean {
  if (!data || typeof data !== 'object' || signedInUserId == null) return false;
  const raw = (data as Record<string, unknown>).user_id;
  // Android (FCM) may deliver data values as strings: accept "123" too.
  const pushUserId =
    typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isFinite(pushUserId)) return false;
  return pushUserId !== signedInUserId;
}
