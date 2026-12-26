import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterBar } from '../../src/components/FilterBar';
import { Cover, Empty, ErrorBanner, SearchInput, SectionTitle } from '../../src/components/ui';
import { C, R, S, T } from '../../src/theme';
import { DEFAULT_FILTERS, applyFilters, hasActiveFilters } from '../../src/lib/filters';
import { tap } from '../../src/lib/actions';
import type { ContinueItem } from '../../src/types';

export default function Collection() {
  const focused = useIsFocused();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const { data: all, loading, error, refetch } = useQuery(
    repo.listOwnedEditions,
    [],
    [],
    ['editions', 'volumes'],
    focused,
  );
  const { data: cont } = useQuery(
    repo.listContinue,
    [],
    [] as ContinueItem[],
    ['editions', 'volumes'],
    focused,
  );

  const list = useMemo(() => applyFilters(all, filters, q), [all, filters, q]);
  const totalOwned = useMemo(() => list.reduce((acc, e) => acc + e.owned_count, 0), [list]);
  const showContinue = cont.length > 0 && !q.trim() && !hasActiveFilters(filters);

  const markRead = (item: ContinueItem) => {
    tap();
    repo.setVolumeFlag(item.volume_id, 'read', true).catch((e) => Alert.alert('Error', String(e?.message ?? e)));
  };

  const continueCarousel = showContinue ? (
    <View style={s.carouselWrap}>
      <SectionTitle style={s.carouselTitle}>Seguir leyendo</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.carouselList}>
        {cont.slice(0, 15).map((item) => (
          <Pressable
            key={item.volume_id}
            onPress={() => router.push(`/edition/${item.edition_id}`)}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, tomo ${item.number}`}
            style={({ pressed }) => [s.card, pressed && { opacity: 0.82 }]}
          >
            <View style={s.coverWrap}>
              <Cover uri={item.cover_url} style={s.cover} />
              <View style={s.numBadge}>
                <Text style={s.numBadgeT}>#{item.number}</Text>
              </View>
              <Pressable
                onPress={(ev) => {
                  ev.stopPropagation();
                  markRead(item);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Marcar ${item.name} tomo ${item.number} como leído`}
                style={({ pressed }) => [s.readBtn, pressed && { opacity: 0.78 }]}
              >
                <Ionicons name="checkmark" size={15} color={C.onBright} />
              </Pressable>
            </View>
            <Text style={s.cardName} numberOfLines={2}>
              {item.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  ) : null;

  return (
    <View style={s.screen}>
      <View style={s.fixedTop}>
        {error ? <ErrorBanner text="No se pudo cargar tu colección." onRetry={refetch} /> : null}
        {all.length > 0 ? (
          <>
            <SearchInput value={q} onChangeText={setQ} placeholder="Buscar en mi colección…" />
            <Text style={s.count}>
              {list.length} {list.length === 1 ? 'serie' : 'series'} · {totalOwned} {totalOwned === 1 ? 'tomo' : 'tomos'}
            </Text>
            <FilterBar filters={filters} onChange={setFilters} source={all} />
          </>
        ) : null}
      </View>

      <FlashList
        data={list}
        keyExtractor={(e) => String(e.id)}
        renderItem={({ item }) => <EditionRow e={item} />}
        ListHeaderComponent={continueCarousel}
        ListEmptyComponent={
          loading && all.length === 0 ? (
            <ActivityIndicator color={C.accent} style={s.loader} />
          ) : (
            <Empty
              icon="library-outline"
              text={
                all.length > 0
                  ? 'Ninguna serie coincide con los filtros o la búsqueda.'
                  : 'Tu colección está vacía. Busca una serie en Explorar y marca los tomos que tengas.'
              }
            />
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
  fixedTop: { paddingBottom: S.xxs },
  count: {
    ...T.caption,
    color: C.dim,
    paddingHorizontal: S.md + 2,
    paddingTop: S.xxs,
    paddingBottom: 2,
  },
  carouselWrap: { marginBottom: S.xxs },
  carouselTitle: { marginTop: S.sm },
  carouselList: { paddingHorizontal: S.md, gap: S.sm + 2 },
  card: { width: 92 },
  coverWrap: { position: 'relative' },
  cover: { width: 92, height: 132 },
  numBadge: {
    position: 'absolute',
    left: S.xxs,
    top: S.xxs,
    backgroundColor: C.badgeBg,
    paddingHorizontal: S.xs,
    paddingVertical: 2,
    borderRadius: R.xs,
  },
  numBadgeT: { ...T.micro, fontWeight: '800', color: C.onAccent },
  readBtn: {
    position: 'absolute',
    right: S.xxs,
    bottom: S.xxs,
    backgroundColor: C.green,
    borderRadius: R.pill,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardName: { ...T.micro, color: C.text, marginTop: S.xxs },
  loader: { marginTop: S.xxl },
  listContent: { paddingBottom: S.xxl },
});
