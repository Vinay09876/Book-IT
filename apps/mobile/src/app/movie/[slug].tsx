import { useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dateParts, formatDuration, formatPaise, formatTime, isUpcoming, posterPalette, type Movie, type Showtimes } from "@bookit/shared";
import { Poster } from "@/components/Poster";
import { LoadFailed, Loading, Notice } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useCity, type SavedCity } from "@/lib/city";
import { c, display } from "@/lib/theme";

export default function MovieScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { city, ready } = useCity();
  if (!ready) return null;
  if (!city) return <Redirect href="/city" />;
  return <MovieView key={slug} slug={slug} city={city} />;
}

function MovieView({ slug, city }: { slug: string; city: SavedCity }) {
  const insets = useSafeAreaInsets();
  const [date, setDate] = useState<string | null>(null);
  const path = `/movies/${encodeURIComponent(slug)}`;
  const cityQuery = `city=${encodeURIComponent(city.slug)}`;
  const movie = useApi<Movie>(path);
  // The first answer gives every date with shows, and the first date's shows.
  const first = useApi<Showtimes>(`${path}/showtimes?${cityQuery}`);
  const other = useApi<Showtimes>(date && date !== first.data?.date ? `${path}/showtimes?${cityQuery}&date=${date}` : null);

  const m = movie.data;
  if (!m)
    return (
      <View style={s.pad}>
        {movie.loading ? <Loading label="Loading movie" /> : movie.failed ? <LoadFailed onRetry={movie.retry} /> : <Notice text="This movie isn’t on Book It any more." />}
      </View>
    );

  const selected = date ?? first.data?.date ?? null;
  const day = selected === first.data?.date ? first : other;
  const release = m.releaseDate ? dateParts(m.releaseDate) : null;
  const upcoming = isUpcoming(m);
  const directors = m.cast.filter((x) => x.role === "Director").map((x) => x.name);
  const actors = m.cast.filter((x) => x.role !== "Director").map((x) => x.name);
  const facts = [
    ["Languages", m.languages.join(", ")],
    ["Genre", m.genres.join(", ")],
    ["Director", directors.join(", ")],
    ["Cast", actors.slice(0, 5).join(", ")],
  ].filter(([, v]) => v);
  const refresh = () => void Promise.all([movie.refresh(), first.refresh(), other.refresh()]);

  return (
    <>
      <Stack.Screen options={{ title: m.title }} />
      <ScrollView
        style={{ backgroundColor: c.ink }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={first.refreshing} onRefresh={refresh} tintColor={c.accent} colors={[c.accent]} />}
      >
        <View style={[s.hero, { backgroundColor: posterPalette(m.slug).bg }]}>
          <Poster title={m.title} slug={m.slug} posterUrl={m.posterUrl} certificate={m.certificate} small style={s.heroPoster} />
          <View style={s.heroText}>
            <Text style={s.title} accessibilityRole="header">
              {m.title}
            </Text>
            <Text style={s.meta}>
              {[m.certificate, formatDuration(m.durationMin), release && `${upcoming ? "Releases" : "Released"} ${release.day} ${release.month}`].filter(Boolean).join("  ·  ")}
            </Text>
            {m.trailerUrl && (
              <Pressable style={s.trailer} onPress={() => void Linking.openURL(m.trailerUrl!)} accessibilityRole="link">
                <Text style={s.trailerText}>▶ Trailer</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View style={s.section}>
          <Text style={s.h2} accessibilityRole="header">
            Showtimes in {city.name}
          </Text>
          {first.loading ? (
            <Loading label="Loading showtimes" />
          ) : first.failed ? (
            <LoadFailed onRetry={first.retry} />
          ) : !first.data?.dates.length ? (
            <Notice text={upcoming ? `Bookings open as soon as theatres in ${city.name} add shows.` : `No shows in ${city.name} right now.`} />
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.dateRow} contentContainerStyle={s.dates}>
                {first.data.dates.map((d) => {
                  const p = dateParts(d);
                  const on = d === selected;
                  return (
                    <Pressable
                      key={d}
                      onPress={() => setDate(d)}
                      style={[s.date, on && s.dateOn]}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.dow} ${p.day} ${p.month}`}
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[s.dow, on && s.onAccent]}>{p.dow.toUpperCase()}</Text>
                      <Text style={[s.dayNum, on && s.onAccent]}>{p.day}</Text>
                      <Text style={[s.dow, on && s.onAccent]}>{p.month}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {day.loading ? (
                <Loading label="Loading shows" />
              ) : day.failed ? (
                <LoadFailed onRetry={day.retry} />
              ) : !day.data?.theatres.length ? (
                <Notice text="No shows on this date. Pick another date above." />
              ) : (
                day.data.theatres.map((t) => (
                  <View key={t.id} style={s.theatre}>
                    <View>
                      <Text style={s.theatreName}>{t.name}</Text>
                      <Text style={s.address}>{t.address}</Text>
                    </View>
                    <View style={s.shows}>
                      {t.shows.map((x) => (
                        <Pressable key={x.id} style={({ pressed }) => [s.show, pressed && { backgroundColor: c.raised }]} onPress={seatsNotReady} accessibilityRole="button">
                          <Text style={s.time}>{formatTime(x.startsAt)}</Text>
                          <Text style={s.showSub}>
                            {x.language} {x.format} · from {formatPaise(x.minPricePaise)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))
              )}
            </>
          )}
        </View>

        <View style={s.section}>
          <Text style={s.h2} accessibilityRole="header">
            About the movie
          </Text>
          {m.synopsis && <Synopsis text={m.synopsis} source={m.synopsisSource} />}
          {facts.map(([k, v]) => (
            <View key={k} style={s.fact}>
              <Text style={s.factKey}>{k}</Text>
              <Text style={s.factValue}>{v}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

/** TODO (step 2): open the seat map. */
const seatsNotReady = () => Alert.alert("Seat selection is next", "Choosing seats in the app isn’t built yet. It’s the next step.");

function Synopsis({ text, source }: { text: string; source: string | null }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220;
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.synopsis} numberOfLines={open || !long ? undefined : 4}>
        {text}
      </Text>
      {long && (
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" hitSlop={10}>
          <Text style={s.link}>{open ? "Read less" : "Read more"}</Text>
        </Pressable>
      )}
      {/* Wikipedia text must be credited, with its licence. */}
      {source && (
        <Text style={s.credit}>
          <Text style={s.creditLink} onPress={() => void Linking.openURL(source)} accessibilityRole="link">
            {source.includes("wikipedia.org") ? "From Wikipedia" : "Source"}
          </Text>
          {source.includes("wikipedia.org") && (
            <>
              , under{" "}
              <Text style={s.creditLink} onPress={() => void Linking.openURL("https://creativecommons.org/licenses/by-sa/4.0/")} accessibilityRole="link">
                CC BY-SA 4.0
              </Text>
            </>
          )}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  pad: { flex: 1, backgroundColor: c.ink, padding: 16 },
  hero: { flexDirection: "row", gap: 16, padding: 16 },
  heroPoster: { width: 120, borderWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  heroText: { flex: 1, gap: 10, justifyContent: "center" },
  title: { fontFamily: display, color: c.white, fontSize: 24, lineHeight: 29 },
  meta: { color: c.fg2, fontSize: 13, lineHeight: 19 },
  trailer: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", borderRadius: 12, paddingHorizontal: 16 },
  trailerText: { color: c.white, fontWeight: "600" },
  section: { padding: 16, gap: 14 },
  h2: { fontFamily: display, color: c.white, fontSize: 19 },
  dateRow: { flexGrow: 0, marginHorizontal: -16 },
  dates: { gap: 8, paddingHorizontal: 16 },
  date: { width: 62, minHeight: 72, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel },
  dateOn: { backgroundColor: c.accent, borderColor: c.accent },
  dow: { color: c.fg2, fontSize: 11 },
  dayNum: { color: c.fg2, fontSize: 20, fontWeight: "700" },
  onAccent: { color: c.onAccent },
  theatre: { borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, borderRadius: 16, padding: 16, gap: 14 },
  theatreName: { color: c.white, fontSize: 16, fontWeight: "600" },
  address: { color: c.muted, fontSize: 12, marginTop: 2 },
  shows: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  show: { minHeight: 50, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#3B5BA8", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 },
  time: { color: c.white, fontSize: 15, fontWeight: "600" },
  showSub: { color: c.muted, fontSize: 11, marginTop: 1 },
  synopsis: { color: c.fg2, fontSize: 15, lineHeight: 23 },
  link: { color: c.accentSoft, fontWeight: "600" },
  credit: { color: c.muted, fontSize: 12 },
  creditLink: { textDecorationLine: "underline" },
  fact: { flexDirection: "row", gap: 12 },
  factKey: { width: 84, color: c.muted, fontSize: 14 },
  factValue: { flex: 1, color: c.fg, fontSize: 14, lineHeight: 20 },
});
