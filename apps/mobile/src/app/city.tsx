import { useMemo, useState } from "react";
import { Pressable, SectionList, StyleSheet, Text, TextInput, View } from "react-native";
import * as Location from "expo-location";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { nearestCity, type City } from "@bookit/shared";
import { LoadFailed, Loading, Notice } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useCity } from "@/lib/city";
import { c } from "@/lib/theme";

export default function CityScreen() {
  const insets = useSafeAreaInsets();
  const { city: current, choose } = useCity();
  const { data, loading, failed, retry } = useApi<City[]>("/cities?v=3");
  const [query, setQuery] = useState("");
  const [finding, setFinding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const cities = useMemo(() => data ?? [], [data]);
  const q = query.trim().toLowerCase();
  const sections = useMemo(() => {
    const match = q ? cities.filter((x) => x.name.toLowerCase().includes(q) || x.state.toLowerCase().includes(q)) : cities;
    return [
      { title: "Book tickets now", data: match.filter((x) => x.theatres > 0) },
      { title: "More cities · coming soon", data: match.filter((x) => x.theatres === 0) },
    ].filter((x) => x.data.length > 0);
  }, [cities, q]);

  function pick(city: City) {
    choose(city);
    router.dismissTo("/");
  }

  async function detect() {
    setProblem(null);
    setFinding(true);
    try {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) {
        setProblem("Location access is off. Allow it for Book It in your phone’s settings, or pick your city below.");
        return;
      }
      // A recent position is instant and good enough for choosing a city.
      const pos =
        (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
      const city = nearestCity(pos.coords.latitude, pos.coords.longitude, cities);
      if (city) pick(city);
      else setProblem("We couldn’t match your location to a city. Please pick it below.");
    } catch {
      setProblem("We couldn’t get your location. Check that location is turned on, or pick your city below.");
    } finally {
      setFinding(false);
    }
  }

  return (
    <SectionList
      style={{ backgroundColor: c.ink }}
      contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 24 }]}
      sections={sections}
      keyExtractor={(x) => x.id}
      keyboardShouldPersistTaps="handled"
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <View style={s.top}>
          <Pressable
            style={[s.detect, (finding || !data) && { opacity: 0.6 }]}
            disabled={finding || !data}
            onPress={() => void detect()}
            accessibilityRole="button"
          >
            <Text style={s.detectText}>{finding ? "Finding you…" : "Detect my location"}</Text>
          </Pressable>
          {problem && (
            <Text style={s.problem} accessibilityRole="alert">
              {problem}
            </Text>
          )}
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search for your city"
            placeholderTextColor={c.muted}
            accessibilityLabel="Search for your city"
            autoCorrect={false}
            style={s.search}
          />
        </View>
      }
      ListEmptyComponent={
        loading ? <Loading label="Loading cities" /> : failed ? <LoadFailed onRetry={retry} /> : <Notice text={`No city matches “${query.trim()}”. We’re adding more cities as theatres join Book It.`} />
      }
      renderSectionHeader={({ section }) => (
        <Text style={s.heading} accessibilityRole="header">
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => (
        <Pressable style={({ pressed }) => [s.row, pressed && { backgroundColor: c.raised }]} onPress={() => pick(item)} accessibilityRole="button" accessibilityState={{ selected: item.slug === current?.slug }}>
          <View style={{ flexShrink: 1 }}>
            <Text style={s.name}>{item.name}</Text>
            <Text style={s.sub}>{item.theatres > 0 ? `${item.theatres} ${item.theatres === 1 ? "theatre" : "theatres"}` : item.state}</Text>
          </View>
          {item.slug === current?.slug && <Text style={s.tick}>✓</Text>}
        </Pressable>
      )}
    />
  );
}

const s = StyleSheet.create({
  list: { padding: 16 },
  top: { gap: 12 },
  detect: { minHeight: 50, borderRadius: 12, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" },
  detectText: { color: c.onAccent, fontWeight: "700", fontSize: 16 },
  problem: { color: c.warn, backgroundColor: c.panel, borderRadius: 12, borderWidth: 1, borderColor: c.edge, padding: 12, lineHeight: 20 },
  search: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.edge, backgroundColor: c.field, color: c.fg, paddingHorizontal: 16, fontSize: 16, marginBottom: 8 },
  heading: { color: c.muted, fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 20, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 58, borderBottomWidth: 1, borderBottomColor: c.line, paddingVertical: 8 },
  name: { color: c.white, fontSize: 16, fontWeight: "600" },
  sub: { color: c.muted, fontSize: 12, marginTop: 2 },
  tick: { color: c.accentSoft, fontSize: 18, fontWeight: "700" },
});
