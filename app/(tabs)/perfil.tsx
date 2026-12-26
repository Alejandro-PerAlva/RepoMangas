import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { resolveLegacyEditions, syncActiveEditions, syncNovedades } from '../../src/services/scraper';
import { Btn, ErrorBanner, ProgressBar } from '../../src/components/ui';
import { C, R, S, T } from '../../src/theme';
import { eur } from '../../src/lib/filters';
import type { Stats } from '../../src/types';

const INITIAL_STATS: Stats = {
  owned: 0,
  read: 0,
  value: 0,
  started: 0,
  completed: 0,
  wishNow: 0,
  wishMonth: 0,
  wishLater: 0,
  wishCount: 0,
  wishEditions: 0,
  topPublishers: [],
};

const Stat = ({ label, value }: { label: string; value: string }) => (
  <View style={s.statCard}>
    <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
    <Text style={s.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
      {value}
    </Text>
  </View>
);

export default function Perfil() {
  const focused = useIsFocused();
  const { data: st, loading, error, refetch } = useQuery(
    repo.getStats,
    [],
    INITIAL_STATS,
    ['editions', 'volumes'],
    focused,
  );
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [postSyncing, setPostSyncing] = useState(false);
  const [syncing, setSyncing] = useState<{ done: number; total: number } | null>(null);

  const appVersion = Constants.expoConfig?.version ?? '2.2.0';

  const exportDb = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const f = new File(Paths.cache, `repomangas-backup-${repo.todayISO()}.json`);
      if (f.exists) f.delete();
      f.create();
      f.write(await repo.exportAll());
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(f.uri, { mimeType: 'application/json' });
      } else {
        Alert.alert('Copia creada', f.uri);
      }
    } catch (e) {
      Alert.alert('Error al exportar', e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async () => {
    if (importing) return;
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/*'], copyToCacheDirectory: true });
      if (r.canceled) return;
      const json = await new File(r.assets[0].uri).text();
      const preview = repo.inspectBackup(json);
      const dateStr = preview.exportedAt
        ? new Date(preview.exportedAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
        : 'desconocida';
      const summary = [
        `Formato: v${preview.version} (fecha: ${dateStr})`,
        `• ${preview.editions} colecciones`,
        `• ${preview.ownedVolumes} tomos en posesión (${preview.readVolumes} leídos)`,
        `• ${preview.followedEditions} en lista de deseos`,
        '',
        'Esto reemplazará todos tus datos actuales.',
      ].join('\n');

      Alert.alert('Confirmar importación', summary, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Importar',
          style: 'destructive',
          onPress: async () => {
            setImporting(true);
            try {
              await repo.importAll(json);
              const legacyIds = await repo.legacyEditionIds();
              if (legacyIds.length > 0) {
                setPostSyncing(true);
                Alert.alert(
                  'Copia restaurada',
                  `Se han importado ${preview.editions} colecciones y ${preview.ownedVolumes} tomos.\nActualizando fichas y calendario en segundo plano…`,
                );
                Promise.allSettled([resolveLegacyEditions(), syncNovedades(true)]).finally(() => {
                  setPostSyncing(false);
                });
              } else {
                Alert.alert(
                  'Copia restaurada',
                  `Se han importado ${preview.editions} colecciones y ${preview.ownedVolumes} tomos.`,
                );
                syncNovedades().catch(() => {});
              }
            } catch (e) {
              Alert.alert('Error al importar', e instanceof Error ? e.message : String(e));
            } finally {
              setImporting(false);
            }
          },
        },
      ]);
    } catch (e) {
      Alert.alert('Archivo no válido', e instanceof Error ? e.message : String(e));
    }
  };

  const refreshActive = async () => {
    if (syncing) return;
    setSyncing({ done: 0, total: 0 });
    try {
      const res = await syncActiveEditions((done, total) => setSyncing({ done, total }));
      if (res.updated === 0 && res.failed === 0) {
        Alert.alert('Todo al día', 'No tienes series abiertas o pausadas que actualizar.');
      } else {
        Alert.alert(
          'Actualización completada',
          `${res.updated} ${res.updated === 1 ? 'serie actualizada' : 'series actualizadas'}${res.failed ? ` · ${res.failed} con error de conexión` : ''}.`,
        );
      }
    } catch (e) {
      Alert.alert('Error al actualizar', e instanceof Error ? e.message : String(e));
    } finally {
      setSyncing(null);
    }
  };

  const clearImages = async () => {
    await Image.clearDiskCache();
    await Image.clearMemoryCache();
    Alert.alert('Caché de imágenes limpiada');
  };

  const pct = st.owned ? Math.round((st.read / st.owned) * 100) : 0;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      {error ? <ErrorBanner text="No se pudieron cargar las estadísticas." onRetry={refetch} /> : null}
      {postSyncing ? (
        <View style={s.syncBanner}>
          <ActivityIndicator size="small" color={C.accent} style={{ marginRight: S.sm }} />
          <Text style={s.syncBannerT}>Actualizando fichas y calendario tras la importación…</Text>
        </View>
      ) : null}

      {loading && st.owned === 0 && st.wishCount === 0 ? (
        <ActivityIndicator color={C.accent} style={s.loader} />
      ) : (
        <>
          <View style={s.statGrid}>
            <Stat label="Tomos en posesión" value={String(st.owned)} />
            <Stat label="Valor de la colección" value={eur(st.value)} />
            <Stat label="Series empezadas" value={String(st.started)} />
            <Stat label="Series completadas" value={String(st.completed)} />
          </View>

          <View style={s.card}>
            <Text style={s.cardLabel}>Lectura (leídos / tenidos)</Text>
            <Text style={s.readingValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {pct}% · {st.read}/{st.owned}
            </Text>
            <ProgressBar value={st.owned ? st.read / st.owned : 0} color={C.green} />
          </View>

          <View style={s.card}>
            <Text style={s.cardTitle}>Presupuesto de la lista de deseos</Text>
            <Text style={s.wishSub}>
              {st.wishCount} {st.wishCount === 1 ? 'tomo' : 'tomos'} en {st.wishEditions}{' '}
              {st.wishEditions === 1 ? 'colección' : 'colecciones'}
            </Text>
            <Text style={[s.wishLine, { color: C.green, marginTop: S.xs }]}>Ya a la venta: {eur(st.wishNow)}</Text>
            <Text style={[s.wishLine, { color: C.amber }]}>Sale este mes: {eur(st.wishMonth)}</Text>
            <Text style={[s.wishLine, { color: C.dim }]}>Más adelante / sin fecha: {eur(st.wishLater)}</Text>
            <Text style={s.wishTotal}>Total: {eur(st.wishNow + st.wishMonth + st.wishLater)}</Text>
          </View>

          {st.topPublishers.length > 0 ? (
            <View style={s.card}>
              <Text style={[s.cardTitle, { marginBottom: S.sm }]}>Top editoriales</Text>
              {st.topPublishers.map((p) => (
                <View key={p.name} style={s.pubItem}>
                  <View style={s.pubRow}>
                    <Text style={s.pubName} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={s.pubCount}>
                      {p.count} {p.count === 1 ? 'tomo' : 'tomos'}
                    </Text>
                  </View>
                  <ProgressBar value={st.owned ? p.count / st.owned : 0} />
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}

      <View style={s.actionsWrap}>
        <Text style={s.cardTitle}>Sincronización y datos</Text>
        <Btn
          label={syncing ? `Actualizando (${syncing.done}/${syncing.total})…` : 'Actualizar series abiertas'}
          icon="sync"
          kind="primary"
          loading={!!syncing}
          onPress={refreshActive}
        />
        {syncing && syncing.total > 0 ? <ProgressBar value={syncing.done / syncing.total} color={C.accent} /> : null}
        <Btn label="Exportar copia (JSON)" icon="download" loading={exporting} onPress={exportDb} />
        <Btn label="Importar copia (JSON v1 / v2)" icon="push" loading={importing} onPress={handleImport} />
        <Btn label="Limpiar caché de imágenes" icon="trash" onPress={clearImages} />
      </View>

      <Text style={s.footer}>
        Mangas {appVersion} · Datos de listadomanga.es · Todo se guarda en tu dispositivo
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { padding: S.sm, paddingBottom: S.xxl + S.lg },
  loader: { marginVertical: S.xxl },
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.accentSoft,
    borderWidth: 1,
    borderColor: C.accentBorder,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    margin: S.xxs,
  },
  syncBannerT: { ...T.caption, color: C.text, flex: 1 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  statCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    padding: S.md + 2,
    borderRadius: R.lg,
    margin: S.xxs,
  },
  statLabel: { ...T.caption, color: C.dim },
  statValue: { ...T.display, color: C.text, marginTop: S.xxs },
  card: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.border,
    padding: S.md + 2,
    borderRadius: R.lg,
    margin: S.xxs,
  },
  cardLabel: { ...T.caption, color: C.dim },
  cardTitle: { ...T.section, color: C.text },
  readingValue: { ...T.display, color: C.text, marginVertical: S.xxs },
  wishSub: { ...T.body, color: C.dim, marginTop: S.xs },
  wishLine: { ...T.body, marginTop: 2 },
  wishTotal: { ...T.body, color: C.text, fontWeight: '700', marginTop: S.xs },
  pubItem: { marginBottom: S.sm },
  pubRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: S.xxs },
  pubName: { ...T.label, color: C.text, flex: 1, marginRight: S.sm },
  pubCount: { ...T.caption, color: C.dim },
  actionsWrap: { margin: S.xxs, marginTop: S.md, gap: S.sm },
  footer: { ...T.micro, fontWeight: '400', color: C.muted, textAlign: 'center', marginTop: S.xxl },
});
