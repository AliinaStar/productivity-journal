import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useReports } from '@/db/reports';
import { useSync } from '@/hooks/useSync';
import { PeriodType } from '@/db/types';
import { isIsoDate } from '@/utils/reportPush';

export interface ReportMeta {
  avg_productivity: number | null;
  active_days: number;
}

/**
 * Load the report a `/summary/<type>/<periodKey>` screen shows.
 *
 * Reads the local cache first (local-first: works offline). When the report
 * is not cached yet and the route carries `start` / `end` — which it does
 * when opened from a "report is ready" push, usually before the reports list
 * has synced — it is fetched from the API, cached, and shown. Offline or on
 * any API error the screen falls back to its "not found" state.
 */
export function useReportDetail<T = any>(periodType: PeriodType) {
  const { period, start, end } = useLocalSearchParams<{ period: string; start?: string; end?: string }>();
  const reports = useReports();
  const { pullReport } = useSync();
  const [data, setData] = useState<T | null>(null);
  const [meta, setMeta] = useState<ReportMeta | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const key = decodeURIComponent(period);
      let cached = await reports.get(periodType, key).catch(() => null);

      if (!cached && isIsoDate(start) && isIsoDate(end)) {
        try {
          await pullReport(periodType, key, start, end);
          cached = await reports.get(periodType, key);
        } catch (e) {
          console.warn('Failed to fetch report:', e);
        }
      }

      if (cancelled) return;
      if (cached) {
        setData(JSON.parse(cached.data) as T);
        setMeta({ avg_productivity: cached.avg_productivity, active_days: cached.active_days });
      } else {
        setData(null);
        setMeta(null);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // `reports` / `pullReport` are new objects every render; listing them
    // would refetch on every render. The route params are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodType, period, start, end]);

  return { data, meta, loading };
}
