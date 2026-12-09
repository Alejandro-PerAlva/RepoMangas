import React, { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterBar } from '../../src/components/FilterBar';
import { Chip, Cover, Empty, ErrorBanner, SearchInput } from '../../src/components/ui';
import { C } from '../../src/theme';
import { DEFAULT_FILTERS, applyFilters, eur, fmtDate, isOut } from '../../src/lib/filters';
import { matches } from '../../src/lib/search';
import { tap } from '../../src/lib/actions';
import type { WishlistVolume } from '../../src/types';

type Mode = 'editions' | 'volumes';
type VolRow = { k: string; header?: string; v?: WishlistVolume };

export default function Deseos() {
  const [mode, setMode] = useState<Mode>('editions');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [buying, setBuying] = useState<Set<number>>(() => new Set());

  const { data: all, error, refetch } = useQuery(repo.listWishedEditions, [], [], ['editions', 'volumes']);
  const { data: vols } = useQuery(repo.listWishlist, [], [] as WishlistVolume[], ['editions', 'volumes']);

  const list = useMemo(() => applyFilters(all, filters, q, { priceField: 'wish_price' }), [all, filters, q]);
  const tomos = useMemo(() => list.reduce((t, e) => t + e.wish_count, 0), [list]);
  const total = useMemo(() => list.reduce((t, e) => t + e.wish_price, 0), [list]);

  const today = repo.todayISO();
  const volRows = useMemo<VolRow[]>(() => {
    if (mode !== 'volumes') return [];
    const s = q.trim();
    const filtered = s ? vols.filter((v) => matches(`${v.edition_name} ${v.title} ${v.publisher ?? ''}`, s)) : vols;
    const nowList = filtered.filter((v) => isOut(v, today));
    const soonList = filtered.filter((v) => !isOut(v, today));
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
  }, [mode, vols, q, today]);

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

  const topControls = (
    <View>
      {error ? <ErrorBanner text="No se pudo cargar tu lista de deseos." onRetry={refetch} /> : null}
      {all.length > 0 ? (
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '800', paddingHorizontal: 12, paddingTop: 12 }}>
          {list.length} {list.length === 1 ? 'colección' : 'colecciones'} · {tomos} tomos · {eur(total)}
        </Text>
      ) : null}
      {all.length > 0 ? (
        <View style={{ flexDirection: 'row', paddingHorizontal: 12, paddingTop: 8 }}>
          <Chip label="Por colección" icon="albums" active={mode === 'editions'} onPress={() => setMode('editions')} />
          <Chip label={`Por tomos (${vols.length})`} icon="book" active={mode === 'volumes'} onPress={() => setMode('volumes')} />
        </View>
      ) : null}
      {all.length > 0 ? <SearchInput value={q} onChangeText={setQ} placeholder="Buscar en deseos…" /> : null}
      {mode === 'editions' && all.length > 0 ? (
        <FilterBar filters={filters} onChange={setFilters} source={all} showState={false} />
      ) : null}
    </View>
  );

  if (mode === 'volumes') {
    return (
      <View style={{ flex: 1 }}>
        {topControls}
        <FlashList
          data={volRows}
          keyExtractor={(r) => r.k}
          getItemType={(r) => (r.header ? 'h' : 'v')}
          contentContainerStyle={{ paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Empty text={vols.length ? 'Ningún tomo coincide con la búsqueda.' : 'Tu lista de deseos está vacía.'} />
          }
          renderItem={({ item }) => {
            if (item.header) {
              return (
                <Text style={{ color: C.accent, fontWeight: '800', fontSize: 14, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 4 }}>
                  {item.header}
                </Text>
              );
            }
            const v = item.v!;
            const out = isOut(v, today);
            const busy = buying.has(v.id);
            return (
              <Pressable
                onPress={() => router.push(`/edition/${v.edition_id}`)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: C.card,
                  marginHorizontal: 12,
                  marginVertical: 4,
                  padding: 10,
                  borderRadius: 12,
                }}
              >
                <Cover uri={v.cover_url} style={{ width: 46, height: 68 }} />
                <View style={{ flex: 1, marginHorizontal: 12 }}>
                  <Text style={{ color: C.text, fontWeight: '700', fontSize: 14 }} numberOfLines={2}>
                    {v.title}
                  </Text>
                  <Text style={{ color: C.dim, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                    {v.edition_name}{v.publisher ? ` · ${v.publisher}` : ''}
                  </Text>
                  <Text style={{ color: out ? C.green : C.amber, fontSize: 12, marginTop: 2 }}>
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
      </View>
    );
  }

  return (
    <FlashList
      data={list}
      keyExtractor={(e) => String(e.id)}
      renderItem={({ item }) => <EditionRow e={item} wish />}
      ListHeaderComponent={topControls}
      ListEmptyComponent={
        <Empty
          text={
            all.length > 0
              ? 'Ninguna colección coincide con los filtros o la búsqueda.'
              : 'Tu lista de deseos está vacía. Pulsa «Deseo» en la ficha de una colección para añadirla.'
          }
        />
      }
      contentContainerStyle={{ paddingBottom: 24 }}
      keyboardShouldPersistTaps="handled"
    />
  );
}
