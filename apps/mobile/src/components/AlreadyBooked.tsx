import { Pressable, StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { formatDay, formatTime } from "@bookit/shared";
import { stillUpcoming, useSaved, type BookingList } from "@/lib/saved";
import { useSession } from "@/lib/session";
import { c } from "@/lib/theme";

/** On a movie the customer already has tickets for: a reminder, so nobody pays twice by mistake. */
export function AlreadyBooked({ slug }: { slug: string }) {
  const { signedIn } = useSession();
  const { data } = useSaved<BookingList>(signedIn ? "/bookings" : null);
  const mine = (data?.bookings ?? []).filter((b) => b.movie.slug === slug && stillUpcoming(b));
  const next = mine.at(-1); // the list is newest first
  if (!next) return null;
  return (
    <Pressable
      style={s.box}
      accessibilityRole="button"
      onPress={() => (mine.length > 1 ? router.push("/bookings") : router.push({ pathname: "/bookings/[id]", params: { id: next.id } }))}
    >
      <Text style={s.title}>You already have tickets for this movie</Text>
      <Text style={s.text}>
        {formatDay(next.show.startsAt)}, {formatTime(next.show.startsAt)} · {next.theatre.name} · {next.seatIds.join(", ")}
      </Text>
      <Text style={s.link}>{mine.length > 1 ? "View my tickets" : "View my ticket"}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { margin: 16, marginBottom: 0, gap: 6, borderWidth: 1, borderColor: "rgba(91,140,255,0.4)", backgroundColor: "rgba(91,140,255,0.1)", borderRadius: 16, padding: 16 },
  title: { color: c.white, fontWeight: "700", fontSize: 15 },
  text: { color: c.fg2, fontSize: 14, lineHeight: 20 },
  link: { color: c.accentSoft, fontWeight: "600", marginTop: 4 },
});
