import { DurableObject } from "cloudflare:workers";
import {
  MAX_SEATS_PER_BOOKING,
  SEAT_HOLD_MS,
  type HoldResult,
  type ShowSeatState,
} from "@bookit/shared";

interface Hold {
  id: string;
  userId: string;
  seatIds: string[];
  expiresAt: number;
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
 * TODO (Phase 1): WebSocket broadcast (hibernation API) so open seat maps update live.
 */
export class ShowSeats extends DurableObject<Env> {
  private sold = new Set<string>();
  private holds = new Map<string, Hold>();
  /** seatId -> holdId */
  private seatHold = new Map<string, string>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const sold = await ctx.storage.get<string[]>("sold");
      this.sold = new Set(sold ?? []);
      const holds = await ctx.storage.list<Hold>({ prefix: "hold:" });
      for (const h of holds.values()) this.addHoldToMemory(h);
    });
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
    };
    this.addHoldToMemory(hold);
    await this.ctx.storage.put(`hold:${hold.id}`, hold);
    await this.scheduleAlarm();
    return { ok: true, holdId: hold.id, seatIds: hold.seatIds, expiresAt: hold.expiresAt };
  }

  /** A user's active hold (for creating the booking and payment order). */
  async getHold(holdId: string, userId: string): Promise<{ seatIds: string[]; expiresAt: number } | null> {
    await this.purgeExpired();
    const h = this.holds.get(holdId);
    return h && h.userId === userId ? { seatIds: h.seatIds, expiresAt: h.expiresAt } : null;
  }

  async release(holdId: string, userId: string): Promise<boolean> {
    const h = this.holds.get(holdId);
    if (!h || h.userId !== userId) return false;
    await this.removeHold(holdId);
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
    return { ok: true };
  }

  /** Free sold seats again (booking cancelled / refunded). */
  async unsell(seatIds: string[]): Promise<void> {
    for (const s of seatIds) this.sold.delete(s);
    await this.ctx.storage.put("sold", [...this.sold]);
  }

  /**
   * Rebuild sold seats from the database (source of truth), e.g. if storage was
   * reset. Pass every seat in `booked_seats` for this show.
   */
  async syncSold(seatIds: string[]): Promise<void> {
    this.sold = new Set(seatIds);
    await this.ctx.storage.put("sold", seatIds);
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

  private async purgeExpired() {
    const now = Date.now();
    for (const h of [...this.holds.values()]) if (h.expiresAt <= now) await this.removeHold(h.id);
  }

  private async scheduleAlarm() {
    let next = Infinity;
    for (const h of this.holds.values()) next = Math.min(next, h.expiresAt);
    if (next === Infinity) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
  }
}
