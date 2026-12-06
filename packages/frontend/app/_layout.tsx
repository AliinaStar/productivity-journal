import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { migrateDb } from '@/db/schema';
import { useTranslation } from 'react-i18next';
import '@/i18n';
import { loadAppLanguage } from '@/utils/locale';

export default function RootLayout() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);

  // Apply the saved UI language before the first render so screens don't flash
  // in the device locale and then switch.
  useEffect(() => {
    loadAppLanguage().finally(() => setReady(true));
  }, []);

  if (!ready) return null;

  return (
    <SQLiteProvider databaseName="bcr.db" onInit={migrateDb}>
      <StatusBar style="auto" />
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="goal/[id]" options={{ title: t('goal.detailTitle') }} />
        <Stack.Screen name="goals" options={{ title: t('goals.title') }} />
        <Stack.Screen name="tour" options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="privacy" options={{ title: t('profile.privacyPolicy') }} />
        <Stack.Screen name="feedback" options={{ title: t('feedback.title') }} />
        {/* Without an explicit title the native header shows the raw route name (e.g. "summary/week/[period]").
            Settings already has its own heading in the body, so its header stays empty. */}
        <Stack.Screen name="settings" options={{ title: '' }} />
        <Stack.Screen name="goal/edit/[id]" options={{ title: t('goal.editTitle') }} />
        <Stack.Screen name="summary/week/[period]" options={{ title: t('report.weekTitle') }} />
        <Stack.Screen name="summary/month/[period]" options={{ title: t('report.monthTitle') }} />
        <Stack.Screen name="summary/year/[period]" options={{ title: t('report.yearTitle') }} />
      </Stack>
    </SQLiteProvider>
  );
}
