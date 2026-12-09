import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { ensureAuthor, ensurePublisher, search, type SearchResult } from '../../src/services/scraper';
import { EditionRow } from '../../src/components/EditionRow';
import { FilterBar } from '../../src/components/FilterBar';
import { Empty, ErrorBanner, SearchInput, SectionTitle } from '../../src/components/ui';
import { C } from '../../src/theme';
import { norm, rank } from '../../src/lib/search';
import { DEFAULT_FILTERS, applyFilters, type Filters } from '../../src/lib/filters';
import type { EditionSummary, LinkItem } from '../../src/types';

type Row =
  | { k: string; kind: 'title'; text: string }
  | { k: string; kind: 'edition'; ed: EditionSummary }
  | { k: string; kind: 'remote' | 'author' | 'publisher'; item: LinkItem };

export default function Explorar() {
  const params = useLocalSearchParams<{ format?: string; genre?: string; status?: string }>();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [remote, setRemote] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [authorHits, setAuthorHits] = useState<LinkItem[]>([]);
  const [authorBusy, setAuthorBusy] = useState(false);
  const authorIds = useRef(new Map<string, number>());
  const authorTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const authorAbort = useRef<AbortController | null>(null);

  const { data: all } = useQuery(repo.listAllEditions, [], [], ['editions', 'volumes']);
  const { data: pubs } = useQuery(repo.listPublishers, [], [], ['publishers']);
  const { data: auths } = useQuery(repo.listAuthors, [], [], ['authors']);

  const pubId = useMemo(
    () => pubs.find((p) => p.name === filters.publisher)?.id ?? all.find((e) => e.publisher === filters.publisher)?.publisher_id ?? null,
    [pubs, all, filters.publisher]
  );
  const authId = useMemo(
    () => (filters.author ? auths.find((a) => a.name === filters.author)?.id ?? authorIds.current.get(filters.author) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auths, filters.author, authorHits]
  );

  // Separate busy states so publisher & author loads don't clobber each other
  const [pubBusy, setPubBusy] = useState(false);
  const [authListBusy, setAuthListBusy] = useState(false);

  useEffect(() => {
    if (!pubId || !filters.publisher) return;
    let alive = true;
    setPubBusy(true);
    ensurePublisher(pubId)
      .then(() => { if (alive) setErr(null); })
      .catch(() => { if (alive) setErr('Sin conexión: catálogo de la editorial incompleto'); })
      .finally(() => { if (alive) setPubBusy(false); });
    return () => { alive = false; };
  }, [pubId, filters.publisher]);

  useEffect(() => {
    if (!authId || !filters.author) return;
    let alive = true;
    setAuthListBusy(true);
    ensureAuthor(authId)
      .then(() => { if (alive) setErr(null); })
      .catch(() => { if (alive) setErr('Sin conexión: obras del autor incompletas'); })
      .finally(() => { if (alive) setAuthListBusy(false); });
    return () => { alive = false; };
  }, [authId, filters.author]);

  const { data: pubItems } = useQuery(
    () => (pubId && filters.publisher ? repo.listPublisherEditions(pubId) : Promise.resolve([] as LinkItem[])),
    [pubId, filters.publisher],
    [] as LinkItem[],
    ['publishers']
  );
  const { data: authItems } = useQuery(
    () => (authId && filters.author ? repo.listAuthorEditions(authId) : Promise.resolve([] as LinkItem[])),
    [authId, filters.author],
    [] as LinkItem[],
    ['authors']
  );

  useEffect(() => {
    if (params.format || params.genre || params.status) {
      setFilters((f) => ({
        ...f,
        format: params.format ?? null,
        genre: params.genre ?? null,
        status: params.status ?? null,
      }));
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
  }, [q]);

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

  const anyBusy = busy || pubBusy || authListBusy;

  return (
    <View style={{ flex: 1 }}>
      <SearchInput value={q} onChangeText={setQ} placeholder="Título, autor o editorial…" loading={anyBusy} />
      <FilterBar
        filters={filters}
        onChange={setFilters}
        source={all}
        showState={false}
        publishers={pubs.map((p) => p.name)}
        authors={auths.map((a) => a.name).concat(authorHits.map((a) => a.name))}
        onSearchAuthors={onSearchAuthors}
        authorLoading={authorBusy}
      />
      {err && <ErrorBanner text={err} />}
      {hasLocalOnlyFilter && (
        <Text style={{ color: C.dim, marginHorizontal: 12, fontSize: 11 }}>
          Formato, estado y demografía filtran solo tu colección.
        </Text>
      )}
      <FlashList
        data={rows}
        keyExtractor={(r) => r.k}
        getItemType={(r) => r.kind}
        renderItem={({ item: r }) => {
          if (r.kind === 'title') return <SectionTitle>{r.text}</SectionTitle>;
          if (r.kind === 'edition') return <EditionRow e={r.ed} />;
          return (
            <Pressable
              onPress={() => pick(r)}
              style={{ backgroundColor: C.card, marginHorizontal: 12, marginVertical: 3, padding: 14, borderRadius: 10 }}
            >
              <Text style={{ color: C.text, fontWeight: '600' }}>{r.item.name}</Text>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Empty
            text={
              anyBusy
                ? 'Buscando…'
                : q.length >= 2 || filters.publisher || filters.author
                  ? 'Sin resultados'
                  : 'Busca por título, autor o editorial, o usa los filtros.'
            }
          />
        }
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}
