// Drift og kundeservice (dec. 2026):
//  - offentlig sagsstatus for kunder (/status)
//  - advarsler om sager, der står stille (overblik + daglig mail)
//  - reklamationsvindue (samme serienr./IMEI inden for X måneder)
//  - status på automatisk backup
//  - SMS (forberedt, ikke slået til) og tofaktor-login (forberedt, se totp.ts)
import fs from "node:fs";
import path from "node:path";
import type { Express, RequestHandler } from "express";
import { query } from "./db.js";
import { requireAuth, requirePermission } from "./auth.js";
import { andStoreScope } from "./store-scope.js";

export type OperationsSettings = {
  public_status_enabled: boolean;
  warranty_months: number;
  stale_no_change_days: number;
  stale_waiting_customer_days: number;
  stale_ready_pickup_days: number;
  alert_emails: string;
  alert_hour: number;
  parts_reminder_enabled: boolean;
  parts_reminder_days: number;
  english_mails_enabled: boolean;
};
const defaults: OperationsSettings = {
  public_status_enabled: true,
  warranty_months: 6,
  stale_no_change_days: 5,
  stale_waiting_customer_days: 7,
  stale_ready_pickup_days: 30,
  alert_emails: "",
  alert_hour: 7,
  parts_reminder_enabled: false,
  parts_reminder_days: 3,
  english_mails_enabled: false,
};
let cached: OperationsSettings = { ...defaults };
export const operationsSettings = () => cached;

export async function initOperations() {
  await query(`CREATE TABLE IF NOT EXISTS operations_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1), settings JSONB NOT NULL DEFAULT '{}', last_alert_date DATE,
    updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await query("INSERT INTO operations_settings(id) VALUES(1) ON CONFLICT(id) DO NOTHING");
  // Reklamation: kobling til den tidligere sag
  await query("ALTER TABLE activities ADD COLUMN IF NOT EXISTS warranty_parent_activity_id INTEGER REFERENCES activities(id)");
  // Afsender pr. partner (mails om partnerens sager)
  await query("ALTER TABLE partner_accounts ADD COLUMN IF NOT EXISTS mail_from_name TEXT");
  await query("ALTER TABLE partner_accounts ADD COLUMN IF NOT EXISTS mail_reply_to TEXT");
  // Tofaktor (forberedt – kan ikke slås til fra brugerfladen endnu)
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret_encrypted TEXT");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_recovery_hashes TEXT[]");
  // SMS (forberedt – GatewayAPI)
  await query(`CREATE TABLE IF NOT EXISTS sms_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1), provider TEXT NOT NULL DEFAULT 'none', sender TEXT,
    token_encrypted TEXT, enabled BOOLEAN NOT NULL DEFAULT false, status TEXT NOT NULL DEFAULT 'Ikke konfigureret',
    updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await query("INSERT INTO sms_settings(id) VALUES(1) ON CONFLICT(id) DO NOTHING");
  await reloadSettings();
}
async function reloadSettings() {
  const r = await query("SELECT settings FROM operations_settings WHERE id=1");
  cached = normalize({ ...defaults, ...(r.rows[0]?.settings || {}) });
}
function normalize(s: any): OperationsSettings {
  const int = (v: any, min: number, max: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : d;
  };
  return {
    public_status_enabled: s.public_status_enabled !== false,
    warranty_months: int(s.warranty_months, 0, 60, defaults.warranty_months),
    stale_no_change_days: int(s.stale_no_change_days, 1, 365, defaults.stale_no_change_days),
    stale_waiting_customer_days: int(s.stale_waiting_customer_days, 1, 365, defaults.stale_waiting_customer_days),
    stale_ready_pickup_days: int(s.stale_ready_pickup_days, 1, 365, defaults.stale_ready_pickup_days),
    alert_emails: String(s.alert_emails || "").split(/[,;\s]+/).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)).slice(0, 10).join(", "),
    alert_hour: int(s.alert_hour, 0, 23, defaults.alert_hour),
    parts_reminder_enabled: !!s.parts_reminder_enabled,
    parts_reminder_days: int(s.parts_reminder_days, 1, 90, defaults.parts_reminder_days),
    english_mails_enabled: !!s.english_mails_enabled,
  };
}

