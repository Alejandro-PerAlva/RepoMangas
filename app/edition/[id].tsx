import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensureEdition, ensureAuthor, scrapeEdition } from '../../src/services/scraper';
import { VolumeTile } from '../../src/components/VolumeTile';
import { VolumeSheet } from '../../src/components/VolumeSheet';
import {
  ActionSheet,
  Btn,
  Chip,
  Cover,
  Empty,
  ErrorBanner,
  ProgressBar,
  SectionTitle,
  StatusPill,
  type SheetAction,
} from '../../src/components/ui';
import { C, S, T } from '../../src/theme';
import { formatOriginRegion, isComplete, isOut, progress } from '../../src/lib/filters';
import { useToday } from '../../src/lib/useToday';
import { thump, tap } from '../../src/lib/actions';
import type { LinkItem, Volume } from '../../src/types';

export default function EditionScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const validId = Number.isInteger(id) && id > 0;
  const today = useToday();

  const [selectedVolId, setSelectedVolId] = useState<number | null>(null);
  const [loading, setLoading] = useState(validId);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(validId ? null : 'ID de serie no válido.');
  const [menu, setMenu] = useState(false);
  const [fullSyn, setFullSyn] = useState(false);
  const [synTruncated, setSynTruncated] = useState(false);

  const { data: ed, loading: edLoading, error: edError, refetch: refetchEd } = useQuery(
    () => (validId ? repo.getEdition(id) : Promise.resolve(null)),
    [id, validId],
    null,
    ['editions', 'volumes'],
  );
  const { data: meta } = useQuery(
    () => (validId ? repo.getEditionMeta(id) : Promise.resolve(null)),
    [id, validId],
    null,
    ['editions'],
  );
  const { data: allVols, error: volsError, refetch: refetchVols } = useQuery(
    () => (validId ? repo.listVolumes(id) : Promise.resolve([] as Volume[])),
    [id, validId],
    [] as Volume[],
    ['volumes'],
  );

  const regular = useMemo(() => allVols.filter((v) => !v.is_pack), [allVols]);
  const edited = useMemo(() => regular.filter((v) => v.phase === 0), [regular]);
  const preparing = useMemo(() => regular.filter((v) => v.phase === 1), [regular]);
  const unreleased = useMemo(() => regular.filter((v) => v.phase === 2), [regular]);

  const selectedVol = useMemo(
    () => (selectedVolId != null ? allVols.find((v) => v.id === selectedVolId) ?? null : null),
    [allVols, selectedVolId],
  );

  const dead = useRef(false);
  const { data: authors } = useQuery(
    () => (validId ? repo.getEditionAuthors(id) : Promise.resolve([])),
    [id, validId],
    [],
    ['authors', 'editions'],
  );
  const firstAuthor = authors[0]?.id;
  const { data: more } = useQuery(
    async () => (firstAuthor ? (await repo.listAuthorEditions(firstAuthor)).filter((m) => m.id !== id) : []),
    [firstAuthor, id],
    [] as LinkItem[],
    ['authors'],
  );
  const workId = meta?.work_id ?? ed?.work_id ?? null;
  const { data: siblings } = useQuery(
    () => (workId && validId ? repo.listSiblingEditions(workId, id) : Promise.resolve([] as LinkItem[])),
    [workId, id, validId],
    [] as LinkItem[],
    ['editions'],
  );

  const load = useCallback(
    async (force = false) => {
      if (!validId) return;
      if (force) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        await ensureEdition(id, force);
        if (dead.current) {
          repo.purgeEditionIfUnused(id).catch(() => {});
          return;
        }
        // refresh ongoing series in the background when stored data is older than 3 days
        const m = await repo.getEditionMeta(id);
        if (!force && m && Date.now() - m.scraped_at > 3 * 86400_000) {
          scrapeEdition(id).catch(() => {});
        }
      } catch {
        if (!dead.current) setError('No se pudo cargar. Comprueba tu conexión.');
      } finally {
        if (!dead.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id, validId],
  );

  useEffect(() => {
    if (!validId) return;
    dead.current = false;
    setFullSyn(false);
    setSynTruncated(false);
    repo.retainEditionScreen(id);
    load();
    return () => {
      dead.current = true;
      repo.releaseEditionScreen(id);
      repo.purgeEditionIfUnused(id).catch(() => {});
    };
  }, [load, id, validId]);

  useEffect(() => {
    if (firstAuthor) ensureAuthor(firstAuthor).catch(() => {});
  }, [firstAuthor]);

  const onPress = useCallback((v: Volume) => {
    tap();
    setSelectedVolId(v.id);
  }, []);

  const onLong = useCallback(
    (v: Volume) => {
      if (!isOut(v, today)) return;
      thump();
      repo.setVolumeFlag(v.id, 'owned', !v.owned).catch((e) => Alert.alert('Error', String(e?.message ?? e)));
    },
    [today],
  );

  type Row = { k: string; t: 'title' | 'grid'; text?: string; items?: Volume[] };
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const add = (key: string, label: string, list: Volume[]) => {
      if (!list.length) return;
      out.push({ k: key, t: 'title', text: `${label} (${list.length})` });
      for (let i = 0; i < list.length; i += 3) out.push({ k: `${key}${i}`, t: 'grid', items: list.slice(i, i + 3) });
    };
    add('e', 'Números editados', edited);
    add('p', 'Números en preparación', preparing);
    add('u', 'Números no editados', unreleased);
    return out;
  }, [edited, preparing, unreleased]);

  const bulk = useCallback(
    (a: repo.BulkAction) => {
      tap();
      repo.bulkAction(id, a).catch((e) => Alert.alert('Error', String(e?.message ?? e)));
    },
    [id],
  );

  const sheetActions = useMemo<SheetAction[]>(
    () => [
      {
        label: 'Actualizar ficha',
        icon: 'refresh',
        onPress: () => {
          tap();
          load(true);
        },
      },
      {
        label: 'Marcar como tenidos los ya publicados',
        icon: 'library',
        onPress: () => bulk('ownAll'),
      },
      {
        label: 'Marcar leídos todos los que tengo',
        icon: 'checkmark-done',
        onPress: () => bulk('readOwned'),
      },
      {
        label: 'Borrar mi progreso de esta serie',
        icon: 'trash',
        danger: true,
        onPress: () =>
          Alert.alert('¿Borrar progreso?', `${ed?.name ?? 'Esta serie'}\nSe quitarán los tomos marcados y saldrá de Deseos.`, [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Borrar', style: 'destructive', onPress: () => bulk('clear') },
          ]),
      },
    ],
    [bulk, ed?.name, load],
  );

  if (!validId) {
    return (
      <View style={s.screen}>
        <Stack.Screen options={{ title: 'Serie' }} />
        <Empty icon="alert-circle-outline" text="Enlace de serie no válido." />
      </View>
    );
  }

  const dbError = edError || volsError;
  const retryDb = () => {
    refetchEd();
    refetchVols();
  };

  const header = ed ? (
    <View style={s.header}>
      {dbError ? <ErrorBanner text="No se pudieron leer algunos datos locales." onRetry={retryDb} /> : null}
      <View style={s.topRow}>
        <Cover uri={ed.cover_url} style={s.cover} />
        <View style={s.topInfo}>
          <Text style={s.name}>{ed.name}</Text>
          <Text style={s.counts}>
            {ed.owned_count}/{ed.vol_count} tomos · {ed.read_count} leídos
          </Text>
          <View style={s.progressWrap}>
            <ProgressBar value={progress(ed)} />
          </View>
          {meta?.original_title ? (
            <Text style={s.origTitle} numberOfLines={2}>
              {meta.original_title}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={s.statusRow}>
        <StatusPill region="España" status={ed.status} count={ed.total_es} />
        <StatusPill region={formatOriginRegion(ed.origin_lang)} status={ed.status_jp} count={ed.total_jp} />
      </View>

      {preparing.length + unreleased.length > 0 ? (
        <Text style={s.phaseSummary}>
          {edited.length} editados
          {preparing.length ? ` · ${preparing.length} en preparación` : ''}
          {unreleased.length ? ` · ${unreleased.length} sin editar` : ''}
        </Text>
      ) : ed.total_jp && ed.total_es && ed.total_jp === ed.total_es ? (
        <Text style={s.phaseSummary}>Edición al día con el original.</Text>
      ) : null}

      <View style={s.metaChips}>
        {authors.map((a) => (
          <Chip key={a.id} icon="person" label={a.name} onPress={() => router.push(`/author/${a.id}`)} />
        ))}
        {ed.publisher_id && ed.publisher ? (
          <Chip icon="business" label={ed.publisher} onPress={() => router.push(`/publisher/${ed.publisher_id}`)} />
        ) : null}
        {ed.format ? (
          <Chip
            icon="book"
            label={`${ed.format}${ed.size ? ` · ${ed.size}` : ''}`}
            onPress={() => router.push({ pathname: '/(tabs)/explorar', params: { format: ed.format! } })}
          />
        ) : null}
        {ed.genre ? (
          <Chip
            icon="pricetag"
            label={ed.genre}
            onPress={() => router.push({ pathname: '/(tabs)/explorar', params: { genre: ed.genre! } })}
          />
        ) : null}
        {meta?.reading_dir ? <Chip icon="arrow-forward" label={`Lectura ${meta.reading_dir.toLowerCase()}`} /> : null}
      </View>

      <View style={s.btnRow}>
        {isComplete(ed) ? null : (
          <Btn
            label={ed.followed ? 'En deseos ✓' : 'Deseo'}
            icon="star"
            kind={ed.followed ? 'amber' : 'default'}
            onPress={() => {
              tap();
              repo.setFollowed(id, !ed.followed).catch(() => {});
            }}
            style={s.flex}
          />
        )}
        <Btn label="Acciones" icon="flash" onPress={() => setMenu(true)} style={s.flex} />
      </View>

      {meta?.synopsis ? (
        <View style={s.synWrap}>
          {/* Medición real sin numberOfLines para saber si supera 4 líneas sin falsos positivos */}
          <Text
            style={[s.synopsis, s.synMeasure]}
            pointerEvents="none"
            accessible={false}
            onTextLayout={(e) => {
              const over = e.nativeEvent.lines.length > 4;
              setSynTruncated((prev) => (prev === over ? prev : over));
            }}
          >
            {meta.synopsis}
          </Text>
          <Pressable
            onPress={() => synTruncated && setFullSyn((v) => !v)}
            disabled={!synTruncated}
            accessibilityRole={synTruncated ? 'button' : 'text'}
          >
            <Text style={s.synopsis} numberOfLines={fullSyn ? undefined : 4}>
              {meta.synopsis}
            </Text>
            {synTruncated ? (
              <Text style={s.synToggle}>{fullSyn ? 'Ver menos' : 'Ver más'}</Text>
            ) : null}
          </Pressable>
        </View>
      ) : null}

      <Text style={s.gestureHint}>
        Toca para detalles · mantén pulsado para alternar «Tengo» (solo tomos ya publicados)
      </Text>
    </View>
  ) : null;

  const footer = (
    <View>
      {siblings.length > 0 && (
        <View>
          <SectionTitle>Otras ediciones de esta obra</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.carousel}>
            {siblings.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => router.push(`/edition/${m.id}`)}
                style={({ pressed }) => [s.relCard, pressed && { opacity: 0.8 }]}
              >
                <Cover uri={m.cover_url} style={s.relCover} />
                <Text style={s.relName} numberOfLines={2}>
                  {m.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {more.length > 0 && (
        <View>
          <SectionTitle>Más obras de este autor</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.carousel}>
            {more.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => router.push(`/edition/${m.id}`)}
                style={({ pressed }) => [s.relCard, pressed && { opacity: 0.8 }]}
              >
                <Cover uri={m.cover_url} style={s.relCover} />
                <Text style={s.relName} numberOfLines={2}>
                  {m.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );

  const initialBusy = (loading || edLoading) && !ed;

  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: ed?.work_title ?? 'Serie' }} />
      <FlashList
        data={rows}
        keyExtractor={(r) => r.k}
        getItemType={(r) => r.t}
        renderItem={({ item: r }) =>
          r.t === 'title' ? (
            <SectionTitle>{r.text}</SectionTitle>
          ) : (
            <View style={s.gridRow}>
              {[0, 1, 2].map((i) => {
                const v = r.items?.[i];
                return <View key={i} style={s.flex}>{v ? <VolumeTile v={v} onPress={onPress} onLongPress={onLong} /> : null}</View>;
              })}
            </View>
          )
        }
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        ListEmptyComponent={
          initialBusy ? (
            <View style={s.emptyState}>
              <ActivityIndicator color={C.accent} />
              <Text style={s.emptyLoading}>Cargando ficha…</Text>
            </View>
          ) : error ? (
            <View style={s.emptyState}>
              <Text style={s.emptyError}>{error}</Text>
              <Btn label="Reintentar" icon="refresh" kind="primary" onPress={() => load(true)} />
            </View>
          ) : (
            <Empty icon="book-outline" text="Esta edición no tiene tomos publicados todavía." />
          )
        }
        refreshing={refreshing}
        onRefresh={() => load(true)}
        contentContainerStyle={s.listContent}
      />
      <VolumeSheet volume={selectedVol} onClose={() => setSelectedVolId(null)} />
      <ActionSheet visible={menu} title="Acciones de la serie" actions={sheetActions} onClose={() => setMenu(false)} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  listContent: { paddingBottom: S.xxl + S.sm },
  header: { padding: S.md },
  topRow: { flexDirection: 'row' },
  cover: { width: 90, height: 130 },
  topInfo: { flex: 1, marginLeft: S.md },
  name: { ...T.title, color: C.text },
  counts: { ...T.body, color: C.dim, marginTop: S.xxs },
  progressWrap: { marginTop: S.sm },
  origTitle: { ...T.caption, color: C.dim, marginTop: S.xs },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm, marginTop: S.md },
  phaseSummary: { ...T.caption, color: C.dim, marginTop: S.xs },
  metaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm, marginTop: S.md },
  btnRow: { flexDirection: 'row', gap: S.sm, marginTop: S.md },
  flex: { flex: 1 },
  synWrap: { marginTop: S.md, position: 'relative' },
  synMeasure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  synopsis: { ...T.body, color: C.dim },
  synToggle: { ...T.caption, color: C.accent, fontWeight: '700', marginTop: S.xxs },
  gestureHint: { ...T.micro, fontWeight: '400', color: C.muted, marginTop: S.sm },
  gridRow: { flexDirection: 'row', paddingHorizontal: S.md - (S.xxs + 1) },
  carousel: { paddingHorizontal: S.md, gap: S.sm + 2 },
  relCard: { width: 96 },
  relCover: { width: 96, height: 138 },
  relName: { ...T.micro, color: C.text, marginTop: S.xxs },
  emptyState: { alignItems: 'center', padding: S.xxl },
  emptyLoading: { ...T.body, color: C.dim, marginTop: S.sm },
  emptyError: { ...T.body, color: C.red, textAlign: 'center', marginBottom: S.md },
});
