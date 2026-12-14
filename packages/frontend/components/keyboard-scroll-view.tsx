import { useRef } from 'react';
import { ScrollView, ScrollViewProps, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap';

/**
 * Scrollable form screen that keeps its fields above the keyboard.
 *
 * While the keyboard is open the scroll view shrinks to the space above it,
 * so the focused field stays in view and the last button can still be
 * scrolled to. The bottom spacing is `bottomPadding` plus the navigation-bar
 * inset when the keyboard is closed (edge-to-edge draws the screen under the
 * bar), and just `bottomPadding` above the keyboard when it is open — the bar
 * is behind the keyboard then, so the gap looks the same either way.
 */
export function KeyboardScrollView({
  style,
  contentContainerStyle,
  bottomPadding = 24,
  children,
  ...rest
}: ScrollViewProps & { bottomPadding?: number }) {
  const insets = useSafeAreaInsets();
  const ref = useRef<View>(null);
  const overlap = useKeyboardOverlap(ref);

  return (
    <View ref={ref} style={[s.fill, style, { paddingBottom: overlap }]}>
      <ScrollView
        style={s.fill}
        keyboardShouldPersistTaps="handled"
        {...rest}
        contentContainerStyle={[
          contentContainerStyle,
          { paddingBottom: bottomPadding + (overlap > 0 ? 0 : insets.bottom) },
        ]}
      >
        {children}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
});
