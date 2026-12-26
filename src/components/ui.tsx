import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, R, S, T } from '../theme';
import { matches } from '../lib/search';

export function Cover({ uri, style, dim }: { uri: string | null; style?: StyleProp<ImageStyle>; dim?: boolean }) {
  return (
    <Image
      source={uri ? { uri } : undefined}
      style={[{ backgroundColor: C.card2, borderRadius: R.xs }, style, dim && { opacity: 0.45 }]}
      cachePolicy="disk"
      contentFit="cover"
      transition={150}
    />
  );
}

export function Chip({
  label,
  onPress,
  active,
  icon,
  color,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  active?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={({ pressed }) => [
        s.chip,
        active && { backgroundColor: C.accent, borderColor: C.accent },
        color ? { borderColor: color } : null,
        pressed && onPress && { opacity: 0.78 },
        disabled && { opacity: 0.5 },
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={13}
          color={active ? C.onAccent : color ?? C.dim}
          style={{ marginRight: S.xxs }}
        />
      ) : null}
      <Text style={[s.chipT, active && { color: C.onAccent }, color ? { color } : null]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Btn({
  label,
  onPress,
  icon,
  kind = 'default',
  style,
  disabled,
  loading,
}: {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  kind?: 'default' | 'primary' | 'amber' | 'green' | 'danger';
  style?: ViewStyle;
  disabled?: boolean;
  loading?: boolean;
}) {
  const bg = { default: C.card2, primary: C.accent, amber: C.amber, green: C.green, danger: C.red }[kind];
  const fg = kind === 'amber' || kind === 'green' ? C.onBright : C.onAccent;
  const off = disabled || loading;
  return (
    <Pressable
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: off ? 0.55 : pressed ? 0.78 : 1 },
        kind === 'default' && { borderWidth: 1, borderColor: C.border },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} style={{ marginRight: S.sm }} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={fg} style={{ marginRight: S.xs }} />
      ) : null}
      <Text style={[T.body, { color: fg, fontWeight: '700' }]}>{label}</Text>
    </Pressable>
  );
}

export function SearchInput({
  value,
  onChangeText,
  placeholder,
  loading,
  style,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  loading?: boolean;
  style?: ViewStyle;
}) {
  return (
    <View style={[s.searchWrap, style]}>
      <Ionicons name="search" size={17} color={C.dim} style={{ marginRight: S.sm }} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.dim}
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={placeholder}
        style={s.searchInput}
      />
      {loading ? <ActivityIndicator size="small" color={C.accent} style={{ marginLeft: S.xs }} /> : null}
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Limpiar búsqueda"
          style={{ marginLeft: S.xs, padding: 2 }}
        >
          <Ionicons name="close-circle" size={18} color={C.dim} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ProgressBar({ value, color = C.accent }: { value: number; color?: string }) {
  return (
    <View style={s.track}>
      <View style={[s.fill, { width: `${Math.min(100, Math.max(0, value * 100))}%`, backgroundColor: color }]} />
    </View>
  );
}

export const Empty = ({ text, icon }: { text: string; icon?: keyof typeof Ionicons.glyphMap }) => (
  <View style={s.empty}>
    {icon ? <Ionicons name={icon} size={32} color={C.muted} style={{ marginBottom: S.sm }} /> : null}
    <Text style={[T.body, { color: C.dim, textAlign: 'center' }]}>{text}</Text>
  </View>
);

export const SectionTitle = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[s.sectionWrap, style]}>
    <Text style={[T.section, { color: C.text }]}>{children}</Text>
  </View>
);

