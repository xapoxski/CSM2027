// Rettighedsprofiler (svarer til det gamle CSM's *ProfileAccess): en navngiven samling rettigheder
// og synlige menupunkter, som tildeles medarbejdere. Medarbejderens rettigheder = profil + egne tilføjelser.
import type { Express } from "express";
import { pool, query } from "./db.js";
import { requireAuth, requirePermission } from "./auth.js";

export const PERMISSIONS: { key: string; label: string; description: string; group: string }[] = [
  { key: "activities.edit", group: "Sager", label: "Redigere sager", description: "Rette sagsfelter, workflow og afslutte sager" },
  { key: "reports.view", group: "Sager", label: "Se rapporter", description: "Driftsrapporter og arbejdsudskrifter" },
  { key: "inventory.adjust", group: "Lager", label: "Lagerbevægelser", description: "Regulere lager, modtage varer, optælling og leverandørretur" },
  { key: "inventory.manage", group: "Lager", label: "Administrere lager", description: "Oprette lagre, leverandører, varer og servicebiler" },
  { key: "pos.sell", group: "Kasse", label: "Sælge i kassen", description: "Gennemføre salg" },
  { key: "pos.refund", group: "Kasse", label: "Retur i kassen", description: "Tilbageføre salg" },
  { key: "pos.close", group: "Kasse", label: "Dagsafslutning", description: "Afslutte kassen for dagen" },
  { key: "pos.settings", group: "Kasse", label: "Kasseindstillinger", description: "Kasser, betalingsmidler og bon" },
  { key: "finance.view", group: "Økonomi", label: "Se priser og økonomi", description: "Kostpriser, beløb, prisoverslag og fakturaer" },
  { key: "finance.manage", group: "Økonomi", label: "Fakturere", description: "Oprette, kontrollere og kreditere fakturaer" },
  { key: "finance.reports", group: "Økonomi", label: "Økonomirapporter", description: "Faktureringsgrundlag og økonomiudtræk" },
  { key: "finance.settings", group: "Økonomi", label: "Økonomiindstillinger", description: "Økonomisystem, betaling og fragtintegration" },
  { key: "templates.manage", group: "System", label: "Skabeloner", description: "Reparations- og tilbudsskabeloner" },
  { key: "settings.manage", group: "System", label: "Systemindstillinger", description: "Firmaoplysninger, stamdata, flows og nyheder" },
  { key: "users.manage", group: "System", label: "Brugere og rettigheder", description: "Rettigheder og rettighedsprofiler" },
  { key: "migration.manage", group: "System", label: "Datamigrering", description: "Import fra det gamle system" },
  { key: "backup.manage", group: "System", label: "Backup", description: "Sikkerhedskopi og gendannelse" },
];
export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

export const MENUS: { key: string; label: string }[] = [
  { key: "dashboard", label: "Overblik" },
  { key: "overview", label: "Sagsoversigt" },
  { key: "activities", label: "Aktiviteter" },
  { key: "new", label: "Ny aktivitet" },
  { key: "history", label: "Historik" },
  { key: "parts", label: "Reservedele" },
  { key: "warehouses", label: "Lagre" },
  { key: "pos", label: "Kasse" },
  { key: "logistics", label: "Logistik" },
  { key: "part-history", label: "Reservedelshistorik" },
  { key: "invoices", label: "Fakturering" },
  { key: "ai-control", label: "Kontrolagent" },
  { key: "reports", label: "Rapporter" },
  { key: "customers", label: "Kunder" },
];
const MENU_KEYS = MENUS.map((m) => m.key);

const DEFAULT_PROFILES = [
  {
    name: "Butiksmedarbejder",
    description: "Indskrivning, kasse og udlevering i butikken",
    permissions: ["activities.edit", "pos.sell", "pos.refund", "pos.close", "reports.view"],
    hidden: ["invoices", "ai-control", "part-history"],
  },
  {
    name: "Tekniker",
    description: "Reparation, reservedele og servicebil",
    permissions: ["activities.edit", "inventory.adjust"],
    hidden: ["pos", "invoices", "ai-control"],
  },
  {
    name: "Lager og logistik",
    description: "Varemodtagelse, overførsler, forsendelser og leverandørretur",
    permissions: ["inventory.adjust", "inventory.manage", "reports.view"],
    hidden: ["new", "pos", "invoices", "ai-control"],
  },
  {
    name: "Økonomi",
    description: "Fakturering, kontrol og økonomirapporter",
    permissions: ["finance.view", "finance.manage", "finance.reports", "reports.view"],
    hidden: ["new", "pos"],
  },
];

export async function initProfiles() {
  await query(`
    CREATE TABLE IF NOT EXISTS permission_profiles (
      id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, description TEXT,
      permissions TEXT[] NOT NULL DEFAULT '{}', hidden_menus TEXT[] NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_id INTEGER REFERENCES permission_profiles(id) ON DELETE SET NULL;
  `);
  if (!(await query("SELECT 1 FROM permission_profiles LIMIT 1")).rowCount)
    for (const p of DEFAULT_PROFILES)
      await query("INSERT INTO permission_profiles(name,description,permissions,hidden_menus) VALUES($1,$2,$3,$4) ON CONFLICT(name) DO NOTHING", [p.name, p.description, p.permissions, p.hidden]);
}

