import { loadReport } from '@/hooks/useReportDetail';
import { ReportCache } from '@/db/types';

// jest.mock calls are hoisted above the imports by ts-jest.
jest.mock('expo-router', () => ({ useLocalSearchParams: jest.fn() }));
jest.mock('@/db/reports', () => ({ useReports: jest.fn() }));
jest.mock('@/hooks/useSync', () => ({ useSync: jest.fn() }));


const report = {
  id: 'week-2026-W50', period_type: 'week', period_key: '2026-W50', period_start: '2026-12-07',
  period_end: '2026-12-13', avg_productivity: 7, active_days: 4, data: '{"title":"t"}', cached_at: '',
} as ReportCache;

const base = { periodType: 'week' as const, periodKey: '2026-W50', start: '2026-12-07', end: '2026-12-13' };

beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

describe('loadReport', () => {
  it('uses the cache without touching the network', async () => {
    const pull = jest.fn();
    const result = await loadReport({ ...base, get: async () => report, pull });
    expect(result).toEqual({ status: 'ready', report });
    expect(pull).not.toHaveBeenCalled();
  });

  it('fetches on a cache miss and returns what was cached', async () => {
    let stored: ReportCache | null = null;
    const pull = jest.fn(async () => { stored = report; });
    const result = await loadReport({ ...base, get: async () => stored, pull });
    expect(pull).toHaveBeenCalledWith('week', '2026-W50', '2026-12-07', '2026-12-13', expect.anything());
    expect(result).toEqual({ status: 'ready', report });
  });

  it('is "not found" when the API has no such report', async () => {
    const result = await loadReport({ ...base, get: async () => null, pull: async () => {} });
    expect(result).toEqual({ status: 'not_found' });
  });

  it('is "not found" without fetching when the route has no dates', async () => {
    const pull = jest.fn();
    const result = await loadReport({ ...base, start: undefined, end: undefined, get: async () => null, pull });
    expect(result).toEqual({ status: 'not_found' });
    expect(pull).not.toHaveBeenCalled();
  });

  it('is an error, not "not found", when offline', async () => {
    const result = await loadReport({
      ...base,
      get: async () => null,
      pull: async () => { throw new TypeError('Network request failed'); },
    });
    expect(result).toEqual({ status: 'error' });
  });

  it('gives up on a stalled request and aborts it', async () => {
    let signal: AbortSignal | undefined;
    const result = await loadReport({
      ...base,
      get: async () => null,
      pull: (_p, _k, _s, _e, sig) => { signal = sig; return new Promise<void>(() => {}); },
      timeoutMs: 20,
    });
    expect(result).toEqual({ status: 'error' });
    expect(signal?.aborted).toBe(true);
  });

  it('treats an unreadable cache as a miss and fetches', async () => {
    const pull = jest.fn(async () => {});
    const get = jest.fn()
      .mockRejectedValueOnce(new Error('db closed'))
      .mockResolvedValueOnce(report);
    const result = await loadReport({ ...base, get, pull });
    expect(pull).toHaveBeenCalledWith('week', '2026-W50', '2026-12-07', '2026-12-13', expect.anything());
    expect(result).toEqual({ status: 'ready', report });
  });

  it('aborts the request when the caller cancels', async () => {
    const outer = new AbortController();
    let signal: AbortSignal | undefined;
    const pending = loadReport({
      ...base,
      get: async () => null,
      pull: (_p, _k, _s, _e, sig) => {
        signal = sig;
        return new Promise<void>((_, reject) => sig.addEventListener('abort', () => reject(new Error('aborted'))));
      },
      signal: outer.signal,
    });
    await new Promise(r => setTimeout(r, 0));
    outer.abort();
    expect(await pending).toEqual({ status: 'error' });
    expect(signal?.aborted).toBe(true);
  });
});
