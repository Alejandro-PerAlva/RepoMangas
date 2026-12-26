import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterSheet, countActiveFilters } from '../../src/components/FilterSheet';
import { Cover, Empty, ErrorBanner, IconBtn, SearchInput, SegmentedControl } from '../../src/components/ui';
import { C, R, S, T } from '../../src/theme';
import { DEFAULT_FILTERS, applyFilters, eur, fmtDate, isOut } from '../../src/lib/filters';
import { matches } from '../../src/lib/search';
import { tap } from '../../src/lib/actions';
import { useToday } from '../../src/lib/useToday';
import type { WishlistVolume } from '../../src/types';

type Mode = 'editions' | 'volumes';
type VolRow = { k: string; header?: string; v?: WishlistVolume };

export default function Deseos() {
  const focused = useIsFocused();
  const today = useToday();
  const [mode, setMode] = useState<Mode>('editions');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [buying, setBuying] = useState<Set<number>>(() => new Set());

  const { data: all, loading: edLoading, error: edError, refetch: refetchEd } = useQuery(
    repo.listWishedEditions,
    [],
    [],
    ['editions', 'volumes'],
    focused,
  );
  const { data: vols, loading: volLoading, error: volError, refetch: refetchVol } = useQuery(
    repo.listWishlist,
    [],
    [] as WishlistVolume[],
    ['editions', 'volumes'],
    focused,
  );

  const list = useMemo(() => applyFilters(all, filters, q, { priceField: 'wish_price' }), [all, filters, q]);

  const allowedIds = useMemo(
    () => new Set(applyFilters(all, filters, '', { priceField: 'wish_price' }).map((e) => e.id)),
    [all, filters],
  );

  const filteredVols = useMemo(() => {
    const s = q.trim();
    return vols.filter(
      (v) => allowedIds.has(v.edition_id) && (!s || matches(`${v.edition_name} ${v.title} ${v.publisher ?? ''}`, s)),
    );
  }, [vols, allowedIds, q]);

  const volRows = useMemo<VolRow[]>(() => {
    if (mode !== 'volumes') return [];
    const nowList = filteredVols.filter((v) => isOut(v, today));
    const soonList = filteredVols.filter((v) => !isOut(v, today));
    const out: VolRow[] = [];
    if (nowList.length) {
      const sum = nowList.reduce((acc, v) => acc + (v.price ?? 0), 0);
      out.push({ k: 'h-now', header: `Ya a la venta (${nowList.length}) · ${eur(sum)}` });
      nowList.forEach((v) => out.push({ k: 'v' + v.id, v }));
    }
    if (soonList.length) {
      const sum = soonList.reduce((acc, v) => acc + (v.price ?? 0), 0);
      out.push({ k: 'h-soon', header: `En preparación (${soonList.length}) · ${eur(sum)}` });
      soonList.forEach((v) => out.push({ k: 'v' + v.id, v }));
    }
    return out;
  }, [mode, filteredVols, today]);

  const summary = useMemo(() => {
    if (mode === 'volumes') {
      const edCount = new Set(filteredVols.map((v) => v.edition_id)).size;
      const sumPrice = filteredVols.reduce((acc, v) => acc + (v.price ?? 0), 0);
      return { collections: edCount, volumes: filteredVols.length, price: sumPrice };
    }
    return {
      collections: list.length,
      volumes: list.reduce((t, e) => t + e.wish_count, 0),
      price: list.reduce((t, e) => t + e.wish_price, 0),
    };
  }, [mode, filteredVols, list]);

  const markBought = async (v: WishlistVolume) => {
    if (buying.has(v.id)) return;
    tap();
    setBuying((prev) => new Set(prev).add(v.id));
    try {
      await repo.setVolumeFlag(v.id, 'owned', true);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : String(e));
    } finally {
      setBuying((prev) => {
        const next = new Set(prev);
        next.delete(v.id);
        return next;
      });
    }
  };

  const error = edError || volError;
  const retry = () => {
    refetchEd();
    refetchVol();
  };
  const loading = (mode === 'editions' ? edLoading : volLoading) && all.length === 0;
  const activeCount = countActiveFilters(filters, false);

  return (
    <View style={s.screen}>
      <View style={s.fixedTop}>
        {error ? <ErrorBanner text="No se pudo cargar tu lista de deseos." onRetry={retry} /> : null}
        {all.length > 0 ? (
          <>
            <View style={s.summaryBar}>
              <View>
                <Text style={s.summaryPrice}>{eur(summary.price)}</Text>
                <Text style={s.summaryMeta}>
                  {summary.collections} {summary.collections === 1 ? 'colección' : 'colecciones'} · {summary.volumes}{' '}
                  {summary.volumes === 1 ? 'tomo pendiente' : 'tomos pendientes'}
                </Text>
              </View>
            </View>
            <View style={s.segWrap}>
              <SegmentedControl
                options={[
                  { key: 'editions', label: 'Colecciones' },
                  { key: 'volumes', label: `Tomos (${filteredVols.length})` },
                ]}
                value={mode}
                onChange={setMode}
              />
            </View>
            <View style={s.toolbar}>
              <SearchInput value={q} onChangeText={setQ} placeholder="Buscar en deseos…" style={s.searchFlex} />
              <IconBtn
                icon="options-outline"
                onPress={() => setFilterOpen(true)}
                badge={activeCount}
                active={activeCount > 0 || filters.sort !== 'alpha'}
                accessibilityLabel="Filtros y orden"
              />
            </View>
          </>
        ) : null}
      </View>

      {mode === 'volumes' ? (
        <FlashList
          data={volRows}
          keyExtractor={(r) => r.k}
          getItemType={(r) => (r.header ? 'h' : 'v')}
          contentContainerStyle={s.listContent}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={C.accent} style={s.loader} />
            ) : (
              <Empty
                icon="star-outline"
                text={vols.length ? 'Ningún tomo coincide con los filtros o la búsqueda.' : 'Tu lista de deseos está vacía.'}
              />
            )
          }
          renderItem={({ item }) => {
            if (item.header) {
              return <Text style={s.groupHeader}>{item.header}</Text>;
            }
            const v = item.v!;
            const out = isOut(v, today);
            const busy = buying.has(v.id);
            return (
              <View style={s.volRow}>
                <Pressable
                  onPress={() => router.push(`/edition/${v.edition_id}`)}
                  style={({ pressed }) => [s.volMain, pressed && { opacity: 0.72 }]}
                  accessibilityRole="button"
                  accessibilityLabel={v.title}
                >
                  <Cover uri={v.cover_url} style={s.cover} />
                  <View style={s.volBody}>
                    <Text style={s.volTitle} numberOfLines={2}>
                      {v.title}
                    </Text>
                    <Text style={s.volSub} numberOfLines={1}>
                      {v.edition_name}{v.publisher ? ` · ${v.publisher}` : ''}
                    </Text>
                    <Text style={[s.volDate, { color: out ? C.green : C.amber }]} numberOfLines={1}>
                      {fmtDate(v.release_date, v.release_date_approx)}{v.price != null ? ` · ${eur(v.price)}` : ''}
                    </Text>
                  </View>
                </Pressable>
                {out ? (
                  <Pressable
                    onPress={() => markBought(v)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={`Marcar ${v.title} como comprado`}
                    style={({ pressed }) => [s.tengoBtn, pressed && { opacity: 0.75 }]}
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color={C.accent} />
                    ) : (
                      <Text style={s.tengoT}>Tengo</Text>
                    )}
                  </Pressable>
                ) : null}
              </View>
            );
          }}
        />
      ) : (
        <FlashList
          data={list}
          keyExtractor={(e) => String(e.id)}
          renderItem={({ item }) => <EditionRow e={item} wish />}
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={C.accent} style={s.loader} />
            ) : (
              <Empty
                icon="star-outline"
                text={
                  all.length > 0
                    ? 'Ninguna colección coincide con los filtros o la búsqueda.'
                    : 'Tu lista de deseos está vacía. Pulsa «Deseo» en la ficha de una colección para añadirla.'
                }
              />
            )
          }
          contentContainerStyle={s.listContent}
          keyboardShouldPersistTaps="handled"
        />
      )}

      <FilterSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        source={all}
        showState={false}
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
  summaryBar: {
    paddingHorizontal: S.lg,
    paddingTop: S.sm,
    paddingBottom: S.xs,
  },
  summaryPrice: { ...T.display, color: C.text },
  summaryMeta: { ...T.caption, color: C.dim, marginTop: 2 },
  segWrap: { paddingHorizontal: S.lg, marginTop: S.xs },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: S.sm,
    paddingHorizontal: S.lg,
    marginTop: S.sm,
  },
  searchFlex: { flex: 1 },
  groupHeader: {
    ...T.badge,
    color: C.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: S.lg,
    paddingTop: S.lg,
    paddingBottom: S.xs,
  },
  volRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  volMain: { flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: S.md },
  cover: { width: 50, height: 75 },
  volBody: { flex: 1, marginLeft: S.md },
  volTitle: { ...T.card, color: C.text },
  volSub: { ...T.caption, color: C.dim, marginTop: 3 },
  volDate: { ...T.caption, fontWeight: '600', marginTop: 2 },
  tengoBtn: {
    minHeight: 44,
    minWidth: 78,
    paddingHorizontal: S.md,
    borderRadius: R.md,
    backgroundColor: C.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tengoT: { ...T.label, color: C.text, fontWeight: '700' },
  loader: { marginTop: S.xxl },
  listContent: { paddingBottom: S.xxl },
});
