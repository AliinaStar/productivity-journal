import { RefObject, useEffect, useState } from 'react';
import { Dimensions, Keyboard, KeyboardEvent, Platform, View } from 'react-native';

/**
 * How many dp of the given view the software keyboard currently covers (0 when
 * it is hidden).
 *
 * Edge-to-edge is always on (Expo SDK 54), so on Android the window no longer
 * shrinks when the keyboard opens — every screen and modal has to make room
 * itself. The overlap is measured in window coordinates against the
 * keyboard's top edge, so it is right whether the view sits under a stack
 * header, fills a modal, or is a centred dialog: no per-screen offsets.
 *
 * Pass `enabled = false` for always-mounted but hidden UI (closed sheets) so
 * it doesn't react to keyboards opened elsewhere.
 */
export function useKeyboardOverlap(ref: RefObject<View | null>, enabled = true): number {
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setOverlap(0);
      return;
    }

    // iOS announces the keyboard before it animates in; Android only after.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    // measureInWindow answers asynchronously: a hide (or a newer show) can
    // arrive before the answer, and a late result must not reapply padding.
    let seq = 0;
    let active = true;

    const onShow = (e: KeyboardEvent) => {
      const current = ++seq;
      const keyboardTop = e.endCoordinates.screenY;
      const node = ref.current;
      if (!node) {
        setOverlap(Math.max(0, e.endCoordinates.height));
        return;
      }
      node.measureInWindow((_x, y, _width, height) => {
        if (!active || current !== seq) return;
        setOverlap(Math.max(0, Math.round(y + height - keyboardTop)));
      });
    };

    const onHide = () => {
      seq++;
      setOverlap(0);
    };

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);
    // Android reports the keyboard only when it opens or closes, not when its
    // size changes, so after a rotation / window resize the measured overlap
    // would be stale. Close the keyboard instead; reopening it re-measures.
    const dimSub = Dimensions.addEventListener('change', () => {
      if (Keyboard.isVisible()) Keyboard.dismiss();
    });

    return () => {
      active = false;
      showSub.remove();
      hideSub.remove();
      dimSub.remove();
    };
  }, [ref, enabled]);

  return overlap;
}
