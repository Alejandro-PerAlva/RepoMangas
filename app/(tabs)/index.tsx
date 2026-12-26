import React, { memo, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterSheet, countActiveFilters } from '../../src/components/FilterSheet';
import { Cover, Empty, ErrorBanner, IconBtn, SearchInput, SectionTitle } from '../../src/components/ui';
import { C, R, S, T } from '../../src/theme';
import {
  DEFAULT_FILTERS,
  STATE_LABELS,
  applyFilters,
  hasActiveFilters,
  progress,
  type CollState,
} from '../../src/lib/filters';
import { tap } from '../../src/lib/actions';
import type { ContinueItem, EditionSummary } from '../../src/types';

type ViewMode = 'grid' | 'list';

const STATE_SHORT: Record<CollState, string> = {
  all: 'Todas',
  gaps: 'Con huecos',
  uptodate: 'Al día',
  complete: 'Completas',
  unread: 'Por leer',
};

const EditionGridTile = memo(function EditionGridTile({ e }: { e: EditionSummary }) {
  const total = Math.max(e.vol_count, e.total_es ?? 0);
  const pct = Math.min(100, Math.max(0, progress(e) * 100));
  return (
    <Pressable
      onPress={() => router.push(`/edition/${e.id}`)}
      accessibilityRole="button"
      accessibilityLabel={e.name}
      style={({ pressed }) => [s.gridTile, pressed && { opacity: 0.78 }]}
    >
      <View style={s.gridFrame}>
        <Cover uri={e.cover_url} style={s.gridCover} />
        <View style={s.gridBadge}>
          <Text style={s.gridBadgeT}>
            {e.owned_count}/{total || '?'}
          </Text>
        </View>
        {e.followed ? (
          <View style={s.gridStar}>
            <Ionicons name="star" size={10} color={C.amber} />
          </View>
        ) : null}
        <View style={s.gridTrack}>
          <View style={[s.gridFill, { width: `${pct}%` }]} />
        </View>
      </View>
      <Text style={s.gridTitle} numberOfLines={2}>
        {e.name}
      </Text>
    </Pressable>
  );
});

