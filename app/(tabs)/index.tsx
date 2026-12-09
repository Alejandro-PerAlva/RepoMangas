import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterBar } from '../../src/components/FilterBar';
import { Cover, Empty, ErrorBanner, SearchInput, SectionTitle } from '../../src/components/ui';
import { C } from '../../src/theme';
import { DEFAULT_FILTERS, applyFilters } from '../../src/lib/filters';
import { tap } from '../../src/lib/actions';
import type { ContinueItem } from '../../src/types';

export default function Collection() {
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const { data: all, error, refetch } = useQuery(repo.listOwnedEditions, [], [], ['editions', 'volumes']);
  const { data: cont } = useQuery(repo.listContinue, [], [] as ContinueItem[], ['editions', 'volumes']);

  const list = useMemo(() => applyFilters(all, filters, q), [all, filters, q]);
  const totalOwned = useMemo(() => list.reduce((s, e) => s + e.owned_count, 0), [list]);

  const markRead = (item: ContinueItem) => {
    tap();
    repo.setVolumeFlag(item.volume_id, 'read', true).catch((e) => Alert.alert('Error', String(e?.message ?? e)));
  };

  const header = (
    <View>
      {error ? <ErrorBanner text="No se pudo cargar tu colección." onRetry={refetch} /> : null}
      {all.length > 0 ? (
        <SearchInput value={q} onChangeText={setQ} placeholder="Buscar en mi colección…" />
      ) : null}
      {all.length > 0 ? (
        <Text style={{ color: C.dim, fontSize: 12, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 2 }}>
          {list.length} {list.length === 1 ? 'serie' : 'series'} · {totalOwned} {totalOwned === 1 ? 'tomo' : 'tomos'}
        </Text>
      ) : null}
      {all.length > 0 ? <FilterBar filters={filters} onChange={setFilters} source={all} /> : null}
      {cont.length > 0 && !q.trim() && filters.state === 'all' ? (
        <View style={{ marginBottom: 4 }}>
          <SectionTitle>Seguir leyendo</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
            {cont.slice(0, 15).map((item) => (
              <Pressable
                key={item.volume_id}
                onPress={() => router.push(`/edition/${item.edition_id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, tomo ${item.number}`}
                style={{ width: 92, marginRight: 10 }}
              >
                <View style={{ position: 'relative' }}>
                  <Cover uri={item.cover_url} style={{ width: 92, height: 132 }} />
                  <View
                    style={{
                      position: 'absolute',
                      left: 4,
                      top: 4,
                      backgroundColor: '#000C',
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 6,
                    }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>#{item.number}</Text>
                  </View>
                  <Pressable
                    onPress={(ev) => {
                      ev.stopPropagation();
                      markRead(item);
                    }}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Marcar ${item.name} tomo ${item.number} como leído`}
                    style={{
                      position: 'absolute',
                      right: 4,
                      bottom: 4,
                      backgroundColor: C.green,
                      borderRadius: 12,
                      width: 24,
                      height: 24,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="checkmark" size={15} color="#111" />
                  </Pressable>
                </View>
                <Text style={{ color: C.text, fontSize: 11, fontWeight: '600', marginTop: 4 }} numberOfLines={2}>
                  {item.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );

  return (
    <FlashList
      data={list}
      keyExtractor={(e) => String(e.id)}
      renderItem={({ item }) => <EditionRow e={item} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <Empty
          text={
            all.length > 0
              ? 'Ninguna serie coincide con los filtros o la búsqueda.'
              : 'Tu colección está vacía. Busca una serie en Explorar y marca los tomos que tengas.'
          }
        />
      }
      contentContainerStyle={{ paddingBottom: 24 }}
      keyboardShouldPersistTaps="handled"
    />
  );
}
