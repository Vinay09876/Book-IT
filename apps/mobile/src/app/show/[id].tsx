import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MAX_SEATS_PER_BOOKING,
  SEAT_HOLD_MINUTES,
  SEAT_HOLD_MS,
  STATEMENT_NAME,
  effectivePrices,
  formatDay,
  formatPaise,
  formatTime,
  layoutSeatTypes,
  nextDemandStep,
  type BookingDetails,
  type CheckoutOrder,
  type HoldResult,
  type ShowDetails,
  type ShowPrices,
} from "@bookit/shared";
import { Button, LoadFailed, Loading, Notice, TextButton } from "@/components/ui";
import { send, useApi, WEB_URL } from "@/lib/api";
import { useLiveSeats } from "@/lib/live-seats";
import { useSession } from "@/lib/session";
import { c, display } from "@/lib/theme";

export default function ShowScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: show, loading, failed, retry } = useApi<ShowDetails>(`/shows/${encodeURIComponent(id)}`);
  if (show && show.status !== "cancelled") return <SeatPicker key={show.id} show={show} />;
  return (
    <View style={s.pad}>
      {loading ? (
        <Loading label="Loading seats" />
      ) : failed ? (
        <LoadFailed onRetry={retry} />
      ) : (
        <Notice text={show ? "This show has been cancelled." : "This show isn’t available any more."} action="Pick another showtime" onPress={() => router.back()} />
      )}
    </View>
  );
}

/** `until`: when the hold ends, by this phone's clock. `prices`: what this hold will be charged. */
type Hold = { holdId: string; seatIds: string[]; until: number; prices?: ShowPrices };
type Message = { tone: "error" | "info"; text: string };

