import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router, useRootNavigationState, Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { reportHrefFromPush } from '@/utils/reportPush';

/**
 * Notifications already acted on, by request identifier. Module scope so it
 * survives the tabs layout remounting (logout → login) in the same process:
 * the same tap must never open the report twice.
 */
const handled = new Set<string>();

function handleResponse(response: Notifications.NotificationResponse | null): void {
  if (!response) return;
  // Tapping the notification body; the app defines no other actions.
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;

  const id = response.notification.request.identifier;
  if (handled.has(id)) return;
  handled.add(id);

  const href = reportHrefFromPush(response.notification.request.content.data);
  // Forget the response so a later remount does not replay it. Only for
  // report pushes: other taps (the daily reminder) are left as they were.
  if (!href) return;
  try {
    Notifications.clearLastNotificationResponse();
  } catch {
    // Older native module without the clear call: the `handled` set still guards.
  }
  router.push(href as Href);
}

/**
 * Open the report a "report is ready" push is about when it is tapped.
 *
 * Mounted in the authenticated tabs layout, so a tap that launched the app
 * while signed out is acted on right after sign-in, once there is a session
 * to fetch the report with.
 *  - cold start: the tap that launched the app is read with
 *    `getLastNotificationResponse()` once navigation is ready;
 *  - app in background / foreground: `addNotificationResponseReceivedListener`.
 * Both paths go through `handleResponse`, which de-duplicates by
 * notification id — on some platforms the listener also reports the launch tap.
 */
export function useReportPushNavigation(): void {
  const navReady = !!useRootNavigationState()?.key;

  useEffect(() => {
    if (Platform.OS === 'web' || !navReady) return;

    try {
      handleResponse(Notifications.getLastNotificationResponse());
    } catch (e) {
      console.warn('Could not read the notification that opened the app:', e);
    }

    const sub = Notifications.addNotificationResponseReceivedListener(handleResponse);
    return () => sub.remove();
  }, [navReady]);
}