export function ErrorBanner({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <View style={s.errBanner}>
      <Ionicons name="warning-outline" size={16} color={C.amber} style={{ marginRight: S.sm }} />
      <Text style={[T.caption, { color: C.amber, flex: 1 }]}>{text}</Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Reintentar"
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, marginLeft: S.sm })}
        >
          <Text style={[T.caption, { color: C.text, fontWeight: '700' }]}>Reintentar</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message ?? 'Error inesperado' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={s.errorScreen}>
          <Ionicons name="alert-circle-outline" size={48} color={C.red} />
          <Text style={[T.title, { color: C.text, marginTop: S.md, textAlign: 'center' }]}>Algo salió mal</Text>
          <Text style={[T.label, { color: C.dim, fontWeight: '400', marginTop: S.sm, textAlign: 'center' }]}>
            Tus datos guardados en SQLite siguen a salvo.
          </Text>
          {this.state.message ? (
            <Text style={[T.micro, { color: C.muted, fontWeight: '400', marginTop: S.sm, textAlign: 'center' }]} numberOfLines={3}>
              {this.state.message}
            </Text>
          ) : null}
          <Btn
            label="Reintentar"
            icon="refresh"
            kind="primary"
            onPress={() => this.setState({ hasError: false, message: '' })}
            style={{ marginTop: S.xl, minWidth: 160 }}
          />
        </View>
      );
    }
    return this.props.children;
  }
}

export const statusColor = (s: string | null) =>
  s === 'Abierta' ? C.green : s === 'Cerrada' ? C.accent : s === 'Cancelada' ? C.red : s === 'Pausada' ? C.amber : C.dim;

/** "España · Abierta · 22" style pill */
export function StatusPill({ region, status, count }: { region: string; status: string | null; count: number | null }) {
  const col = statusColor(status);
  return (
    <View style={[s.statusPill, { borderColor: col }]}>
      <Text style={[T.badge, { color: C.dim }]}>{region.toUpperCase()}</Text>
      <Text style={[T.label, { color: col, fontWeight: '800' }]}>
        {status ?? 'n/d'}
        {count != null ? ` · ${count} ${count === 1 ? 'tomo' : 'tomos'}` : ''}
      </Text>
    </View>
  );
}

export interface Opt {
  key: string;
  label: string;
}

