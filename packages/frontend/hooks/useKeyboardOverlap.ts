import { RefObject, useEffect, useState } from 'react';
import { Keyboard, KeyboardEvent, Platform, View } from 'react-native';

/**
 * How many dp of the given view the software keyboard currently covers (0 when
 * it is hidden).
 *
 * Edge-to-edge is always on (Expo SDK 54), so on Android the window no longer
 * shrinks when the keyboard opens — every screen and modal has to make room
 * itself. The overlap is measured in window coordinates against the
 * keyboard's top edge, so it is right whether the view sits under a stack
 * header, fills a modal, or is a centred dialog: no per-screen offsets.
 */
export function useKeyboardOverlap(ref: RefObject<View | null>): number {
  const [overlap, setOverlap] = useState(0);

  useEffect(() => {
    // iOS announces the keyboard before it animates in; Android only after.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: KeyboardEvent) => {
      const keyboardTop = e.endCoordinates.screenY;
      const node = ref.current;
      if (!node) {
        setOverlap(e.endCoordinates.height);
        return;
      }
      node.measureInWindow((_x, y, _width, height) => {
        setOverlap(Math.max(0, Math.round(y + height - keyboardTop)));
      });
    };

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, () => setOverlap(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [ref]);

  return overlap;
}