function SeatPicker({ show }: { show: ShowDetails }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { signedIn, expired } = useSession();
  const { state: live, refresh } = useLiveSeats(show.id, signedIn);
  const [chosen, setChosen] = useState<string[]>([]);
  const [hold, setHold] = useState<Hold | null>(null);
  /** The booking being paid for in the browser. */
  const [paying, setPaying] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const taken = useMemo(() => live?.seats ?? {}, [live]);
  // Seats someone else just took drop out of the selection.
  const picked = useMemo(() => chosen.filter((id) => !taken[id]), [chosen, taken]);

  const { layout } = show.screen;
  const seatType = useMemo(() => layoutSeatTypes(layout), [layout]);
  const label = useMemo(() => new Map(layout.seatTypes.map((t) => [t.key, t.label])), [layout]);

  // Demand pricing: prices follow the seats sold so far; a hold keeps the price it got.
  const sold = useMemo(() => Object.values(taken).filter((v) => v === "sold").length, [taken]);
  const rule = show.demandPricing ?? null;
  const prices = hold?.prices ?? effectivePrices(show.prices, rule, sold, seatType.size);
  const rise = hold ? null : nextDemandStep(show.prices, rule, sold, seatType.size);
  const total = (hold?.seatIds ?? picked).reduce((sum, id) => sum + (prices[seatType.get(id) ?? ""] ?? 0), 0);

  const holdRef = useRef(hold);
  const payingRef = useRef(paying);
  useEffect(() => {
    holdRef.current = hold;
    payingRef.current = paying;
  }, [hold, paying]);

  // Seats still held from an earlier visit (e.g. the app was closed): show them once.
  const restored = useRef(false);
  useEffect(() => {
    if (!live || !signedIn || restored.current) return;
    restored.current = true;
    const { mine } = live;
    if (!mine.length || holdRef.current) return;
    setChosen((p) => (p.length ? p : mine));
    setMessage({ tone: "info", text: `${[...mine].sort().join(", ")} ${mine.length > 1 ? "are" : "is"} still held for you from your last visit. Continue to pay, or tap seats to change.` });
  }, [live, signedIn]);

  const release = useCallback((h: Hold) => send("DELETE", `/shows/${show.id}/hold/${h.holdId}`).catch(() => {}), [show.id]);

  /** Give the held seats back and return to choosing; the selection stays. */
  const unhold = useCallback(async () => {
    const h = holdRef.current;
    holdRef.current = null;
    setHold(null);
    if (h) await release(h);
    void refresh();
  }, [release, refresh]);

  // Leaving the screen gives the seats back, unless a payment is in progress.
  useEffect(
    () => () => {
      if (holdRef.current && !payingRef.current) void release(holdRef.current);
    },
    [release],
  );

  // Back while seats are held returns to choosing seats instead of leaving.
  const leaving = useRef(false);
  usePreventRemove(!!hold, ({ repeat }) => {
    if (leaving.current) return repeat();
    if (payingRef.current) return setMessage({ tone: "info", text: "Finish or cancel the payment first." });
    void unhold();
  });

  const signInAgain = useCallback(async () => {
    await expired();
    router.push("/login"); // the selection waits here
  }, [expired]);

  const toggle = useCallback(
    (id: string) => {
      if (payingRef.current) return;
      if (holdRef.current) void unhold(); // tapping a seat after Continue means "change my seats"
      setMessage(null);
      if (!picked.includes(id) && picked.length >= MAX_SEATS_PER_BOOKING)
        return setMessage({ tone: "info", text: `You can book up to ${MAX_SEATS_PER_BOOKING} seats at a time.` });
      setChosen(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
    },
    [picked, unhold],
  );
  // One steady function for every seat, so a tap redraws only the seat that changed.
  const latest = useRef(toggle);
  useEffect(() => {
    latest.current = toggle;
  }, [toggle]);
  const onSeat = useCallback((id: string) => latest.current(id), []);

  async function holdSeats() {
    if (!signedIn) return router.push("/login");
    setBusy(true);
    setMessage(null);
    const asked = Date.now(); // timed by this phone, so a wrong clock can't show a wrong countdown
    try {
      const { status, data } = await send<HoldResult | { error: string }>("POST", `/shows/${show.id}/hold`, { seatIds: picked });
      if (status === 401) return await signInAgain();
      if ("ok" in data && data.ok) setHold({ holdId: data.holdId, seatIds: data.seatIds, until: asked + SEAT_HOLD_MS, prices: data.prices });
      else if ("reason" in data && data.reason === "unavailable") {
        setChosen((p) => p.filter((id) => !data.unavailable.includes(id)));
        setMessage({ tone: "error", text: `Sorry, ${data.unavailable.join(", ")} just got taken. Please pick other seats.` });
      } else if ("error" in data && data.error === "show_unavailable") setMessage({ tone: "error", text: "This show has already started or is no longer available." });
      else setMessage({ tone: "error", text: "Couldn’t hold these seats. Please try again." });
      void refresh();
    } catch {
      setMessage({ tone: "error", text: "Network problem. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const holdEnded = useCallback(
    (text = "Your hold expired. Select seats again to continue.") => {
      setPaying(null);
      setHold(null);
      setMessage({ tone: "info", text });
      void refresh();
    },
    [refresh],
  );

  async function pay() {
    if (!hold || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const { ok, status, data } = await send<CheckoutOrder & { error?: string }>("POST", "/bookings", { showId: show.id, holdId: hold.holdId });
      if (status === 401) return await signInAgain();
      if (data.error === "hold_expired") return holdEnded();
      if (!ok)
        return setMessage({
          tone: "error",
          text: data.error === "show_unavailable" ? "This show has already started or is no longer available." : "Couldn’t start the payment. Please try again.",
        });
      setPaying(data.bookingId);
      void WebBrowser.openBrowserAsync(`${WEB_URL}/pay/${data.orderId}`, { toolbarColor: c.panel }).catch(() => {
        setPaying(null);
        setMessage({ tone: "error", text: "Couldn’t open the payment page. Please try again." });
      });
    } catch {
      setMessage({ tone: "error", text: "Network problem. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  // While the payment page is open, ask the server how it went; at once when the customer comes back.
  useEffect(() => {
    if (!paying) return;
    let stop = false;
    const check = async () => {
      const r = await send<BookingDetails>("GET", `/bookings/${paying}`).catch(() => null);
      if (stop || !r?.ok) return;
      if (r.data.status === "pending") return;
      if (r.data.status === "expired") return holdEnded("The time to pay ran out. If you did pay, check My bookings in a minute: you’ll have a ticket or a full refund.");
      // Paid (or refunded, which the booking screen explains). The seats are sold: nothing to give back.
      stop = true;
      if (Platform.OS === "ios") void WebBrowser.dismissBrowser();
      holdRef.current = null;
      payingRef.current = null;
      leaving.current = true;
      setHold(null);
      setPaying(null);
      setChosen([]);
      // The payment page's link may already have opened the ticket on top of this screen.
      if (navigation.isFocused()) router.replace({ pathname: "/bookings/[id]", params: { id: paying } });
      else leaving.current = false;
    };
    const t = setInterval(() => void check(), 3000);
    const sub = AppState.addEventListener("change", (st) => st === "active" && void check());
    return () => {
      stop = true;
      clearInterval(t);
      sub.remove();
    };
  }, [paying, holdEnded, navigation]);

  // Seat size: the whole row on the screen when seats stay big enough to tap; otherwise swipe sideways.
  const columns = Math.max(...layout.rows.map((r) => r.cells.reduce((n, x) => n + (x ? 1 : 0.6), 0)));
  const seat = Math.max(28, Math.min(38, Math.floor((width - 72) / columns) - GAP));

  // Start in the middle of the row when the map is wider than the screen.
  const map = useRef<ComponentRef<typeof ScrollView>>(null);
  const centred = useRef(false);

  return (
    <View style={{ flex: 1, backgroundColor: c.ink }}>
      <Stack.Screen options={{ title: show.movie.title }} />
      <View style={s.info}>
        <Text style={s.theatre} numberOfLines={1}>
          {show.theatre.name}
        </Text>
        <Text style={s.when}>
          {formatDay(show.startsAt)}, {formatTime(show.startsAt)} · {show.screen.name} · {show.language} {show.format}
        </Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={s.legend}>
          <Legend style={{ borderWidth: 1.5, borderColor: c.accent }} text="Available" />
          <Legend style={{ backgroundColor: c.accent }} text="Selected" />
          <Legend style={{ backgroundColor: c.sold }} text="Unavailable" />
        </View>
        <ScrollView
          ref={map}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ minWidth: "100%", justifyContent: "center", paddingHorizontal: 8 }}
          onContentSizeChange={(w) => {
            if (centred.current || w <= width) return;
            centred.current = true;
            map.current?.scrollTo({ x: (w - width) / 2, animated: false });
          }}
        >
          <View style={{ alignItems: "center", gap: 6 }}>
            <View style={s.screenBar} />
            <Text style={s.screenText}>SCREEN THIS WAY</Text>
            {layout.rows.map((row, i) => {
              const type = row.cells.find((x) => x)?.type ?? "";
              const before = layout.rows[i - 1]?.cells.find((x) => x)?.type;
              return (
                <View key={row.label} style={{ gap: 6, alignItems: "center" }}>
                  {type !== before && (
                    <View style={s.heading}>
                      <Text style={s.headingText}>{(label.get(type) ?? type).toUpperCase()}</Text>
                      <Text style={s.price}>{formatPaise(prices[type] ?? 0)}</Text>
                    </View>
                  )}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: GAP }}>
                    <Text style={s.rowLabel}>{row.label}</Text>
                    {row.cells.map((x, n) =>
                      x ? (
                        <Seat
                          key={x.id}
                          id={x.id}
                          number={x.id.slice(row.label.length)}
                          about={`Row ${row.label} seat ${x.id.slice(row.label.length)}, ${label.get(x.type) ?? x.type}`}
                          size={seat}
                          status={picked.includes(x.id) ? "picked" : taken[x.id] ? "taken" : "free"}
                          onPress={onSeat}
                        />
                      ) : (
                        <View key={`gap${n}`} style={{ width: seat * 0.6 }} />
                      ),
                    )}
                    <Text style={s.rowLabel}>{row.label}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
        {!live && <Text style={s.checking}>Checking which seats are free…</Text>}
      </ScrollView>

      <View style={[s.bar, { paddingBottom: insets.bottom + 14 }]}>
        {rise && rise.seatsLeft <= 30 && (
          <Text style={s.rise}>
            Filling fast: prices go up by {formatPaise(rise.risePaise)} after {rise.seatsLeft} more {rise.seatsLeft === 1 ? "seat is" : "seats are"} sold.
          </Text>
        )}
        {message && (
          <Text style={{ color: message.tone === "error" ? c.warn : c.fg2, fontSize: 14, lineHeight: 20 }} accessibilityRole="alert">
            {message.text}
          </Text>
        )}
        {hold ? (
          <>
            <Line label={`Tickets (${[...hold.seatIds].sort().join(", ")})`} paise={total} />
            {show.theatre.convenienceFeePaise > 0 && <Line label="Convenience fee" paise={show.theatre.convenienceFeePaise * hold.seatIds.length} />}
            <Line label="To pay" paise={total + show.theatre.convenienceFeePaise * hold.seatIds.length} strong />
            {paying ? (
              <Text style={s.fg2}>Finish the payment on the page that opened. Your ticket appears here by itself.</Text>
            ) : null}
            <Button
              label={busy ? "Opening payment…" : paying ? "Open the payment page again" : `Pay ${formatPaise(total + show.theatre.convenienceFeePaise * hold.seatIds.length)}`}
              onPress={() => void pay()}
              disabled={busy}
            />
            <View style={s.between}>
              <Countdown until={hold.until} onEnd={paying ? undefined : holdEnded} />
              <TextButton label={paying ? "Cancel payment" : "Change seats"} onPress={() => (paying ? setPaying(null) : void unhold())} disabled={busy} />
            </View>
          </>
        ) : (
          <>
            <View style={s.between}>
              <View style={{ flex: 1 }}>
                <Text style={s.small} numberOfLines={2}>
                  {picked.length ? `${picked.length} seat${picked.length > 1 ? "s" : ""} · ${[...picked].sort().join(", ")}` : "Tap seats to select"}
                </Text>
                <Text style={s.total}>{formatPaise(total)}</Text>
              </View>
              <Button label={busy ? "Holding…" : "Continue"} onPress={() => void holdSeats()} disabled={!picked.length || busy} />
            </View>
            <Text style={s.fine}>
              {show.theatre.convenienceFeePaise > 0 ? `+ ${formatPaise(show.theatre.convenienceFeePaise)} convenience fee per ticket. ` : ""}Seats are held for {SEAT_HOLD_MINUTES} minutes
              while you pay. Your bank statement shows the payment as “{STATEMENT_NAME}” (Book It).
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

const GAP = 4;

const Seat = memo(function Seat({ id, number, about, size, status, onPress }: { id: string; number: string; about: string; size: number; status: "free" | "picked" | "taken"; onPress: (id: string) => void }) {
  return (
    <Pressable
      onPress={() => onPress(id)}
      disabled={status === "taken"}
      hitSlop={2}
      accessibilityRole="button"
      accessibilityLabel={status === "taken" ? `${about}, unavailable` : about}
      accessibilityState={{ selected: status === "picked", disabled: status === "taken" }}
      style={[s.seat, { width: size, height: size + 3 }, status === "picked" ? s.seatOn : status === "taken" ? s.seatTaken : s.seatFree]}
    >
      {status !== "taken" && <Text style={{ fontSize: 10, fontWeight: "600", color: status === "picked" ? c.onAccent : c.accentSoft }}>{number}</Text>}
    </Pressable>
  );
});

function Countdown({ until, onEnd }: { until: number; onEnd?: () => void }) {
  const [left, setLeft] = useState(() => Math.max(0, until - Date.now()));
  useEffect(() => {
    const t = setInterval(() => {
      const ms = Math.max(0, until - Date.now());
      setLeft(ms);
      if (ms === 0) onEnd?.();
    }, 1000);
    return () => clearInterval(t);
  }, [until, onEnd]);
  return (
    <Text style={s.small}>
      Seats held for{" "}
      <Text style={{ color: c.white, fontWeight: "700" }}>
        {Math.floor(left / 60000)}:{String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}
      </Text>
    </Text>
  );
}

const Legend = ({ style, text }: { style: object; text: string }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
    <View style={[s.seat, { width: 15, height: 16 }, style]} />
    <Text style={s.small}>{text}</Text>
  </View>
);

const Line = ({ label, paise, strong }: { label: string; paise: number; strong?: boolean }) => (
  <View style={s.between}>
    <Text style={[s.fg2, { flex: 1 }, strong && { color: c.white, fontWeight: "700" }]}>{label}</Text>
    <Text style={strong ? s.toPay : { color: c.fg, fontSize: 14 }}>{formatPaise(paise)}</Text>
  </View>
);

const s = StyleSheet.create({
  pad: { flex: 1, backgroundColor: c.ink, padding: 16 },
  info: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.panel, borderBottomWidth: 1, borderBottomColor: c.line, gap: 2 },
  theatre: { color: c.fg2, fontSize: 14, fontWeight: "600" },
  when: { color: c.muted, fontSize: 12, lineHeight: 17 },
  legend: { flexDirection: "row", justifyContent: "center", gap: 18, paddingVertical: 16 },
  screenBar: { width: 260, height: 14, borderTopWidth: 4, borderColor: c.accent, borderTopLeftRadius: 130, borderTopRightRadius: 130 },
  screenText: { color: c.muted, fontSize: 9, letterSpacing: 3, marginTop: -6, marginBottom: 8 },
  heading: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 14, paddingBottom: 4 },
  headingText: { color: c.fg2, fontSize: 11, fontWeight: "700", letterSpacing: 1 },
  price: { color: c.accentSoft, fontSize: 11, fontWeight: "700", backgroundColor: c.raised, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  rowLabel: { width: 16, textAlign: "center", color: c.muted, fontSize: 10 },
  seat: { alignItems: "center", justifyContent: "center", borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  seatFree: { borderWidth: 1.5, borderColor: "rgba(91,140,255,0.8)" },
  seatOn: { backgroundColor: c.accent },
  seatTaken: { backgroundColor: c.sold },
  checking: { color: c.muted, textAlign: "center", marginTop: 16, fontSize: 13 },
  bar: { borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.panel, paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  small: { color: c.muted, fontSize: 13 },
  fg2: { color: c.fg2, fontSize: 14, lineHeight: 20 },
  total: { fontFamily: display, color: c.white, fontSize: 24 },
  toPay: { fontFamily: display, color: c.white, fontSize: 18 },
  fine: { color: c.muted, fontSize: 11, lineHeight: 16 },
  rise: { color: c.accentSoft, fontSize: 12 },
});
