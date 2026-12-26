import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, R, S, T } from '../theme';
import {
  DEFAULT_FILTERS,
  SORT_LABELS,
  STATE_LABELS,
  distinct,
  type CollState,
  type Filters,
  type SortKey,
} from '../lib/filters';
import { matches } from '../lib/search';
import type { EditionSummary } from '../types';

type Facet = 'publisher' | 'author' | 'format' | 'status' | 'genre';

const FACETS: { key: Facet; label: string; icon: keyof typeof Ionicons.glyphMap; searchable?: boolean }[] = [
  { key: 'publisher', label: 'Editorial', icon: 'business-outline', searchable: true },
  { key: 'author', label: 'Autor', icon: 'person-outline', searchable: true },
  { key: 'format', label: 'Formato', icon: 'book-outline', searchable: true },
  { key: 'status', label: 'Estado', icon: 'pulse-outline' },
  { key: 'genre', label: 'Demografía', icon: 'pricetag-outline' },
];

export function countActiveFilters(f: Filters, includeState = false): number {
  let n = 0;
  if (f.publisher) n++;
  if (f.author) n++;
  if (f.format) n++;
  if (f.status) n++;
  if (f.genre) n++;
  if (includeState && f.state !== 'all') n++;
  return n;
}

/**
 * Bottom sheet unificado de filtros y orden.
 * Los selectores largos se abren como sub-vista interna dentro del MISMO Modal (nunca modales anidados en Android).
 */
