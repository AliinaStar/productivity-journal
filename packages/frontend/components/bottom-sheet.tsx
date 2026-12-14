import { ReactNode, useRef } from 'react';
import { Modal, Pressable, ScrollView, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsive } from '@/hooks/useResponsive';
import { useKeyboardOverlap } from '@/hooks/useKeyboardOverlap';

// Shared shell for the app's modals (record entry, new goal, ...): dimmed
// backdrop that closes on tap, content that doesn't. On phones it's a
// bottom sheet that slides up; on tablets a centred dialog that fades in —
// a full-width sheet reads as awkward on a wide screen.
//
// Keyboard: the modal is edge-to-edge on Android, so nothing resizes it when
// the keyboard opens. The container makes room for the keyboard itself (see
// useKeyboardOverlap) and the sheet keeps the same bottom gap whether it sits
// on the navigation bar or on the keyboard.
export function BottomSheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { isTablet } = useResponsive();
  const insets = useSafeAreaInsets();
  const ref = useRef<View>(null);
  const keyboard = useKeyboardOverlap(ref, visible);

  if (isTablet) {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View ref={ref} style={[s.fill, s.centerDim, { paddingTop: insets.top, paddingBottom: keyboard }]}>
          <Pressable style={s.centerBackdrop} onPress={onClose}>
            <Pressable style={s.dialog} onPress={() => {}}>
              <ScrollView style={s.body} contentContainerStyle={s.dialogContent} keyboardShouldPersistTaps="handled" bounces={false}>
                {children}
              </ScrollView>
            </Pressable>
          </Pressable>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/* The dim lives on the container so the strip behind the keyboard is
          dimmed too while the keyboard animates in. */}
      <View ref={ref} style={[s.fill, s.dim, { paddingTop: insets.top, paddingBottom: keyboard }]}>
        <Pressable style={s.backdrop} onPress={onClose}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <View style={s.handle} />
            {/* Scrolls only when sheet + keyboard don't fit (landscape, small
                phones, a long note): the sheet is capped to the space between
                the status bar and the keyboard. Padding lives inside the
                scroll view so the buttons' shadows aren't clipped by it. */}
            <ScrollView
              style={s.body}
              contentContainerStyle={[s.sheetContent, { paddingBottom: SHEET_BOTTOM + (keyboard > 0 ? 0 : insets.bottom) }]}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
              {children}
            </ScrollView>
          </Pressable>
        </Pressable>
      </View>
    </Modal>
  );
}

const SHEET_BOTTOM = 22;

const s = StyleSheet.create({
  fill: { flex: 1 },
  dim: { backgroundColor: 'rgba(38,33,92,0.4)' },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#F8F7F3', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 8, maxHeight: '100%', flexShrink: 1 },
  sheetContent: { paddingHorizontal: 22 },
  body: { flexGrow: 0, flexShrink: 1 },
  handle: { width: 38, height: 4, borderRadius: 3, backgroundColor: '#D9D6CE', alignSelf: 'center', marginBottom: 16 },

  centerDim: { backgroundColor: 'rgba(38,33,92,0.42)' },
  centerBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 460, maxHeight: '100%', flexShrink: 1, backgroundColor: '#F8F7F3', borderRadius: 26, overflow: 'hidden' },
  dialogContent: { paddingHorizontal: 26, paddingTop: 24, paddingBottom: 26 },
});
