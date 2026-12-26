import { useMemo, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Link, Redirect, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dateParts, localLanguage, type CityMovies, type MovieCard } from "@bookit/shared";
import { Poster } from "@/components/Poster";
import { Chips, LoadFailed, Loading, Notice } from "@/components/ui";
import { useApi } from "@/lib/api";
import { useCity, type SavedCity } from "@/lib/city";
import { useSession } from "@/lib/session";
import { c, display } from "@/lib/theme";

export default function Home() {
  const { city, ready } = useCity();
  if (!ready) return null;
  if (!city) return <Redirect href="/city" />;
  return <Movies key={city.slug} city={city} />;
}

type Tab = "nowShowing" | "comingSoon";
const GAP = 16;

function Movies({ city }: { city: SavedCity }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>("nowShowing");
  const [lang, setLang] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { data, loading, failed, refreshing, refresh, retry } = useApi<CityMovies>(`/movies?city=${encodeURIComponent(city.slug)}`);

  const movies = useMemo(() => data?.[tab] ?? [], [data, tab]);
  const local = localLanguage(city.state);
  const languages = useMemo(() => {
    const count = new Map<string, number>();
    for (const m of movies) for (const l of m.languages) count.set(l, (count.get(l) ?? 0) + 1);
    // The city's own language first, then the most common.
    return [...count.entries()].sort((a, b) => Number(b[0] === local) - Number(a[0] === local) || b[1] - a[1]).map(([l]) => l);
  }, [movies, local]);

  const q = query.trim().toLowerCase();
  const shown = movies.filter(
    (m) => (!lang || m.languages.includes(lang)) && (!q || [m.title, ...m.languages, ...m.genres].some((t) => t.toLowerCase().includes(q))),
  );

  const columns = Math.max(2, Math.floor(width / 200));
  const cardWidth = (width - GAP * (columns + 1)) / columns;

  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <View style={s.bar}>
        <View style={s.logo}>
          <Image source={require("../../assets/logo.png")} style={s.logoImg} />
          <Text style={s.logoText}>
            Book<Text style={{ color: c.accent }}>It</Text>
          </Text>
        </View>
        <Pressable style={s.city} onPress={() => router.push("/city")} accessibilityRole="button" accessibilityLabel={`City: ${city.name}. Change city`}>
          <Text style={s.cityText} numberOfLines={1}>
            {city.name}
          </Text>
          <Text style={s.cityArrow}>▾</Text>
        </Pressable>
        <AccountButton />
      </View>

      <View style={s.tabs} accessibilityRole="tablist">
        {(["nowShowing", "comingSoon"] as const).map((t) => (
          <Pressable
            key={t}
            style={[s.tab, tab === t && s.tabOn]}
            onPress={() => {
              setTab(t);
              setLang(null); // the other list may not have that language
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
          >
            <Text style={[s.tabText, tab === t && s.tabTextOn]}>{t === "nowShowing" ? "Movies" : "Coming soon"}</Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        key={columns}
        data={shown}
        numColumns={columns}
        keyExtractor={(m) => m.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 24 }]}
        columnWrapperStyle={{ gap: GAP }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={c.accent} colors={[c.accent]} />}
        ListHeaderComponent={
          movies.length > 0 ? (
            <View style={s.filters}>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search movies, language or genre"
                placeholderTextColor={c.muted}
                accessibilityLabel="Search movies"
                autoCorrect={false}
                returnKeyType="search"
                style={s.search}
              />
              {languages.length > 1 && (
                <Chips items={[{ key: null, label: "All" }, ...languages.map((l) => ({ key: l, label: l }))]} value={lang} onChange={setLang} />
              )}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          loading ? (
            <Loading label="Loading movies" />
          ) : failed ? (
            <LoadFailed onRetry={retry} />
          ) : movies.length > 0 ? (
            <Notice
              text="No movies match your search."
              action="Clear search"
              onPress={() => {
                setQuery("");
                setLang(null);
              }}
            />
          ) : tab === "nowShowing" ? (
            <Notice text={`No shows in ${city.name} yet.`} action="Choose another city" onPress={() => router.push("/city")} />
          ) : (
            <Notice text="No upcoming releases announced yet." />
          )
        }
        renderItem={({ item }) => <Card movie={item} width={cardWidth} upcoming={tab === "comingSoon"} />}
      />
    </View>
  );
}

/** "Sign in", or the customer's initial, which opens their account and tickets. */
function AccountButton() {
  const { ready, signedIn, user } = useSession();
  if (!ready) return null;
  if (!signedIn)
    return (
      <Pressable style={s.signIn} onPress={() => router.push("/login")} accessibilityRole="button">
        <Text style={s.signInText}>Sign in</Text>
      </Pressable>
    );
  return (
    <Pressable style={s.avatar} onPress={() => router.push("/account")} accessibilityRole="button" accessibilityLabel="Account and bookings">
      <Text style={s.avatarText}>{(user?.name ?? user?.email ?? "?").charAt(0).toUpperCase()}</Text>
    </Pressable>
  );
}

function Card({ movie: m, width, upcoming }: { movie: MovieCard; width: number; upcoming: boolean }) {
  const d = upcoming && m.releaseDate ? dateParts(m.releaseDate) : null;
  return (
    <Link href={{ pathname: "/movie/[slug]", params: { slug: m.slug } }} asChild>
      <Pressable style={{ width, gap: 8 }} accessibilityRole="button" accessibilityLabel={m.title}>
        <Poster title={m.title} slug={m.slug} posterUrl={m.posterUrl} certificate={m.certificate} />
        <View style={{ gap: 2 }}>
          <Text style={s.cardTitle} numberOfLines={2}>
            {m.title}
          </Text>
          <Text style={s.cardSub} numberOfLines={1}>
            {(d ? [`Releases ${d.day} ${d.month}`, m.languages[0]] : [m.languages.join(", "), m.genres[0]]).filter(Boolean).join(" · ")}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ink },
  bar: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  logo: { marginRight: "auto", flexDirection: "row", alignItems: "center", gap: 8 },
  logoImg: { width: 28, height: 28, borderRadius: 6 },
  logoText: { fontFamily: display, fontSize: 24, color: c.white },
  city: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: c.edge, backgroundColor: c.raised },
  cityText: { color: c.fg, fontWeight: "600", flexShrink: 1 },
  cityArrow: { color: c.muted },
  signIn: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 999, backgroundColor: c.accent },
  signInText: { color: c.onAccent, fontWeight: "700", fontSize: 14 },
  avatar: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, borderWidth: 1, borderColor: c.edge, backgroundColor: c.raised },
  avatarText: { color: c.white, fontWeight: "700", fontSize: 16 },
  tabs: { flexDirection: "row", paddingHorizontal: 16, gap: 4, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: c.line },
  tab: { minHeight: 44, justifyContent: "center", borderRadius: 999, paddingHorizontal: 16 },
  tabOn: { backgroundColor: "rgba(91,140,255,0.15)" },
  tabText: { color: c.muted, fontSize: 15, fontWeight: "600" },
  tabTextOn: { color: c.white },
  list: { padding: 16, gap: 24 },
  filters: { gap: 14 },
  search: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.edge, backgroundColor: c.field, color: c.fg, paddingHorizontal: 16, fontSize: 16 },
  cardTitle: { color: c.white, fontSize: 14, fontWeight: "600", lineHeight: 19 },
  cardSub: { color: c.muted, fontSize: 12 },
});
