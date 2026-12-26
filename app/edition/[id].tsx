import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensureEdition, ensureAuthor, scrapeEdition } from '../../src/services/scraper';
import { VolumeTile } from '../../src/components/VolumeTile';
import { VolumeSheet } from '../../src/components/VolumeSheet';
import {
  ActionSheet,
  Btn,
  Cover,
  Divider,
  Empty,
  ErrorBanner,
  ProgressBar,
  SectionTitle,
  statusColor,
  type SheetAction,
} from '../../src/components/ui';
import { C, R, S, T } from '../../src/theme';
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
      if (!isOut(v, today)) {
        Alert.alert('Aún no disponible', 'Solo puedes marcar como «Tengo» tomos ya publicados.');
        return;
      }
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
    <View>
      {dbError ? <ErrorBanner text="No se pudieron leer algunos datos locales." onRetry={retryDb} /> : null}

      {/* Cabecera Hero con portada difuminada y capas oscuras hacia el fondo base */}
      <View style={s.heroWrap}>
        {ed.cover_url ? (
          <Image
            source={{ uri: ed.cover_url }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            blurRadius={28}
            cachePolicy="disk"
          />
        ) : null}
        <View style={[StyleSheet.absoluteFill, s.heroTopScrim]} />
        <View style={s.heroMidScrim} />
        <View style={s.heroBottomFade} />

        <View style={s.heroContent}>
          <Cover uri={ed.cover_url} style={s.heroCover} />
          <View style={s.heroInfo}>
            <Text style={s.name}>{ed.name}</Text>
            {meta?.original_title ? (
              <Text style={s.origTitle} numberOfLines={1}>
                {meta.original_title}
              </Text>
            ) : null}

            {authors.length > 0 ? (
              <View style={s.linkLine}>
                {authors.map((a, idx) => (
                  <Pressable
                    key={a.id}
                    onPress={() => router.push(`/author/${a.id}`)}
                    hitSlop={4}
                    style={({ pressed }) => [pressed && { opacity: 0.7 }]}
                  >
                    <Text style={s.linkAccent}>
                      {a.name}{idx < authors.length - 1 ? ', ' : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {ed.publisher ? (
              <Pressable
                onPress={() => ed.publisher_id && router.push(`/publisher/${ed.publisher_id}`)}
                disabled={!ed.publisher_id}
                hitSlop={4}
                style={({ pressed }) => [s.pubBtn, pressed && !!ed.publisher_id && { opacity: 0.7 }]}
              >
                <Text style={s.pubLink} numberOfLines={1}>{ed.publisher}</Text>
                {ed.publisher_id ? <Ionicons name="chevron-forward" size={13} color={C.dim} /> : null}
              </Pressable>
            ) : null}

            <View style={s.progressBlock}>
              <Text style={s.counts}>
                {ed.owned_count}/{ed.vol_count} tomos · {ed.read_count} leídos
              </Text>
              <ProgressBar value={progress(ed)} height={3} />
            </View>
          </View>
        </View>
      </View>

      {/* Cuerpo bajo el Hero */}
      <View style={s.detailsBody}>
        <View style={s.btnRow}>
          {isComplete(ed) ? null : (
            <Btn
              label={ed.followed ? 'En deseos ✓' : 'Deseo'}
              icon={ed.followed ? 'star' : 'star-outline'}
              kind={ed.followed ? 'amber' : 'primary'}
              onPress={() => {
                tap();
                repo.setFollowed(id, !ed.followed).catch(() => {});
              }}
              style={s.flex}
            />
          )}
          <Btn label="Acciones" icon="ellipsis-horizontal" onPress={() => setMenu(true)} style={s.flex} />
        </View>

        {/* Estado España / Origen en formato editorial limpio */}
        <View style={s.statusBlock}>
          <View style={s.statusCol}>
            <Text style={s.statusRegion}>ESPAÑA</Text>
            <Text style={[s.statusValue, { color: statusColor(ed.status) }]}>
              {ed.status}{ed.total_es != null ? ` · ${ed.total_es}` : ''}
            </Text>
          </View>
          <View style={s.statusDivider} />
          <View style={s.statusCol}>
            <Text style={s.statusRegion}>{formatOriginRegion(ed.origin_lang).toUpperCase()}</Text>
            <Text style={[s.statusValue, { color: statusColor(ed.status_jp) }]}>
              {ed.status_jp ?? 'n/d'}{ed.total_jp != null ? ` · ${ed.total_jp}` : ''}
            </Text>
          </View>
        </View>

        {/* Metadatos limpios sin saturación de pills */}
        <View style={s.metaRow}>
          {ed.format ? (
            <Pressable
              onPress={() => router.push({ pathname: '/(tabs)/explorar', params: { format: ed.format! } })}
              style={({ pressed }) => [s.metaTag, pressed && { opacity: 0.7 }]}
            >
              <Text style={s.metaTagT}>{ed.format}{ed.size ? ` (${ed.size})` : ''}</Text>
            </Pressable>
          ) : null}
          {ed.genre ? (
            <Pressable
              onPress={() => router.push({ pathname: '/(tabs)/explorar', params: { genre: ed.genre! } })}
              style={({ pressed }) => [s.metaTag, pressed && { opacity: 0.7 }]}
            >
              <Text style={s.metaTagT}>{ed.genre}</Text>
            </Pressable>
          ) : null}
          {meta?.reading_dir ? (
            <View style={s.metaTag}>
              <Text style={s.metaTagT}>Lectura {meta.reading_dir.toLowerCase()}</Text>
            </View>
          ) : null}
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

        {meta?.synopsis ? (
          <View style={s.synWrap}>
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
                <Text style={s.synToggle}>{fullSyn ? 'Ver menos' : 'Leer más'}</Text>
              ) : null}
            </Pressable>
          </View>
        ) : null}

        <Divider style={s.headerDivider} />
        <Text style={s.gestureHint}>Toca un tomo para marcarlo · mantén pulsado para alternar «Tengo»</Text>
      </View>
    </View>
  ) : null;

  const footer = (
    <View>
      {siblings.length > 0 && (
        <View>
          <SectionTitle>Otras ediciones</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.carousel}>
            {siblings.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => router.push(`/edition/${m.id}`)}
                style={({ pressed }) => [s.relCard, pressed && { opacity: 0.78 }]}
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
          <SectionTitle>Más del autor</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.carousel}>
            {more.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => router.push(`/edition/${m.id}`)}
                style={({ pressed }) => [s.relCard, pressed && { opacity: 0.78 }]}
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
      <Stack.Screen options={{ title: ed?.work_title ?? 'Serie', headerShadowVisible: false }} />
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
  heroWrap: {
    position: 'relative',
    overflow: 'hidden',
    paddingHorizontal: S.lg,
    paddingTop: S.md,
    paddingBottom: S.lg,
  },
  heroTopScrim: { backgroundColor: C.heroScrimTop },
  heroMidScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '65%',
    backgroundColor: C.heroScrimMid,
  },
  heroBottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 36,
    backgroundColor: C.bg,
  },
  heroContent: { flexDirection: 'row', alignItems: 'flex-end' },
  heroCover: { width: 116, height: 174 },
  heroInfo: { flex: 1, marginLeft: S.lg, paddingBottom: S.xxs },
  name: { ...T.title, color: C.text },
  origTitle: { ...T.caption, color: C.dim, marginTop: 2 },
  linkLine: { flexDirection: 'row', flexWrap: 'wrap', marginTop: S.sm },
  linkAccent: { ...T.label, color: C.accent },
  pubBtn: { flexDirection: 'row', alignItems: 'center', marginTop: S.xxs },
  pubLink: { ...T.caption, color: C.dim, fontWeight: '600', marginRight: 2 },
  progressBlock: { marginTop: S.md, gap: S.xs },
  counts: { ...T.caption, color: C.text, fontWeight: '600' },
  detailsBody: { paddingHorizontal: S.lg },
  btnRow: { flexDirection: 'row', gap: S.sm, marginTop: S.xs },
  flex: { flex: 1 },
  statusBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: R.md,
    paddingVertical: S.md,
    paddingHorizontal: S.md,
    marginTop: S.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  statusCol: { flex: 1 },
  statusDivider: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: C.border, marginHorizontal: S.md },
  statusRegion: { ...T.badge, color: C.muted, letterSpacing: 0.5 },
  statusValue: { ...T.label, fontWeight: '700', marginTop: 2 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: S.xs, marginTop: S.md },
  metaTag: {
    backgroundColor: C.card,
    paddingHorizontal: S.sm + 2,
    paddingVertical: S.xxs + 1,
    borderRadius: R.xs,
  },
  metaTagT: { ...T.caption, color: C.dim },
  phaseSummary: { ...T.caption, color: C.muted, marginTop: S.sm },
  synWrap: { marginTop: S.md, position: 'relative' },
  synMeasure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  synopsis: { ...T.body, color: C.dim },
  synToggle: { ...T.caption, color: C.accent, fontWeight: '700', marginTop: S.xxs },
  headerDivider: { marginTop: S.lg },
  gestureHint: { ...T.micro, fontWeight: '400', color: C.muted, marginTop: S.sm },
  gridRow: { flexDirection: 'row', paddingHorizontal: S.md },
  carousel: { paddingHorizontal: S.lg, gap: S.md },
  relCard: { width: 96 },
  relCover: { width: 96, height: 144 },
  relName: { ...T.micro, color: C.text, marginTop: S.xs },
  emptyState: { alignItems: 'center', padding: S.xxl },
  emptyLoading: { ...T.body, color: C.dim, marginTop: S.sm },
  emptyError: { ...T.body, color: C.red, textAlign: 'center', marginBottom: S.md },
});
