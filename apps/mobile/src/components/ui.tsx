import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { c } from "@/lib/theme";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <View style={s.center} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator color={c.accent} size="large" />
    </View>
  );
}

/** A boxed message, with an optional button. */
export function Notice({ text, action, onPress }: { text: string; action?: string; onPress?: () => void }) {
  return (
    <View style={s.notice}>
      <Text style={s.noticeText}>{text}</Text>
      {action && (
        <Pressable onPress={onPress} accessibilityRole="button" style={s.noticeBtn}>
          <Text style={s.noticeAction}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

export const LoadFailed = ({ onRetry }: { onRetry: () => void }) => (
  <Notice text="Couldn’t load this. Check your internet connection and try again." action="Try again" onPress={onRetry} />
);

/** Swipeable row of choices, e.g. languages. */
export function Chips({ items, value, onChange }: { items: { key: string | null; label: string }[]; value: string | null; onChange: (k: string | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={s.chipRow}>
      {items.map((i) => {
        const on = i.key === value;
        return (
          <Pressable
            key={i.key ?? "all"}
            onPress={() => onChange(i.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            hitSlop={4}
            style={[s.chip, on && s.chipOn]}
          >
            <Text style={[s.chipText, on && s.chipTextOn]}>{i.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  center: { paddingVertical: 64, alignItems: "center" },
  notice: { borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, borderRadius: 12, padding: 18, gap: 6 },
  noticeText: { color: c.fg2, fontSize: 15, lineHeight: 22 },
  noticeBtn: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  noticeAction: { color: c.accentSoft, fontWeight: "600", fontSize: 15 },
  chipRow: { flexGrow: 0, marginHorizontal: -16 },
  chips: { gap: 8, paddingHorizontal: 16 },
  chip: { minHeight: 38, justifyContent: "center", borderWidth: 1, borderColor: c.edge, borderRadius: 999, paddingHorizontal: 16 },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { color: c.fg2, fontSize: 14, fontWeight: "500" },
  chipTextOn: { color: c.onAccent, fontWeight: "700" },
});
