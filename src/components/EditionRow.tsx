import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Cover, ProgressBar, statusColor } from './ui';
import { C, S, T } from '../theme';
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
          <Text style={{ color: statusColor(e.status), fontWeight: '600' }}>{e.status}</Text>
          {e.total_es ? ` · ${e.total_es} ES` : ''}
          {e.total_jp ? ` · ${e.total_jp} ${formatOriginRegion(e.origin_lang)}` : ''}
        </Text>
        {wish ? (
          <Text style={s.wishMeta} numberOfLines={1}>
            Faltan {e.wish_count} {e.wish_count === 1 ? 'tomo' : 'tomos'} · {eur(e.wish_price)}
          </Text>
        ) : (
          <View style={s.progressWrap}>
            <ProgressBar value={progress(e)} height={3} />
            <Text style={s.progressText} numberOfLines={1}>
              {e.owned_count}/{total || '?'} tomos · {e.read_count} leídos{e.followed ? ' · ★' : ''}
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
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  rowPressed: { backgroundColor: C.card },
  cover: { width: 62, height: 93 },
  body: { flex: 1, marginLeft: S.md + 2, justifyContent: 'center' },
  title: { ...T.card, color: C.text },
  sub: { ...T.caption, color: C.dim, marginTop: 3 },
  wishMeta: { ...T.label, color: C.text, marginTop: S.sm },
  progressWrap: { marginTop: S.sm },
  progressText: { ...T.micro, fontWeight: '400', color: C.dim, marginTop: S.xxs },
});
