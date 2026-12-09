import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensurePublisher } from '../../src/services/scraper';
import { Cover, Empty, ErrorBanner, SearchInput } from '../../src/components/ui';
import { C } from '../../src/theme';
import { matches } from '../../src/lib/search';

export default function PublisherScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const validId = Number.isInteger(id) && id > 0;
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(validId);
  const [err, setErr] = useState(false);

  const { data: items } = useQuery(() => (validId ? repo.listPublisherEditions(id) : Promise.resolve([])), [id, validId], [], ['publishers']);
  const { data: pub } = useQuery(() => (validId ? repo.getPublisherName(id) : Promise.resolve(null)), [id, validId], null as string | null, ['publishers', 'editions']);

  const load = useCallback(
    async (force = false) => {
      if (!validId) return;
      setLoading(true);
      setErr(false);
      try {
        await ensurePublisher(id, force);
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

  const list = useMemo(() => (q.trim() ? items.filter((i) => matches(i.name, q)) : items), [items, q]);

  if (!validId) {
    return (
      <View style={{ flex: 1 }}>
        <Stack.Screen options={{ title: 'Editorial' }} />
        <Empty text="Enlace de editorial no válido." />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: pub ?? 'Editorial' }} />
      <SearchInput value={q} onChangeText={setQ} placeholder="Filtrar catálogo…" loading={loading} />
      {err ? <ErrorBanner text="Sin conexión: mostrando catálogo guardado." onRetry={() => load(true)} /> : null}
      <FlashList
        data={list}
        keyExtractor={(i) => String(i.id)}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/edition/${item.id}`)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: C.card,
              marginHorizontal: 12,
              marginVertical: 3,
              padding: 10,
              borderRadius: 10,
            }}
          >
            {item.cover_url ? <Cover uri={item.cover_url} style={{ width: 28, height: 40, marginRight: 10 }} /> : null}
            <Text style={{ color: C.text, flex: 1 }}>{item.name}</Text>
          </Pressable>
        )}
        ListEmptyComponent={<Empty text={loading ? 'Cargando catálogo…' : err ? 'Sin conexión' : 'Sin series'} />}
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}
