import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensureAuthor } from '../../src/services/scraper';
import { Cover, Empty, ErrorBanner } from '../../src/components/ui';
import { C } from '../../src/theme';

export default function AuthorScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const validId = Number.isInteger(id) && id > 0;
  const [loading, setLoading] = useState(validId);
  const [err, setErr] = useState(false);

  const { data: items } = useQuery(() => (validId ? repo.listAuthorEditions(id) : Promise.resolve([])), [id, validId], [], ['authors']);
  const { data: name } = useQuery(() => (validId ? repo.getAuthorName(id) : Promise.resolve(null)), [id, validId], null as string | null, ['authors']);

  const load = useCallback(
    async (force = false) => {
      if (!validId) return;
      setLoading(true);
      setErr(false);
      try {
        await ensureAuthor(id, force);
      } catch {
        setErr(true);
      } finally {
        setLoading(false);
      }
    },
    [id, validId]
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!validId) {
    return (
      <View style={{ flex: 1 }}>
        <Stack.Screen options={{ title: 'Autor' }} />
        <Empty text="Enlace de autor no válido." />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: name ?? 'Autor' }} />
      {err ? <ErrorBanner text="Sin conexión: mostrando obras guardadas." onRetry={() => load(true)} /> : null}
      <FlashList
        data={items}
        numColumns={3}
        keyExtractor={(i) => String(i.id)}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/edition/${item.id}`)} style={{ flex: 1, padding: 5 }}>
            <Cover uri={item.cover_url} style={{ width: '100%', aspectRatio: 0.68 }} />
            <Text style={{ color: C.text, fontSize: 11, marginTop: 4 }} numberOfLines={2}>
              {item.name}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={<Empty text={loading ? 'Cargando obras…' : err ? 'Sin conexión' : 'Sin obras'} />}
        contentContainerStyle={{ padding: 7 }}
      />
    </View>
  );
}