// ---------------------------------------------------------------------------
// Sager der står stille
// ---------------------------------------------------------------------------
export async function staleCases(user?: Express.Request["user"]) {
  const s = cached;
  const scope = user ? andStoreScope(user) : "";
  const r = await query(
    `WITH last_status AS (SELECT activity_id,max(created_at) at FROM activity_events WHERE type='status' GROUP BY activity_id),
     c AS (
       SELECT a.id,a.status,a.vendor,a.product,a.created_at,a.updated_at,a.eta_at,u.name assigned_name,st.name store_name,
              COALESCE(NULLIF(a.customer_name_snapshot,''),cu.name,'Ukendt kunde') customer_name,
              COALESCE(ls.at,a.created_at) status_since
       FROM activities a LEFT JOIN last_status ls ON ls.activity_id=a.id LEFT JOIN users u ON u.id=a.assigned_to
       LEFT JOIN stores st ON st.id=COALESCE(a.store_id,a.intake_store_id) LEFT JOIN customers cu ON cu.id=a.customer_id
       WHERE NOT a.closed${scope})
     SELECT *,
       CASE WHEN status='Klar til afhentning' AND status_since < now()-make_interval(days=>$3) THEN 'ready'
            WHEN status='Afventer kunde' AND status_since < now()-make_interval(days=>$2) THEN 'customer'
            WHEN status NOT IN ('Klar til afhentning','Afventer kunde') AND updated_at < now()-make_interval(days=>$1) THEN 'idle' END kind,
       floor(extract(epoch FROM now()-CASE WHEN status IN ('Klar til afhentning','Afventer kunde') THEN status_since ELSE updated_at END)/86400)::int days
     FROM c ORDER BY days DESC LIMIT 1000`,
    [s.stale_no_change_days, s.stale_waiting_customer_days, s.stale_ready_pickup_days],
  );
  const rows = r.rows.filter((x: any) => x.kind);
  return {
    thresholds: { no_change_days: s.stale_no_change_days, waiting_customer_days: s.stale_waiting_customer_days, ready_pickup_days: s.stale_ready_pickup_days },
    idle: rows.filter((x: any) => x.kind === "idle"),
    customer: rows.filter((x: any) => x.kind === "customer"),
    ready: rows.filter((x: any) => x.kind === "ready"),
  };
}
function staleMailBody(data: Awaited<ReturnType<typeof staleCases>>, baseUrl: string) {
  const section = (title: string, rows: any[]) =>
    rows.length
      ? `${title} (${rows.length})\n` + rows.slice(0, 50).map((x) => `  #${x.id} · ${x.customer_name} · ${[x.vendor, x.product].filter(Boolean).join(" ") || "—"} · ${x.status} · ${x.days} dage${x.store_name ? ` · ${x.store_name}` : ""}\n  ${baseUrl}/sag/${x.id}`).join("\n") + (rows.length > 50 ? `\n  … og ${rows.length - 50} flere` : "")
      : "";
  const t = data.thresholds;
  return [
    "Sager der kræver opmærksomhed i CSM:",
    section(`Klar til afhentning i over ${t.ready_pickup_days} dage`, data.ready),
    section(`Afventer kunde i over ${t.waiting_customer_days} dage`, data.customer),
    section(`Ingen ændringer i over ${t.no_change_days} dage`, data.idle),
    `Se listen i CSM under Overblik: ${baseUrl}/`,
  ].filter(Boolean).join("\n\n");
}
type SendMail = (to: string, subject: string, body: string) => Promise<void>;
export async function sendStaleAlert(sendMail: SendMail, baseUrl: string, force = false) {
  const s = cached;
  if (!s.alert_emails) return { sent: false, reason: "Ingen modtagere er angivet" };
  const data = await staleCases();
  const count = data.idle.length + data.customer.length + data.ready.length;
  if (!count && !force) return { sent: false, reason: "Ingen sager står stille" };
  await sendMail(s.alert_emails, `CSM: ${count} sag${count === 1 ? "" : "er"} kræver opmærksomhed`, staleMailBody(data, baseUrl));
  return { sent: true, count };
}
export function startStaleAlertTimer(sendMail: SendMail, baseUrl: string) {
  const tick = async () => {
    try {
      const s = cached;
      if (!s.alert_emails) return;
      const now = new Date();
      const hour = Number(new Intl.DateTimeFormat("da-DK", { timeZone: "Europe/Copenhagen", hour: "2-digit", hourCycle: "h23" }).format(now));
      if (hour < s.alert_hour) return;
      // Kun én mail pr. dag, også hvis der kører flere servere
      const claimed = await query(
        "UPDATE operations_settings SET last_alert_date=(now() AT TIME ZONE 'Europe/Copenhagen')::date WHERE id=1 AND (last_alert_date IS NULL OR last_alert_date < (now() AT TIME ZONE 'Europe/Copenhagen')::date) RETURNING id",
      );
      if (!claimed.rowCount) return;
      await sendStaleAlert(sendMail, baseUrl);
    } catch (error) {
      console.error("Daglig advarselsmail fejlede", error);
    }
  };
  const timer = setInterval(() => void tick(), 10 * 60_000);
  timer.unref();
  void tick();
}

