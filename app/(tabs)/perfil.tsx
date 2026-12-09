import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useQuery } from '../../src/db/useQuery';
import * as repo from '../../src/db/repo';
import { syncActiveEditions } from '../../src/services/scraper';
import { Btn, ProgressBar } from '../../src/components/ui';
import { C } from '../../src/theme';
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
  <View style={{ flex: 1, backgroundColor: C.card, padding: 14, borderRadius: 12, margin: 4, minWidth: '45%' }}>
    <Text style={{ color: C.dim, fontSize: 12 }}>{label}</Text>
    <Text style={{ color: C.text, fontSize: 22, fontWeight: '800', marginTop: 4 }}>{value}</Text>
  </View>
);

export default function Perfil() {
  const { data: st } = useQuery(repo.getStats, [], INITIAL_STATS, ['editions', 'volumes']);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [syncing, setSyncing] = useState<{ done: number; total: number } | null>(null);

  const appVersion = Constants.expoConfig?.version ?? '2.0.0';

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

  const importDb = async () => {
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
              Alert.alert('Copia restaurada', `Se han importado ${preview.editions} colecciones y ${preview.ownedVolumes} tomos.`);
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
          `${res.updated} ${res.updated === 1 ? 'serie actualizada' : 'series actualizadas'}${res.failed ? ` · ${res.failed} con error de conexión` : ''}.`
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
    <ScrollView contentContainerStyle={{ padding: 8, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Stat label="Tomos en posesión" value={String(st.owned)} />
        <Stat label="Valor de la colección" value={eur(st.value)} />
        <Stat label="Series empezadas" value={String(st.started)} />
        <Stat label="Series completadas" value={String(st.completed)} />
      </View>

      <View style={{ backgroundColor: C.card, padding: 14, borderRadius: 12, margin: 4 }}>
        <Text style={{ color: C.dim, fontSize: 12 }}>Lectura (leídos / tenidos)</Text>
        <Text style={{ color: C.text, fontSize: 22, fontWeight: '800', marginVertical: 4 }}>
          {pct}% · {st.read}/{st.owned}
        </Text>
        <ProgressBar value={st.owned ? st.read / st.owned : 0} color={C.green} />
      </View>

      <View style={{ backgroundColor: C.card, padding: 14, borderRadius: 12, margin: 4 }}>
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>Presupuesto de la lista de deseos</Text>
        <Text style={{ color: C.dim, marginTop: 6 }}>
          {st.wishCount} tomos en {st.wishEditions} {st.wishEditions === 1 ? 'colección' : 'colecciones'}
        </Text>
        <Text style={{ color: C.green, marginTop: 6 }}>Ya a la venta: {eur(st.wishNow)}</Text>
        <Text style={{ color: C.amber, marginTop: 2 }}>Sale este mes: {eur(st.wishMonth)}</Text>
        <Text style={{ color: C.dim, marginTop: 2 }}>Más adelante / sin fecha: {eur(st.wishLater)}</Text>
        <Text style={{ color: C.text, marginTop: 6, fontWeight: '700' }}>
          Total: {eur(st.wishNow + st.wishMonth + st.wishLater)}
        </Text>
      </View>

      {st.topPublishers.length > 0 ? (
        <View style={{ backgroundColor: C.card, padding: 14, borderRadius: 12, margin: 4 }}>
          <Text style={{ color: C.text, fontWeight: '800', fontSize: 16, marginBottom: 8 }}>Top editoriales</Text>
          {st.topPublishers.map((p) => (
            <View key={p.name} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 }}>
                <Text style={{ color: C.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={{ color: C.dim, fontSize: 12 }}>
                  {p.count} {p.count === 1 ? 'tomo' : 'tomos'}
                </Text>
              </View>
              <ProgressBar value={st.owned ? p.count / st.owned : 0} />
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ margin: 4, marginTop: 14, gap: 8 }}>
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>Sincronización y datos</Text>
        <Btn
          label={syncing ? `Actualizando (${syncing.done}/${syncing.total})…` : 'Actualizar series abiertas'}
          icon="sync"
          kind="primary"
          loading={!!syncing}
          onPress={refreshActive}
        />
        {syncing && syncing.total > 0 ? (
          <ProgressBar value={syncing.done / syncing.total} color={C.accent} />
        ) : null}
        <Btn label="Exportar copia (JSON)" icon="download" loading={exporting} onPress={exportDb} />
        <Btn label="Importar copia (JSON v1 / v2)" icon="push" loading={importing} onPress={importDb} />
        <Btn label="Limpiar caché de imágenes" icon="trash" onPress={clearImages} />
      </View>

      <Text style={{ color: C.dim, fontSize: 11, textAlign: 'center', marginTop: 24 }}>
        Mangas {appVersion} · Datos de listadomanga.es · Todo se guarda en tu dispositivo
      </Text>
    </ScrollView>
  );
}
