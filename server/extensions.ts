// Udvidelser til csm2026: firmaoplysninger, logistik (luk sager, dagens forsendelser),
// overførsler med "undervejs", fejlsøgningsflows, servicebulletiner m.m.
import type { Express } from "express";
import { pool, query, passwordHash, passwordValid } from "./db.js";
import { requireAuth, requirePermission, sessionDigest } from "./auth.js";
import { andStoreScope, storeScopeSql } from "./store-scope.js";
import { operationsSettings } from "./operations.js";

// ---------------------------------------------------------------------------
// Firmaoplysninger
// ---------------------------------------------------------------------------
export type Company = {
  company_name: string;
  slogan: string | null;
  vat_number: string | null;
  street: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  bank_name: string | null;
  bank_reg: string | null;
  bank_account: string | null;
  iban: string | null;
  swift: string | null;
  payment_terms_days: number;
  invoice_footer: string | null;
  logo_data: string | null;
  updated_at?: string;
};
const companyDefaults: Company = {
  company_name: "FixPhone",
  slogan: "Service & reparation",
  vat_number: null,
  street: null,
  postal_code: null,
  city: null,
  country: "Danmark",
  phone: null,
  email: null,
  website: null,
  bank_name: null,
  bank_reg: null,
  bank_account: null,
  iban: null,
  swift: null,
  payment_terms_days: 14,
  invoice_footer: null,
  logo_data: null,
};
let companyCache: Company = { ...companyDefaults };
/** Synkron adgang til firmaoplysninger (bruges i PDF-generering). */
export const company = () => companyCache;
export async function refreshCompany() {
  const r = await query("SELECT * FROM company_settings WHERE id=1");
  if (r.rowCount) companyCache = { ...companyDefaults, ...r.rows[0] };
  return companyCache;
}
/** Logo som Buffer til PDFKit (kun PNG/JPEG understøttes af PDFKit). */
export function companyLogoBuffer(): Buffer | null {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/.exec(companyCache.logo_data || "");
  return m ? Buffer.from(m[2], "base64") : null;
}
/** Adresselinjer til brevhoveder og fakturaer. */
export function companyAddressLines(): string[] {
  const c = companyCache;
  return [
    c.street,
    [c.postal_code, c.city].filter(Boolean).join(" "),
    c.phone ? `Tlf. ${c.phone}` : null,
    c.email,
    c.website,
    c.vat_number ? `CVR ${c.vat_number}` : null,
  ].filter((x): x is string => !!x && !!x.trim());
}
export function companyBankLine(): string | null {
  const c = companyCache;
  const parts = [
    c.bank_name,
    c.bank_reg || c.bank_account ? `Reg. ${c.bank_reg || "—"} konto ${c.bank_account || "—"}` : null,
    c.iban ? `IBAN ${c.iban}` : null,
    c.swift ? `SWIFT ${c.swift}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

const str = (v: any, max = 300) => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

export async function initExtensions() {
  await query(`
    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      company_name TEXT NOT NULL DEFAULT 'FixPhone',
      slogan TEXT DEFAULT 'Service & reparation',
      vat_number TEXT, street TEXT, postal_code TEXT, city TEXT, country TEXT DEFAULT 'Danmark',
      phone TEXT, email TEXT, website TEXT,
      bank_name TEXT, bank_reg TEXT, bank_account TEXT, iban TEXT, swift TEXT,
      payment_terms_days INTEGER NOT NULL DEFAULT 14,
      invoice_footer TEXT, logo_data TEXT,
      updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    INSERT INTO company_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
  `);
  // Overtag CVR fra kasseindstillinger, hvis det allerede er udfyldt dér
  await query(`
    UPDATE company_settings c SET vat_number = p.vat_number
    FROM pos_settings p WHERE c.id = 1 AND c.vat_number IS NULL AND p.vat_number IS NOT NULL
  `).catch(() => {});
  await refreshCompany();
  await initTroubleshooting();
  await query(`
    CREATE TABLE IF NOT EXISTS bulletins (
      id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Nyhed' CHECK (category IN ('Nyhed','Servicebulletin','Procedure')),
      severity TEXT NOT NULL DEFAULT 'Info' CHECK (severity IN ('Info','Vigtig','Kritisk')),
      vendor TEXT, product TEXT, pinned BOOLEAN NOT NULL DEFAULT false, active BOOLEAN NOT NULL DEFAULT true,
      valid_from DATE NOT NULL DEFAULT CURRENT_DATE, valid_to DATE,
      created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS saved_searches (
      id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, payload JSONB NOT NULL DEFAULT '{}', shared BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS bulletin_reads (
      bulletin_id INTEGER NOT NULL REFERENCES bulletins(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (bulletin_id, user_id)
    );
  `);
}

// ---------------------------------------------------------------------------
// Fejlsøgningsflows ("Spørge Jørgen")
// ---------------------------------------------------------------------------
async function initTroubleshooting() {
  await query(`
    CREATE TABLE IF NOT EXISTS troubleshooting_flows (
      id SERIAL PRIMARY KEY, name TEXT NOT NULL, description TEXT, vendor TEXT,
      start_step_id INTEGER, active BOOLEAN NOT NULL DEFAULT true,
      created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS troubleshooting_steps (
      id SERIAL PRIMARY KEY, flow_id INTEGER NOT NULL REFERENCES troubleshooting_flows(id) ON DELETE CASCADE,
      title TEXT NOT NULL, text TEXT, yes_step_id INTEGER, no_step_id INTEGER, next_step_id INTEGER,
      is_result BOOLEAN NOT NULL DEFAULT false, sort INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS troubleshooting_runs (
      id SERIAL PRIMARY KEY, flow_id INTEGER NOT NULL REFERENCES troubleshooting_flows(id),
      activity_id INTEGER REFERENCES activities(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id),
      path JSONB NOT NULL DEFAULT '[]', result_title TEXT, result_text TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_troubleshooting_runs_activity ON troubleshooting_runs(activity_id);
  `);
  const has = await query("SELECT 1 FROM troubleshooting_flows LIMIT 1");
  if (!has.rowCount) await saveFlow(null, { name: "Telefonen tænder ikke", description: "Grundlæggende fejlsøgning af enhed uden strøm", vendor: null, active: true, start_key: "a", steps: exampleSteps }, null);
}
const exampleSteps = [
  { key: "a", title: "Reagerer enheden på opladning?", text: "Tilslut en kendt god oplader og et originalt kabel i 15 minutter. Vises ladeindikator eller logo?", yes: "b", no: "c" },
  { key: "b", title: "Starter enheden efter tvunget genstart?", text: "Udfør tvunget genstart efter producentens anvisning (fx iPhone: lydstyrke op, ned, hold sideknap).", yes: "r1", no: "d" },
  { key: "c", title: "Er ladestikket rent og ubeskadiget?", text: "Undersøg ladestikket med lup. Fjern snavs/fnug forsigtigt med antistatisk værktøj.", yes: "e", no: "r2" },
  { key: "d", title: "Har enheden været udsat for væske eller fald?", text: "Tjek væskeindikatorer og spørg kunden. Se efter tegn på korrosion eller buler i rammen.", yes: "r3", no: "r4" },
  { key: "e", title: "Måler opladestrømmen normalt med USB-tester?", text: "Forventet 0,5–2 A under opladning. Under 0,1 A tyder på batteri- eller bundkortfejl.", yes: "r4", no: "r5" },
  { key: "r1", title: "Resultat: Softwarefejl løst ved genstart", text: "Opdater software, test funktioner, og luk sagen som 'Ingen fejl fundet' eller 'Repareret'.", result: true },
  { key: "r2", title: "Resultat: Ladestik defekt", text: "Udskift ladestik/flexkabel. Opret prisoverslag.", result: true },
  { key: "r3", title: "Resultat: Væske-/faldskade – diagnose på bundkort", text: "Opret prisoverslag til undersøgelse. Garanti bortfalder typisk ved væskeskade.", result: true },
  { key: "r4", title: "Resultat: Batteri mistænkt", text: "Mål batteriets spænding. Udskift batteri ved under 3,0 V eller høj slitage.", result: true },
  { key: "r5", title: "Resultat: Bundkort/strømstyring", text: "Send til mikrolodning eller ombyt enheden. Opret prisoverslag.", result: true },
];
type StepIn = { key: string; title: string; text?: string; yes?: string; no?: string; next?: string; result?: boolean };
/** Gemmer et flow med trin; referencer mellem trin angives med klientens nøgler. */
async function saveFlow(id: number | null, f: { name: string; description?: string | null; vendor?: string | null; active?: boolean; start_key?: string; steps: StepIn[] }, userId: number | null) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const flowId = id
      ? (await client.query("UPDATE troubleshooting_flows SET name=$1,description=$2,vendor=$3,active=$4,updated_at=now() WHERE id=$5 RETURNING id", [f.name, f.description || null, f.vendor || null, f.active !== false, id])).rows[0]?.id
      : (await client.query("INSERT INTO troubleshooting_flows(name,description,vendor,active,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id", [f.name, f.description || null, f.vendor || null, f.active !== false, userId])).rows[0].id;
    if (!flowId) throw new Error("Flowet findes ikke");
    await client.query("DELETE FROM troubleshooting_steps WHERE flow_id=$1", [flowId]);
    const ids = new Map<string, number>();
    for (const [n, st] of f.steps.entries()) {
      const r = await client.query("INSERT INTO troubleshooting_steps(flow_id,title,text,is_result,sort) VALUES($1,$2,$3,$4,$5) RETURNING id", [flowId, st.title, st.text || null, !!st.result, n]);
      ids.set(st.key, r.rows[0].id);
    }
    for (const st of f.steps) {
      const ref = (k?: string) => (k && ids.has(k) ? ids.get(k)! : null);
      await client.query("UPDATE troubleshooting_steps SET yes_step_id=$1,no_step_id=$2,next_step_id=$3 WHERE id=$4", [
        st.result ? null : ref(st.yes), st.result ? null : ref(st.no), st.result ? null : ref(st.next), ids.get(st.key),
      ]);
    }
    await client.query("UPDATE troubleshooting_flows SET start_step_id=$1 WHERE id=$2", [ids.get(f.start_key || f.steps[0]?.key) || null, flowId]);
    await client.query("COMMIT");
    return flowId as number;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
function validateFlow(b: any): string | null {
  if (!String(b.name || "").trim()) return "Flowet skal have et navn";
  if (!Array.isArray(b.steps) || !b.steps.length) return "Flowet skal have mindst ét trin";
  if (b.steps.length > 200) return "Højst 200 trin pr. flow";
  const keys = new Set<string>();
  for (const st of b.steps) {
    if (!st.key || keys.has(String(st.key))) return "Hvert trin skal have en unik nøgle";
    keys.add(String(st.key));
    if (!String(st.title || "").trim()) return "Alle trin skal have en titel";
  }
  for (const st of b.steps) {
    for (const k of ["yes", "no", "next"]) if (st[k] && !keys.has(String(st[k]))) return `Trinnet "${st.title}" henviser til et trin, der ikke findes`;
    if (!st.result && !st.yes && !st.no && !st.next) return `Trinnet "${st.title}" fører ingen steder hen – angiv Ja/Nej/Næste eller markér det som resultat`;
  }
  if (!b.steps.some((st: any) => st.result)) return "Flowet skal have mindst ét resultat";
  return null;
}

type PdfHelpers = {
  pdfBuffer: (build: (doc: PDFKit.PDFDocument) => void) => Promise<Buffer>;
  pdfTitle: (doc: PDFKit.PDFDocument, title: string, subtitle: string) => void;
  canOperateWarehouse: (user: Express.Request["user"], warehouseId: number) => boolean;
};
const validId = (v: any) => {
  const n = Number(String(v ?? "").replace(/^#|^S-?/i, "").trim());
  return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
};
const isoDate = (v: any) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" }));

export function registerExtensionRoutes(app: Express, helpers: PdfHelpers) {
  // Offentlige oplysninger (navn, slogan, logo) til login-side og portaler
  app.get("/api/public/company", async (_req, res) => {
    const c = company();
    res.json({ company_name: c.company_name, slogan: c.slogan, logo_data: c.logo_data, phone: c.phone, email: c.email, website: c.website });
  });
  app.get("/api/company", requireAuth, async (_req, res) => res.json(await refreshCompany()));
  app.put("/api/company", requireAuth, requirePermission("settings.manage"), async (req, res) => {
    const b = req.body || {};
    const name = str(b.company_name, 120);
    if (!name) return res.status(400).json({ error: "Firmanavn skal udfyldes" });
    const vat = str(b.vat_number)?.replace(/\s/g, "") || null;
    if (vat && !/^(DK)?\d{8}$/i.test(vat)) return res.status(400).json({ error: "CVR-nummer skal være 8 cifre" });
    const email = str(b.email, 200);
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Ugyldig e-mailadresse" });
    let logo: string | null = b.logo_data === undefined ? company().logo_data : b.logo_data || null;
    if (logo) {
      if (!/^data:image\/(png|jpe?g);base64,[A-Za-z0-9+/=]+$/.test(logo))
        return res.status(400).json({ error: "Logoet skal være en PNG- eller JPG-fil" });
      if (logo.length > 1_400_000) return res.status(400).json({ error: "Logoet er for stort (maks. 1 MB)" });
    }
    const days = Number(b.payment_terms_days);
    await query(
      `UPDATE company_settings SET company_name=$1, slogan=$2, vat_number=$3, street=$4, postal_code=$5, city=$6, country=$7,
        phone=$8, email=$9, website=$10, bank_name=$11, bank_reg=$12, bank_account=$13, iban=$14, swift=$15,
        payment_terms_days=$16, invoice_footer=$17, logo_data=$18, updated_by=$19, updated_at=now() WHERE id=1`,
      [
        name, str(b.slogan, 120), vat, str(b.street), str(b.postal_code, 12), str(b.city, 80), str(b.country, 80),
        str(b.phone, 40), email, str(b.website, 200), str(b.bank_name, 80), str(b.bank_reg, 10), str(b.bank_account, 20),
        str(b.iban, 40)?.replace(/\s/g, "") || null, str(b.swift, 15), Number.isInteger(days) && days >= 0 && days <= 120 ? days : 14,
        str(b.invoice_footer, 1000), logo, req.user!.id,
      ],
    );
    // Hold kassens firmanavn/CVR i sync, så bonner matcher
    await query("UPDATE pos_settings SET company_name=$1, vat_number=$2, updated_at=now() WHERE id=1", [name, vat]).catch(() => {});
    res.json(await refreshCompany());
  });
  registerLogisticsRoutes(app, helpers);
  registerTroubleshootingRoutes(app);
  registerBulletinRoutes(app);
  registerVanKitRoutes(app, helpers);
  // Omdøb dokument på sag (filendelsen bevares)
  app.patch("/api/documents/:id", requireAuth, async (req, res) => {
    const id = validId(req.params.id);
    const doc = id ? (await query("SELECT * FROM documents WHERE id=$1", [id])).rows[0] : null;
    if (!doc) return res.status(404).json({ error: "Dokumentet findes ikke" });
    let name = String(req.body.original_name || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim().slice(0, 200);
    if (!name) return res.status(400).json({ error: "Filnavnet må ikke være tomt" });
    const ext = (doc.original_name.match(/\.[A-Za-z0-9]{1,8}$/) || [""])[0];
    if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
    await query("UPDATE documents SET original_name=$1 WHERE id=$2", [name, id]);
    await query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'document',$2,$3,$4,$5)",
      [doc.activity_id, `Dokument omdøbt · ${name}`, `Tidligere navn: ${doc.original_name}`, JSON.stringify({ document_id: id }), req.user!.id],
    );
    res.json({ ...doc, original_name: name });
  });
  // Skift egen adgangskode (kræver nuværende)
  app.post("/api/me/password", requireAuth, async (req, res) => {
    const current = String(req.body.current || ""), next = String(req.body.next || "");
    const u = (await query("SELECT password_hash FROM users WHERE id=$1", [req.user!.id])).rows[0];
    if (!u || !passwordValid(current, u.password_hash)) return res.status(400).json({ error: "Den nuværende adgangskode er forkert" });
    if (next.length < 10) return res.status(400).json({ error: "Den nye adgangskode skal være mindst 10 tegn" });
    if (next === current) return res.status(400).json({ error: "Den nye adgangskode skal være forskellig fra den nuværende" });
    await query("UPDATE users SET password_hash=$1 WHERE id=$2", [passwordHash(next), req.user!.id]);
    // Log øvrige sessioner ud (behold den aktuelle)
    await query("DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2", [req.user!.id, sessionDigest(String(req.cookies?.sp_session || ""))]);
    res.json({ ok: true });
  });
  // Gemte søgninger i aktivitetslisten (egne + delte)
  app.get("/api/saved-searches", requireAuth, async (req, res) => {
    res.json((await query(
      "SELECT s.id,s.name,s.payload,s.shared,s.user_id,u.name owner_name,(s.user_id=$1) mine FROM saved_searches s JOIN users u ON u.id=s.user_id WHERE s.user_id=$1 OR s.shared ORDER BY (s.user_id=$1) DESC,s.name",
      [req.user!.id])).rows);
  });
  app.post("/api/saved-searches", requireAuth, async (req, res) => {
    const name = str(req.body.name, 80);
    if (!name) return res.status(400).json({ error: "Giv søgningen et navn" });
    const payload = req.body.payload && typeof req.body.payload === "object" ? req.body.payload : {};
    if (JSON.stringify(payload).length > 5000) return res.status(400).json({ error: "Søgningen er for stor" });
    if ((await query("SELECT count(*)::int n FROM saved_searches WHERE user_id=$1", [req.user!.id])).rows[0].n >= 50)
      return res.status(400).json({ error: "Du kan højst gemme 50 søgninger" });
    const r = await query("INSERT INTO saved_searches(user_id,name,payload,shared) VALUES($1,$2,$3,$4) RETURNING *", [req.user!.id, name, JSON.stringify(payload), !!req.body.shared]);
    res.status(201).json(r.rows[0]);
  });
  app.delete("/api/saved-searches/:id", requireAuth, async (req, res) => {
    const r = await query("DELETE FROM saved_searches WHERE id=$1 AND (user_id=$2 OR $3) RETURNING id", [validId(req.params.id), req.user!.id, req.user!.role === "admin"]);
    if (!r.rowCount) return res.status(404).json({ error: "Søgningen findes ikke eller tilhører en anden" });
    res.status(204).end();
  });

  // Dubletadvarsel ved oprettelse: åbne sager og sager lukket inden for reklamationsperioden (mindst 90 dage) med samme serienr./IMEI.
  // within_warranty = lukket inden for reklamationsperioden (Indstillinger › Drift) → foreslå Garanti/Reklamation.
  app.get("/api/activities-serial-check", requireAuth, async (req, res) => {
    const serial = String(req.query.serial || "").replace(/[\s-]/g, "").toUpperCase();
    if (serial.length < 5) return res.json({ open: [], recent: [] });
    // Sager i andre butikker (for butiksbegrænsede medarbejdere) vises kun som "anden butik" uden kundedata
    const r = await query(
      `SELECT a.id,a.status,a.closed,a.closed_at,a.created_at,a.vendor,a.product,a.close_code,
              COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ukendt kunde') customer_name,
              st.name store_name, (${storeScopeSql(req.user) || "true"}) visible,
              (a.closed AND a.closed_at > now() - make_interval(months=>$2)) within_warranty
       FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN stores st ON st.id=COALESCE(a.store_id,a.intake_store_id)
       WHERE upper(regexp_replace(COALESCE(a.serial_number,''),'[\\s-]','','g'))=$1
         AND (NOT a.closed OR a.closed_at > now() - GREATEST(interval '90 days', make_interval(months=>$2)))
       ORDER BY a.closed, a.created_at DESC LIMIT 20`,
      [serial, operationsSettings().warranty_months],
    );
    const rows = r.rows.map((x: any) =>
      x.visible ? x : { id: null, other_store: true, store_name: x.store_name || "anden butik", status: x.status, closed: x.closed, closed_at: x.closed_at, vendor: x.vendor, product: x.product, within_warranty: x.within_warranty },
    );
    res.json({ open: rows.filter((x: any) => !x.closed), recent: rows.filter((x: any) => x.closed), warranty_months: operationsSettings().warranty_months });
  });
}


// ---------------------------------------------------------------------------
// Logistik
// ---------------------------------------------------------------------------
const CLOSE_FROM = ["Ny", "Under diagnose", "Afventer reservedel", "Klar til afhentning", "Afventer kunde", "Afventer betaling"];
function registerLogisticsRoutes(app: Express, helpers: PdfHelpers) {
  /**
   * Luk sager via scanning – trin 1: kontrollér sag og serienr./IMEI.
   * Selve lukningen sker bagefter via det almindelige statusendepunkt,
   * så lagertræk, hændelser og automatiske kundebeskeder er de samme.
   */
  app.post("/api/logistics/close-scan/prepare", requireAuth, async (req, res) => {
    const id = validId(req.body.activity_id);
    const serial = String(req.body.serial || "").trim();
    if (!id) return res.status(400).json({ error: "Indtast eller scan sagsnummer" });
    const a = (await query(
      `SELECT a.id,a.status,a.closed,a.queue,a.priority,a.serial_number,a.vendor,a.product,a.repair_description,
              COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ukendt kunde') customer_name
       FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE a.id=$1${andStoreScope(req.user)}`, [id])).rows[0];
    if (!a) return res.status(404).json({ error: `Sag ${id} findes ikke` });
    if (a.closed) return res.status(409).json({ error: `Sag ${id} er allerede lukket` });
    if (!serial) return res.status(400).json({ error: "Indtast eller scan serienr./IMEI" });
    const messages: { text: string; tone: "ok" | "warn" }[] = [];
    const norm = (x: string) => x.replace(/[\s-]/g, "").toUpperCase();
    if (!a.serial_number) {
      await query("UPDATE activities SET serial_number=$1,updated_at=now() WHERE id=$2", [serial, id]);
      await query("INSERT INTO activity_events(activity_id,type,title,body,created_by) VALUES($1,'updated','Serienr./IMEI registreret ved lukning',$2,$3)", [id, serial, req.user!.id]);
      messages.push({ text: `Serienr. ${serial} registreret på sagen`, tone: "ok" });
    } else if (norm(a.serial_number) !== norm(serial)) {
      if (!req.body.confirm_new_serial)
        return res.status(409).json({ error: `Sagen har serienr. ${a.serial_number}, men der er scannet ${serial}`, need_confirm: true });
      await query("UPDATE activities SET serial_number=$1,updated_at=now() WHERE id=$2", [serial, id]);
      await query("INSERT INTO activity_events(activity_id,type,title,body,created_by) VALUES($1,'updated','Serienr./IMEI ændret ved lukning (ombytning)',$2,$3)",
        [id, `${a.serial_number} → ${serial}`, req.user!.id]);
      messages.push({ text: `Nyt serienr. ${serial} (tidligere ${a.serial_number})`, tone: "warn" });
    } else messages.push({ text: `Serienr. er ${a.serial_number}`, tone: "ok" });
    if (!CLOSE_FROM.includes(a.status)) return res.status(409).json({ error: `Sag ${id} har status "${a.status}" og kan ikke lukkes herfra` });
    const blockers = (await query(
      "SELECT (SELECT count(*) FROM parts WHERE activity_id=$1 AND status IN ('Afventer bestilling','Afventer udlevering','Del bestilt','På vej','Bestilt'))::int open_parts,(SELECT count(*) FROM quotes WHERE activity_id=$1 AND status='Sendt')::int pending_quotes",
      [id])).rows[0];
    if (blockers.open_parts || blockers.pending_quotes)
      return res.status(409).json({
        error: `Sag ${id} har ${blockers.open_parts} aktive reservedelsbestilling(er) og ${blockers.pending_quotes} prisoverslag, der afventer svar`,
      });
    res.json({ activity: { ...a, serial_number: serial || a.serial_number }, messages });
  });

  const shipmentSelect = `SELECT sh.id,sh.shipment_number,sh.activity_id,sh.direction,sh.carrier,sh.service,sh.tracking_number,sh.status,
      sh.recipient_name,sh.postal_code,sh.city,sh.package_count,sh.shipped_at,sh.created_at,
      COALESCE(NULLIF(a.customer_name_snapshot,''),c.name) customer_name, st.id store_id, st.name store_name
    FROM shipments sh JOIN activities a ON a.id=sh.activity_id LEFT JOIN customers c ON c.id=a.customer_id
    LEFT JOIN users u ON u.id=a.assigned_to
    LEFT JOIN stores st ON st.id=COALESCE(a.store_id,a.intake_store_id,u.store_id)`;
  const dayQuery = (storeId: number | null, date: string, direction: string, scope = "") =>
    query(`${shipmentSelect}
      WHERE sh.status IN ('Afsendt','Leveret') AND ($1::int IS NULL OR st.id=$1)${scope}
        AND (sh.shipped_at AT TIME ZONE 'Europe/Copenhagen')::date=$2::date
        AND ($3='' OR sh.direction=$3)
      ORDER BY sh.carrier NULLS LAST, sh.shipped_at`, [storeId, date, direction]);

  // Dagens forsendelser pr. afsenderbutik og dato
  app.get("/api/logistics/shipments", requireAuth, async (req, res) => {
    const storeId = validId(req.query.store_id), date = isoDate(req.query.date);
    const direction = ["Udgående", "Indgående", "Retur"].includes(String(req.query.direction)) ? String(req.query.direction) : "";
    res.json({ date, rows: (await dayQuery(storeId, date, direction, andStoreScope(req.user))).rows });
  });
  // Find pakkeseddel (trackingnr., forsendelsesnr., sagsnr. eller modtager)
  app.get("/api/logistics/shipments/search", requireAuth, async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json([]);
    const compact = q.replace(/\s/g, "");
    const r = await query(`${shipmentSelect}
      WHERE (replace(COALESCE(sh.tracking_number,''),' ','') ILIKE $1 OR sh.shipment_number ILIKE $1
         OR sh.activity_id::text=$2 OR sh.recipient_name ILIKE $3)${andStoreScope(req.user)}
      ORDER BY sh.created_at DESC LIMIT 100`, [`%${compact}%`, compact.replace(/^#/, ""), `%${q}%`]);
    res.json(r.rows);
  });
  // Kvitteringsliste til fragtførerens underskrift
  app.get("/api/logistics/shipments/day.pdf", requireAuth, async (req, res) => {
    const storeId = validId(req.query.store_id), date = isoDate(req.query.date);
    const rows = (await dayQuery(storeId, date, "Udgående", andStoreScope(req.user))).rows;
    const store = storeId ? (await query("SELECT * FROM stores WHERE id=$1", [storeId])).rows[0] : null;
    const dk = new Date(date + "T12:00:00").toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" });
    const buffer = await helpers.pdfBuffer((doc) => {
      helpers.pdfTitle(doc, "Afhentningskvittering", `${store ? store.name + " · " : ""}Udgående forsendelser ${dk}`);
      const left = 48;
      doc.font("Helvetica").fontSize(9).fillColor("#26384d")
        .text("Ovenstående fragtfører kvitterer for afhentning af nedenstående pakker.", left, doc.y, { width: 499 })
        .moveDown(0.6)
        .font("Helvetica-Bold").text(`Pakker i alt: ${rows.reduce((t: number, r: any) => t + Number(r.package_count || 1), 0)}  ·  Forsendelser: ${rows.length}`)
        .moveDown(0.8);
      const cols = [0, 150, 245, 395, 450], widths = [150, 95, 150, 55, 49];
      const head = () => {
        const y = doc.y;
        doc.rect(left, y, 499, 18).fill("#eaf1f8");
        ["Pakkeseddel / tracking", "Fragtfirma", "Modtager", "Postnr.", "Sag"].forEach((t, n) =>
          doc.font("Helvetica-Bold").fillColor("#34506d").fontSize(7.5).text(t.toUpperCase(), left + cols[n] + 4, y + 5, { width: widths[n] - 8 }));
        doc.y = y + 22;
      };
      head();
      if (!rows.length) doc.font("Helvetica").fontSize(9).fillColor("#718095").text("Ingen udgående forsendelser denne dag.", left, doc.y);
      for (const r of rows) {
        if (doc.y > 700) { doc.addPage(); head(); }
        const y = doc.y;
        const vals = [r.tracking_number || r.shipment_number, [r.carrier, r.service].filter(Boolean).join(" · ") || "—", r.recipient_name || r.customer_name || "—", r.postal_code || "—", `#${r.activity_id}`];
        vals.forEach((v, n) => doc.font("Helvetica").fillColor("#26384d").fontSize(8.5).text(String(v), left + cols[n] + 4, y, { width: widths[n] - 8 }));
        const h = Math.max(14, doc.heightOfString(String(vals[0]), { width: widths[0] - 8 }), doc.heightOfString(String(vals[2]), { width: widths[2] - 8 })) + 4;
        doc.strokeColor("#e3e8ee").moveTo(left, y + h).lineTo(left + 499, y + h).stroke();
        doc.y = y + h + 3;
      }
      if (doc.y > 650) doc.addPage();
      doc.moveDown(3);
      const y = doc.y;
      doc.strokeColor("#26384d").moveTo(left, y + 30).lineTo(left + 220, y + 30).stroke();
      doc.moveTo(left + 279, y + 30).lineTo(left + 499, y + 30).stroke();
      doc.font("Helvetica").fontSize(8).fillColor("#607086")
        .text("Fragtførerens underskrift", left, y + 34, { width: 220 })
        .text(`Dato og klokkeslæt · ${dk}`, left + 279, y + 34, { width: 220 });
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=afhentning-${date}.pdf`);
    res.end(buffer);
  });
}

function registerTroubleshootingRoutes(app: Express) {
  const loadFlow = async (id: number) => {
    const f = (await query("SELECT * FROM troubleshooting_flows WHERE id=$1", [id])).rows[0];
    if (!f) return null;
    f.steps = (await query("SELECT * FROM troubleshooting_steps WHERE flow_id=$1 ORDER BY sort,id", [id])).rows;
    return f;
  };
  app.get("/api/troubleshooting/flows", requireAuth, async (req, res) => {
    const all = req.query.all === "1";
    res.json((await query(
      "SELECT f.*,(SELECT count(*)::int FROM troubleshooting_steps s WHERE s.flow_id=f.id) step_count,(SELECT count(*)::int FROM troubleshooting_runs r WHERE r.flow_id=f.id) run_count FROM troubleshooting_flows f WHERE $1 OR f.active ORDER BY f.name",
      [all])).rows);
  });
  app.get("/api/troubleshooting/flows/:id", requireAuth, async (req, res) => {
    const f = validId(req.params.id) ? await loadFlow(validId(req.params.id)!) : null;
    if (!f) return res.status(404).json({ error: "Flowet findes ikke" });
    res.json(f);
  });
  app.post("/api/troubleshooting/flows", requireAuth, requirePermission("settings.manage"), async (req, res) => {
    const err = validateFlow(req.body);
    if (err) return res.status(400).json({ error: err });
    res.status(201).json(await loadFlow(await saveFlow(null, req.body, req.user!.id)));
  });
  app.put("/api/troubleshooting/flows/:id", requireAuth, requirePermission("settings.manage"), async (req, res) => {
    const id = validId(req.params.id);
    if (!id) return res.status(404).json({ error: "Flowet findes ikke" });
    const err = validateFlow(req.body);
    if (err) return res.status(400).json({ error: err });
    try {
      res.json(await loadFlow(await saveFlow(id, req.body, req.user!.id)));
    } catch (e: any) {
      res.status(404).json({ error: e.message });
    }
  });
  // Gem et gennemført forløb på en sag
  app.post("/api/troubleshooting/runs", requireAuth, async (req, res) => {
    const flow = validId(req.body.flow_id) ? await loadFlow(validId(req.body.flow_id)!) : null;
    if (!flow) return res.status(404).json({ error: "Flowet findes ikke" });
    const activityId = validId(req.body.activity_id);
    if (!activityId || !(await query("SELECT 1 FROM activities WHERE id=$1", [activityId])).rowCount)
      return res.status(404).json({ error: "Sagen findes ikke" });
    // Kontrollér forløbet mod flowets trin, så historikken ikke kan opdigtes
    const steps = new Map<number, any>(flow.steps.map((x: any) => [x.id, x]));
    const path = Array.isArray(req.body.path) ? req.body.path.slice(0, 100) : [];
    let cur = steps.get(flow.start_step_id);
    const clean: any[] = [];
    for (const p of path) {
      if (!cur || cur.id !== Number(p.step_id)) return res.status(400).json({ error: "Forløbet passer ikke til flowet" });
      const answer = ["Ja", "Nej", "Næste"].includes(p.answer) ? p.answer : null;
      const nextId = answer === "Ja" ? cur.yes_step_id : answer === "Nej" ? cur.no_step_id : cur.next_step_id;
      if (!answer || !nextId) return res.status(400).json({ error: "Forløbet passer ikke til flowet" });
      clean.push({ step_id: cur.id, title: cur.title, answer });
      cur = steps.get(nextId);
    }
    if (!cur || !cur.is_result) return res.status(400).json({ error: "Forløbet er ikke afsluttet med et resultat" });
    const note = String(req.body.note || "").trim().slice(0, 1000) || null;
    const r = await query(
      "INSERT INTO troubleshooting_runs(flow_id,activity_id,user_id,path,result_title,result_text) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
      [flow.id, activityId, req.user!.id, JSON.stringify(clean), cur.title, [cur.text, note].filter(Boolean).join("\n\nNote: ")],
    );
    const body = clean.map((x, n) => `${n + 1}. ${x.title} → ${x.answer}`).join("\n") + `\n\n${cur.title}${cur.text ? "\n" + cur.text : ""}${note ? "\n\nNote: " + note : ""}`;
    await query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'troubleshooting',$2,$3,$4,$5)",
      [activityId, `Fejlsøgning · ${flow.name}: ${cur.title.replace(/^Resultat:\s*/i, "")}`, body, JSON.stringify({ run_id: r.rows[0].id, flow_id: flow.id }), req.user!.id],
    );
    await query("UPDATE activities SET updated_at=now() WHERE id=$1", [activityId]);
    res.status(201).json(r.rows[0]);
  });
  app.get("/api/activities/:id/troubleshooting-runs", requireAuth, async (req, res) => {
    const id = validId(req.params.id);
    res.json(id ? (await query(
      "SELECT r.*,f.name flow_name,u.name user_name FROM troubleshooting_runs r JOIN troubleshooting_flows f ON f.id=r.flow_id LEFT JOIN users u ON u.id=r.user_id WHERE r.activity_id=$1 ORDER BY r.id DESC",
      [id])).rows : []);
  });
}

// ---------------------------------------------------------------------------
// Servicebiler (VanKit): tekniker, standardbeholdning og genopfyldning
// ---------------------------------------------------------------------------
function registerVanKitRoutes(app: Express, helpers: PdfHelpers) {
  const vanKit = async (id: number | null) =>
    id ? (await query("SELECT w.*,s.name store_name,u.name assigned_user_name FROM warehouses w LEFT JOIN stores s ON s.id=w.store_id LEFT JOIN users u ON u.id=w.assigned_user_id WHERE w.id=$1 AND w.warehouse_type='VanKit'", [id])).rows[0] : null;
  app.get("/api/vankits", requireAuth, async (req, res) => {
    const r = await query(
      `SELECT w.id,w.code,w.name,w.store_id,w.assigned_user_id,w.active,s.name store_name,u.name assigned_user_name,
         COALESCE(sum(ws.quantity),0)::int units,
         count(*) FILTER (WHERE ws.reorder_level>0 AND ws.quantity<ws.reorder_level)::int below_level,
         (SELECT count(*)::int FROM stock_requests sr WHERE sr.to_warehouse_id=w.id AND sr.status='Afsendt') in_transit
       FROM warehouses w LEFT JOIN stores s ON s.id=w.store_id LEFT JOIN users u ON u.id=w.assigned_user_id
       LEFT JOIN warehouse_stock ws ON ws.warehouse_id=w.id
       WHERE w.warehouse_type='VanKit' AND w.active GROUP BY w.id,s.name,u.name ORDER BY s.name,w.name`,
    );
    res.json(r.rows.map((x: any) => ({ ...x, can_operate: helpers.canOperateWarehouse(req.user, x.id), is_mine: Number(x.assigned_user_id) === req.user!.id })));
  });
  app.put("/api/vankits/:id/assign", requireAuth, requirePermission("inventory.manage"), async (req, res) => {
    const v = await vanKit(validId(req.params.id));
    if (!v) return res.status(404).json({ error: "Servicebilen findes ikke" });
    const userId = req.body.assigned_user_id ? validId(req.body.assigned_user_id) : null;
    if (userId && !(await query("SELECT 1 FROM users WHERE id=$1 AND active", [userId])).rowCount) return res.status(400).json({ error: "Ukendt medarbejder" });
    await query("UPDATE warehouses SET assigned_user_id=$1,updated_at=now() WHERE id=$2", [userId, v.id]);
    res.json(await vanKit(v.id));
  });
  // Indhold: beholdning, standardantal, undervejs og forslag til genopfyldning
  app.get("/api/vankits/:id/items", requireAuth, async (req, res) => {
    const v = await vanKit(validId(req.params.id));
    if (!v) return res.status(404).json({ error: "Servicebilen findes ikke" });
    const r = await query(
      `SELECT ws.part_catalog_id,ws.quantity,ws.reserved_quantity,ws.reorder_level,ws.location,p.part_number,p.description,p.manufacturer,
         COALESCE((SELECT sum(sr.quantity) FROM stock_requests sr WHERE sr.to_warehouse_id=ws.warehouse_id AND sr.part_catalog_id=ws.part_catalog_id AND sr.status='Afsendt'),0)::int in_transit,
         COALESCE((SELECT sum(x.quantity-x.reserved_quantity) FROM warehouse_stock x WHERE x.warehouse_id IN (SELECT id FROM warehouses WHERE store_id=$2 AND id<>$1 AND active AND warehouse_type<>'VanKit') AND x.part_catalog_id=ws.part_catalog_id),0)::int store_available
       FROM warehouse_stock ws JOIN part_catalog p ON p.id=ws.part_catalog_id
       WHERE ws.warehouse_id=$1 AND (ws.quantity>0 OR ws.reorder_level>0) ORDER BY p.part_number`,
      [v.id, v.store_id],
    );
    res.json({
      vankit: { ...v, can_operate: helpers.canOperateWarehouse(req.user, v.id) },
      items: r.rows.map((x: any) => ({ ...x, suggested: Math.max(0, Number(x.reorder_level) - Number(x.quantity) - Number(x.in_transit)) })),
    });
  });
  // Standardantal pr. vare i bilen (genbestillingsniveau)
  app.put("/api/vankits/:id/levels", requireAuth, requirePermission("inventory.manage"), async (req, res) => {
    const v = await vanKit(validId(req.params.id));
    const part = validId(req.body.part_catalog_id), level = Number(req.body.reorder_level);
    if (!v || !part) return res.status(404).json({ error: "Servicebil eller vare findes ikke" });
    if (!Number.isInteger(level) || level < 0 || level > 9999) return res.status(400).json({ error: "Standardantal skal være et helt tal mellem 0 og 9999" });
    if (!(await query("SELECT 1 FROM part_catalog WHERE id=$1", [part])).rowCount) return res.status(404).json({ error: "Varen findes ikke" });
    await query(
      "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity,reorder_level) VALUES($1,$2,0,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET reorder_level=$3,updated_at=now()",
      [v.id, part, level],
    );
    res.json({ ok: true });
  });
  // Genopfyld: sender varer fra butikslager til bilen som overførsler (undervejs, kvitteres af teknikeren)
  app.post("/api/vankits/:id/refill", requireAuth, async (req, res) => {
    const v = await vanKit(validId(req.params.id));
    if (!v) return res.status(404).json({ error: "Servicebilen findes ikke" });
    const from = validId(req.body.from_warehouse_id);
    if (!from || from === v.id) return res.status(400).json({ error: "Vælg det lager, varerne sendes fra" });
    if (!helpers.canOperateWarehouse(req.user, from)) return res.status(403).json({ error: "Du kan kun sende varer fra et lager, du har adgang til" });
    const lines = (Array.isArray(req.body.lines) ? req.body.lines : [])
      .map((l: any) => ({ part: validId(l.part_catalog_id), qty: Number(l.quantity) }))
      .filter((l: any) => l.part && Number.isInteger(l.qty) && l.qty > 0);
    if (!lines.length) return res.status(400).json({ error: "Der er ingen varer at genopfylde" });
    const client = await pool.connect();
    const created: string[] = [];
    try {
      await client.query("BEGIN");
      for (const l of lines) {
        const seq = (await client.query("SELECT nextval('stock_requests_id_seq')::int id")).rows[0].id;
        const number = `OV-${new Date().getFullYear()}-${String(seq).padStart(6, "0")}`;
        const r = await client.query(
          "INSERT INTO stock_requests(id,request_number,part_catalog_id,from_warehouse_id,to_warehouse_id,quantity,note,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
          [seq, number, l.part, from, v.id, l.qty, `Genopfyldning af servicebil ${v.name}`, req.user!.id],
        );
        await sendStockRequest(client, r.rows[0], req.user!.id, null);
        created.push(number);
      }
      await client.query("COMMIT");
      res.status(201).json({ created });
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  });
}

// ---------------------------------------------------------------------------
// Servicebulletiner og nyheder
// ---------------------------------------------------------------------------
function registerBulletinRoutes(app: Express) {
  const fields = (b: any) => {
    const title = str(b.title, 200), body = String(b.body || "").trim().slice(0, 10000);
    if (!title || !body) throw new Error("Titel og tekst skal udfyldes");
    const category = ["Nyhed", "Servicebulletin", "Procedure"].includes(b.category) ? b.category : "Nyhed";
    const severity = ["Info", "Vigtig", "Kritisk"].includes(b.severity) ? b.severity : "Info";
    const from = /^\d{4}-\d{2}-\d{2}$/.test(b.valid_from || "") ? b.valid_from : null;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(b.valid_to || "") ? b.valid_to : null;
    if (from && to && to < from) throw new Error("Slutdato ligger før startdato");
    return [title, body, category, severity, str(b.vendor, 80), str(b.product, 120), !!b.pinned, b.active !== false, from, to];
  };
  // Aktive opslag til medarbejdere (evt. filtreret på fabrikat/produkt)
  app.get("/api/bulletins", requireAuth, async (req, res) => {
    const vendor = str(req.query.vendor, 80), product = str(req.query.product, 120);
    const r = await query(
      `SELECT b.*,u.name author,(br.user_id IS NOT NULL) is_read FROM bulletins b
       LEFT JOIN users u ON u.id=b.created_by
       LEFT JOIN bulletin_reads br ON br.bulletin_id=b.id AND br.user_id=$1
       WHERE b.active AND b.valid_from<=CURRENT_DATE AND (b.valid_to IS NULL OR b.valid_to>=CURRENT_DATE)
         AND ($2::text IS NULL OR (b.vendor IS NOT NULL AND lower($2) LIKE '%'||lower(b.vendor)||'%'))
         AND ($3::text IS NULL OR b.product IS NULL OR lower($3) LIKE '%'||lower(b.product)||'%')
       ORDER BY b.pinned DESC, CASE b.severity WHEN 'Kritisk' THEN 0 WHEN 'Vigtig' THEN 1 ELSE 2 END, b.valid_from DESC, b.id DESC
       LIMIT 50`,
      [req.user!.id, vendor, product],
    );
    res.json(r.rows);
  });
  app.get("/api/bulletins/all", requireAuth, requirePermission("settings.manage"), async (_req, res) => {
    res.json((await query(
      "SELECT b.*,u.name author,(SELECT count(*)::int FROM bulletin_reads r WHERE r.bulletin_id=b.id) read_count FROM bulletins b LEFT JOIN users u ON u.id=b.created_by ORDER BY b.active DESC,b.valid_from DESC,b.id DESC LIMIT 300",
    )).rows);
  });
  app.post("/api/bulletins", requireAuth, requirePermission("settings.manage"), async (req, res) => {
    try {
      const f = fields(req.body);
      const r = await query(
        "INSERT INTO bulletins(title,body,category,severity,vendor,product,pinned,active,valid_from,valid_to,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::date,CURRENT_DATE),$10,$11) RETURNING *",
        [...f, req.user!.id],
      );
      res.status(201).json(r.rows[0]);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.put("/api/bulletins/:id", requireAuth, requirePermission("settings.manage"), async (req, res) => {
    try {
      const f = fields(req.body);
      const r = await query(
        "UPDATE bulletins SET title=$1,body=$2,category=$3,severity=$4,vendor=$5,product=$6,pinned=$7,active=$8,valid_from=COALESCE($9::date,valid_from),valid_to=$10,updated_at=now() WHERE id=$11 RETURNING *",
        [...f, validId(req.params.id)],
      );
      if (!r.rowCount) return res.status(404).json({ error: "Opslaget findes ikke" });
      res.json(r.rows[0]);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post("/api/bulletins/:id/read", requireAuth, async (req, res) => {
    const id = validId(req.params.id);
    if (id) await query("INSERT INTO bulletin_reads(bulletin_id,user_id) SELECT id,$2 FROM bulletins WHERE id=$1 ON CONFLICT DO NOTHING", [id, req.user!.id]);
    res.status(204).end();
  });
}

// Overførsel mellem lagre/butikker i to trin: Afsendt (undervejs) -> Modtaget
export async function sendStockRequest(client: any, request: any, userId: number, carrierRef: string | null) {
  const tracking = await client.query("SELECT tracking_mode FROM part_catalog WHERE id=$1", [request.part_catalog_id]);
  if (tracking.rows[0]?.tracking_mode && tracking.rows[0].tracking_mode !== "Ingen")
    throw new Error("Sporbare varer (IMEI/serienr.) flyttes via lageroptælling eller leverandørmodtagelse, så enhedshistorikken bevares");
  const stock = await client.query(
    "SELECT quantity-reserved_quantity available FROM warehouse_stock WHERE warehouse_id=$1 AND part_catalog_id=$2 FOR UPDATE",
    [request.from_warehouse_id, request.part_catalog_id],
  );
  if (!stock.rowCount || Number(stock.rows[0].available) < Number(request.quantity))
    throw new Error("Der er ikke længere nok varer på det afgivende lager");
  await client.query(
    "UPDATE warehouse_stock SET quantity=quantity-$1,updated_at=now() WHERE warehouse_id=$2 AND part_catalog_id=$3",
    [request.quantity, request.from_warehouse_id, request.part_catalog_id],
  );
  const to = (await client.query("SELECT name FROM warehouses WHERE id=$1", [request.to_warehouse_id])).rows[0];
  await client.query(
    "INSERT INTO inventory_transactions(part_catalog_id,from_warehouse_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,'overførsel',$3,$4,$5,$6,$7)",
    [request.part_catalog_id, request.from_warehouse_id, request.quantity, `Afsendt – undervejs til ${to?.name || "andet lager"}`, request.request_number, request.note, userId],
  );
  await client.query(
    "UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",
    [request.part_catalog_id],
  );
  await client.query(
    "UPDATE stock_requests SET status='Afsendt',decided_by=COALESCE(decided_by,$1),decided_at=COALESCE(decided_at,now()),shipped_by=$1,shipped_at=now(),carrier_reference=$2,updated_at=now() WHERE id=$3",
    [userId, carrierRef, request.id],
  );
}

export { pool };
