import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensureAuthor, ensurePublisher, search, type SearchResult } from '../../src/services/scraper';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterSheet, countActiveFilters } from '../../src/components/FilterSheet';
import { Cover, Empty, ErrorBanner, IconBtn, SearchInput, SectionTitle } from '../../src/components/ui';
import { C, S, T } from '../../src/theme';
import { norm, rank } from '../../src/lib/search';
import { DEFAULT_FILTERS, applyFilters, type Filters } from '../../src/lib/filters';
import type { EditionSummary, LinkItem } from '../../src/types';

type Row =
  | { k: string; kind: 'title'; text: string }
  | { k: string; kind: 'edition'; ed: EditionSummary }
  | { k: string; kind: 'remote' | 'author' | 'publisher'; item: LinkItem };

export default function Explorar() {
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ format?: string; genre?: string; status?: string }>();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [remote, setRemote] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [authorHits, setAuthorHits] = useState<LinkItem[]>([]);
  const [authorBusy, setAuthorBusy] = useState(false);
  const authorIds = useRef(new Map<string, number>());
  const authorTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const authorAbort = useRef<AbortController | null>(null);

  const { data: all, loading: allLoading, error: allError, refetch: refetchAll } = useQuery(
    repo.listAllEditions,
    [],
    [],
    ['editions', 'volumes'],
    focused,
  );
  const { data: pubs } = useQuery(repo.listPublishers, [], [], ['publishers'], focused);
  const { data: auths } = useQuery(repo.listAuthors, [], [], ['authors'], focused);

  const pubId = useMemo(
    () => pubs.find((p) => p.name === filters.publisher)?.id ?? all.find((e) => e.publisher === filters.publisher)?.publisher_id ?? null,
    [pubs, all, filters.publisher],
  );
  const authId = useMemo(
    () => (filters.author ? auths.find((a) => a.name === filters.author)?.id ?? authorIds.current.get(filters.author) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auths, filters.author, authorHits],
  );

  const [pubBusy, setPubBusy] = useState(false);
  const [authListBusy, setAuthListBusy] = useState(false);

  useEffect(() => {
    if (!pubId || !filters.publisher) return;
    let alive = true;
    setPubBusy(true);
    ensurePublisher(pubId, retryTick > 0)
      .then(() => { if (alive) setErr(null); })
      .catch(() => { if (alive) setErr('Sin conexión: catálogo de la editorial incompleto'); })
      .finally(() => { if (alive) setPubBusy(false); });
    return () => { alive = false; };
  }, [pubId, filters.publisher, retryTick]);

  useEffect(() => {
    if (!authId || !filters.author) return;
    let alive = true;
    setAuthListBusy(true);
    ensureAuthor(authId, retryTick > 0)
      .then(() => { if (alive) setErr(null); })
      .catch(() => { if (alive) setErr('Sin conexión: obras del autor incompletas'); })
      .finally(() => { if (alive) setAuthListBusy(false); });
    return () => { alive = false; };
  }, [authId, filters.author, retryTick]);

  const { data: pubItems } = useQuery(
    () => (pubId && filters.publisher ? repo.listPublisherEditions(pubId) : Promise.resolve([] as LinkItem[])),
    [pubId, filters.publisher],
    [] as LinkItem[],
    ['publishers'],
    focused,
  );
  const { data: authItems } = useQuery(
    () => (authId && filters.author ? repo.listAuthorEditions(authId) : Promise.resolve([] as LinkItem[])),
    [authId, filters.author],
    [] as LinkItem[],
    ['authors'],
    focused,
  );

  useEffect(() => {
    if (params.format || params.genre || params.status) {
      setQ('');
      setRemote(null);
      setErr(null);
      setFilters({
        ...DEFAULT_FILTERS,
        format: params.format ?? null,
        genre: params.genre ?? null,
        status: params.status ?? null,
      });
    }
  }, [params.format, params.genre, params.status]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRemote(null);
      setBusy(false);
      return;
    }
    let alive = true;
    const ctrl = new AbortController();
    setBusy(true);
    const t = setTimeout(() => {
      const qq = q.trim();
      search(qq, ctrl.signal)
        .then(async (r) => {
          if (!alive) return;
          if (!r.editions.length && !r.authors.length && norm(qq) !== qq.toLowerCase()) {
            r = await search(norm(qq), ctrl.signal);
          }
          if (alive) {
            setRemote({ editions: rank(r.editions, qq, (x) => x.name), authors: rank(r.authors, qq, (x) => x.name) });
            setErr(null);
          }
        })
        .catch(() => {
          if (alive && !ctrl.signal.aborted) setErr('Sin conexión: mostrando solo tu colección');
        })
        .finally(() => {
          if (alive) setBusy(false);
        });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
      ctrl.abort();
      setBusy(false);
    };
  }, [q, retryTick]);

  useEffect(() => {
    return () => {
      if (authorTimer.current) clearTimeout(authorTimer.current);
      authorAbort.current?.abort();
    };
  }, []);

  const onSearchAuthors = useCallback((t: string) => {
    if (authorTimer.current) clearTimeout(authorTimer.current);
    authorAbort.current?.abort();
    if (t.trim().length < 2) {
      setAuthorHits([]);
      setAuthorBusy(false);
      return;
    }
    setAuthorBusy(true);
    authorTimer.current = setTimeout(() => {
      const ctrl = new AbortController();
      authorAbort.current = ctrl;
      search(t.trim(), ctrl.signal)
        .then((r) => {
          if (ctrl.signal.aborted) return;
          r.authors.forEach((a) => authorIds.current.set(a.name, a.id));
          setAuthorHits(r.authors);
        })
        .catch(() => {})
        .finally(() => {
          if (!ctrl.signal.aborted) setAuthorBusy(false);
        });
    }, 350);
  }, []);

  const filtered = useMemo(() => applyFilters(all, { ...filters, state: 'all' }, q), [all, filters, q]);
  const hasLocalOnlyFilter = !!(filters.format || filters.status || filters.genre);
  const activeCount = countActiveFilters(filters, false);

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const t = q.trim();
    if (t.length >= 2 && !filters.publisher) {
      const hits = rank(pubs, t, (p) => p.name).slice(0, 5);
      if (hits.length) {
        out.push({ k: 'tp', kind: 'title', text: 'Editoriales' });
        hits.forEach((p) => out.push({ k: 'p' + p.id, kind: 'publisher', item: { id: p.id, name: p.name, cover_url: null } }));
      }
    }
    if (!filters.author && remote?.authors.length) {
      out.push({ k: 'ta', kind: 'title', text: 'Autores' });
      remote.authors.slice(0, 6).forEach((a) => out.push({ k: 'a' + a.id, kind: 'author', item: a }));
    }
    if (filtered.length) {
      out.push({ k: 'tl', kind: 'title', text: q || filters.publisher || filters.author ? 'En tu colección' : 'Tu colección' });
      filtered.forEach((e) => out.push({ k: 'e' + e.id, kind: 'edition', ed: e }));
    }
    if (!hasLocalOnlyFilter) {
      const localIds = new Set(all.map((e) => e.id));
      let eds: LinkItem[] = [];
      if (filters.publisher && filters.author) {
        const ids = new Set(authItems.map((i) => i.id));
        eds = pubItems.filter((i) => ids.has(i.id));
      } else if (filters.publisher) eds = pubItems;
      else if (filters.author) eds = authItems;
      else eds = remote?.editions ?? [];
      if (t && (filters.publisher || filters.author)) eds = rank(eds, t, (e) => e.name);
      eds = eds.filter((e) => !localIds.has(e.id));
      if (eds.length) {
        out.push({ k: 'tr', kind: 'title', text: 'Listado Manga' });
        eds.forEach((e) => out.push({ k: 'r' + e.id, kind: 'remote', item: e }));
      }
    }
    return out;
  }, [filtered, remote, all, q, pubs, pubItems, authItems, filters, hasLocalOnlyFilter]);

  const pick = (r: Row) => {
    if (r.kind === 'publisher') {
      setQ('');
      setFilters((f) => ({ ...f, publisher: r.item.name }));
    } else if (r.kind === 'author') {
      authorIds.current.set(r.item.name, r.item.id);
      setQ('');
      setFilters((f) => ({ ...f, author: r.item.name }));
    } else if (r.kind === 'remote') {
      router.push(`/edition/${r.item.id}`);
    }
  };

  const handleRetry = useCallback(() => {
    setErr(null);
    setRetryTick((n) => n + 1);
    refetchAll();
  }, [refetchAll]);

  const anyBusy = busy || pubBusy || authListBusy;

  return (
    <View style={s.screen}>
      <View style={s.fixedTop}>
        <View style={s.toolbar}>
          <SearchInput value={q} onChangeText={setQ} placeholder="Título, autor o editorial…" loading={anyBusy} style={s.searchFlex} />
          <IconBtn
            icon="options-outline"
            onPress={() => setFilterOpen(true)}
            badge={activeCount}
            active={activeCount > 0 || filters.sort !== 'alpha'}
            accessibilityLabel="Filtros y orden"
          />
        </View>
        {allError ? <ErrorBanner text="No se pudo leer tu colección local." onRetry={refetchAll} /> : null}
        {err ? <ErrorBanner text={err} onRetry={handleRetry} /> : null}
        {hasLocalOnlyFilter ? (
          <Text style={s.localHint}>Formato, estado y demografía filtran solo tu colección.</Text>
        ) : null}
      </View>

      <FlashList
        data={rows}
        keyExtractor={(r) => r.k}
        getItemType={(r) => r.kind}
        renderItem={({ item: r }) => {
          if (r.kind === 'title') return <SectionTitle>{r.text}</SectionTitle>;
          if (r.kind === 'edition') return <EditionRow e={r.ed} />;
          if (r.kind === 'remote') {
            return (
              <Pressable
                onPress={() => pick(r)}
                style={({ pressed }) => [s.remoteRow, pressed && s.rowPressed]}
                accessibilityRole="button"
                accessibilityLabel={r.item.name}
              >
                <Cover uri={r.item.cover_url} style={s.remoteCover} />
                <Text style={s.remoteName} numberOfLines={2}>
                  {r.item.name}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={C.muted} />
              </Pressable>
            );
          }
          return (
            <Pressable
              onPress={() => pick(r)}
              style={({ pressed }) => [s.linkRow, pressed && s.rowPressed]}
              accessibilityRole="button"
              accessibilityLabel={r.item.name}
            >
              <Ionicons
                name={r.kind === 'publisher' ? 'business-outline' : 'person-outline'}
                size={18}
                color={C.accent}
                style={{ marginRight: S.md }}
              />
              <Text style={s.linkName} numberOfLines={1}>
                {r.item.name}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={C.muted} />
            </Pressable>
          );
        }}
        ListEmptyComponent={
          anyBusy || (allLoading && all.length === 0) ? (
            <ActivityIndicator color={C.accent} style={s.loader} />
          ) : (
            <Empty
              icon="search-outline"
              text={
                q.length >= 2 || filters.publisher || filters.author
                  ? 'Sin resultados'
                  : 'Busca por título, autor o editorial, o abre los filtros.'
              }
            />
          )
        }
        contentContainerStyle={s.listContent}
        keyboardShouldPersistTaps="handled"
      />

      <FilterSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        filters={filters}
        onChange={setFilters}
        source={all}
        showState={false}
        publishers={pubs.map((p) => p.name)}
        authors={auths.map((a) => a.name).concat(authorHits.map((a) => a.name))}
        onSearchAuthors={onSearchAuthors}
        authorLoading={authorBusy}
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
  localHint: { ...T.micro, fontWeight: '400', color: C.muted, paddingHorizontal: S.lg, marginTop: S.xs },
  remoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: S.lg,
    paddingVertical: S.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  remoteCover: { width: 50, height: 75 },
  remoteName: { ...T.card, flex: 1, color: C.text, marginHorizontal: S.md },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  linkName: { ...T.body, fontWeight: '600', flex: 1, color: C.text, marginRight: S.sm },
  rowPressed: { backgroundColor: C.card },
  loader: { marginTop: S.xxl },
  listContent: { paddingBottom: S.xxl },
});