export function FilterSheet({
  visible,
  onClose,
  filters,
  onChange,
  source,
  showState = false,
  publishers,
  authors,
  onSearchAuthors,
  authorLoading,
}: {
  visible: boolean;
  onClose: () => void;
  filters: Filters;
  onChange: (f: Filters) => void;
  source: EditionSummary[];
  showState?: boolean;
  publishers?: string[];
  authors?: string[];
  onSearchAuthors?: (q: string) => void;
  authorLoading?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [subFacet, setSubFacet] = useState<Facet | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!visible) {
      setSubFacet(null);
      setQ('');
    }
  }, [visible]);

  useEffect(() => {
    if (visible && subFacet === 'author' && onSearchAuthors) {
      onSearchAuthors(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, subFacet, visible]);

  const local = useMemo(() => distinct(source), [source]);

  const facetOptions = useMemo(() => {
    if (!subFacet) return [];
    const merge = (a: string[], b?: string[]) =>
      [...new Set([...(b ?? []), ...a])].sort((x, y) => x.localeCompare(y, 'es'));
    const base =
      subFacet === 'publisher'
        ? merge(local.publisher, publishers)
        : subFacet === 'author'
          ? merge(local.author, authors)
          : local[subFacet];
    const t = q.trim();
    const filtered = t ? base.filter((o) => matches(o, t)) : base;
    return filtered.slice(0, 300);
  }, [subFacet, local, publishers, authors, q]);

  const activeCount = countActiveFilters(filters, showState);
  const subMeta = subFacet ? FACETS.find((f) => f.key === subFacet)! : null;

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={subFacet ? () => { setSubFacet(null); setQ(''); } : onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={s.modalRoot}>
        <Pressable style={[StyleSheet.absoluteFill, s.backdrop]} onPress={onClose} accessibilityLabel="Cerrar filtros" />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={s.grip} />

          {subFacet && subMeta ? (
            <>
              <View style={s.head}>
                <Pressable
                  onPress={() => {
                    setSubFacet(null);
                    setQ('');
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Volver a filtros"
                  style={s.backBtn}
                >
                  <Ionicons name="chevron-back" size={22} color={C.text} />
                </Pressable>
                <Text style={s.title} numberOfLines={1}>{subMeta.label}</Text>
                {subFacet === 'author' && authorLoading ? (
                  <ActivityIndicator size="small" color={C.accent} style={{ marginRight: S.sm }} />
                ) : null}
                <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar">
                  <Ionicons name="close" size={22} color={C.dim} />
                </Pressable>
              </View>

              {subMeta.searchable ? (
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder={`Buscar ${subMeta.label.toLowerCase()}…`}
                  placeholderTextColor={C.muted}
                  autoCorrect={false}
                  style={s.search}
                />
              ) : null}

              <FlatList
                data={['__all', ...facetOptions]}
                keyExtractor={(item) => item}
                keyboardShouldPersistTaps="handled"
                style={s.subList}
                renderItem={({ item }) => {
                  const isAll = item === '__all';
                  const selected = isAll ? filters[subFacet] == null : filters[subFacet] === item;
                  return (
                    <Pressable
                      onPress={() => {
                        onChange({ ...filters, [subFacet]: isAll ? null : item });
                        setSubFacet(null);
                        setQ('');
                      }}
                      style={({ pressed }) => [s.optRow, selected && s.optRowActive, pressed && { opacity: 0.76 }]}
                    >
                      <Text style={[s.optText, selected && s.optTextActive]} numberOfLines={2}>
                        {isAll ? 'Todos' : item}
                      </Text>
                      {selected ? <Ionicons name="checkmark" size={18} color={C.accent} /> : null}
                    </Pressable>
                  );
                }}
                ListEmptyComponent={
                  <Text style={s.emptySub}>
                    {subFacet === 'author' && authorLoading ? 'Buscando…' : 'Sin resultados'}
                  </Text>
                }
              />
            </>
          ) : (
            <>
              <View style={s.head}>
                <Text style={s.title}>Filtros y orden</Text>
                {activeCount > 0 ? (
                  <Pressable
                    onPress={() => onChange({ ...DEFAULT_FILTERS, sort: filters.sort })}
                    hitSlop={8}
                    style={s.clearBtn}
                  >
                    <Text style={s.clearT}>Limpiar ({activeCount})</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar">
                  <Ionicons name="close" size={22} color={C.dim} />
                </Pressable>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 480 }}>
                <Text style={s.groupLabel}>ORDENAR POR</Text>
                <View style={s.pillWrap}>
                  {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => {
                    const active = filters.sort === k;
                    return (
                      <Pressable
                        key={k}
                        onPress={() => onChange({ ...filters, sort: k })}
                        style={({ pressed }) => [s.pill, active && s.pillActive, pressed && { opacity: 0.78 }]}
                      >
                        <Text style={[s.pillT, active && s.pillTActive]}>{SORT_LABELS[k]}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                {showState ? (
                  <>
                    <Text style={[s.groupLabel, { marginTop: S.lg }]}>ESTADO DE COLECCIÓN</Text>
                    <View style={s.pillWrap}>
                      {(Object.keys(STATE_LABELS) as CollState[]).map((k) => {
                        const active = filters.state === k;
                        return (
                          <Pressable
                            key={k}
                            onPress={() => onChange({ ...filters, state: k })}
                            style={({ pressed }) => [s.pill, active && s.pillActive, pressed && { opacity: 0.78 }]}
                          >
                            <Text style={[s.pillT, active && s.pillTActive]}>{STATE_LABELS[k]}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                ) : null}

                <Text style={[s.groupLabel, { marginTop: S.lg }]}>FILTRAR POR</Text>
                <View style={s.facetBox}>
                  {FACETS.map((f, idx) => {
                    const val = filters[f.key];
                    return (
                      <React.Fragment key={f.key}>
                        {idx > 0 ? <View style={s.hairline} /> : null}
                        <Pressable
                          onPress={() => {
                            setQ('');
                            setSubFacet(f.key);
                          }}
                          style={({ pressed }) => [s.facetRow, pressed && { opacity: 0.75 }]}
                        >
                          <Ionicons name={f.icon} size={18} color={val ? C.accent : C.dim} style={{ marginRight: S.md }} />
                          <Text style={s.facetLabel}>{f.label}</Text>
                          <Text style={[s.facetVal, val && { color: C.accent, fontWeight: '600' }]} numberOfLines={1}>
                            {val ?? 'Todos'}
                          </Text>
                          <Ionicons name="chevron-forward" size={16} color={C.muted} />
                        </Pressable>
                      </React.Fragment>
                    );
                  })}
                </View>
              </ScrollView>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: C.backdrop },
  sheet: {
    backgroundColor: C.card,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    maxHeight: '84%',
    paddingTop: S.md,
    paddingHorizontal: S.lg,
  },
  grip: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: R.pill,
    backgroundColor: C.borderStrong,
    marginBottom: S.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: S.md },
  backBtn: { marginRight: S.sm, paddingVertical: 2 },
  title: { ...T.title, fontSize: 17, color: C.text, flex: 1 },
  clearBtn: { marginRight: S.md, paddingVertical: S.xxs, paddingHorizontal: S.sm },
  clearT: { ...T.label, color: C.accent },
  groupLabel: { ...T.badge, color: C.muted, letterSpacing: 0.6, marginBottom: S.sm },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: S.sm },
  pill: {
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.pill,
    backgroundColor: C.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  pillActive: { backgroundColor: C.accentSoft, borderColor: C.accentBorder },
  pillT: { ...T.label, color: C.dim },
  pillTActive: { color: C.accent, fontWeight: '700' },
  facetBox: {
    backgroundColor: C.card2,
    borderRadius: R.lg,
    overflow: 'hidden',
    marginBottom: S.sm,
  },
  facetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
  },
  facetLabel: { ...T.body, fontWeight: '600', color: C.text, flex: 1 },
  facetVal: { ...T.caption, color: C.muted, maxWidth: '48%', marginRight: S.xs, textAlign: 'right' },
  hairline: { height: StyleSheet.hairlineWidth, backgroundColor: C.border, marginLeft: S.md + 30 },
  search: {
    ...T.body,
    fontSize: 15,
    backgroundColor: C.card2,
    color: C.text,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm + 2,
    marginBottom: S.sm,
  },
  subList: { flexGrow: 0, maxHeight: 420 },
  optRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingVertical: S.md,
    paddingHorizontal: S.md,
    borderRadius: R.sm,
  },
  optRowActive: { backgroundColor: C.accentSoft },
  optText: { ...T.body, fontSize: 15, color: C.text, flex: 1 },
  optTextActive: { color: C.accent, fontWeight: '700' },
  emptySub: { ...T.body, color: C.dim, textAlign: 'center', padding: S.xl },
});
