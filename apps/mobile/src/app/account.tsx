import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui";
import { WEB_URL } from "@/lib/api";
import { useSession } from "@/lib/session";
import { c, display } from "@/lib/theme";

const LINKS = [
  ["/about", "About us"],
  ["/contact", "Contact us"],
  ["/refund-policy", "Refund & Cancellation"],
  ["/terms", "Terms & Conditions"],
  ["/privacy", "Privacy Policy"],
] as const;

export default function Account() {
  const { signedIn, user, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);

  return (
    <ScrollView style={{ backgroundColor: c.ink }} contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]}>
      {signedIn ? (
        <View style={s.card}>
          {user?.name && <Text style={s.name}>{user.name}</Text>}
          <Text style={s.email}>{user?.email ?? "Signed in"}</Text>
        </View>
      ) : (
        <Button label="Sign in" onPress={() => router.push("/login")} />
      )}
      <View style={s.list}>
        {signedIn && <Row label="My bookings" onPress={() => router.push("/bookings")} />}
        {LINKS.map(([path, label]) => (
          <Row key={path} label={label} onPress={() => void WebBrowser.openBrowserAsync(`${WEB_URL}${path}`)} />
        ))}
      </View>
      {signedIn && (
        <Button
          quiet
          label={busy ? "Signing out…" : "Sign out"}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            void signOut().then(() => router.dismissTo("/"));
          }}
        />
      )}
    </ScrollView>
  );
}

const Row = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.row, pressed && { backgroundColor: c.raised }]}>
    <Text style={s.rowText}>{label}</Text>
    <Text style={s.arrow}>›</Text>
  </Pressable>
);

const s = StyleSheet.create({
  body: { padding: 16, gap: 16 },
  card: { borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, borderRadius: 16, padding: 18, gap: 4 },
  name: { fontFamily: display, color: c.white, fontSize: 20 },
  email: { color: c.fg2, fontSize: 15 },
  list: { borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, borderRadius: 16, overflow: "hidden" },
  row: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: c.line },
  rowText: { color: c.fg, fontSize: 15, fontWeight: "500" },
  arrow: { color: c.muted, fontSize: 20 },
});
