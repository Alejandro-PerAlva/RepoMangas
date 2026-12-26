import React, { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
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
  const [busy, setBusy] = useState<'owned' | 'read' | 'upto' | null>(null);

  if (!volume) return null;
  const out = isOut(volume, today);

  const runAction = async (kind: 'owned' | 'read' | 'upto', fn: () => Promise<void>, closeAfter = false) => {
    if (busy) return;
    tap();
    setBusy(kind);
    try {
      await fn();
      if (closeAfter) onClose();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={s.modalRoot}>
        <Pressable style={[StyleSheet.absoluteFill, s.backdrop]} onPress={onClose} accessibilityLabel="Cerrar detalle del tomo" />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={s.grip} />
          <View style={s.header}>
            <Cover uri={volume.cover_url} style={s.cover} />
            <View style={s.info}>
              <Text style={s.title} numberOfLines={3}>{volume.title}</Text>
              <Text style={s.meta}>{fmtDate(volume.release_date, volume.release_date_approx)}</Text>
              <Text style={s.meta}>
                {[volume.price != null ? eur(volume.price) : null, volume.pages ? `${volume.pages} págs.` : null]
                  .filter(Boolean)
                  .join(' · ') || 'Datos n/d'}
              </Text>
              {!out ? (
                <View style={s.unreleasedPill}>
                  <Ionicons name="time-outline" size={13} color={C.amber} style={{ marginRight: S.xxs }} />
                  <Text style={s.unreleasedPillT}>
                    {volume.phase === 2 ? 'Aún no editado' : 'Aún no ha salido a tienda'}
                  </Text>
                </View>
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
                  loading={busy === 'owned'}
                  disabled={busy !== null && busy !== 'owned'}
                  onPress={() => runAction('owned', () => repo.setVolumeFlag(volume.id, 'owned', !volume.owned), false)}
                  style={s.actionBtn}
                />
                <Btn
                  label={volume.read ? 'Leído ✓' : 'Leído'}
                  kind={volume.read ? 'green' : 'default'}
                  icon="checkmark-circle"
                  loading={busy === 'read'}
                  disabled={busy !== null && busy !== 'read'}
                  onPress={() => runAction('read', () => repo.setVolumeFlag(volume.id, 'read', !volume.read), false)}
                  style={s.actionBtn}
                />
              </View>
              {!volume.owned ? (
                <Text style={s.hint}>Marcar «Leído» añade también el tomo a tu colección.</Text>
              ) : null}
              <Btn
                label={`Tengo y leído hasta el #${volume.number}`}
                icon="flash"
                loading={busy === 'upto'}
                disabled={busy !== null && busy !== 'upto'}
                onPress={() => runAction('upto', () => repo.ownedAndReadUpTo(volume.edition_id, volume.number), true)}
                style={s.uptoBtn}
              />
            </>
          ) : (
            <Text style={s.unreleasedHint}>
              Podrás marcarlo como «Tengo» o «Leído» cuando salga a la venta.
            </Text>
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
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    paddingHorizontal: S.lg,
    paddingTop: S.md,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
  },
  grip: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: R.pill,
    backgroundColor: C.borderStrong,
    marginBottom: S.md,
  },
  header: { flexDirection: 'row' },
  cover: { width: 88, height: 132 },
  info: { flex: 1, marginLeft: S.lg, justifyContent: 'center' },
  title: { ...T.title, fontSize: 17, color: C.text, marginBottom: S.xs },
  meta: { ...T.body, color: C.dim, marginTop: 2 },
  unreleasedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: C.amberSoft,
    paddingHorizontal: S.sm,
    paddingVertical: S.xxs,
    borderRadius: R.pill,
    marginTop: S.sm,
  },
  unreleasedPillT: { ...T.caption, color: C.amber, fontWeight: '600' },
  row: { flexDirection: 'row', gap: S.sm, marginTop: S.lg },
  actionBtn: { flex: 1, minHeight: 48 },
  uptoBtn: { marginTop: S.sm, minHeight: 48 },
  hint: { ...T.caption, color: C.muted, marginTop: S.sm, textAlign: 'center' },
  unreleasedHint: { ...T.body, color: C.dim, marginTop: S.lg },
});
