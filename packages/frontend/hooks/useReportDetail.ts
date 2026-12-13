import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useReports } from '@/db/reports';
import { useSync } from '@/hooks/useSync';
import { PeriodType, ReportCache } from '@/db/types';
import { isIsoDate } from '@/utils/reportPush';

export interface ReportMeta {
  avg_productivity: number | null;
  active_days: number;
}

/** How long a report fetch may take before the screen gives up and offers a retry. */
export const REPORT_FETCH_TIMEOUT_MS = 15_000;

export type ReportLoadResult =
  | { status: 'ready'; report: ReportCache }
  | { status: 'not_found' }
  | { status: 'error' };

interface LoadArgs {
  periodType: PeriodType;
  periodKey: string;
  start?: unknown;
  end?: unknown;
  get: (periodType: PeriodType, periodKey: string) => Promise<ReportCache | null>;
  pull: (
    periodType: PeriodType,
    periodKey: string,
    start: string,
    end: string,
    signal: AbortSignal,
  ) => Promise<void>;
  timeoutMs?: number;
  /** Aborts the fetch from outside, e.g. when the screen unmounts. */
  signal?: AbortSignal;
}

/**
 * Cache first (local-first: works offline). On a cache miss, and only when the
 * route names the period's dates (it does when opened from a push), fetch the
 * report, cache it and read it back.
 *
 *  - `not_found`: nothing cached and the API answered that there is no report
 *    (or the route has no dates to ask with);
 *  - `error`: the fetch failed — offline, signed out, server error — or did
 *    not finish within `timeoutMs`. The screen offers a retry.
 */
export async function loadReport({
  periodType, periodKey, start, end, get, pull, timeoutMs = REPORT_FETCH_TIMEOUT_MS, signal,
}: LoadArgs): Promise<ReportLoadResult> {
  const cached = await get(periodType, periodKey).catch(() => null);
  if (cached) return { status: 'ready', report: cached };
  if (!isIsoDate(start) || !isIsoDate(end)) return { status: 'not_found' };

  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', onOuterAbort);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The abort cancels the request itself; the race also ends the wait when
  // something that ignores the signal (token refresh, SQLite) is what stalls.
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Report fetch timed out'));
    }, timeoutMs);
  });
  try {
    await Promise.race([pull(periodType, periodKey, start, end, controller.signal), timeout]);
    const fetched = await Promise.race([get(periodType, periodKey), timeout]);
    return fetched ? { status: 'ready', report: fetched } : { status: 'not_found' };
  } catch (e) {
    console.warn('Failed to fetch report:', e);
    return { status: 'error' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}

/**
 * Load the report a `/summary/<type>/<periodKey>` screen shows — see
 * {@link loadReport}. `error` is true when it could not be fetched (as opposed
 * to not existing); `retry` tries again.
 */
export function useReportDetail<T = any>(periodType: PeriodType) {
  const { period, start, end } = useLocalSearchParams<{ period: string; start?: string; end?: string }>();
  const reports = useReports();
  const { pullReport } = useSync();
  const [data, setData] = useState<T | null>(null);
  const [meta, setMeta] = useState<ReportMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(a => a + 1), []);

  useEffect(() => {
    let cancelled = false;
    // Cancels the request when the screen unmounts or its params change.
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError(false);
      const result = await loadReport({
        periodType,
        periodKey: decodeURIComponent(period),
        start,
        end,
        get: reports.get,
        pull: pullReport,
        signal: controller.signal,
      });
      if (cancelled) return;

      let parsed: T | null = null;
      if (result.status === 'ready') {
        try {
          parsed = JSON.parse(result.report.data) as T;
        } catch (e) {
          console.warn('Cached report is not valid JSON:', e);
        }
      }
      setData(parsed);
      setMeta(
        parsed && result.status === 'ready'
          ? { avg_productivity: result.report.avg_productivity, active_days: result.report.active_days }
          : null,
      );
      setError(result.status === 'error');
      setLoading(false);
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // `reports` / `pullReport` are new objects every render; listing them
    // would refetch on every render. The route params are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodType, period, start, end, attempt]);

  return { data, meta, loading, error, retry };
}
