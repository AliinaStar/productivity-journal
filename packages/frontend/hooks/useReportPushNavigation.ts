import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router, useRootNavigationState, Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useSyncMeta } from '@/db/sync';
import { pushIsForAnotherUser, reportHrefFromPush } from '@/utils/reportPush';

interface HandlerDeps {
  /** The signed-in user's backend id, or null if not known. */
  getUserId: () => Promise<number | null>;
  navigate: (href: string) => void;
  clearLastResponse: () => void;
}

/**
 * Builds the tap handler. Its own `handled` set means one tap opens the report
 * once, however many times it is reported: the cold-start read and the
 * listener can both see the launch tap, and the tabs layout remounts on
 * logout → login.
 */
export function createReportPushHandler({ getUserId, navigate, clearLastResponse }: HandlerDeps) {
  const handled = new Set<string>();

  return async function handleResponse(
    response: Notifications.NotificationResponse | null,
  ): Promise<void> {
    if (!response) return;
    // Tapping the notification body; the app defines no other actions.
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

    const id = response.notification.request.identifier;
    if (handled.has(id)) return;
    handled.add(id);

    const data = response.notification.request.content.data;
    const href = reportHrefFromPush(data);
    // Only report pushes are ours to consume; other taps (the daily
    // reminder) are left exactly as they were.
    if (!href) return;
    try {
      clearLastResponse();
    } catch {
      // Older native module without the clear call: `handled` still guards.
    }

    let userId: number | null = null;
    try {
      userId = await getUserId();
    } catch {
      // Unknown user: do not block on it.
    }
    // A push still in the tray from an account that has since signed out.
    if (pushIsForAnotherUser(data, userId)) return;

    navigate(href);
  };
}

/** Module scope: shared by every mount of the hook, see `createReportPushHandler`. */
let sharedHandler: ReturnType<typeof createReportPushHandler> | null = null;

/**
 * Open the report a "report is ready" push is about when it is tapped.
 *
 * Mounted in the authenticated tabs layout, so a tap that launched the app
 * while signed out is acted on right after sign-in, once there is a session
 * to fetch the report with.
 *  - cold start: the tap that launched the app is read with
 *    `getLastNotificationResponse()` once navigation is ready;
 *  - app in background / foreground: `addNotificationResponseReceivedListener`.
 */
export function useReportPushNavigation(): void {
  const navReady = !!useRootNavigationState()?.key;
  const syncMeta = useSyncMeta();

  useEffect(() => {
    if (Platform.OS === 'web' || !navReady) return;

    if (!sharedHandler) {
      sharedHandler = createReportPushHandler({
        getUserId: () => syncMeta.getUserRemoteId(),
        // `navigate`, not `push`: tapping the push for the report already on
        // screen must not stack a second copy of it.
        navigate: href => router.navigate(href as Href),
        clearLastResponse: () => Notifications.clearLastNotificationResponse(),
      });
    }
    const handle = sharedHandler;

    try {
      void handle(Notifications.getLastNotificationResponse());
    } catch (e) {
      console.warn('Could not read the notification that opened the app:', e);
    }

    const sub = Notifications.addNotificationResponseReceivedListener(r => void handle(r));
    return () => sub.remove();
    // `syncMeta` is a new object every render; it only reads the SQLite
    // database, which outlives this layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navReady]);
}