function cleanProfile(b: any) {
  const name = String(b?.name || "").trim().slice(0, 80);
  if (!name) throw new Error("Profilen skal have et navn");
  const permissions = [...new Set((Array.isArray(b.permissions) ? b.permissions : []).map(String))];
  const unknown = permissions.filter((p) => !PERMISSION_KEYS.includes(p as string));
  if (unknown.length) throw new Error(`Ukendt rettighed: ${unknown.join(", ")}`);
  const hidden = [...new Set((Array.isArray(b.hidden_menus) ? b.hidden_menus : []).map(String))];
  const badMenu = hidden.filter((m) => !MENU_KEYS.includes(m as string));
  if (badMenu.length) throw new Error(`Ukendt menupunkt: ${badMenu.join(", ")}`);
  if (hidden.length === MENU_KEYS.length) throw new Error("Mindst ét menupunkt skal være synligt");
  // Tilladte statusser og køer (tom = alle). Gælder ikke administratorer.
  const clean = (v: any) => [...new Set((Array.isArray(v) ? v : []).map((x: any) => String(x).trim()).filter(Boolean))].slice(0, 100) as string[];
  return { name, description: String(b.description || "").trim().slice(0, 300) || null, permissions, hidden, statuses: clean(b.allowed_statuses), queues: clean(b.allowed_queues) };
}

export function registerProfileRoutes(app: Express) {
  app.get("/api/permission-catalog", requireAuth, (_req, res) => res.json({ permissions: PERMISSIONS, menus: MENUS }));

  app.get("/api/permission-profiles", requireAuth, requirePermission("users.manage"), async (_req, res) => {
    const r = await query(
      "SELECT p.*,(SELECT count(*)::int FROM users u WHERE u.profile_id=p.id AND u.active) user_count FROM permission_profiles p ORDER BY p.name",
    );
    res.json(r.rows);
  });
  app.post("/api/permission-profiles", requireAuth, requirePermission("users.manage"), async (req, res) => {
    try {
      const p = cleanProfile(req.body);
      const r = await query("INSERT INTO permission_profiles(name,description,permissions,hidden_menus,allowed_statuses,allowed_queues) VALUES($1,$2,$3,$4,$5,$6) RETURNING *", [p.name, p.description, p.permissions, p.hidden, p.statuses, p.queues]);
      res.status(201).json(r.rows[0]);
    } catch (e: any) {
      res.status(400).json({ error: e.code === "23505" ? "Der findes allerede en profil med det navn" : e.message });
    }
  });
  app.put("/api/permission-profiles/:id", requireAuth, requirePermission("users.manage"), async (req, res) => {
    try {
      const p = cleanProfile(req.body);
      const r = await query(
        "UPDATE permission_profiles SET name=$1,description=$2,permissions=$3,hidden_menus=$4,allowed_statuses=$5,allowed_queues=$6,updated_at=now() WHERE id=$7 RETURNING *",
        [p.name, p.description, p.permissions, p.hidden, p.statuses, p.queues, Number(req.params.id)],
      );
      if (!r.rowCount) return res.status(404).json({ error: "Profilen findes ikke" });
      res.json(r.rows[0]);
    } catch (e: any) {
      res.status(400).json({ error: e.code === "23505" ? "Der findes allerede en profil med det navn" : e.message });
    }
  });
  app.delete("/api/permission-profiles/:id", requireAuth, requirePermission("users.manage"), async (req, res) => {
    const users = (await query("SELECT count(*)::int n FROM users WHERE profile_id=$1 AND active", [Number(req.params.id)])).rows[0].n;
    if (users) return res.status(409).json({ error: `Profilen bruges af ${users} aktiv(e) medarbejder(e) – flyt dem til en anden profil først` });
    await query("DELETE FROM permission_profiles WHERE id=$1", [Number(req.params.id)]);
    res.status(204).end();
  });

  // Rettigheder for én medarbejder: profil + egne tilføjelser
  app.get("/api/users/:id/permissions", requireAuth, requirePermission("users.manage"), async (req, res) => {
    const u = (await query("SELECT u.id,u.role,u.profile_id,p.permissions profile_permissions FROM users u LEFT JOIN permission_profiles p ON p.id=u.profile_id WHERE u.id=$1", [Number(req.params.id)])).rows[0];
    if (!u) return res.status(404).json({ error: "Brugeren findes ikke" });
    const own = new Set((await query("SELECT permission FROM user_permissions WHERE user_id=$1 AND allowed", [u.id])).rows.map((x: any) => x.permission));
    const fromProfile = new Set<string>(u.profile_permissions || []);
    res.json(
      PERMISSIONS.map((p) => ({
        permission: p.key, label: p.label, description: p.description, group: p.group,
        allowed: own.has(p.key), from_profile: fromProfile.has(p.key),
      })),
    );
  });
  app.put("/api/users/:id/permissions", requireAuth, requirePermission("users.manage"), async (req, res) => {
    const userId = Number(req.params.id);
    if (!(await query("SELECT 1 FROM users WHERE id=$1", [userId])).rowCount) return res.status(404).json({ error: "Brugeren findes ikke" });
    const perms = [...new Set((Array.isArray(req.body.permissions) ? req.body.permissions : []).map(String))] as string[];
    const unknown = perms.filter((p) => !PERMISSION_KEYS.includes(p));
    if (unknown.length) return res.status(400).json({ error: `Ukendt rettighed: ${unknown.join(", ")}` });
    let profileId: number | null | undefined = undefined;
    if (Object.hasOwn(req.body, "profile_id")) {
      profileId = req.body.profile_id ? Number(req.body.profile_id) : null;
      if (profileId && !(await query("SELECT 1 FROM permission_profiles WHERE id=$1", [profileId])).rowCount)
        return res.status(400).json({ error: "Ukendt rettighedsprofil" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM user_permissions WHERE user_id=$1", [userId]);
      for (const p of perms) await client.query("INSERT INTO user_permissions(user_id,permission,allowed) VALUES($1,$2,true)", [userId, p]);
      if (profileId !== undefined) await client.query("UPDATE users SET profile_id=$1 WHERE id=$2", [profileId, userId]);
      await client.query("COMMIT");
      res.status(204).end();
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  });
}
