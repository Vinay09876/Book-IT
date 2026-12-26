import { useCallback, useEffect } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatDay, formatPaise, formatTime, type BookingSummary } from "@bookit/shared";
import { Poster } from "@/components/Poster";
import { LoadFailed, Loading, Notice } from "@/components/ui";
import { saveUpcoming, stillUpcoming, useSaved, type BookingList } from "@/lib/saved";
import { useSession } from "@/lib/session";
import { c } from "@/lib/theme";

const BADGE: Partial<Record<BookingSummary["status"], [string, string]>> = {
  confirmed: ["Confirmed", c.ok],
  refunded: ["Refunded", c.warn],
  failed: ["Failed", c.warn],
  cancelled: ["Show cancelled", c.warn],
};

export default function MyBookings() {
  const insets = useSafeAreaInsets();
  const { ready, signedIn, expired } = useSession();
  const { data, problem, loading, refreshing, refresh, load } = useSaved<BookingList>(signedIn ? "/bookings" : null);

  useFocusEffect(useCallback(() => void load(), [load])); // a ticket may have been bought meanwhile
  useEffect(() => {
    if (data) saveUpcoming(data.bookings).catch(() => {}); // offline: next time
  }, [data]);
  useEffect(() => {
    if (problem === "signed-out") void expired();
  }, [problem, expired]);

  const list = data?.bookings ?? [];
  const upcoming = list.filter(stillUpcoming).reverse(); // soonest first
  const past = list.filter((b) => !stillUpcoming(b));

  return (
    <ScrollView
      style={{ backgroundColor: c.ink }}
      contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={c.accent} colors={[c.accent]} />}
    >
      {!ready ? null : !signedIn ? (
        <Notice text="Sign in to see your tickets." action="Sign in" onPress={() => router.push("/login")} />
      ) : loading ? (
        <Loading label="Loading bookings" />
      ) : !data ? (
        <LoadFailed onRetry={() => void load()} />
      ) : (
        <>
          {problem === "offline" && <Text style={s.offline}>No internet. Showing the tickets saved on this phone.</Text>}
          {!list.length ? (
            <Notice text="No bookings yet." action="Find a movie" onPress={() => router.dismissTo("/")} />
          ) : (
            <>
              <Text style={s.h2}>UPCOMING</Text>
              {upcoming.length ? upcoming.map((b) => <Item key={b.id} b={b} />) : <Text style={s.sub}>No upcoming shows.</Text>}
              {past.length > 0 && <Text style={[s.h2, { marginTop: 16 }]}>PAST & REFUNDED</Text>}
              {past.map((b) => (
                <Item key={b.id} b={b} dim />
              ))}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

function Item({ b, dim }: { b: BookingSummary; dim?: boolean }) {
  const [label, color] = BADGE[b.status] ?? [b.status, c.fg2];
  return (
    <Pressable
      style={({ pressed }) => [s.item, dim && { opacity: 0.7 }, pressed && { borderColor: c.accent }]}
      onPress={() => router.push({ pathname: "/bookings/[id]", params: { id: b.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${b.movie.title}, ${formatDay(b.show.startsAt)}, ${label}`}
    >
      <Poster title={b.movie.title} slug={b.movie.slug} posterUrl={b.movie.posterUrl} certificate={null} small style={{ width: 76 }} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.title} numberOfLines={2}>
          {b.movie.title}
        </Text>
        <Text style={{ color, fontSize: 12, fontWeight: "700" }}>{label}</Text>
        <Text style={s.sub}>
          {formatDay(b.show.startsAt)} · {formatTime(b.show.startsAt)}
        </Text>
        <Text style={s.small} numberOfLines={1}>
          {b.theatre.name}
        </Text>
        <Text style={s.small}>
          {b.seatIds.length} seat{b.seatIds.length > 1 ? "s" : ""}: {b.seatIds.join(", ")} · {formatPaise(b.totalPaise)}
        </Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  body: { padding: 16, gap: 12 },
  h2: { color: c.muted, fontSize: 13, fontWeight: "700", letterSpacing: 1 },
  item: { flexDirection: "row", gap: 14, borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, borderRadius: 16, padding: 12 },
  title: { color: c.white, fontSize: 16, fontWeight: "700" },
  sub: { color: c.fg2, fontSize: 14 },
  small: { color: c.muted, fontSize: 12 },
  offline: { color: c.warn, fontSize: 13 },
});
