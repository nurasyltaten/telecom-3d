import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const C = { bg: "#0b0d10", panel: "#14181e", raised: "#1c2129", line: "#ffffff14", ink: "#f2f4f7", muted: "#a0a9b8", faint: "#7d8797", lime: "#c8ff4d", gold: "#ffc857", cyan: "#62dcff", danger: "#ff7a7a", ok: "#56e39f", pause: "#ff7a3d" };
const F = { 400: "Onest_400Regular", 500: "Onest_500Medium", 600: "Onest_600SemiBold", display: "Unbounded_600SemiBold" } as const;
export type IconName = ComponentProps<typeof Feather>["name"];
export const Icon = ({ name, size = 20, color = C.ink }: { name: IconName; size?: number; color?: string }) => <Feather name={name} size={size} color={color} />;

type TProps = { children: ReactNode; size?: number; w?: keyof typeof F; color?: string; lines?: number; style?: StyleProp<TextStyle>; role?: "heading" | "alert" };
/** Unbounded has no Kazakh letters, so such names fall back to Onest instead of mixing fonts in one word. */
const kazakh = /[әғқңөұүһі]/i;
export function T({ children, size = 15, w = 400, color = C.ink, lines, style, role }: TProps) {
  const face = w === "display" && typeof children === "string" && kazakh.test(children) ? 600 : w;
  return <Text role={role} numberOfLines={lines} maxFontSizeMultiplier={1.5} style={[{ fontFamily: F[face], fontSize: size, lineHeight: size * (w === "display" ? 1.25 : 1.42), color, fontVariant: ["tabular-nums"] }, style]}>{children}</Text>;
}

type Tone = "primary" | "plain" | "ghost" | "danger";
export function Btn({ title, icon, tone = "plain", onPress, busy, disabled, style, label }: { title?: string; icon?: IconName; tone?: Tone; onPress: () => void; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; label?: string }) {
  const color = tone === "primary" ? C.bg : tone === "danger" ? C.danger : C.ink;
  return (
    <Pressable role="button" aria-label={label ?? title} aria-busy={busy} disabled={busy || disabled} onPress={onPress}
      style={({ pressed }) => [s.btn, !title && { width: 48, paddingHorizontal: 0 }, tone === "primary" ? { backgroundColor: C.lime } : tone === "ghost" ? null : { backgroundColor: C.raised, borderWidth: 1, borderColor: C.line }, (disabled || busy) && { opacity: 0.5 }, pressed && { opacity: 0.75, transform: [{ scale: 0.97 }] }, style]}>
      {busy ? <ActivityIndicator size="small" color={color} /> : icon && <Icon name={icon} size={18} color={color} />}
      {title && <T w={600} color={color} lines={1}>{title}</T>}
    </Pressable>
  );
}

export function Section({ title, right, children, style }: { title?: string; right?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ marginTop: 28 }, style]}>{title && <View style={[s.row, { marginBottom: 10, minHeight: 28 }]}><T w={600} size={18} role="heading" style={{ flex: 1 }}>{title}</T>{right}</View>}{children}</View>;
}
export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.card, style]}>{children}</View>;
export const Row = ({ children, last, style }: { children: ReactNode; last?: boolean; style?: StyleProp<ViewStyle> }) => <View style={[s.row, { paddingVertical: 13, gap: 12 }, !last && { borderBottomWidth: 1, borderBottomColor: C.line }, style]}>{children}</View>;
export const Empty = ({ icon, title, text }: { icon: IconName; title: string; text?: string }) => (
  <View style={{ alignItems: "center", paddingVertical: 26, gap: 6 }}><Icon name={icon} size={24} color={C.faint} /><T w={600} style={{ marginTop: 6 }}>{title}</T>{text && <T size={14} color={C.muted} style={{ textAlign: "center", maxWidth: 290 }}>{text}</T>}</View>
);
export const Tag = ({ children, color = C.muted }: { children: ReactNode; color?: string }) => <View style={{ borderRadius: 99, paddingHorizontal: 9, paddingVertical: 2, backgroundColor: `${color}22` }}><T size={12.5} w={600} color={color}>{children}</T></View>;
export const Bar = ({ percent, color = C.lime }: { percent: number; color?: string }) => <View style={{ height: 8, borderRadius: 4, backgroundColor: C.raised, overflow: "hidden" }}><View style={{ height: 8, borderRadius: 4, width: `${Math.min(100, percent)}%`, backgroundColor: color }} /></View>;

