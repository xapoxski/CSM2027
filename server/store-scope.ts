// Rettigheder pr. butik: en medarbejder kan begrænses til at se og arbejde med sin egen butiks sager.
// En sag hører til butikken i store_id (eller indleveringsbutikken, hvis store_id mangler).
// Sager uden butik og sager, medarbejderen selv er ansvarlig for, er altid synlige.
import type { Request, Response, NextFunction } from "express";
import { query } from "./db.js";
import { requireAuth } from "./auth.js";

type User = Express.Request["user"];

export async function initStoreScope() {
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS store_scoped BOOLEAN NOT NULL DEFAULT false");
}

/** Er brugeren begrænset til egen butik? (administratorer og revisorer er aldrig) */
export const isStoreScoped = (user: User) =>
  !!user && user.role !== "admin" && user.role !== "auditor" && !!user.store_scoped && !!user.store_id;

/**
 * SQL-betingelse, der begrænser sager (alias `a`) til brugerens butik. Tom streng = ingen begrænsning.
 * Værdierne er heltal fra sessionen, så de kan indsættes direkte.
 */
export function storeScopeSql(user: User, alias = "a"): string {
  if (!isStoreScoped(user)) return "";
  const store = Math.trunc(Number(user!.store_id)), uid = Math.trunc(Number(user!.id));
  const eff = `COALESCE(${alias}.store_id,${alias}.intake_store_id)`;
  return `(${eff}=${store} OR ${eff} IS NULL OR ${alias}.assigned_to=${uid})`;
}
/** Samme betingelse til at sætte foran med AND (eller tom streng). */
export const andStoreScope = (user: User, alias = "a") => {
  const s = storeScopeSql(user, alias);
  return s ? ` AND ${s}` : "";
};

export async function canSeeActivity(user: User, activityId: number) {
  if (!isStoreScoped(user)) return true;
  const r = await query(`SELECT 1 FROM activities a WHERE a.id=$1 AND ${storeScopeSql(user)}`, [activityId]);
  return !!r.rowCount;
}

// Ressourcer, der hører til en sag: /api/<type>/<id>/...
const owned: Record<string, string> = {
  parts: "parts",
  quotes: "quotes",
  documents: "documents",
  shipments: "shipments",
  invoices: "invoices",
};

async function activityFor(req: Request): Promise<number | null | undefined> {
  const p = req.path;
  let m = /^\/api\/activities\/(\d+)(?:\/|$)/.exec(p);
  if (m) return Number(m[1]);
  m = /^\/api\/(parts|quotes|documents|shipments|invoices)\/(\d+)(?:\/|$)/.exec(p);
  if (m) {
    const r = await query(`SELECT activity_id FROM ${owned[m[1]]} WHERE id=$1`, [Number(m[2])]);
    return r.rowCount ? Number(r.rows[0].activity_id) : null;
  }
  // Ny faktura oprettes med activity_id i body
  if (req.method === "POST" && ["/api/invoices", "/api/troubleshooting/runs"].includes(p) && req.body?.activity_id) return Number(req.body.activity_id);
  return undefined; // ikke en sagsressource
}

/** Global vagt: afviser adgang til sager (og deres dele, tilbud, dokumenter, forsendelser og fakturaer) uden for egen butik. */
export function storeScopeGuard() {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.path.startsWith("/api/") || req.path.startsWith("/api/public/") || req.path.startsWith("/api/partner/")) return next();
      const activityId = await activityFor(req);
      if (activityId === undefined || activityId === null || !req.cookies?.sp_session) return next();
      // Find brugeren (svarer 401, hvis sessionen er ugyldig – ruten ville gøre det samme)
      await requireAuth(req, res, async () => {
        if (await canSeeActivity(req.user, activityId)) return next();
        res.status(404).json({ error: "Sagen findes ikke eller hører til en anden butik" });
      });
    } catch (e) {
      next(e);
    }
  };
}
