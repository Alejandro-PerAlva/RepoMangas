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
      style={[s.cover, style, dim && { opacity: 0.42 }]}
      cachePolicy="disk"
      contentFit="cover"
      transition={150}
    />
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[s.divider, style]} />;
}

export function SegmentedControl<K extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.segTrack, style]}>
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            onPress={() => onChange(opt.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [s.segItem, active && s.segItemActive, pressed && !active && { opacity: 0.7 }]}
          >
            <Text style={[s.segText, active && s.segTextActive]} numberOfLines={1}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function IconBtn({
  icon,
  onPress,
  badge,
  active,
  accessibilityLabel,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  badge?: number;
  active?: boolean;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        s.iconBtn,
        active && { backgroundColor: C.accentSoft, borderColor: C.accentBorder },
        pressed && { opacity: 0.72 },
      ]}
    >
      <Ionicons name={icon} size={19} color={active ? C.accent : C.text} />
      {badge && badge > 0 ? (
        <View style={s.iconBadge}>
          <Text style={s.iconBadgeT}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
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
        kind === 'default' && { borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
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
      <Ionicons name="search" size={17} color={C.muted} style={{ marginRight: S.sm }} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.muted}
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
          <Ionicons name="close-circle" size={18} color={C.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ProgressBar({ value, color = C.accent, height = 3 }: { value: number; color?: string; height?: number }) {
  return (
    <View style={[s.track, { height }]}>
      <View style={[s.fill, { width: `${Math.min(100, Math.max(0, value * 100))}%`, backgroundColor: color }]} />
    </View>
  );
}

export const Empty = ({ text, icon }: { text: string; icon?: keyof typeof Ionicons.glyphMap }) => (
  <View style={s.empty}>
    {icon ? <Ionicons name={icon} size={34} color={C.muted} style={{ marginBottom: S.sm }} /> : null}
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

export const statusColor = (st: string | null) =>
  st === 'Abierta' ? C.green : st === 'Cerrada' ? C.accent : st === 'Cancelada' ? C.red : st === 'Pausada' ? C.amber : C.dim;

export interface Opt {
  key: string;
  label: string;
}

/** Bottom-sheet single-choice picker using safe Fabric Modal structure. */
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
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={p.modalRoot}>
        <Pressable style={[StyleSheet.absoluteFill, p.backdrop]} onPress={onClose} accessibilityLabel="Cerrar selector" />
        <View style={[p.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={p.grip} />
          <View style={p.head}>
            <Text style={p.title} numberOfLines={1}>{title}</Text>
            {loading ? <ActivityIndicator color={C.accent} style={{ marginRight: S.md }} /> : null}
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
              <Ionicons name="close" size={22} color={C.dim} />
            </Pressable>
          </View>
          {searchable && (
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Buscar…"
              placeholderTextColor={C.muted}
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
                  style={({ pressed }) => [p.row, on && { backgroundColor: C.accentSoft }, pressed && { opacity: 0.76 }]}
                >
                  <Text style={[p.rowT, on && { color: C.accent, fontWeight: '700' }]} numberOfLines={2}>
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

/** Bottom-sheet action menu using safe Fabric Modal structure. */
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
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={p.modalRoot}>
        <Pressable style={[StyleSheet.absoluteFill, p.backdrop]} onPress={onClose} accessibilityLabel="Cerrar acciones" />
        <View style={[p.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={p.grip} />
          <View style={p.head}>
            <Text style={p.title} numberOfLines={1}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
              <Ionicons name="close" size={22} color={C.dim} />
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
                  a.danger && { backgroundColor: C.redSoft },
                  pressed && { opacity: 0.76 },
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
                <Text style={[T.body, { color: a.danger ? C.red : C.text, fontWeight: '600', flex: 1 }]}>
                  {a.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  cover: {
    backgroundColor: C.card2,
    borderRadius: R.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  segTrack: {
    flexDirection: 'row',
    backgroundColor: C.card,
    borderRadius: R.md,
    padding: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  segItem: {
    flex: 1,
    paddingVertical: S.sm - 1,
    paddingHorizontal: S.sm,
    borderRadius: R.sm - 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segItemActive: { backgroundColor: C.card2 },
  segText: { ...T.label, color: C.dim },
  segTextActive: { color: C.text, fontWeight: '700' },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: R.md,
    backgroundColor: C.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iconBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: R.pill,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  iconBadgeT: { ...T.badge, fontSize: 9, color: C.onAccent },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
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
    minHeight: 46,
    paddingVertical: S.md,
    paddingHorizontal: S.lg,
    borderRadius: R.md,
  },
  track: { borderRadius: R.pill, backgroundColor: C.card2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: R.pill },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    backgroundColor: C.card,
    borderRadius: R.md,
    paddingHorizontal: S.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  searchInput: { ...T.body, fontSize: 15, flex: 1, color: C.text, paddingVertical: 0 },
  empty: { padding: S.xxl + S.lg, alignItems: 'center' },
  sectionWrap: { marginTop: S.lg, marginBottom: S.sm, paddingHorizontal: S.lg },
  errBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.amberSoft,
    borderLeftWidth: 3,
    borderLeftColor: C.amber,
    marginHorizontal: S.lg,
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
});

const p = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: C.backdrop },
  sheet: {
    backgroundColor: C.card,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    maxHeight: '80%',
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
  title: { ...T.title, fontSize: 17, flex: 1, color: C.text },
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingVertical: S.md,
    paddingHorizontal: S.md,
    borderRadius: R.sm,
  },
  rowT: { ...T.body, fontSize: 15, flex: 1, color: C.text },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    backgroundColor: C.card2,
    paddingVertical: S.md,
    paddingHorizontal: S.lg,
    borderRadius: R.md,
  },
});
