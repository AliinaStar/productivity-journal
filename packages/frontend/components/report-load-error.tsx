import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

/** A report screen's state when the report could not be fetched (offline, timeout, server error). */
export function ReportLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={s.wrap}>
      <Text style={s.text}>{t('summary.reportLoadFailed')}</Text>
      <Pressable style={s.button} onPress={onRetry} accessibilityRole="button">
        <Text style={s.buttonText}>{t('summary.retry')}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', paddingTop: 60, paddingHorizontal: 32, backgroundColor: '#F5F4F0' },
  text: { textAlign: 'center', color: '#888780', fontSize: 14, lineHeight: 20 },
  button: { marginTop: 16, backgroundColor: '#7F77DD', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 22 },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});
