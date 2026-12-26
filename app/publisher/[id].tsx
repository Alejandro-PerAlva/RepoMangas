import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensurePublisher } from '../../src/services/scraper';
import { Cover, Empty, ErrorBanner, SearchInput } from '../../src/components/ui';
import { C, S, T } from '../../src/theme';
import { matches } from '../../src/lib/search';

export default function PublisherScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const validId = Number.isInteger(id) && id > 0;
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(validId);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState(false);

  const { data: items, loading: qLoading, error: qError, refetch } = useQuery(
    () => (validId ? repo.listPublisherEditions(id) : Promise.resolve([])),
    [id, validId],
    [],
    ['publishers'],
  );
  const { data: pub } = useQuery(
    () => (validId ? repo.getPublisherName(id) : Promise.resolve(null)),
    [id, validId],
    null as string | null,
    ['publishers', 'editions'],
  );

  const load = useCallback(
    async (force = false) => {
      if (!validId) return;
      if (force) setRefreshing(true);
      else setLoading(true);
      setErr(false);
      try {
        await ensurePublisher(id, force);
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

  const list = useMemo(() => (q.trim() ? items.filter((i) => matches(i.name, q)) : items), [items, q]);

  if (!validId) {
    return (
      <View style={s.screen}>
        <Stack.Screen options={{ title: 'Editorial', headerShadowVisible: false }} />
        <Empty icon="business-outline" text="Enlace de editorial no válido." />
      </View>
    );
  }

  const initialBusy = (loading || qLoading) && items.length === 0;

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: pub ?? 'Editorial', headerShadowVisible: false }} />
      <View style={s.fixedTop}>
        <View style={s.searchPad}>
          <SearchInput value={q} onChangeText={setQ} placeholder="Filtrar catálogo…" loading={loading} />
        </View>
        {qError ? <ErrorBanner text="No se pudo leer el catálogo guardado." onRetry={refetch} /> : null}
        {err ? <ErrorBanner text="Sin conexión: mostrando catálogo guardado." onRetry={() => load(true)} /> : null}
      </View>
      <FlashList
        data={list}
        keyExtractor={(i) => String(i.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={C.accent} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/edition/${item.id}`)}
            style={({ pressed }) => [s.row, pressed && s.rowPressed]}
            accessibilityRole="button"
            accessibilityLabel={item.name}
          >
            <Cover uri={item.cover_url} style={s.cover} />
            <Text style={s.name} numberOfLines={2}>
              {item.name}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={C.muted} />
          </Pressable>
        )}
        ListEmptyComponent={
          initialBusy ? (
            <ActivityIndicator color={C.accent} style={s.loader} />
          ) : (
            <Empty icon="business-outline" text={err ? 'Sin conexión' : q.trim() ? 'Sin resultados' : 'Sin series'} />
          )
        }
        contentContainerStyle={s.listContent}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  fixedTop: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
    paddingBottom: S.sm,
  },
  searchPad: { paddingHorizontal: S.lg, paddingTop: S.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: S.lg,
    paddingVertical: S.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  rowPressed: { backgroundColor: C.card },
  cover: { width: 50, height: 75 },
  name: { ...T.card, flex: 1, color: C.text, marginHorizontal: S.md },
  loader: { marginTop: S.xxl },
  listContent: { paddingBottom: S.xxl },
});
