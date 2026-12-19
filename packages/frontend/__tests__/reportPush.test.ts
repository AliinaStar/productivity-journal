import { reportHrefFromPush } from '@/utils/reportPush';

describe('reportHrefFromPush', () => {
  it('opens the exact week report the push is about', () => {
    expect(
      reportHrefFromPush({
        type: 'report_ready',
        period: 'week',
        period_start: '2026-12-07',
        period_end: '2026-12-13',
      }),
    ).toBe('/summary/week/2026-W50?start=2026-12-07&end=2026-12-13');
  });

  it('keys month and year reports the same way the reports list does', () => {
    expect(
      reportHrefFromPush({ type: 'report_ready', period: 'month', period_start: '2026-11-01', period_end: '2026-11-30' }),
    ).toBe('/summary/month/2026-11?start=2026-11-01&end=2026-11-30');
    expect(
      reportHrefFromPush({ type: 'report_ready', period: 'year', period_start: '2025-01-01', period_end: '2025-12-31' }),
    ).toBe('/summary/year/2025?start=2025-01-01&end=2025-12-31');
  });

  it('uses the ISO year for a week that starts in December', () => {
    expect(
      reportHrefFromPush({ type: 'report_ready', period: 'week', period_start: '2025-12-29', period_end: '2026-01-04' }),
    ).toBe('/summary/week/2026-W01?start=2025-12-29&end=2026-01-04');
  });

  it('falls back to that period tab for pushes sent before they carried dates', () => {
    expect(reportHrefFromPush({ type: 'report_ready', period: 'month' })).toBe('/summaryList?period=month');
  });

  it('falls back to the tab when the dates are malformed', () => {
    expect(
      reportHrefFromPush({ type: 'report_ready', period: 'week', period_start: '07.12.2026', period_end: '2026-12-13' }),
    ).toBe('/summaryList?period=week');
    expect(
      reportHrefFromPush({ type: 'report_ready', period: 'week', period_start: '2026-12-07' }),
    ).toBe('/summaryList?period=week');
  });

  it('falls back to the overview when the period is unknown', () => {
    expect(reportHrefFromPush({ type: 'report_ready', period: 'decade' })).toBe('/summaryList');
    expect(reportHrefFromPush({ type: 'report_ready' })).toBe('/summaryList');
  });

  it('ignores anything that is not a report push', () => {
    expect(reportHrefFromPush(undefined)).toBeNull();
    expect(reportHrefFromPush(null)).toBeNull();
    expect(reportHrefFromPush({})).toBeNull(); // the local daily reminder has no data
    expect(reportHrefFromPush({ type: 'something_else', period: 'week' })).toBeNull();
    expect(reportHrefFromPush('report_ready')).toBeNull();
  });
});