export function Switch({ label, hint, value, onChange, disabled, last }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; last?: boolean }) {
  const x = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => { Animated.timing(x, { toValue: value ? 1 : 0, duration: 160, useNativeDriver: false }).start(); }, [value, x]);
  return (
    <Pressable role="switch" aria-checked={value} aria-label={label} disabled={disabled} onPress={() => onChange(!value)} style={disabled && { opacity: 0.5 }}>
      <Row last={last}>
        <View style={{ flex: 1 }}><T w={500}>{label}</T>{hint && <T size={13.5} color={C.muted}>{hint}</T>}</View>
        <Animated.View style={{ width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: x.interpolate({ inputRange: [0, 1], outputRange: ["#2a313b", C.lime] }) }}>
          <Animated.View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: value ? C.bg : C.muted, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }} />
        </Animated.View>
      </Row>
    </Pressable>
  );
}

/** Steps of 10: precise enough for volume and usable without looking. */
export function Volume({ label, value, onChange, busy }: { label: string; value: number; onChange: (v: number) => void; busy?: boolean }) {
  const [draft, setDraft] = useState(value), timer = useRef<ReturnType<typeof setTimeout>>(undefined), touched = useRef(false);
  useEffect(() => { if (!touched.current) setDraft(value); }, [value]);
  const step = (d: number) => {
    const v = Math.max(0, Math.min(100, Math.round((draft + d) / 10) * 10));
    setDraft(v); touched.current = true; clearTimeout(timer.current);
    timer.current = setTimeout(() => { touched.current = false; onChange(v); }, 450);
  };
  return (
    <View style={{ paddingVertical: 12, gap: 10 }}>
      <View style={s.row}><T w={500} style={{ flex: 1 }}>{label}</T><T w={600} color={busy ? C.muted : C.ink}>{draft}%</T></View>
      <View style={[s.row, { gap: 12 }]}><Btn icon="minus" label={`${label}: тише`} onPress={() => step(-10)} disabled={!draft} /><View style={{ flex: 1 }}><Bar percent={draft} color={C.cyan} /></View><Btn icon="plus" label={`${label}: громче`} onPress={() => step(10)} disabled={draft >= 100} /></View>
    </View>
  );
}

export function Field({ label, error, hint, ...p }: { label: string; error?: string; hint?: string } & ComponentProps<typeof TextInput>) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T size={14} w={500}>{label}</T>
      <TextInput aria-label={label} placeholderTextColor={C.faint} selectionColor={C.lime} keyboardAppearance="dark" maxFontSizeMultiplier={1.5} {...p} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={[s.input, focus && { borderColor: C.lime }, error ? { borderColor: C.danger } : null, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
      {(error || hint) && <T size={13} color={error ? C.danger : C.muted} role={error ? "alert" : undefined}>{error ?? hint}</T>}
    </View>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const inset = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable aria-label="Закрыть" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: "#000000a8" }]} />
        <View style={[s.sheet, { paddingBottom: inset.bottom + 20 }]}>
          <View style={s.grip} />
          <T w={600} size={20} role="heading">{title}</T>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingTop: 14 }} style={{ flexGrow: 0 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface Ask { title: string; text?: string; action: string; danger?: boolean }
const ConfirmCtx = createContext<(a: Ask) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null), [open, setOpen] = useState(false), done = useRef<(v: boolean) => void>(undefined);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((r) => { done.current?.(false); done.current = r; setAsk(a); setOpen(true); }), []);
  const close = (v: boolean) => { setOpen(false); done.current?.(v); done.current = undefined; };
  return (
    <ConfirmCtx.Provider value={confirm}>{children}
      <Sheet open={open} onClose={() => close(false)} title={ask?.title ?? ""}>
        {ask?.text && <T color={C.muted}>{ask.text}</T>}
        <View style={{ gap: 10 }}><Btn title={ask?.action ?? ""} tone={ask?.danger ? "danger" : "primary"} onPress={() => close(true)} /><Btn title="Отмена" tone="ghost" onPress={() => close(false)} /></View>
      </Sheet>
    </ConfirmCtx.Provider>
  );
}

