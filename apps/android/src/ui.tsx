import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { t as translate, type Key } from "./logic/i18n";
import { useStore } from "./store";

export const colors = {
  bg: "#fbf7ef",
  card: "#ffffff",
  text: "#1f1a14",
  muted: "#6b6256",
  border: "#e4dccd",
  primary: "#9a4a0b",
  primaryText: "#ffffff",
  ok: "#1d7a3a",
  warn: "#a35b00",
  danger: "#b42318",
};

export function useT() {
  const { config } = useStore();
  return (k: Key) => translate(config.lang, k);
}

export function Screen({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <View style={s.flex}>
      <ScrollView contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">
        <Text style={s.title}>{title}</Text>
        {children}
      </ScrollView>
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={s.card}>{children}</View>;
}

export function Btn({ label, onPress, kind = "primary", disabled, busy, big }: { label: string; onPress: () => void; kind?: "primary" | "plain" | "danger" | "ok"; disabled?: boolean; busy?: boolean; big?: boolean }) {
  const bg = kind === "primary" ? colors.primary : kind === "danger" ? colors.danger : kind === "ok" ? colors.ok : colors.card;
  const fg = kind === "plain" ? colors.text : colors.primaryText;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [s.btn, big && s.btnBig, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, kind === "plain" && s.btnPlain]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, big && s.btnTextBig, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={s.input} {...props} />
    </View>
  );
}

export function Banner({ text, tone = "warn" }: { text: string; tone?: "warn" | "ok" | "danger" }) {
  const c = tone === "ok" ? colors.ok : tone === "danger" ? colors.danger : colors.warn;
  return (
    <View style={[s.banner, { borderColor: c }]}>
      <Text style={{ color: c, fontSize: 16 }}>{text}</Text>
    </View>
  );
}

export function Row({ left, right, strong }: { left: string; right: string; strong?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={[s.rowText, strong && s.strong]}>{left}</Text>
      <Text style={[s.rowText, strong && s.strong]}>{right}</Text>
    </View>
  );
}

/** A pack count: big minus and plus around a number field. */
export function Counter({ value, onChange }: { value: number | null; onChange: (n: number) => void }) {
  return (
    <View style={s.counter}>
      <Pressable style={s.step} onPress={() => onChange(Math.max(0, (value ?? 0) - 1))}>
        <Text style={s.stepText}>−</Text>
      </Pressable>
      <TextInput
        style={s.counterInput}
        keyboardType="number-pad"
        value={value === null ? "" : String(value)}
        onChangeText={(v) => onChange(Number(v.replace(/\D/g, "")) || 0)}
      />
      <Pressable style={s.step} onPress={() => onChange((value ?? 0) + 1)}>
        <Text style={s.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

export const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  screen: { padding: 16, paddingBottom: 32, gap: 12 },
  title: { fontSize: 26, fontWeight: "700", color: colors.text, marginBottom: 4 },
  footer: { padding: 12, borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.card, gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 8 },
  btn: { minHeight: 52, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  btnBig: { minHeight: 64 },
  btnPlain: { borderWidth: 1, borderColor: colors.border },
  btnText: { fontSize: 18, fontWeight: "600" },
  btnTextBig: { fontSize: 22 },
  field: { gap: 4 },
  label: { fontSize: 16, color: colors.muted },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, minHeight: 52, fontSize: 20, color: colors.text, backgroundColor: colors.card },
  banner: { borderWidth: 1, borderRadius: 10, padding: 12, backgroundColor: colors.card },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, paddingVertical: 4 },
  rowText: { fontSize: 18, color: colors.text, flexShrink: 1 },
  strong: { fontWeight: "700" },
  muted: { color: colors.muted, fontSize: 15 },
  body: { color: colors.text, fontSize: 18 },
  counter: { flexDirection: "row", alignItems: "center", gap: 6 },
  step: { width: 48, height: 48, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  stepText: { fontSize: 26, color: colors.text },
  counterInput: { width: 72, height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, textAlign: "center", fontSize: 20, color: colors.text, backgroundColor: colors.card },
});
