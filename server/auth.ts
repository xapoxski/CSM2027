import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { query } from "./db.js";

declare global { namespace Express { interface Request { user?: { id: number; name: string; email: string; role: string; store_id?:number; default_warehouse_id?:number; warehouse_locked:boolean; store_scoped?:boolean; permissions:string[]; vankit_ids?:number[]; profile_id?:number|null; profile_name?:string|null; hidden_menus?:string[]; allowed_statuses?:string[]; allowed_queues?:string[] } } } }
const secret = process.env.SESSION_SECRET || "development-secret";
const digest = (token: string) => crypto.createHmac("sha256", secret).update(token).digest("hex");
export const sessionDigest = digest;

export async function createSession(userId: number, res: Response) {
  const token = crypto.randomBytes(32).toString("base64url");
  await query("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')", [digest(token), userId]);
  res.cookie("sp_session", token, { httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE === "true", maxAge: 604800000 });
}
// Brugerens rettigheder = egne tildelte rettigheder + rettighedsprofilens rettigheder.
// Skjulte menupunkter kommer fra profilen (gælder ikke administratorer).
const sessionUserSelect = `SELECT u.id,u.name,u.email,u.role,u.store_id,u.default_warehouse_id,u.warehouse_locked,u.store_scoped,u.profile_id,pp.name profile_name,
  COALESCE(pp.hidden_menus,'{}') hidden_menus,COALESCE(pp.allowed_statuses,'{}') allowed_statuses,COALESCE(pp.allowed_queues,'{}') allowed_queues,
  COALESCE((SELECT array_agg(DISTINCT x) FROM (SELECT up.permission x FROM user_permissions up WHERE up.user_id=u.id AND up.allowed UNION SELECT unnest(pp.permissions)) z),'{}') permissions,
  COALESCE((SELECT array_agg(w.id) FROM warehouses w WHERE w.assigned_user_id=u.id AND w.active),'{}') vankit_ids`;
/** Samme brugerobjekt som /api/me – bruges ved login. */
export async function loadSessionUser(userId: number) {
  return (await query(`${sessionUserSelect} FROM users u LEFT JOIN permission_profiles pp ON pp.id=u.profile_id WHERE u.id=$1`, [userId])).rows[0];
}
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.sp_session;
    if (!token) return res.status(401).json({ error: "Ikke logget ind" });
    const result = await query(`${sessionUserSelect} FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN permission_profiles pp ON pp.id=u.profile_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active`, [digest(token)]);
    if (!result.rowCount) return res.status(401).json({ error: "Sessionen er udløbet" });
    req.user = result.rows[0]; next();
  } catch (error) { next(error); }
}
export async function endSession(req: Request, res: Response) {
  if (req.cookies?.sp_session) await query("DELETE FROM sessions WHERE token_hash=$1", [digest(req.cookies.sp_session)]);
  res.clearCookie("sp_session");
}
export function requirePermission(permission: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: "Ikke logget ind" });
    if (req.user.role === "admin" || (req.user.permissions || []).includes(permission)) return next();
    return res.status(403).json({ error: `Du mangler rettigheden: ${permission}` });
  };
}