/** STREAM CONTROL. Neon breathes while the system works and stands still when it is paused. */
export function PowerButton({ paused, busy, disabled, onPress, size }: { paused: boolean; busy: boolean; disabled: boolean; onPress: () => void; size: number }) {
  const wave = useRef(new Animated.Value(0)).current, press = useRef(new Animated.Value(1)).current;
  const native = Platform.OS !== "web", color = paused ? C.pause : C.ok, live = !paused && !disabled;
  useEffect(() => {
    wave.setValue(0);
    if (!live) return;
    const a = Animated.loop(Animated.timing(wave, { toValue: 1, duration: 2600, easing: Easing.out(Easing.quad), useNativeDriver: native }));
    a.start();
    return () => a.stop();
  }, [live, native, wave]);
  const to = (v: number) => Animated.spring(press, { toValue: v, speed: 40, bounciness: 6, useNativeDriver: native }).start();
  const ring = (d: number, o: number): ViewStyle => ({ position: "absolute", width: d, height: d, borderRadius: d / 2, borderWidth: 1.5, borderColor: color, opacity: o });
  return (
    <View style={{ width: size * 1.36, height: size * 1.36, alignItems: "center", justifyContent: "center", alignSelf: "center" }}>
      <View style={ring(size * 1.32, 0.1)} /><View style={ring(size * 1.16, 0.24)} />
      <Animated.View style={[ring(size, 1), { opacity: live ? wave.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }) : 0, transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [1, 1.34] }) }] }]} />
      <Animated.View style={{ transform: [{ scale: press }], opacity: disabled ? 0.45 : 1, borderRadius: size, boxShadow: disabled ? undefined : `0 0 ${size * 0.26}px ${color}66` }}>
        <Pressable role="button" aria-label={paused ? "RESUME, возобновить систему" : "PAUSE, остановить систему"} aria-busy={busy} disabled={busy || disabled} onPressIn={() => to(0.94)} onPressOut={() => to(1)} onPress={onPress}>
          <LinearGradient colors={paused ? ["#ff9d4d", "#ff4d3d"] : ["#232a33", "#0f1216"]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color, alignItems: "center", justifyContent: "center", gap: 10 }}>
            {busy ? <ActivityIndicator size="large" color={paused ? C.bg : C.ok} /> : <Icon name={paused ? "play" : "pause"} size={size * 0.24} color={paused ? C.bg : C.ok} />}
            <T w="display" size={size * 0.115} color={paused ? C.bg : C.ink}>{paused ? "RESUME" : "PAUSE"}</T>
          </LinearGradient>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  btn: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18, flexDirection: "row", gap: 9, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: C.panel, borderRadius: 20, borderWidth: 1, borderColor: C.line, paddingHorizontal: 16, paddingVertical: 4 },
  input: { minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: "#ffffff26", backgroundColor: C.bg, color: C.ink, paddingHorizontal: 14, fontFamily: F[400], fontSize: 16 },
  sheet: { backgroundColor: C.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, maxHeight: "90%", width: "100%", maxWidth: 560, alignSelf: "center" },
  grip: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#ffffff2e", alignSelf: "center", marginVertical: 12 },
});
