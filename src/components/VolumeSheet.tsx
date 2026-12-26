import React from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cover, Btn } from './ui';
import { C, R, S, T } from '../theme';
import { eur, fmtDate, isOut } from '../lib/filters';
import { useToday } from '../lib/useToday';
import * as repo from '../db/repo';
import { tap } from '../lib/actions';
import type { Volume } from '../types';

export function VolumeSheet({ volume, onClose }: { volume: Volume | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const today = useToday();
  if (!volume) return null;
  const out = isOut(volume, today);

  const runAction = async (fn: () => Promise<void>, closeAfter = false) => {
    tap();
    try {
      await fn();
      if (closeAfter) onClose();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Cerrar detalle del tomo" />
      <View style={[s.sheet, { paddingBottom: S.lg + insets.bottom }]}>
        <View style={s.grip} />
        <View style={s.header}>
          <Cover uri={volume.cover_url} style={s.cover} />
          <View style={s.info}>
            <Text style={s.title} numberOfLines={4}>{volume.title}</Text>
            <Text style={s.meta}>{fmtDate(volume.release_date, volume.release_date_approx)}</Text>
            <Text style={s.meta}>{volume.price != null ? eur(volume.price) : 'Precio n/d'}</Text>
            <Text style={s.meta}>{volume.pages ? `${volume.pages} páginas` : 'Páginas n/d'}</Text>
            {!out ? (
              <Text style={[s.meta, { color: C.amber, fontWeight: '600' }]}>
                {volume.phase === 2 ? 'Aún no editado' : 'Aún no ha salido a tienda'}
              </Text>
            ) : null}
          </View>
        </View>
        {out ? (
          <>
            <View style={s.row}>
              <Btn
                label={volume.owned ? 'Lo tengo ✓' : 'Tengo'}
                kind={volume.owned ? 'primary' : 'default'}
                icon="library"
                onPress={() => runAction(() => repo.setVolumeFlag(volume.id, 'owned', !volume.owned), false)}
                style={s.flex}
              />
              <Btn
                label={volume.read ? 'Leído ✓' : 'Leído'}
                kind={volume.read ? 'green' : 'default'}
                icon="checkmark-circle"
                onPress={() => runAction(() => repo.setVolumeFlag(volume.id, 'read', !volume.read), false)}
                style={s.flex}
              />
            </View>
            {!volume.owned ? (
              <Text style={s.hint}>Marcar «Leído» añade también el tomo a tu colección.</Text>
            ) : null}
            <Btn
              label={`Tengo y leído hasta el #${volume.number}`}
              icon="flash"
              onPress={() => runAction(() => repo.ownedAndReadUpTo(volume.edition_id, volume.number), true)}
              style={{ marginTop: S.sm }}
            />
          </>
        ) : (
          <Text style={s.unreleasedHint}>
            Podrás marcarlo como «Tengo» o «Leído» cuando salga a la venta.
          </Text>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: C.backdrop },
  sheet: {
    backgroundColor: C.card,
    borderTopWidth: 1,
    borderColor: C.border,
    paddingHorizontal: S.lg,
    paddingTop: S.md,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
  },
  grip: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: R.pill,
    backgroundColor: C.borderStrong,
    marginBottom: S.md,
  },
  header: { flexDirection: 'row' },
  cover: { width: 90, height: 132 },
  info: { flex: 1, marginLeft: S.md },
  title: { ...T.title, fontSize: 17, color: C.text, marginBottom: S.xs },
  meta: { ...T.body, color: C.dim, marginTop: 2 },
  row: { flexDirection: 'row', gap: S.sm, marginTop: S.lg },
  flex: { flex: 1 },
  hint: { ...T.caption, color: C.muted, marginTop: S.sm, textAlign: 'center' },
  unreleasedHint: { ...T.body, color: C.dim, marginTop: S.lg },
});
