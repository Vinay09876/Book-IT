import { DurableObject } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@bookit/db";
import {
  MAX_SEATS_PER_BOOKING,
  SEAT_HOLD_MS,
  type HoldResult,
  type LiveSeatMessage,
  type ShowSeatState,
} from "@bookit/shared";

interface Hold {
  id: string;
  userId: string;
  seatIds: string[];
  expiresAt: number;
  /** Seats already sold when this hold was made: fixes the demand-pricing price for it. */
  soldAtHold?: number;
}

/**
 * One instance per show (id = idFromName(showId)).
 *
 * A Durable Object processes requests one at a time, so the check-then-hold below
 * cannot race. That is what prevents two customers from getting the same seat, even
 * with thousands of users on one show. Different shows are different objects and
 * run fully in parallel.
 *
 * State is kept in memory for speed and written to durable storage on every change,
 * so it survives restarts and evictions.
 *
 * Live updates: open seat maps connect a WebSocket (fetch below). After every change one
 * message is broadcast to all of them. The Hibernation API lets the object sleep between
 * changes while keeping the sockets open, so thousands of idle viewers cost nothing.
 */
export class ShowSeats extends DurableObject<Env> {
  private sold = new Set<string>();
  private holds = new Map<string, Hold>();
  /** seatId -> holdId */
  private seatHold = new Map<string, string>();
  /** userId -> anonymous tag shown to viewers (never the user id itself). */
  private tags = new Map<string, string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      const sold = await ctx.storage.get<string[]>("sold");
      this.sold = new Set(sold ?? []);
      const holds = await ctx.storage.list<Hold>({ prefix: "hold:" });
      for (const h of holds.values()) this.addHoldToMemory(h);
      if (!(await ctx.storage.get("dbSynced"))) await this.loadSoldFromDb();
    });
  }

  /**
   * The database is the source of truth for sold seats. A new (or reset) object, or one in
   * another environment than the payment happened in, starts empty: copy booked_seats in once.
   * On failure it simply retries the next time the object starts.
   */
  private async loadSoldFromDb() {
    const showId = this.ctx.id.name;
    const url =
      this.env.ENVIRONMENT === "development" && this.env.DATABASE_URL
        ? this.env.DATABASE_URL
        : (this.env.HYPERDRIVE?.connectionString ?? this.env.DATABASE_URL);
    if (!showId || !url) return;
    const db = createDb(url);
    try {
      const rows = await db
        .select({ seatId: schema.bookedSeats.seatId })
        .from(schema.bookedSeats)
        .where(eq(schema.bookedSeats.showId, showId));
      for (const r of rows) this.sold.add(r.seatId);
      await this.ctx.storage.put({ sold: [...this.sold], dbSynced: true });
    } catch (e) {
      console.error("ShowSeats: could not load sold seats from the database", showId, e);
    } finally {
      this.ctx.waitUntil(db.$client.end({ timeout: 5 }));
    }
  }

  // ---------- live updates (WebSocket) ----------

  /** The Worker forwards GET /shows/:id/live here, with the verified user in x-bookit-user. */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const userId = request.headers.get("x-bookit-user") || null;
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    await this.purgeExpired();
    server.send(JSON.stringify({ type: "hello", me: userId ? await this.tagFor(userId) : null } satisfies LiveSeatMessage));
    server.send(await this.stateMessage());
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage() {
    /* viewers only listen; "ping" is answered automatically */
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string) {
    try {
      ws.close(code, reason);
    } catch {
      /* already closed */
    }
  }

  private async tagFor(userId: string) {
    let tag = this.tags.get(userId);
    if (!tag) {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${this.ctx.id.toString()}:${userId}`));
      tag = [...new Uint8Array(digest).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
      this.tags.set(userId, tag);
    }
    return tag;
  }

  private async stateMessage() {
    const held: Record<string, string> = {};
    for (const h of this.holds.values()) {
      const tag = await this.tagFor(h.userId);
      for (const s of h.seatIds) held[s] = tag;
    }
    return JSON.stringify({ type: "state", sold: [...this.sold], held } satisfies LiveSeatMessage);
  }

  /** Send the current state to every open seat map of this show. */
  private async broadcast() {
    const sockets = this.ctx.getWebSockets();
    if (!sockets.length) return;
    const msg = await this.stateMessage();
    for (const ws of sockets) {
      try {
        ws.send(msg);
      } catch {
        /* closing socket */
      }
    }
  }

  // ---------- public RPC methods ----------

  async getState(userId?: string): Promise<ShowSeatState> {
    await this.purgeExpired();
    const seats: ShowSeatState["seats"] = {};
    for (const s of this.sold) seats[s] = "sold";
    const mine: string[] = [];
    for (const h of this.holds.values()) {
      for (const s of h.seatIds) {
        if (userId && h.userId === userId) mine.push(s);
        else seats[s] = "held";
      }
    }
    return { seats, mine };
  }

  /**
   * Hold seats for a user. A user has at most one hold per show: holding again
   * replaces their previous selection.
   * `seatIds` must already be validated against the screen layout by the caller.
   */
  async hold(userId: string, seatIds: string[]): Promise<HoldResult> {
    const unique = [...new Set(seatIds)];
    if (unique.length === 0) return { ok: false, reason: "invalid_seats" };
    if (unique.length > MAX_SEATS_PER_BOOKING) return { ok: false, reason: "too_many" };

    await this.purgeExpired();
    const previous = [...this.holds.values()].find((h) => h.userId === userId);

    const unavailable = unique.filter((s) => {
      if (this.sold.has(s)) return true;
      const holder = this.seatHold.get(s);
      return holder !== undefined && holder !== previous?.id;
    });
    if (unavailable.length) return { ok: false, reason: "unavailable", unavailable };

    if (previous) await this.removeHold(previous.id);

    const hold: Hold = {
      id: crypto.randomUUID(),
      userId,
      seatIds: unique,
      expiresAt: Date.now() + SEAT_HOLD_MS,
      soldAtHold: this.sold.size,
    };
    this.addHoldToMemory(hold);
    await this.ctx.storage.put(`hold:${hold.id}`, hold);
    await this.scheduleAlarm();
    await this.broadcast();
    return { ok: true, holdId: hold.id, seatIds: hold.seatIds, expiresAt: hold.expiresAt, soldAtHold: hold.soldAtHold };
  }

  /** A user's active hold (for creating the booking and payment order). */
  async getHold(
    holdId: string,
    userId: string,
  ): Promise<{ seatIds: string[]; expiresAt: number; soldAtHold: number } | null> {
    await this.purgeExpired();
    const h = this.holds.get(holdId);
    return h && h.userId === userId
      ? { seatIds: h.seatIds, expiresAt: h.expiresAt, soldAtHold: h.soldAtHold ?? this.sold.size }
      : null;
  }

  async release(holdId: string, userId: string): Promise<boolean> {
    const h = this.holds.get(holdId);
    if (!h || h.userId !== userId) return false;
    await this.removeHold(holdId);
    await this.scheduleAlarm();
    await this.broadcast();
    return true;
  }

  /**
   * Turn a hold into sold seats (called after payment is verified).
   * If the hold already expired but nobody else took the seats, still succeed:
   * the customer paid, so honour it. Otherwise return the conflicting seats and the
   * caller must refund.
   */
  async confirm(
    holdId: string,
    seatIds: string[],
  ): Promise<{ ok: true } | { ok: false; conflict: string[] }> {
    // Idempotent: the browser and the payment webhook may both confirm the same hold.
    if (await this.ctx.storage.get(`confirmed:${holdId}`)) return { ok: true };
    const h = this.holds.get(holdId);
    const conflict = seatIds.filter((s) => {
      if (this.sold.has(s)) return true;
      const holder = this.seatHold.get(s);
      return holder !== undefined && holder !== holdId;
    });
    if (conflict.length) return { ok: false, conflict };

    if (h) await this.removeHold(holdId);
    for (const s of seatIds) this.sold.add(s);
    await this.ctx.storage.put({ sold: [...this.sold], [`confirmed:${holdId}`]: seatIds });
    await this.scheduleAlarm();
    await this.broadcast();
    return { ok: true };
  }

  /** Free sold seats again (booking cancelled / refunded). */
  async unsell(seatIds: string[]): Promise<void> {
    for (const s of seatIds) this.sold.delete(s);
    await this.ctx.storage.put("sold", [...this.sold]);
    await this.broadcast();
  }

  /**
   * Rebuild sold seats from the database (source of truth), e.g. if storage was
   * reset. Pass every seat in `booked_seats` for this show.
   */
  async syncSold(seatIds: string[]): Promise<void> {
    this.sold = new Set(seatIds);
    await this.ctx.storage.put("sold", seatIds);
    await this.broadcast();
  }

  // ---------- internals ----------

  override async alarm(): Promise<void> {
    await this.purgeExpired();
    await this.scheduleAlarm();
  }

  private addHoldToMemory(h: Hold) {
    this.holds.set(h.id, h);
    for (const s of h.seatIds) this.seatHold.set(s, h.id);
  }

  private async removeHold(holdId: string) {
    const h = this.holds.get(holdId);
    if (!h) return;
    this.holds.delete(holdId);
    for (const s of h.seatIds) if (this.seatHold.get(s) === holdId) this.seatHold.delete(s);
    await this.ctx.storage.delete(`hold:${holdId}`);
  }

  /** Drops expired holds; tells open seat maps if any seats were freed. */
  private async purgeExpired() {
    const now = Date.now();
    const expired = [...this.holds.values()].filter((h) => h.expiresAt <= now);
    for (const h of expired) await this.removeHold(h.id);
    if (expired.length) await this.broadcast();
  }

  private async scheduleAlarm() {
    let next = Infinity;
    for (const h of this.holds.values()) next = Math.min(next, h.expiresAt);
    if (next === Infinity) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
  }
}
