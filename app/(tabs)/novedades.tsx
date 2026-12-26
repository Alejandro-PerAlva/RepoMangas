import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { syncMonth } from '../../src/services/scraper';
import { markRelease, tap } from '../../src/lib/actions';
import { Cover, Empty, ErrorBanner, IconBtn, PickerModal, SegmentedControl } from '../../src/components/ui';
import { C, R, S, T } from '../../src/theme';
import { fmtDate } from '../../src/lib/filters';
import { useToday } from '../../src/lib/useToday';
import type { ReleaseItem } from '../../src/types';

type Row = { k: string; header?: string; r?: ReleaseItem };
type When = 'all' | 'shop' | 'soon';
type ReleaseStatus = 'shop' | 'approx' | 'soon';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const ymKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
const ymLabel = (k: string) => `${MONTH_NAMES[parseInt(k.slice(5), 10) - 1]} ${k.slice(0, 4)}`;

export default function Novedades() {
  const focused = useIsFocused();
  const today = useToday();
  const currentYm = today.slice(0, 7);

  const [tab, setTab] = useState<'mine' | 'all'>('mine');
  const [when, setWhen] = useState<When>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [ym, setYm] = useState(currentYm);
  const [pub, setPub] = useState<string | null>(null);
  const [pickMonth, setPickMonth] = useState(false);
  const [pickPub, setPickPub] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [marking, setMarking] = useState<Set<number>>(() => new Set());

  const shift = (d: number) => {
    const t = new Date(+ym.slice(0, 4), +ym.slice(5) - 1 + d, 1);
    setYm(ymKey(t.getFullYear(), t.getMonth() + 1));
    setPub(null);
  };

  const months = useMemo(() => {
    const [y, m] = currentYm.split('-').map(Number);
    return Array.from({ length: 49 }, (_, i) => {
      const t = new Date(y, m - 1 + 12 - i, 1);
      const k = ymKey(t.getFullYear(), t.getMonth() + 1);
      return { key: k, label: ymLabel(k) };
    });
  }, [currentYm]);

  const load = useCallback(
    async (force = false) => {
      setSyncing(true);
      setSyncError(false);
      try {
        await syncMonth(+ym.slice(0, 4), +ym.slice(5), force);
      } catch {
        setSyncError(true);
      }
      setSyncing(false);
    },
    [ym],
  );

  useEffect(() => {
    load();
  }, [load]);

  const { data: rel, loading: qLoading, error: qError, refetch } = useQuery(
    () => repo.listReleases(ym),
    [ym],
    [] as ReleaseItem[],
    ['releases', 'volumes', 'editions'],
    focused,
  );

  const releaseStatus = useCallback(
    (r: ReleaseItem): ReleaseStatus => {
      if (r.date_approx === 1) {
        const relYm = r.date.slice(0, 7);
        if (relYm < currentYm || r.volume_out === 1) return 'shop';
        return 'approx';
      }
      return r.date <= today ? 'shop' : 'soon';
    },
    [currentYm, today],
  );

  const rows = useMemo<Row[]>(() => {
    let l = rel.filter((r) => (tab === 'all' ? true : r.mine === 1) && (!pub || r.publisher === pub));
    if (when === 'shop') l = l.filter((r) => releaseStatus(r) === 'shop');
    if (when === 'soon') l = l.filter((r) => releaseStatus(r) !== 'shop');
    const out: Row[] = [];
    if (tab === 'all') {
      const by = new Map<string, ReleaseItem[]>();
      for (const r of l) {
        let arr = by.get(r.publisher);
        if (!arr) {
          arr = [];
          by.set(r.publisher, arr);
        }
        arr.push(r);
      }
      [...by.entries()]
        .sort((a, b) => a[0].localeCompare(b[0], 'es'))
        .forEach(([p, items]) => {
          out.push({ k: 'h' + p, header: p });
          items.sort((a, b) => a.date.localeCompare(b.date)).forEach((r) => out.push({ k: 'r' + r.id, r }));
        });
    } else {
      let lastKey = '';
      l.forEach((r) => {
        const gKey = r.date_approx === 1 ? `${r.date.slice(0, 7)}-approx` : r.date;
        if (gKey !== lastKey) {
          const header = r.date_approx === 1 ? `${fmtDate(r.date, 1)} · Fecha estimada` : fmtDate(r.date);
          out.push({ k: 'd' + gKey, header });
          lastKey = gKey;
        }
        out.push({ k: 'r' + r.id, r });
      });
    }
    return out;
  }, [rel, tab, when, pub, releaseStatus]);

  const pubOpts = useMemo(
    () =>
      [...new Set(rel.map((r) => r.publisher))]
        .sort((a, b) => a.localeCompare(b, 'es'))
        .map((p) => ({ key: p, label: p })),
    [rel],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  }, [load]);

  const mark = async (r: ReleaseItem) => {
    if (marking.has(r.id)) return;
    tap();
    setMarking((prev) => new Set(prev).add(r.id));
    try {
      const res = await markRelease(r);
      if (!res.ok) {
        Alert.alert(res.reason === 'not_out' ? 'Aún no disponible' : 'Error', res.message);
      }
    } finally {
      setMarking((prev) => {
        const next = new Set(prev);
        next.delete(r.id);
        return next;
      });
    }
  };

  const initialBusy = (syncing || qLoading) && rows.length === 0;

  return (
    <View style={s.screen}>
      <View style={s.fixedTop}>
        <View style={s.monthBar}>
          <Pressable
            onPress={() => shift(-1)}
            hitSlop={10}
            style={({ pressed }) => [s.navBtn, pressed && { opacity: 0.65 }]}
            accessibilityRole="button"
            accessibilityLabel="Mes anterior"
          >
            <Ionicons name="chevron-back" size={22} color={C.text} />
          </Pressable>
          <Pressable
            onPress={() => setPickMonth(true)}
            style={({ pressed }) => [s.monthPick, pressed && { opacity: 0.72 }]}
            accessibilityRole="button"
            accessibilityLabel={`Seleccionar mes, actual ${ymLabel(ym)}`}
          >
            <Text style={s.monthText}>{ymLabel(ym)}</Text>
            <Ionicons name="chevron-down" size={15} color={C.dim} style={{ marginLeft: S.xs }} />
            {syncing ? <ActivityIndicator size="small" color={C.accent} style={{ marginLeft: S.sm }} /> : null}
          </Pressable>
          <Pressable
            onPress={() => shift(1)}
            hitSlop={10}
            style={({ pressed }) => [s.navBtn, pressed && { opacity: 0.65 }]}
            accessibilityRole="button"
            accessibilityLabel="Mes siguiente"
          >
            <Ionicons name="chevron-forward" size={22} color={C.text} />
          </Pressable>
        </View>

        <View style={s.controlsRow}>
          <SegmentedControl
            options={[
              { key: 'mine', label: 'Mis series' },
              { key: 'all', label: 'Todas' },
            ]}
            value={tab}
            onChange={setTab}
            style={s.segFlex}
          />
          <IconBtn
            icon="business-outline"
            onPress={() => setPickPub(true)}
            badge={pub ? 1 : 0}
            active={!!pub}
            accessibilityLabel="Filtrar por editorial"
          />
        </View>

        <View style={s.whenBar}>
          {(['all', 'shop', 'soon'] as When[]).map((k) => {
            const active = when === k;
            const text = k === 'all' ? 'Todo' : k === 'shop' ? 'En tiendas' : 'Próximamente';
            return (
              <Pressable
                key={k}
                onPress={() => setWhen(k)}
                style={({ pressed }) => [s.whenTab, active && s.whenTabActive, pressed && { opacity: 0.75 }]}
              >
                <Text style={[s.whenTabT, active && s.whenTabTActive]}>{text}</Text>
              </Pressable>
            );
          })}
          {pub ? (
            <Pressable onPress={() => setPub(null)} style={s.pubClear}>
              <Text style={s.pubClearT} numberOfLines={1}>{pub} ✕</Text>
            </Pressable>
          ) : null}
        </View>

        {qError ? <ErrorBanner text="No se pudieron leer las novedades guardadas." onRetry={refetch} /> : null}
        {syncError ? <ErrorBanner text="Sin conexión: mostrando lo guardado de este mes." onRetry={() => load(true)} /> : null}
      </View>

      <PickerModal
        visible={pickMonth}
        title="Mes y año"
        options={months}
        selected={ym}
        allLabel={null}
        onSelect={(k) => {
          if (k) {
            setYm(k);
            setPub(null);
          }
        }}
        onClose={() => setPickMonth(false)}
      />
      <PickerModal visible={pickPub} title="Editorial" options={pubOpts} selected={pub} searchable onSelect={setPub} onClose={() => setPickPub(false)} />

      <FlashList
        data={rows}
        keyExtractor={(r) => r.k}
        getItemType={(r) => (r.header ? 'h' : 'r')}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.accent} />}
        ListEmptyComponent={
          initialBusy ? (
            <ActivityIndicator color={C.accent} style={s.loader} />
          ) : (
            <Empty
              icon="calendar-outline"
              text={
                tab === 'mine'
                  ? 'Aún no hay novedades de tus series este mes. Marca tomos como «Tengo» o añade una colección a Deseos.'
                  : 'Sin novedades. Desliza para actualizar.'
              }
            />
          )
        }
        contentContainerStyle={s.listContent}
        renderItem={({ item }) => {
          if (item.header) {
            return <Text style={s.groupHeader}>{item.header}</Text>;
          }
          const r = item.r!;
          const st = releaseStatus(r);
          // Permitir pulsar "Tengo" si ya está en tiendas, ya se posee o es fecha estimada del mes en curso (se valida contra la ficha)
          const relYm = r.date.slice(0, 7);
          const canMark = st === 'shop' || !!r.owned || (st === 'approx' && relYm <= currentYm);
          const statusLabel = st === 'shop' ? 'Ya en tiendas' : st === 'approx' ? 'Fecha estimada' : 'Próximamente';
          const statusColor = st === 'shop' ? C.green : C.amber;
          const busy = marking.has(r.id);
          return (
            <View style={s.row}>
              <Pressable
                onPress={() => router.push(`/edition/${r.edition_id}`)}
                style={({ pressed }) => [s.rowMain, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel={r.title}
              >
                <Cover uri={r.cover_url} style={s.cover} />
                <View style={s.body}>
                  <Text style={s.title} numberOfLines={2}>
                    {r.title}
                  </Text>
                  <Text style={[s.dateText, { color: statusColor }]} numberOfLines={1}>
                    {fmtDate(r.date, r.date_approx)} · {statusLabel}
                  </Text>
                  {tab === 'mine' ? (
                    <Text style={s.pubText} numberOfLines={1}>
                      {r.publisher}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
              {canMark ? (
                <Pressable
                  onPress={() => mark(r)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={r.owned ? `Quitar ${r.title} de tu colección` : `Marcar ${r.title} como tenido`}
                  style={({ pressed }) => [
                    s.tengoBtn,
                    r.owned ? s.tengoBtnOn : s.tengoBtnOff,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={r.owned ? C.onAccent : C.accent} />
                  ) : (
                    <Text style={[s.tengoT, !!r.owned && s.tengoTOn]}>
                      {r.owned ? 'Tengo ✓' : 'Tengo'}
                    </Text>
                  )}
                </Pressable>
              ) : null}
            </View>
          );
        }}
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
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: S.sm,
    paddingTop: S.xxs,
  },
  navBtn: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  monthPick: { flexDirection: 'row', alignItems: 'center', paddingVertical: S.xs, paddingHorizontal: S.sm },
  monthText: { ...T.title, color: C.text },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: S.sm,
    paddingHorizontal: S.lg,
    marginTop: S.xs,
  },
  segFlex: { flex: 1 },
  whenBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: S.xs,
    paddingHorizontal: S.lg,
    marginTop: S.sm,
    flexWrap: 'wrap',
  },
  whenTab: {
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: R.pill,
  },
  whenTabActive: { backgroundColor: C.card2 },
  whenTabT: { ...T.label, color: C.muted },
  whenTabTActive: { color: C.text, fontWeight: '700' },
  pubClear: {
    paddingHorizontal: S.sm,
    paddingVertical: S.xs,
    borderRadius: R.pill,
    backgroundColor: C.accentSoft,
    maxWidth: 160,
  },
  pubClearT: { ...T.caption, color: C.accent, fontWeight: '600' },
  groupHeader: {
    ...T.badge,
    color: C.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: S.lg,
    paddingTop: S.lg,
    paddingBottom: S.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: S.md },
  cover: { width: 52, height: 78 },
  body: { flex: 1, marginLeft: S.md },
  title: { ...T.card, color: C.text },
  dateText: { ...T.caption, fontWeight: '600', marginTop: 3 },
  pubText: { ...T.caption, color: C.dim, marginTop: 2 },
  tengoBtn: {
    minHeight: 44,
    minWidth: 78,
    paddingHorizontal: S.md,
    borderRadius: R.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tengoBtnOff: {
    backgroundColor: C.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
  },
  tengoBtnOn: { backgroundColor: C.accent },
  tengoT: { ...T.label, color: C.text, fontWeight: '700' },
  tengoTOn: { color: C.onAccent },
  loader: { marginTop: S.xxl },
  listContent: { paddingBottom: S.xxl },
});
