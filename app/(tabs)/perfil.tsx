import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { resolveLegacyEditions, syncActiveEditions, syncNovedades } from '../../src/services/scraper';
import { Divider, ErrorBanner, ProgressBar } from '../../src/components/ui';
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

function SettingRow({
  icon,
  title,
  subtitle,
  onPress,
  loading,
  accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress: () => void;
  loading?: boolean;
  accent?: boolean;
}) {
  return (
    <Pressable
      onPress={loading ? undefined : onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [s.settingRow, pressed && { backgroundColor: C.card2 }]}
    >
      <View style={[s.settingIcon, accent && { backgroundColor: C.accentSoft }]}>
        {loading ? (
          <ActivityIndicator size="small" color={accent ? C.accent : C.text} />
        ) : (
          <Ionicons name={icon} size={18} color={accent ? C.accent : C.text} />
        )}
      </View>
      <View style={s.settingText}>
        <Text style={s.settingTitle}>{title}</Text>
        {subtitle ? <Text style={s.settingSub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={C.muted} />
    </Pressable>
  );
}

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

  const appVersion = Constants.expoConfig?.version ?? '3.0.0';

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
  const wishTotal = st.wishNow + st.wishMonth + st.wishLater;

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
          {/* Bloque unificado de métricas */}
          <View style={s.metricsBox}>
            <View style={s.metricsRow}>
              <View style={s.metricCell}>
                <Text style={s.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                  {st.owned}
                </Text>
                <Text style={s.metricLbl}>Tomos</Text>
              </View>
              <View style={s.vDiv} />
              <View style={s.metricCell}>
                <Text style={s.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                  {eur(st.value)}
                </Text>
                <Text style={s.metricLbl}>Valor</Text>
              </View>
            </View>
            <Divider />
            <View style={s.metricsRow}>
              <View style={s.metricCell}>
                <Text style={s.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                  {st.started}
                </Text>
                <Text style={s.metricLbl}>Series empezadas</Text>
              </View>
              <View style={s.vDiv} />
              <View style={s.metricCell}>
                <Text style={s.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                  {st.completed}
                </Text>
                <Text style={s.metricLbl}>Completas</Text>
              </View>
            </View>
          </View>

          {/* Progreso de lectura */}
          <View style={s.section}>
            <View style={s.sectionHead}>
              <Text style={s.sectionTitle}>Lectura</Text>
              <Text style={s.sectionStat}>
                {pct}% · {st.read}/{st.owned}
              </Text>
            </View>
            <ProgressBar value={st.owned ? st.read / st.owned : 0} color={C.green} height={5} />
          </View>

          <Divider style={s.secDivider} />

          {/* Presupuesto de deseos */}
          <View style={s.section}>
            <View style={s.sectionHead}>
              <Text style={s.sectionTitle}>Presupuesto de deseos</Text>
              <Text style={s.sectionStat}>{eur(wishTotal)}</Text>
            </View>
            <Text style={s.budgetSub}>
              {st.wishCount} {st.wishCount === 1 ? 'tomo' : 'tomos'} en {st.wishEditions}{' '}
              {st.wishEditions === 1 ? 'colección' : 'colecciones'}
            </Text>
            <View style={s.budgetRows}>
              <View style={s.budgetLine}>
                <Text style={[s.budgetLbl, { color: C.green }]}>Ya a la venta</Text>
                <Text style={s.budgetVal}>{eur(st.wishNow)}</Text>
              </View>
              <View style={s.budgetLine}>
                <Text style={[s.budgetLbl, { color: C.amber }]}>Sale este mes</Text>
                <Text style={s.budgetVal}>{eur(st.wishMonth)}</Text>
              </View>
              <View style={s.budgetLine}>
                <Text style={s.budgetLbl}>Más adelante / sin fecha</Text>
                <Text style={s.budgetVal}>{eur(st.wishLater)}</Text>
              </View>
            </View>
          </View>

          {st.topPublishers.length > 0 ? (
            <>
              <Divider style={s.secDivider} />
              <View style={s.section}>
                <Text style={[s.sectionTitle, { marginBottom: S.md }]}>Top editoriales</Text>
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
                    <ProgressBar value={st.owned ? p.count / st.owned : 0} height={3} />
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </>
      )}

      <Divider style={s.secDivider} />

      <Text style={s.groupLabel}>DATOS Y SINCRONIZACIÓN</Text>
      <View style={s.settingsGroup}>
        <SettingRow
          icon="sync-outline"
          title={syncing ? `Actualizando (${syncing.done}/${syncing.total})…` : 'Actualizar series abiertas'}
          subtitle="Comprueba nuevos tomos en listadomanga.es"
          loading={!!syncing}
          accent
          onPress={refreshActive}
        />
        {syncing && syncing.total > 0 ? (
          <View style={s.syncProg}>
            <ProgressBar value={syncing.done / syncing.total} color={C.accent} height={3} />
          </View>
        ) : null}
        <Divider style={s.rowDiv} />
        <SettingRow
          icon="download-outline"
          title="Exportar copia de seguridad"
          subtitle="Archivo JSON portátil con toda tu colección"
          loading={exporting}
          onPress={exportDb}
        />
        <Divider style={s.rowDiv} />
        <SettingRow
          icon="push-outline"
          title="Importar copia de seguridad"
          subtitle="Compatible con backups v1.2 y v2.x"
          loading={importing}
          onPress={handleImport}
        />
        <Divider style={s.rowDiv} />
        <SettingRow
          icon="trash-outline"
          title="Limpiar caché de imágenes"
          subtitle="Libera espacio en disco sin borrar tu colección"
          onPress={clearImages}
        />
      </View>

      <Text style={s.footer}>
        Mangas {appVersion} · Datos de listadomanga.es · 100% local en tu dispositivo
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { paddingTop: S.sm, paddingBottom: S.xxl + S.lg },
  loader: { marginVertical: S.xxl },
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.accentSoft,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    marginHorizontal: S.lg,
    marginBottom: S.md,
  },
  syncBannerT: { ...T.caption, color: C.text, flex: 1 },
  metricsBox: {
    marginHorizontal: S.lg,
    backgroundColor: C.card,
    borderRadius: R.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    overflow: 'hidden',
  },
  metricsRow: { flexDirection: 'row', alignItems: 'center' },
  metricCell: { flex: 1, paddingVertical: S.lg, paddingHorizontal: S.md, alignItems: 'center' },
  metricVal: { ...T.display, color: C.text },
  metricLbl: { ...T.caption, color: C.dim, marginTop: 2 },
  vDiv: { width: StyleSheet.hairlineWidth, height: '60%', backgroundColor: C.border },
  section: { paddingHorizontal: S.lg, paddingVertical: S.lg },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: S.sm },
  sectionTitle: { ...T.section, color: C.text },
  sectionStat: { ...T.label, color: C.text, fontWeight: '700' },
  secDivider: { marginHorizontal: S.lg },
  budgetSub: { ...T.caption, color: C.muted, marginBottom: S.sm },
  budgetRows: { gap: S.xs },
  budgetLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  budgetLbl: { ...T.body, color: C.dim },
  budgetVal: { ...T.body, color: C.text, fontWeight: '600' },
  pubItem: { marginBottom: S.md },
  pubRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: S.xs },
  pubName: { ...T.label, color: C.text, flex: 1, marginRight: S.sm },
  pubCount: { ...T.caption, color: C.dim },
  groupLabel: {
    ...T.badge,
    color: C.muted,
    letterSpacing: 0.6,
    paddingHorizontal: S.lg,
    paddingTop: S.lg,
    paddingBottom: S.sm,
  },
  settingsGroup: {
    marginHorizontal: S.lg,
    backgroundColor: C.card,
    borderRadius: R.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingHorizontal: S.md,
    paddingVertical: S.md,
  },
  settingIcon: {
    width: 34,
    height: 34,
    borderRadius: R.sm,
    backgroundColor: C.card2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: S.md,
  },
  settingText: { flex: 1, marginRight: S.sm },
  settingTitle: { ...T.body, color: C.text, fontWeight: '600' },
  settingSub: { ...T.caption, color: C.muted, marginTop: 1 },
  rowDiv: { marginLeft: S.md + 34 + S.md },
  syncProg: { paddingHorizontal: S.md, paddingBottom: S.sm },
  footer: { ...T.micro, fontWeight: '400', color: C.muted, textAlign: 'center', marginTop: S.xxl, paddingHorizontal: S.lg },
});
