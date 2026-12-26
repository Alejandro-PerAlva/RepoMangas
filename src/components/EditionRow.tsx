import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Cover, ProgressBar, statusColor } from './ui';
import { C, R, S, T } from '../theme';
import { eur, formatOriginRegion, progress } from '../lib/filters';
import type { EditionSummary } from '../types';

export const EditionRow = memo(function EditionRow({ e, wish }: { e: EditionSummary; wish?: boolean }) {
  const total = Math.max(e.vol_count, e.total_es ?? 0);
  return (
    <Pressable
      style={({ pressed }) => [s.row, pressed && s.rowPressed]}
      onPress={() => router.push(`/edition/${e.id}`)}
      accessibilityRole="button"
      accessibilityLabel={e.name}
    >
      <Cover uri={e.cover_url} style={s.cover} />
      <View style={s.body}>
        <Text style={s.title} numberOfLines={2}>{e.name}</Text>
        <Text style={s.sub} numberOfLines={1}>
          {[e.publisher, e.format].filter(Boolean).join(' · ')}
        </Text>
        <Text style={s.sub} numberOfLines={1}>
          <Text style={{ color: statusColor(e.status), fontWeight: '700' }}>{e.status}</Text>
          {e.total_es ? ` · ${e.total_es} en España` : ''}
          {e.total_jp ? ` · ${e.total_jp} en ${formatOriginRegion(e.origin_lang)}` : ''}
        </Text>
        {wish ? (
          <Text style={[s.sub, s.wishMeta]} numberOfLines={1}>
            Me faltan {e.wish_count} {e.wish_count === 1 ? 'tomo' : 'tomos'} · {eur(e.wish_price)}
          </Text>
        ) : (
          <View style={s.progressWrap}>
            <ProgressBar value={progress(e)} />
            <Text style={s.sub} numberOfLines={1}>
              {e.owned_count}/{total || '?'} tomos · {e.read_count} leídos{e.followed ? ' · ★ en deseos' : ''}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
});

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    marginHorizontal: S.md,
    marginVertical: S.xxs,
    padding: S.md,
    borderRadius: R.lg,
  },
  rowPressed: {
    borderColor: C.borderStrong,
    opacity: 0.9,
  },
  cover: { width: 54, height: 78 },
  body: { flex: 1, marginLeft: S.md, justifyContent: 'center' },
  title: { ...T.card, color: C.text },
  sub: { ...T.caption, color: C.dim, marginTop: S.xxs - 1 },
  wishMeta: { color: C.text, fontWeight: '700', marginTop: S.xs },
  progressWrap: { marginTop: S.xs },
});