export default function Collection() {
  const focused = useIsFocused();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => {
    repo.getMeta('collection_view').then((v) => {
      if (v === 'list' || v === 'grid') setViewMode(v);
    }).catch(() => {});
  }, []);

  const toggleView = () => {
    tap();
    const next: ViewMode = viewMode === 'grid' ? 'list' : 'grid';
    setViewMode(next);
    repo.setMeta('collection_view', next).catch(() => {});
  };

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
  const activeFacets = countActiveFilters(filters, false);

  const markRead = (item: ContinueItem) => {
    tap();
    repo.setVolumeFlag(item.volume_id, 'read', true).catch((e) => Alert.alert('Error', String(e?.message ?? e)));
  };

  const continueCarousel = showContinue ? (
    <View style={s.carouselWrap}>
      <SectionTitle style={s.carouselTitle}>Seguir leyendo</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.carouselList}>
        {cont.slice(0, 15).map((item) => (
          <View key={item.volume_id} style={s.contCard}>
            <Pressable
              onPress={() => router.push(`/edition/${item.edition_id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, tomo ${item.number}`}
              style={({ pressed }) => [pressed && { opacity: 0.78 }]}
            >
              <View style={s.contCoverWrap}>
                <Cover uri={item.cover_url} style={s.contCover} />
                <View style={s.contNum}>
                  <Text style={s.contNumT}>#{item.number}</Text>
                </View>
              </View>
              <Text style={s.contName} numberOfLines={1}>
                {item.name}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => markRead(item)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={`Marcar ${item.name} tomo ${item.number} como leído`}
              style={({ pressed }) => [s.contReadBtn, pressed && { opacity: 0.75 }]}
            >
              <Ionicons name="checkmark" size={14} color={C.green} />
              <Text style={s.contReadT}>Leído</Text>
            </Pressable>
          </View>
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
            <View style={s.toolbar}>
              <SearchInput value={q} onChangeText={setQ} placeholder="Buscar en tu colección…" style={s.searchFlex} />
              <IconBtn
                icon={viewMode === 'grid' ? 'list-outline' : 'grid-outline'}
                onPress={toggleView}
                accessibilityLabel={viewMode === 'grid' ? 'Cambiar a vista lista' : 'Cambiar a vista rejilla'}
              />
              <IconBtn
                icon="options-outline"
                onPress={() => setFilterOpen(true)}
                badge={activeFacets}
                active={activeFacets > 0 || filters.sort !== 'alpha'}
                accessibilityLabel="Filtros y orden"
              />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.stateTabs}>
              {(Object.keys(STATE_LABELS) as CollState[]).map((k) => {
                const active = filters.state === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => setFilters({ ...filters, state: k })}
                    style={({ pressed }) => [s.stateTab, active && s.stateTabActive, pressed && { opacity: 0.75 }]}
                  >
                    <Text style={[s.stateTabT, active && s.stateTabTActive]}>{STATE_SHORT[k]}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Text style={s.count}>
              {list.length} {list.length === 1 ? 'serie' : 'series'} · {totalOwned} {totalOwned === 1 ? 'tomo' : 'tomos'}
            </Text>
          </>
        ) : null}
      </View>

      <FlashList
        key={viewMode}
        data={list}
        numColumns={viewMode === 'grid' ? 3 : 1}
        keyExtractor={(e) => String(e.id)}
        renderItem={({ item }) => (viewMode === 'grid' ? <EditionGridTile e={item} /> : <EditionRow e={item} />)}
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
        contentContainerStyle={viewMode === 'grid' ? s.gridList : s.flatList}
        keyboardShouldPersistTaps="handled"
      />

      <FilterSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        source={all}
        showState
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
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: S.sm,
    paddingHorizontal: S.lg,
    paddingTop: S.xs,
  },
  searchFlex: { flex: 1 },
  stateTabs: {
    paddingHorizontal: S.lg,
    paddingTop: S.sm,
    gap: S.xs,
  },
  stateTab: {
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.pill,
  },
  stateTabActive: { backgroundColor: C.card2 },
  stateTabT: { ...T.label, color: C.muted },
  stateTabTActive: { color: C.text, fontWeight: '700' },
  count: {
    ...T.caption,
    color: C.muted,
    paddingHorizontal: S.lg,
    paddingTop: S.xs,
  },
  carouselWrap: { marginBottom: S.sm },
  carouselTitle: { marginTop: S.md, paddingHorizontal: S.lg },
  carouselList: { paddingHorizontal: S.lg, gap: S.md },
  contCard: { width: 96 },
  contCoverWrap: { position: 'relative' },
  contCover: { width: 96, height: 144 },
  contNum: {
    position: 'absolute',
    left: S.xs,
    top: S.xs,
    backgroundColor: C.badgeBg,
    paddingHorizontal: S.xs,
    paddingVertical: 2,
    borderRadius: R.xs,
  },
  contNumT: { ...T.badge, color: C.onAccent },
  contName: { ...T.micro, color: C.text, marginTop: S.xs },
  contReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: S.xs,
    minHeight: 34,
    borderRadius: R.sm,
    backgroundColor: C.greenSoft,
  },
  contReadT: { ...T.micro, color: C.green, fontWeight: '700' },
  gridList: { paddingHorizontal: S.md, paddingTop: S.sm, paddingBottom: S.xxl },
  flatList: { paddingBottom: S.xxl },
  gridTile: { flex: 1, padding: S.xs },
  gridFrame: {
    aspectRatio: 2 / 3,
    borderRadius: R.sm,
    overflow: 'hidden',
    backgroundColor: C.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  gridCover: { width: '100%', height: '100%', borderRadius: 0, borderWidth: 0 },
  gridBadge: {
    position: 'absolute',
    left: S.xs,
    bottom: S.xs + 3,
    backgroundColor: C.badgeBg,
    paddingHorizontal: S.xs,
    paddingVertical: 2,
    borderRadius: R.xs,
  },
  gridBadgeT: { ...T.badge, color: C.text },
  gridStar: {
    position: 'absolute',
    right: S.xs,
    top: S.xs,
    backgroundColor: C.badgeBg,
    borderRadius: R.pill,
    padding: 4,
  },
  gridTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: C.badgeBg,
  },
  gridFill: { height: '100%', backgroundColor: C.accent },
  gridTitle: { ...T.micro, color: C.text, marginTop: S.xs },
  loader: { marginTop: S.xxl },
});
