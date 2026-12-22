/**
 * Platform admin API (users.role = "admin"): approve or suspend theatres.
 *
 *   GET  /admin/theatres?status=pending     theatres with their owners
 *   POST /admin/theatres/:id/status         { status: "active" | "suspended", convenienceFeePaise? }
 */
import { Hono } from "hono";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { schema as s } from "@bookit/db";
import { withDb } from "../db";
import { sendTheatreStatus } from "../email";
import { loadSessionUser } from "../session";
import type { AppEnv } from "../types";

export const admin = new Hono<AppEnv>();

admin.use("*", withDb, async (c, next) => {
  c.header("Cache-Control", "no-store");
  const user = await loadSessionUser(c, c.get("db"));
  if (!user) return c.json({ error: "unauthorized" }, 401);
  if (user.role !== "admin") return c.json({ error: "forbidden" }, 403);
  await next();
});

const statusQuery = z.enum(["pending", "active", "suspended"]);

admin.get("/theatres", async (c) => {
  const status = statusQuery.safeParse(c.req.query("status") ?? "pending");
  if (!status.success) return c.json({ error: "invalid_status" }, 400);
  const db = c.get("db");
  const rows = await db
    .select({
      id: s.theatres.id,
      name: s.theatres.name,
      status: s.theatres.status,
      address: s.theatres.address,
      pincode: s.theatres.pincode,
      phone: s.theatres.phone,
      gstin: s.theatres.gstin,
      convenienceFeePaise: s.theatres.convenienceFeePaise,
      createdAt: s.theatres.createdAt,
      city: { name: s.cities.name, state: s.cities.state },
      owner: { email: s.users.email, name: s.users.name },
    })
    .from(s.theatres)
    .innerJoin(s.cities, eq(s.cities.id, s.theatres.cityId))
    .leftJoin(s.theatreMembers, and(eq(s.theatreMembers.theatreId, s.theatres.id), eq(s.theatreMembers.role, "owner")))
    .leftJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
    .where(eq(s.theatres.status, status.data))
    .orderBy(desc(s.theatres.createdAt))
    .limit(200);
  return c.json({ theatres: rows });
});

const statusBody = z.object({
  status: z.enum(["active", "suspended"]),
  /** Per-ticket convenience fee in paise (₹0–₹100). */
  convenienceFeePaise: z.number().int().min(0).max(10_000).optional(),
});

admin.post("/theatres/:id/status", async (c) => {
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return c.json({ error: "not_found" }, 404);
  const body = statusBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "invalid_body", details: body.error.issues }, 400);
  const db = c.get("db");
  const [before] = await db.select({ status: s.theatres.status }).from(s.theatres).where(eq(s.theatres.id, id)).limit(1);
  if (!before) return c.json({ error: "not_found" }, 404);
  const [t] = await db
    .update(s.theatres)
    .set({
      status: body.data.status,
      ...(body.data.convenienceFeePaise !== undefined ? { convenienceFeePaise: body.data.convenienceFeePaise } : {}),
      updatedAt: new Date(),
    })
    .where(eq(s.theatres.id, id))
    .returning({ id: s.theatres.id, name: s.theatres.name });
  if (!t) return c.json({ error: "not_found" }, 404);

  const [owner] = await db
    .select({ email: s.users.email })
    .from(s.theatreMembers)
    .innerJoin(s.users, eq(s.users.id, s.theatreMembers.userId))
    .where(and(eq(s.theatreMembers.theatreId, id), eq(s.theatreMembers.role, "owner")))
    .limit(1);
  if (owner) {
    const origin = c.env.WEB_ORIGINS.split(",")[0]!.trim();
    c.executionCtx.waitUntil(
      sendTheatreStatus(
        c.env,
        owner.email,
        t.name,
        body.data.status === "suspended" && before.status === "pending" ? "rejected" : body.data.status,
        `${origin}/partner`,
      ).catch((e) => console.error("Theatre email failed", e)),
    );
  }
  return c.json({ ok: true });
});