// ---------------------------------------------------------------------------
// SMS (forberedt – GatewayAPI, dansk udbyder). Sendes kun når enabled=true.
// ---------------------------------------------------------------------------
export async function smsStatus() {
  return (await query("SELECT provider,sender,enabled,status,(token_encrypted IS NOT NULL) has_token,updated_at FROM sms_settings WHERE id=1")).rows[0];
}
/** Danske numre normaliseres til 45xxxxxxxx. Returnerer null, hvis nummeret ikke kan bruges. */
export function normalizeMsisdn(phone: any) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("0045")) digits = digits.slice(2);
  if (digits.length === 8) digits = "45" + digits;
  return /^\d{10,15}$/.test(digits) ? digits : null;
}
export async function sendSms(to: string, text: string, decrypt: (v: string) => string) {
  const s = (await query("SELECT * FROM sms_settings WHERE id=1")).rows[0];
  if (!s?.enabled || s.provider === "none") throw new Error("SMS er ikke slået til");
  const msisdn = normalizeMsisdn(to);
  if (!msisdn) throw new Error("Ugyldigt mobilnummer");
  if (s.provider !== "gatewayapi") throw new Error("Ukendt SMS-udbyder");
  const response = await fetch("https://gatewayapi.com/rest/mtsms", {
    method: "POST",
    headers: { Authorization: `Token ${decrypt(s.token_encrypted)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sender: String(s.sender || "FixPhone").slice(0, 11), message: text.slice(0, 918), recipients: [{ msisdn: Number(msisdn) }] }),
  });
  if (!response.ok) throw new Error(`SMS-udbyderen svarede med HTTP ${response.status}`);
}

// ---------------------------------------------------------------------------
// Ruter
// ---------------------------------------------------------------------------
type Helpers = {
  rateLimit: (scope: string, limit: number, windowMs: number, message: string) => RequestHandler;
  validId: (v: any) => number | null;
  sendMail: SendMail;
  encrypt: (v: string) => string;
  publicBaseUrl: () => string;
  backupDir: string;
};
const statusTexts: Record<string, string> = {
  Ny: "Vi har registreret din sag",
  "Under diagnose": "Vi undersøger din enhed",
  "Afventer reservedel": "Vi venter på en reservedel",
  "Afventer kunde": "Vi venter på svar fra dig – kontakt os gerne",
  "Afventer betaling": "Vi venter på betaling",
  "Klar til afhentning": "Din enhed er klar til afhentning",
  Afsluttet: "Sagen er afsluttet",
};
export function registerOperationsRoutes(app: Express, h: Helpers) {
  // Offentlig sagsstatus: sagsnummer + telefonnummer (sidste 8 cifre) eller postnummer.
  const statusLimit = h.rateLimit("case-status", 30, 15 * 60_000, "For mange opslag. Prøv igen om lidt.");
  app.get("/api/public/case-status", statusLimit, async (req, res) => {
    if (!cached.public_status_enabled) return res.status(404).json({ error: "Statusopslag er ikke slået til" });
    const id = h.validId(String(req.query.case || "").replace(/\D/g, ""));
    const code = String(req.query.code || "").replace(/\D/g, "");
    const notFound = () => res.status(404).json({ error: "Vi kunne ikke finde en sag med det sagsnummer og telefon-/postnummer. Kontrollér oplysningerne på din kvittering." });
    if (!id || code.length < 4) return notFound();
    const a = (await query(
      `SELECT a.id,a.status,a.closed,a.closed_at,a.created_at,a.eta_at,a.vendor,a.product,a.carrier,a.carrier_reference,a.self_pickup,
              a.customer_phone,a.postal_code,c.phone master_phone,c.postal_code master_postal,
              st.name store_name,st.address store_address,st.postal_code store_postal,st.city store_city
       FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN stores st ON st.id=COALESCE(a.store_id,a.intake_store_id)
       WHERE a.id=$1`, [id])).rows[0];
    const last8 = (v: any) => String(v || "").replace(/\D/g, "").slice(-8);
    const matches = a && (
      (code.length >= 8 && [a.customer_phone, a.master_phone].some((p) => last8(p).length === 8 && last8(p) === code.slice(-8))) ||
      (code.length === 4 && [a.postal_code, a.master_postal].some((p) => String(p || "").replace(/\D/g, "") === code))
    );
    if (!matches) return notFound();
    const events = (await query(
      "SELECT title,created_at FROM activity_events WHERE activity_id=$1 AND type IN ('created','status','shipment') ORDER BY created_at DESC,id DESC LIMIT 20",
      [id],
    )).rows.map((e: any) => ({ title: String(e.title || "").slice(0, 120), created_at: e.created_at }));
    res.json({
      id: a.id,
      product: [a.vendor, a.product].filter(Boolean).join(" ") || null,
      status: a.closed ? "Afsluttet" : a.status,
      status_text: statusTexts[a.closed ? "Afsluttet" : a.status] || a.status,
      ready: !a.closed && a.status === "Klar til afhentning",
      closed: !!a.closed,
      created_at: a.created_at,
      closed_at: a.closed_at,
      eta_at: a.closed ? null : a.eta_at,
      carrier: a.carrier || null,
      tracking: a.carrier_reference || null,
      store: a.store_name ? { name: a.store_name, address: [a.store_address, [a.store_postal, a.store_city].filter(Boolean).join(" ")].filter(Boolean).join(", ") } : null,
      events,
    });
  });

  // Flag som alle medarbejdere må se (fx om engelske kundemails er slået til)
  app.get("/api/operations/flags", requireAuth, (_req, res) => res.json({ english_mails_enabled: cached.english_mails_enabled }));
  // Indstillinger
  app.get("/api/operations/settings", requireAuth, requirePermission("settings.manage"), async (_req, res) => {
    const last = (await query("SELECT last_alert_date FROM operations_settings WHERE id=1")).rows[0];
    res.json({ ...cached, last_alert_date: last?.last_alert_date || null, status_url: `${h.publicBaseUrl()}/status` });
  });
  app.put("/api/operations/settings", requireAuth, requirePermission("settings.manage"), async (req, res) => {
    const next = normalize({ ...cached, ...req.body });
    if (req.body.alert_emails && !next.alert_emails) return res.status(400).json({ error: "Angiv gyldige e-mailadresser til advarsler" });
    await query("UPDATE operations_settings SET settings=$1,updated_by=$2,updated_at=now() WHERE id=1", [JSON.stringify(next), req.user!.id]);
    await reloadSettings();
    res.json(cached);
  });

  // Sager der står stille
  app.get("/api/alerts/stale", requireAuth, async (req, res) => res.json(await staleCases(req.user)));
  app.post("/api/alerts/stale/send-now", requireAuth, requirePermission("settings.manage"), async (_req, res) => {
    try {
      res.json(await sendStaleAlert(h.sendMail, h.publicBaseUrl(), true));
    } catch (e: any) {
      res.status(400).json({ error: `Mailen kunne ikke sendes: ${e.message}` });
    }
  });

  // Reklamationsvindue: tidligere afsluttede sager på samme serienr./IMEI
  app.get("/api/activities/:id/warranty-history", requireAuth, async (req, res) => {
    const id = h.validId(req.params.id);
    const a = id ? (await query("SELECT id,serial_number,warranty_parent_activity_id FROM activities WHERE id=$1", [id])).rows[0] : null;
    if (!a) return res.status(404).json({ error: "Sagen findes ikke" });
    const serial = String(a.serial_number || "").replace(/[\s-]/g, "").toUpperCase();
    const previous = serial.length >= 5 ? (await query(
      `SELECT a.id,a.closed_at,a.close_code,a.repair_description,a.vendor,a.product FROM activities a
       WHERE a.id<>$1 AND a.closed AND upper(regexp_replace(COALESCE(a.serial_number,''),'[\\s-]','','g'))=$2
         AND a.closed_at > now() - make_interval(months=>$3)${andStoreScope(req.user)} ORDER BY a.closed_at DESC LIMIT 5`,
      [id, serial, cached.warranty_months])).rows : [];
    const parent = a.warranty_parent_activity_id
      ? (await query("SELECT id,closed_at,close_code,repair_description FROM activities WHERE id=$1", [a.warranty_parent_activity_id])).rows[0] || null
      : null;
    res.json({ warranty_months: cached.warranty_months, parent, previous });
  });

  // Backupstatus (læses fra den delte backupmappe, som backup-tjenesten i Docker Compose skriver til)
  app.get("/api/system/backup-status", requireAuth, requirePermission("settings.manage"), async (_req, res) => {
    try {
      const file = path.join(h.backupDir, "last-status.json");
      if (!fs.existsSync(file)) return res.json({ configured: false });
      const status = JSON.parse(await fs.promises.readFile(file, "utf8"));
      const ageHours = status.finished_at ? (Date.now() - new Date(status.finished_at).getTime()) / 3_600_000 : null;
      res.json({ configured: true, ...status, age_hours: ageHours == null ? null : Math.round(ageHours * 10) / 10, stale: ageHours == null || ageHours > 30 });
    } catch (e: any) {
      res.json({ configured: true, ok: false, error: `Kunne ikke læse backupstatus: ${e.message}` });
    }
  });

  // SMS – forberedt
  app.get("/api/sms-settings", requireAuth, requirePermission("settings.manage"), async (_req, res) => res.json(await smsStatus()));
  app.put("/api/sms-settings", requireAuth, requirePermission("settings.manage"), async (req, res) => {
    const b = req.body, provider = ["none", "gatewayapi"].includes(b.provider) ? b.provider : "none";
    const sender = String(b.sender || "").trim().slice(0, 11) || null;
    if (sender && !/^[A-Za-z0-9 ]{1,11}$|^\d{1,15}$/.test(sender)) return res.status(400).json({ error: "Afsendernavn: højst 11 bogstaver/tal" });
    const token = String(b.token || "").trim();
    const current = (await query("SELECT token_encrypted FROM sms_settings WHERE id=1")).rows[0];
    const enabled = !!b.enabled && provider !== "none";
    if (enabled && !token && !current?.token_encrypted) return res.status(400).json({ error: "Angiv API-token før SMS slås til" });
    await query(
      "UPDATE sms_settings SET provider=$1,sender=$2,token_encrypted=COALESCE($3,token_encrypted),enabled=$4,status=$5,updated_by=$6,updated_at=now() WHERE id=1",
      [provider, sender, token ? h.encrypt(token) : null, enabled, provider === "none" ? "Ikke konfigureret" : enabled ? "Aktiv" : "Konfigureret – ikke slået til", req.user!.id],
    );
    res.json(await smsStatus());
  });
}
