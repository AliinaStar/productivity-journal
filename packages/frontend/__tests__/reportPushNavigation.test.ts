import { createReportPushHandler } from '@/hooks/useReportPushNavigation';
import { pushIsForAnotherUser } from '@/utils/reportPush';

// jest.mock calls are hoisted above the imports by ts-jest.
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
}));
jest.mock('expo-router', () => ({ router: {}, useRootNavigationState: jest.fn() }));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/db/sync', () => ({ useSyncMeta: jest.fn() }));


const DEFAULT = 'expo.modules.notifications.actions.DEFAULT';

function response(id: string, data: unknown, actionIdentifier = DEFAULT): any {
  return { actionIdentifier, notification: { request: { identifier: id, content: { data } } } };
}

const reportData = {
  type: 'report_ready', period: 'week', period_start: '2026-12-07', period_end: '2026-12-13', user_id: 7,
};
const reportHref = '/summary/week/2026-W50?start=2026-12-07&end=2026-12-13';

function setup(userId: number | null = 7) {
  const navigate = jest.fn();
  const clearLastResponse = jest.fn();
  const handle = createReportPushHandler({ getUserId: async () => userId, navigate, clearLastResponse });
  return { handle, navigate, clearLastResponse };
}

describe('createReportPushHandler', () => {
  it('opens the report once when both the cold-start read and the listener see the same tap', async () => {
    const { handle, navigate } = setup();
    await handle(response('n1', reportData)); // getLastNotificationResponse()
    await handle(response('n1', reportData)); // listener firing for the launch tap
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(reportHref);
  });

  it('opens a second, different push too', async () => {
    const { handle, navigate } = setup();
    await handle(response('n1', reportData));
    await handle(response('n2', { ...reportData, period: 'month', period_start: '2026-11-01', period_end: '2026-11-30' }));
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('ignores actions other than tapping the notification', async () => {
    const { handle, navigate, clearLastResponse } = setup();
    await handle(response('n1', reportData, 'expo.modules.notifications.actions.DISMISS'));
    expect(navigate).not.toHaveBeenCalled();
    expect(clearLastResponse).not.toHaveBeenCalled();
  });

  it('clears the last response only for report pushes', async () => {
    const { handle, navigate, clearLastResponse } = setup();
    await handle(response('reminder', {})); // the local daily reminder
    expect(clearLastResponse).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    await handle(response('n1', reportData));
    expect(clearLastResponse).toHaveBeenCalledTimes(1);
  });

  it('still navigates when clearing is unavailable', async () => {
    const navigate = jest.fn();
    const handle = createReportPushHandler({
      getUserId: async () => 7,
      navigate,
      clearLastResponse: () => { throw new Error('unavailable'); },
    });
    await handle(response('n1', reportData));
    expect(navigate).toHaveBeenCalledWith(reportHref);
  });

  it('ignores a null response', async () => {
    const { handle, navigate } = setup();
    await handle(null);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not open a report that belongs to another signed-in account', async () => {
    const { handle, navigate } = setup(8);
    await handle(response('n1', reportData));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens old pushes without user_id, and when the signed-in user is unknown', async () => {
    const { user_id: _omit, ...oldData } = reportData;
    const a = setup(8);
    await a.handle(response('n1', oldData));
    expect(a.navigate).toHaveBeenCalledWith(reportHref);

    const b = setup(null);
    await b.handle(response('n1', reportData));
    expect(b.navigate).toHaveBeenCalledWith(reportHref);
  });
});

describe('pushIsForAnotherUser', () => {
  it('only rejects a known, different user', () => {
    expect(pushIsForAnotherUser({ user_id: 1 }, 2)).toBe(true);
    expect(pushIsForAnotherUser({ user_id: 1 }, 1)).toBe(false);
    // FCM on Android delivers data values as strings.
    expect(pushIsForAnotherUser({ user_id: '1' }, 2)).toBe(true);
    expect(pushIsForAnotherUser({ user_id: '2' }, 2)).toBe(false);
    expect(pushIsForAnotherUser({ user_id: 'abc' }, 2)).toBe(false);
    expect(pushIsForAnotherUser({ user_id: '' }, 2)).toBe(false);
    expect(pushIsForAnotherUser({}, 2)).toBe(false);
    expect(pushIsForAnotherUser({ user_id: 1 }, null)).toBe(false);
    expect(pushIsForAnotherUser(undefined, 2)).toBe(false);
  });
});