/** Bottom-sheet single-choice picker with optional (remote) search. Safe for Android nav bars. */
export function PickerModal({
  visible,
  title,
  options,
  selected,
  onSelect,
  onClose,
  searchable,
  loading,
  onQuery,
  allLabel = 'Todos',
}: {
  visible: boolean;
  title: string;
  options: Opt[];
  selected: string | null;
  onSelect: (k: string | null) => void;
  onClose: () => void;
  searchable?: boolean;
  loading?: boolean;
  onQuery?: (q: string) => void;
  allLabel?: string | null;
}) {
  const [q, setQ] = React.useState('');
  React.useEffect(() => {
    if (!visible) setQ('');
  }, [visible]);
  React.useEffect(() => {
    if (visible && onQuery) onQuery(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, visible]);
  const insets = useSafeAreaInsets();
  const list = React.useMemo(() => {
    const t = q.trim();
    const f = t ? options.filter((o) => matches(o.label, t)) : options;
    return f.slice(0, 300);
  }, [options, q]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={p.backdrop} onPress={onClose} accessibilityLabel="Cerrar selector" />
      <View style={[p.sheet, { paddingBottom: S.lg + insets.bottom }]}>
        <View style={p.grip} />
        <View style={p.head}>
          <Text style={p.title} numberOfLines={1}>{title}</Text>
          {loading ? <ActivityIndicator color={C.accent} style={{ marginRight: S.md }} /> : null}
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
            <Ionicons name="close" size={24} color={C.dim} />
          </Pressable>
        </View>
        {searchable && (
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Buscar…"
            placeholderTextColor={C.dim}
            autoCorrect={false}
            style={p.search}
          />
        )}
        <FlatList
          data={allLabel ? [{ key: '__all', label: allLabel }, ...list] : list}
          keyExtractor={(o) => o.key}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0 }}
          renderItem={({ item }) => {
            const on = item.key === '__all' ? selected == null : selected === item.key;
            return (
              <Pressable
                onPress={() => {
                  onSelect(item.key === '__all' ? null : item.key);
                  onClose();
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [p.row, on && { backgroundColor: C.accentSoft }, pressed && { opacity: 0.78 }]}
              >
                <Text style={[p.rowT, on && { color: C.accent, fontWeight: '800' }]} numberOfLines={2}>
                  {item.label}
                </Text>
                {on ? <Ionicons name="checkmark" size={18} color={C.accent} /> : null}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <Text style={[T.body, { color: C.dim, padding: S.xl, textAlign: 'center' }]}>
              {loading ? 'Buscando…' : 'Sin resultados'}
            </Text>
          }
        />
      </View>
    </Modal>
  );
}

export interface SheetAction {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  danger?: boolean;
  onPress: () => void;
}

/** Bottom-sheet action menu with one-handed reachability and safe area padding. */
export function ActionSheet({
  visible,
  title,
  actions,
  onClose,
}: {
  visible: boolean;
  title: string;
  actions: SheetAction[];
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={p.backdrop} onPress={onClose} accessibilityLabel="Cerrar acciones" />
      <View style={[p.sheet, { paddingBottom: S.lg + insets.bottom }]}>
        <View style={p.grip} />
        <View style={p.head}>
          <Text style={p.title} numberOfLines={1}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
            <Ionicons name="close" size={24} color={C.dim} />
          </Pressable>
        </View>
        <View style={{ gap: S.xs }}>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              onPress={() => {
                onClose();
                a.onPress();
              }}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              style={({ pressed }) => [
                p.actionRow,
                a.danger && { backgroundColor: C.redSoft, borderColor: C.red },
                pressed && { opacity: 0.78 },
              ]}
            >
              {a.icon ? (
                <Ionicons
                  name={a.icon}
                  size={19}
                  color={a.danger ? C.red : C.text}
                  style={{ marginRight: S.md }}
                />
              ) : null}
              <Text style={[T.body, { color: a.danger ? C.red : C.text, fontWeight: '700', flex: 1 }]}>
                {a.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.card,
    paddingHorizontal: S.md,
    paddingVertical: S.xs + 1,
    borderRadius: R.pill,
    maxWidth: 260,
  },
  chipT: { ...T.label, color: C.dim },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: S.md,
    paddingHorizontal: S.lg,
    borderRadius: R.md,
  },
  track: { height: 5, borderRadius: R.pill, backgroundColor: C.card2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: R.pill },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: S.md,
    marginTop: S.sm,
    marginBottom: S.xs,
    backgroundColor: C.card,
    borderRadius: R.lg,
    paddingHorizontal: S.md,
    borderWidth: 1,
    borderColor: C.border,
  },
  searchInput: { ...T.card, fontWeight: '400', flex: 1, color: C.text, paddingVertical: S.sm + 2 },
  empty: { padding: S.xxl + S.lg, alignItems: 'center' },
  sectionWrap: { marginTop: S.lg, marginBottom: S.sm, paddingHorizontal: S.md },
  errBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.amberSoft,
    borderWidth: 1,
    borderColor: C.border,
    borderLeftWidth: 3,
    borderLeftColor: C.amber,
    marginHorizontal: S.md,
    marginVertical: S.xs,
    paddingHorizontal: S.md,
    paddingVertical: S.sm,
    borderRadius: R.sm,
  },
  errorScreen: {
    flex: 1,
    backgroundColor: C.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: S.xxl,
  },
  statusPill: {
    borderWidth: 1,
    backgroundColor: C.card,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
  },
});

const p = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: C.backdrop },
  sheet: {
    backgroundColor: C.card,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    borderTopWidth: 1,
    borderColor: C.border,
    maxHeight: '78%',
    paddingTop: S.md,
    paddingHorizontal: S.md,
  },
  grip: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: R.pill,
    backgroundColor: C.borderStrong,
    marginBottom: S.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.xxs, marginBottom: S.sm },
  title: { ...T.title, fontSize: 17, flex: 1, color: C.text },
  search: {
    ...T.card,
    fontWeight: '400',
    backgroundColor: C.card2,
    color: C.text,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    paddingVertical: S.sm + 2,
    marginBottom: S.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: S.md,
    paddingHorizontal: S.md,
    borderRadius: R.sm,
  },
  rowT: { ...T.card, fontWeight: '500', flex: 1, color: C.text },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card2,
    borderWidth: 1,
    borderColor: C.border,
    paddingVertical: S.md,
    paddingHorizontal: S.lg,
    borderRadius: R.md,
  },
});
