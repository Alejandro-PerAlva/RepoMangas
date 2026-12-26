import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterBar } from '../../src/components/FilterBar';
import { Chip, Cover, Empty, ErrorBanner, SearchInput } from '../../src/components/ui';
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

  // Colecciones filtradas con FilterBar + q (para modo Por colección)
  const list = useMemo(() => applyFilters(all, filters, q, { priceField: 'wish_price' }), [all, filters, q]);

  // IDs de colecciones que pasan los filtros de FilterBar (sin q) para aplicarlos también en modo Por tomos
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

  // Resumen coherente con el modo activo y los filtros aplicados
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

  return (
    <View style={s.screen}>
      <View style={s.fixedTop}>
        {error ? <ErrorBanner text="No se pudo cargar tu lista de deseos." onRetry={retry} /> : null}
        {all.length > 0 ? (
          <>
            <Text style={s.summary}>
              {summary.collections} {summary.collections === 1 ? 'colección' : 'colecciones'} · {summary.volumes}{' '}
              {summary.volumes === 1 ? 'tomo' : 'tomos'} · {eur(summary.price)}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.modeRow}>
              <Chip label="Por colección" icon="albums" active={mode === 'editions'} onPress={() => setMode('editions')} />
              <Chip label={`Por tomos (${filteredVols.length})`} icon="book" active={mode === 'volumes'} onPress={() => setMode('volumes')} />
            </ScrollView>
            <SearchInput value={q} onChangeText={setQ} placeholder="Buscar en deseos…" />
            <FilterBar filters={filters} onChange={setFilters} source={all} showState={false} />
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
              <Pressable
                onPress={() => router.push(`/edition/${v.edition_id}`)}
                style={({ pressed }) => [s.volRow, pressed && s.rowPressed]}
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
                {out ? (
                  <Chip label={busy ? '…' : 'Tengo'} icon="library" disabled={busy} onPress={() => markBought(v)} />
                ) : null}
              </Pressable>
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
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  fixedTop: { paddingBottom: S.xxs },
  summary: {
    ...T.section,
    color: C.text,
    paddingHorizontal: S.md,
    paddingTop: S.sm,
    paddingBottom: S.xxs,
  },
  modeRow: {
    paddingHorizontal: S.md,
    paddingVertical: S.xxs,
    alignItems: 'center',
    gap: S.sm,
  },
  groupHeader: {
    ...T.body,
    fontWeight: '800',
    color: C.accent,
    paddingHorizontal: S.md,
    paddingTop: S.md,
    paddingBottom: S.xxs,
  },
  volRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    marginHorizontal: S.md,
    marginVertical: S.xxs,
    padding: S.md,
    borderRadius: R.lg,
  },
  rowPressed: { borderColor: C.borderStrong, opacity: 0.9 },
  cover: { width: 46, height: 68 },
  volBody: { flex: 1, marginLeft: S.md, marginRight: S.sm },
  volTitle: { ...T.body, fontWeight: '700', color: C.text },
  volSub: { ...T.caption, color: C.dim, marginTop: 2 },
  volDate: { ...T.caption, fontWeight: '600', marginTop: 2 },
  loader: { marginTop: S.xxl },
  listContent: { paddingBottom: S.xxl },
});
