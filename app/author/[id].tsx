import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensureAuthor } from '../../src/services/scraper';
import { Cover, Empty, ErrorBanner } from '../../src/components/ui';
import { C, S, T } from '../../src/theme';

export default function AuthorScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const validId = Number.isInteger(id) && id > 0;
  const [loading, setLoading] = useState(validId);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState(false);

  const { data: items, loading: qLoading, error: qError, refetch } = useQuery(
    () => (validId ? repo.listAuthorEditions(id) : Promise.resolve([])),
    [id, validId],
    [],
    ['authors'],
  );
  const { data: name } = useQuery(
    () => (validId ? repo.getAuthorName(id) : Promise.resolve(null)),
    [id, validId],
    null as string | null,
    ['authors'],
  );

  const load = useCallback(
    async (force = false) => {
      if (!validId) return;
      if (force) setRefreshing(true);
      else setLoading(true);
      setErr(false);
      try {
        await ensureAuthor(id, force);
      } catch {
        setErr(true);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id, validId],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!validId) {
    return (
      <View style={s.screen}>
        <Stack.Screen options={{ title: 'Autor', headerShadowVisible: false }} />
        <Empty icon="person-outline" text="Enlace de autor no válido." />
      </View>
    );
  }

  const initialBusy = (loading || qLoading) && items.length === 0;

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: name ?? 'Autor', headerShadowVisible: false }} />
      {qError ? <ErrorBanner text="No se pudieron leer las obras guardadas." onRetry={refetch} /> : null}
      {err ? <ErrorBanner text="Sin conexión: mostrando obras guardadas." onRetry={() => load(true)} /> : null}
      <FlashList
        data={items}
        numColumns={3}
        keyExtractor={(i) => String(i.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={C.accent} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/edition/${item.id}`)}
            style={({ pressed }) => [s.tile, pressed && { opacity: 0.78 }]}
            accessibilityRole="button"
            accessibilityLabel={item.name}
          >
            <Cover uri={item.cover_url} style={s.cover} />
            <Text style={s.name} numberOfLines={2}>
              {item.name}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          initialBusy ? (
            <ActivityIndicator color={C.accent} style={s.loader} />
          ) : (
            <Empty icon="person-outline" text={err ? 'Sin conexión' : 'Sin obras'} />
          )
        }
        contentContainerStyle={s.listContent}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  tile: { flex: 1, padding: S.xs },
  cover: { width: '100%', aspectRatio: 2 / 3 },
  name: { ...T.micro, color: C.text, marginTop: S.xs },
  loader: { marginTop: S.xxl },
  listContent: { padding: S.md, paddingBottom: S.xxl },
});
