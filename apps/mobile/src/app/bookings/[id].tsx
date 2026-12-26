import { useEffect } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatDay, formatPaise, formatTime, type BookingDetails } from "@bookit/shared";
import { TicketQr } from "@/components/TicketQr";
import { Button, LoadFailed, Loading, Notice } from "@/components/ui";
import { useSaved } from "@/lib/saved";
import { useSession } from "@/lib/session";
import { c, display } from "@/lib/theme";

function banner(b: BookingDetails): { color: string; title: string; text: string } {
  const showCancelled = b.show.status === "cancelled";
  switch (b.status) {
    case "confirmed":
      return { color: c.ok, title: "Booking confirmed", text: "Show this code at the theatre entrance." };
    case "pending":
      return { color: c.accent, title: "Confirming your payment…", text: "This usually takes a few seconds. Don’t pay again." };
    case "refunded":
      return showCancelled
        ? { color: c.warn, title: "Show cancelled: payment refunded", text: "The theatre cancelled this show. Your full payment, including the convenience fee, is refunded to your account (5–7 working days)." }
        : { color: c.warn, title: "Seats were taken: payment refunded", text: "Someone got these seats just before your payment completed. The full amount is refunded to your account (5–7 working days)." };
    case "expired":
      return { color: c.warn, title: "Booking expired", text: "The seat hold ran out before payment. No money was taken." };
    case "cancelled":
      return showCancelled
        ? { color: c.warn, title: "Show cancelled: refund on its way", text: "The theatre cancelled this show. We’re refunding your full payment, including the convenience fee. It usually reaches your account in 5–7 working days." }
        : { color: c.warn, title: "Booking cancelled", text: "" };
    case "failed":
      return { color: c.warn, title: "Booking failed", text: "Your payment couldn’t be matched to seats. If money was debited, it is refunded automatically within 5–7 working days." };
  }
}

export default function Booking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { ready, signedIn, expired } = useSession();
  const { data: b, problem, loading, refreshing, refresh, load } = useSaved<BookingDetails>(signedIn ? `/bookings/${id}` : null);

  // Payment still being confirmed: check again shortly.
  const pending = b?.status === "pending";
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [pending, load]);
  useEffect(() => {
    if (problem === "signed-out") void expired();
  }, [problem, expired]);

  if (!ready) return null;
  if (!b)
    return (
      <View style={s.pad}>
        {!signedIn ? (
          <Notice text="Sign in to see this booking." action="Sign in" onPress={() => router.push("/login")} />
        ) : loading ? (
          <Loading label="Loading ticket" />
        ) : problem === "missing" ? (
          <Notice text="Booking not found. It may belong to a different account." action="My bookings" onPress={() => router.replace("/bookings")} />
        ) : (
          <LoadFailed onRetry={() => void load()} />
        )}
      </View>
    );

  const top = banner(b);
  return (
    <ScrollView
      style={{ backgroundColor: c.ink }}
      contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={c.accent} colors={[c.accent]} />}
    >
      {problem === "offline" && <Text style={{ color: c.warn, fontSize: 13 }}>No internet. Showing the ticket saved on this phone.</Text>}
      <View style={[s.banner, { borderColor: top.color }]}>
        <Text style={s.bannerTitle} accessibilityRole="header">
          {top.title}
        </Text>
        {!!top.text && <Text style={s.fg2}>{top.text}</Text>}
      </View>

      <View style={s.card}>
        <View style={s.part}>
          <Text style={s.movie}>{b.movie.title}</Text>
          <Text style={s.fg2}>{[b.show.language, b.show.format, b.movie.certificate].filter(Boolean).join(" · ")}</Text>
        </View>
        <View style={[s.part, s.dashed, s.grid]}>
          <Item label="Date" value={formatDay(b.show.startsAt)} />
          <Item label="Time" value={formatTime(b.show.startsAt)} />
          <Item label="Theatre" value={b.theatre.name} sub={b.theatre.address} wide />
          <Item label="Screen" value={b.show.screen} />
          <Item label={`Seats (${b.seatIds.length})`} value={b.seatIds.join(", ")} />
        </View>
        {b.status === "confirmed" && b.ticketCode && (
          <View style={[s.part, s.dashed, s.qr]}>
            <TicketQr ticketCode={b.ticketCode} />
            <Text style={s.label}>BOOKING CODE</Text>
            <Text style={s.code} selectable>
              {b.ticketCode}
            </Text>
            <Text style={s.hint}>Turn your screen brightness up. This ticket also opens without internet.</Text>
          </View>
        )}
        <View style={[s.part, s.solid]}>
          <Money label="Tickets" paise={b.ticketAmountPaise} />
          <Money label="Convenience fee" paise={b.convenienceFeePaise} />
          <Money label={b.status === "confirmed" ? "Paid" : "Amount"} paise={b.totalPaise} strong />
          {b.paymentId && <Text style={s.hint}>Payment ID: {b.paymentId}</Text>}
        </View>
      </View>

      <Button quiet label="My bookings" onPress={() => (router.canDismiss() ? router.dismissTo("/bookings") : router.replace("/bookings"))} />
      {b.status === "confirmed" || pending ? (
        <Button quiet label="Browse more movies" onPress={() => router.dismissTo("/")} />
      ) : (
        <Button label="Pick seats again" onPress={() => router.dismissTo({ pathname: "/movie/[slug]", params: { slug: b.movie.slug } })} />
      )}
    </ScrollView>
  );
}

const Item = ({ label, value, sub, wide }: { label: string; value: string; sub?: string; wide?: boolean }) => (
  <View style={{ width: wide ? "100%" : "50%", gap: 2, paddingRight: 8 }}>
    <Text style={s.label}>{label}</Text>
    <Text style={s.value}>{value}</Text>
    {sub && <Text style={s.hint2}>{sub}</Text>}
  </View>
);

const Money = ({ label, paise, strong }: { label: string; paise: number; strong?: boolean }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
    <Text style={strong ? s.value : s.fg2}>{label}</Text>
    <Text style={strong ? s.value : { color: c.fg, fontSize: 14 }}>{formatPaise(paise)}</Text>
  </View>
);

const s = StyleSheet.create({
  pad: { flex: 1, backgroundColor: c.ink, padding: 16 },
  body: { padding: 16, gap: 14 },
  banner: { borderWidth: 1, borderRadius: 16, backgroundColor: c.panel, padding: 18, gap: 4 },
  bannerTitle: { fontFamily: display, color: c.white, fontSize: 21 },
  fg2: { color: c.fg2, fontSize: 14, lineHeight: 20 },
  card: { borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel, borderRadius: 16, overflow: "hidden" },
  part: { padding: 18, gap: 6 },
  dashed: { borderTopWidth: 1, borderStyle: "dashed", borderColor: c.edge },
  solid: { borderTopWidth: 1, borderColor: c.edge },
  movie: { fontFamily: display, color: c.white, fontSize: 21 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 0, rowGap: 16 },
  label: { color: c.muted, fontSize: 12 },
  value: { color: c.white, fontSize: 15, fontWeight: "600" },
  hint2: { color: c.muted, fontSize: 12, lineHeight: 17 },
  qr: { alignItems: "center", gap: 8, backgroundColor: c.raised },
  code: { color: c.white, fontSize: 24, fontWeight: "700", letterSpacing: 5 },
  hint: { color: c.muted, fontSize: 12, textAlign: "center", lineHeight: 17 },
});
