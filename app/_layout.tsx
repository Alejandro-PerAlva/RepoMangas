import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../src/theme';
import { getDb } from '../src/db/client';
import { purgeUnusedEditions } from '../src/db/repo';
import { resolveLegacyEditions, syncNovedades } from '../src/services/scraper';
import { ErrorBoundary } from '../src/components/ui';

export default function RootLayout() {
  const insets = useSafeAreaInsets();
  const padded = { backgroundColor: C.bg, paddingBottom: insets.bottom };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await getDb();
      } catch {
        return;
      }
      if (!alive) return;
      await purgeUnusedEditions().catch(() => {});
      if (!alive) return;
      await resolveLegacyEditions().catch(() => {});
      if (!alive) return;
      await syncNovedades().catch(() => {});
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <ErrorBoundary>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: C.bg },
            headerTintColor: C.text,
            contentStyle: { backgroundColor: C.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="edition/[id]" options={{ title: '', contentStyle: padded }} />
          <Stack.Screen name="author/[id]" options={{ title: 'Autor', contentStyle: padded }} />
          <Stack.Screen name="publisher/[id]" options={{ title: 'Editorial', contentStyle: padded }} />
        </Stack>
      </View>
    </ErrorBoundary>
  );
}
