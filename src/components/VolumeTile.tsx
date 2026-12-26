import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Cover } from './ui';
import { C, R, S, T } from '../theme';
import type { Volume } from '../types';

export const VolumeTile = memo(function VolumeTile({
  v,
  onPress,
  onLongPress,
}: {
  v: Volume;
  onPress: (v: Volume) => void;
  onLongPress: (v: Volume) => void;
}) {
  const owned = !!v.owned;
  const stateLabel = `${v.title}${owned ? ', tenido' : ''}${v.read ? ', leído' : ''}${v.phase === 1 ? ', próximo' : ''}`;
  return (
    <Pressable
      onPress={() => onPress(v)}
      onLongPress={() => onLongPress(v)}
      delayLongPress={320}
      accessibilityRole="button"
      accessibilityLabel={stateLabel}
      style={({ pressed }) => [s.wrap, pressed && { opacity: 0.78 }]}
    >
      <View style={[s.frame, owned ? s.frameOwned : s.frameUnowned]}>
        <Cover uri={v.cover_url} style={s.img} dim={!owned} />
        {owned ? (
          <View style={s.owned}>
            <Ionicons name="library" size={11} color={C.onAccent} />
          </View>
        ) : null}
        {v.read ? (
          <View style={s.read}>
            <Ionicons name="checkmark" size={13} color={C.onBright} />
          </View>
        ) : null}
        {v.phase === 1 ? (
          <View style={s.tag}>
            <Text style={s.tagT}>PRÓXIMO</Text>
          </View>
        ) : null}
      </View>
      <Text style={[s.num, owned ? s.numOwned : s.numUnowned]} numberOfLines={1}>
        #{v.number}
      </Text>
    </Pressable>
  );
});

const s = StyleSheet.create({
  wrap: { flex: 1, padding: S.xs },
  frame: { aspectRatio: 2 / 3, borderRadius: R.sm, overflow: 'hidden', borderWidth: 1 },
  frameOwned: { borderColor: C.accentBorder },
  frameUnowned: { borderColor: C.border },
  img: { width: '100%', height: '100%', borderRadius: 0, borderWidth: 0 },
  owned: {
    position: 'absolute',
    left: S.xs,
    bottom: S.xs,
    backgroundColor: C.accent,
    borderRadius: R.xs,
    padding: 4,
  },
  read: {
    position: 'absolute',
    right: S.xs,
    top: S.xs,
    backgroundColor: C.green,
    borderRadius: R.pill,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    backgroundColor: C.amber,
    paddingHorizontal: S.xs,
    paddingVertical: 2,
    borderTopLeftRadius: R.xs,
  },
  tagT: { ...T.badge, fontSize: 9, color: C.onBright },
  num: { ...T.micro, textAlign: 'center', marginTop: S.xs },
  numOwned: { color: C.text },
  numUnowned: { color: C.muted },
});
