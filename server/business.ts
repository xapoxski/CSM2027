// Forretningsregler (dec. 2026):
//  - prisaftaler pr. partner (gammelt CSM: SPpartners/PriceAggreement, PartnerDiscount)
//  - reservedelssøgning med beholdning pr. lager og aftalepris (gammelt: PartSearch2)
//  - rykker for dele hos teknikere (gammelt: EngineerPartReturns + rykkermail)
//  - tilladte statusser og køer pr. rettighedsprofil (gammelt: *ProfileAccess pr. status/kø)
//  - kundesøgning i e-conomic (gammelt: Navision-debitorsøgning)
//  - sprog på kundemails (dansk/engelsk)
import type { Express } from "express";
import { query } from "./db.js";
import { requireAuth, requirePermission } from "./auth.js";
import { andStoreScope } from "./store-scope.js";

export async function initBusiness() {
  await query(`CREATE TABLE IF NOT EXISTS price_agreements (
    id SERIAL PRIMARY KEY, partner_account_id INTEGER NOT NULL UNIQUE REFERENCES partner_accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL, labor_rate NUMERIC(12,2), parts_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
    services_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0, valid_from DATE, valid_to DATE,
    active BOOLEAN NOT NULL DEFAULT true, note TEXT, updated_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await query(`CREATE TABLE IF NOT EXISTS price_agreement_items (
    id SERIAL PRIMARY KEY, agreement_id INTEGER NOT NULL REFERENCES price_agreements(id) ON DELETE CASCADE,
    part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id), fixed_price NUMERIC(12,2) NOT NULL CHECK (fixed_price >= 0),
    UNIQUE(agreement_id, part_catalog_id))`);
  await query("ALTER TABLE permission_profiles ADD COLUMN IF NOT EXISTS allowed_statuses TEXT[] NOT NULL DEFAULT '{}'");
  await query("ALTER TABLE permission_profiles ADD COLUMN IF NOT EXISTS allowed_queues TEXT[] NOT NULL DEFAULT '{}'");
  await query("ALTER TABLE activities ADD COLUMN IF NOT EXISTS customer_language TEXT NOT NULL DEFAULT 'Dansk'");
  await query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'Dansk'");
  await query("ALTER TABLE communication_templates ADD COLUMN IF NOT EXISTS subject_en TEXT");
  await query("ALTER TABLE communication_templates ADD COLUMN IF NOT EXISTS body_en TEXT");
  await query("ALTER TABLE operations_settings ADD COLUMN IF NOT EXISTS last_parts_reminder_date DATE");
}

// ---------------------------------------------------------------------------
// Prisaftaler
// ---------------------------------------------------------------------------
/** Gældende prisaftale for en partner (aktiv og inden for datoerne), ellers null. */
export async function activeAgreement(partnerAccountId: number | null | undefined) {
  if (!partnerAccountId) return null;
  const r = await query(
    `SELECT * FROM price_agreements WHERE partner_account_id=$1 AND active
       AND (valid_from IS NULL OR valid_from<=CURRENT_DATE) AND (valid_to IS NULL OR valid_to>=CURRENT_DATE)`,
    [partnerAccountId],
  );
  return r.rows[0] || null;
}
export async function agreementForActivity(activityId: number | null | undefined) {
  if (!activityId) return null;
  const a = (await query("SELECT partner_account_id FROM activities WHERE id=$1", [activityId])).rows[0];
  return activeAgreement(a?.partner_account_id);
}
/** Aftalepris for en katalogvare: fast pris på varen, ellers listepris minus rabat (dele/ydelser). */
export async function agreedPrices(agreement: any, catalogRows: any[]) {
  if (!agreement || !catalogRows.length) return new Map<number, number>();
  const fixed = new Map<number, number>(
    (await query("SELECT part_catalog_id,fixed_price FROM price_agreement_items WHERE agreement_id=$1", [agreement.id])).rows.map((x: any) => [Number(x.part_catalog_id), Number(x.fixed_price)]),
  );
  const out = new Map<number, number>();
  for (const p of catalogRows) {
    const id = Number(p.id);
    if (fixed.has(id)) out.set(id, fixed.get(id)!);
    else {
      const pct = Number(p.part_type === "Ydelse" ? agreement.services_discount_percent : agreement.parts_discount_percent) || 0;
      out.set(id, Math.round(Number(p.sales_price || 0) * (1 - pct / 100) * 100) / 100);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tilladte statusser og køer pr. rettighedsprofil (tom liste = alle)
// ---------------------------------------------------------------------------
export function assertStatusQueueAllowed(user: Express.Request["user"], status?: any, queue?: any) {
  if (!user || user.role === "admin") return;
  const u: any = user;
  const statuses: string[] = u.allowed_statuses || [], queues: string[] = u.allowed_queues || [];
  if (status && statuses.length && !statuses.includes(String(status)))
    throw Object.assign(new Error(`Din rettighedsprofil må ikke sætte status "${status}"`), { status: 403 });
  if (queue && queues.length && !queues.includes(String(queue)))
    throw Object.assign(new Error(`Din rettighedsprofil må ikke lægge sager i køen "${queue}"`), { status: 403 });
}

// ---------------------------------------------------------------------------
// Dele hos teknikere
// ---------------------------------------------------------------------------
export async function partsAtTechnicians(days: number, user?: Express.Request["user"], onlyUserId?: number) {
  const r = await query(
    `SELECT p.id,p.order_number,p.part_number,p.description,p.quantity,p.status,p.activity_id,
            COALESCE(p.supplied_at,p.updated_at) since,
            floor(extract(epoch FROM now()-COALESCE(CASE WHEN p.status IN ('DOA','WPIB') THEN p.updated_at END,p.supplied_at,p.updated_at))/86400)::int days,
            CASE WHEN p.status IN ('DOA','WPIB') THEN 'defect' ELSE 'unused' END kind,
            a.status activity_status,a.closed activity_closed,u.id technician_id,u.name technician_name,u.email technician_email,
            COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ukendt kunde') customer_name
     FROM parts p JOIN activities a ON a.id=p.activity_id LEFT JOIN users u ON u.id=a.assigned_to LEFT JOIN customers c ON c.id=a.customer_id
     WHERE (
        (p.status='Klar til montering' AND p.supplied_at IS NOT NULL AND p.supplied_at < now()-make_interval(days=>$1))
        OR (p.status IN ('DOA','WPIB') AND p.updated_at < now()-make_interval(days=>$1)
            AND NOT EXISTS (SELECT 1 FROM supplier_return_lines l WHERE l.part_id=p.id)
            AND NOT EXISTS (SELECT 1 FROM parts r WHERE r.parent_part_id=p.id AND r.status='Returneret'))
     )${user ? andStoreScope(user) : ""}${onlyUserId ? ` AND a.assigned_to=${Number(onlyUserId)}` : ""}
     ORDER BY u.name NULLS LAST, days DESC LIMIT 1000`,
    [days],
  );
  return r.rows;
}
type SendMail = (to: string, subject: string, body: string) => Promise<void>;
export async function sendPartsReminders(days: number, sendMail: SendMail, baseUrl: string) {
  const rows = await partsAtTechnicians(days);
  const byTech = new Map<string, any[]>();
  for (const r of rows) if (r.technician_email) byTech.set(r.technician_email, [...(byTech.get(r.technician_email) || []), r]);
  let sent = 0;
  for (const [email, list] of byTech) {
    const unused = list.filter((x) => x.kind === "unused"), defect = list.filter((x) => x.kind === "defect");
    const line = (x: any) => `  ${x.order_number || x.part_number} · ${x.description} (${x.quantity} stk.) · sag #${x.activity_id} ${x.customer_name} · ${x.days} dage\n  ${baseUrl}/sag/${x.activity_id}`;
    const body = [
      `Hej ${list[0].technician_name || ""}`.trim(),
      "Du har reservedele, der skal afleveres eller registreres i CSM:",
      unused.length ? `Udleveret, men ikke monteret eller returneret (${unused.length}):\n${unused.map(line).join("\n")}` : "",
      defect.length ? `Defekte dele (DOA/WPIB), der skal afleveres til leverandørretur (${defect.length}):\n${defect.map(line).join("\n")}` : "",
      "Registrér delene som forbrugt/returneret på sagen, eller aflevér dem på lageret.",
    ].filter(Boolean).join("\n\n");
    try {
      await sendMail(email, `Rykker: ${list.length} reservedel${list.length === 1 ? "" : "e"} skal afleveres`, body);
      sent++;
    } catch (e) {
      console.error("Rykkermail fejlede", email, e);
    }
  }
  return { technicians: byTech.size, sent, parts: rows.length, without_email: rows.filter((r: any) => !r.technician_email).length };
}

// ---------------------------------------------------------------------------
// Ruter
// ---------------------------------------------------------------------------
type Helpers = {
  validId: (v: any) => number | null;
  sendMail: SendMail;
  publicBaseUrl: () => string;
  partsReminderDays: () => number;
  economicCustomerSearch: (q: string) => Promise<any[]>;
};
export function registerBusinessRoutes(app: Express, h: Helpers) {
  // --- Prisaftaler
  app.get("/api/price-agreements", requireAuth, requirePermission("finance.view"), async (_req, res) => {
    const r = await query(
      `SELECT g.*,g.valid_from::text valid_from,g.valid_to::text valid_to,p.name partner_name,p.code partner_code,(SELECT count(*)::int FROM price_agreement_items i WHERE i.agreement_id=g.id) item_count,
              (g.active AND (g.valid_from IS NULL OR g.valid_from<=CURRENT_DATE) AND (g.valid_to IS NULL OR g.valid_to>=CURRENT_DATE)) in_force
       FROM price_agreements g JOIN partner_accounts p ON p.id=g.partner_account_id ORDER BY p.name`,
    );
    res.json(r.rows);
  });
  app.get("/api/price-agreements/partners", requireAuth, requirePermission("finance.view"), async (_req, res) => {
    res.json((await query("SELECT p.id,p.code,p.name,p.active,(SELECT id FROM price_agreements g WHERE g.partner_account_id=p.id) agreement_id FROM partner_accounts p ORDER BY p.active DESC,p.name")).rows);
  });
  app.get("/api/price-agreements/:id", requireAuth, requirePermission("finance.view"), async (req, res) => {
    const g = (await query("SELECT g.*,g.valid_from::text valid_from,g.valid_to::text valid_to,p.name partner_name FROM price_agreements g JOIN partner_accounts p ON p.id=g.partner_account_id WHERE g.id=$1", [h.validId(req.params.id)])).rows[0];
    if (!g) return res.status(404).json({ error: "Prisaftalen findes ikke" });
    g.items = (await query("SELECT i.part_catalog_id,i.fixed_price,c.part_number,c.description,c.sales_price,c.part_type FROM price_agreement_items i JOIN part_catalog c ON c.id=i.part_catalog_id WHERE i.agreement_id=$1 ORDER BY c.part_number", [g.id])).rows;
    res.json(g);
  });
  const saveAgreement = async (req: any, res: any) => {
    const b = req.body, id = req.params.id ? h.validId(req.params.id) : null;
    const num = (v: any, min: number, max: number) => (v === "" || v == null ? null : Number(v));
    const labor = num(b.labor_rate, 0, 100000), parts = Number(b.parts_discount_percent || 0), services = Number(b.services_discount_percent || 0);
    if (labor != null && (!Number.isFinite(labor) || labor < 0 || labor > 100000)) return res.status(400).json({ error: "Ugyldig timepris" });
    if (![parts, services].every((x) => Number.isFinite(x) && x >= 0 && x <= 100)) return res.status(400).json({ error: "Rabat skal være mellem 0 og 100 %" });
    if (b.valid_from && b.valid_to && b.valid_from > b.valid_to) return res.status(400).json({ error: "Gyldig fra skal være før gyldig til" });
    const items = Array.isArray(b.items) ? b.items : [];
    if (items.length > 500) return res.status(400).json({ error: "Højst 500 faste varepriser" });
    for (const i of items) if (!h.validId(i.part_catalog_id) || !Number.isFinite(Number(i.fixed_price)) || Number(i.fixed_price) < 0) return res.status(400).json({ error: "Kontrollér de faste varepriser" });
    const name = String(b.name || "").trim().slice(0, 120);
    try {
      let row;
      if (id) {
        row = (await query(
          "UPDATE price_agreements SET name=COALESCE(NULLIF($1,''),name),labor_rate=$2,parts_discount_percent=$3,services_discount_percent=$4,valid_from=$5,valid_to=$6,active=$7,note=$8,updated_by=$9,updated_at=now() WHERE id=$10 RETURNING *",
          [name, labor, parts, services, b.valid_from || null, b.valid_to || null, b.active !== false, b.note || null, req.user.id, id],
        )).rows[0];
        if (!row) return res.status(404).json({ error: "Prisaftalen findes ikke" });
      } else {
        const partner = h.validId(b.partner_account_id);
        if (!partner) return res.status(400).json({ error: "Vælg partner" });
        row = (await query(
          "INSERT INTO price_agreements(partner_account_id,name,labor_rate,parts_discount_percent,services_discount_percent,valid_from,valid_to,active,note,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
          [partner, name || "Prisaftale", labor, parts, services, b.valid_from || null, b.valid_to || null, b.active !== false, b.note || null, req.user.id],
        )).rows[0];
      }
      await query("DELETE FROM price_agreement_items WHERE agreement_id=$1", [row.id]);
      for (const i of items)
        await query("INSERT INTO price_agreement_items(agreement_id,part_catalog_id,fixed_price) VALUES($1,$2,$3) ON CONFLICT(agreement_id,part_catalog_id) DO UPDATE SET fixed_price=excluded.fixed_price", [row.id, Number(i.part_catalog_id), Math.round(Number(i.fixed_price) * 100) / 100]);
      res.status(id ? 200 : 201).json(row);
    } catch (e: any) {
      res.status(400).json({ error: e.code === "23505" ? "Partneren har allerede en prisaftale – ret den i stedet" : e.code === "23503" ? "Partner eller vare findes ikke" : e.message });
    }
  };
  app.post("/api/price-agreements", requireAuth, requirePermission("finance.settings"), saveAgreement);
  app.put("/api/price-agreements/:id", requireAuth, requirePermission("finance.settings"), saveAgreement);
  app.delete("/api/price-agreements/:id", requireAuth, requirePermission("finance.settings"), async (req, res) => {
    await query("DELETE FROM price_agreements WHERE id=$1", [h.validId(req.params.id)]);
    res.status(204).end();
  });
  app.get("/api/activities/:id/price-agreement", requireAuth, async (req, res) => {
    const g = await agreementForActivity(h.validId(req.params.id));
    res.json(g ? { id: g.id, name: g.name, labor_rate: g.labor_rate, parts_discount_percent: g.parts_discount_percent, services_discount_percent: g.services_discount_percent } : null);
  });

  // --- Reservedelssøgning med beholdning pr. lager og evt. aftalepris
  app.get("/api/part-search", requireAuth, async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 100), like = `%${q}%`;
    const vendor = String(req.query.manufacturer || "").trim(), type = String(req.query.type || "").trim();
    const inStock = String(req.query.in_stock || "") === "true", warehouseId = h.validId(req.query.warehouse_id);
    const r = await query(
      `SELECT c.id,c.part_number,c.description,c.manufacturer,c.part_type,c.sales_price,c.ean,c.supplier_part_number,
              (SELECT name FROM suppliers WHERE id=c.preferred_supplier_id) supplier_name,
              COALESCE((SELECT sum(ws.quantity) FROM warehouse_stock ws JOIN warehouses w ON w.id=ws.warehouse_id WHERE ws.part_catalog_id=c.id AND w.active),0)::int stock_total,
              COALESCE((SELECT json_agg(json_build_object('warehouse_id',w.id,'warehouse',w.name,'quantity',ws.quantity,'location',ws.location) ORDER BY ws.quantity DESC)
                        FROM warehouse_stock ws JOIN warehouses w ON w.id=ws.warehouse_id WHERE ws.part_catalog_id=c.id AND w.active AND ws.quantity>0),'[]'::json) stock
       FROM part_catalog c
       WHERE c.active AND ($1='%%' OR c.part_number ILIKE $1 OR c.description ILIKE $1 OR c.manufacturer ILIKE $1 OR c.ean ILIKE $1 OR c.supplier_part_number ILIKE $1)
         AND ($2='' OR c.manufacturer=$2) AND ($3='' OR c.part_type=$3)
         AND (NOT $4 OR c.part_type='Ydelse' OR EXISTS (SELECT 1 FROM warehouse_stock ws WHERE ws.part_catalog_id=c.id AND ws.quantity>0 AND ($5::int IS NULL OR ws.warehouse_id=$5)))
       ORDER BY (c.part_number ILIKE $6) DESC, c.part_type, c.description LIMIT 100`,
      [like, vendor, type, inStock, warehouseId, `${q}%`],
    );
    const agreement = await agreementForActivity(h.validId(req.query.activity_id));
    const prices = await agreedPrices(agreement, r.rows);
    const facets = (await query("SELECT array_remove(array_agg(DISTINCT manufacturer),NULL) manufacturers,array_agg(DISTINCT part_type) types FROM part_catalog WHERE active")).rows[0];
    res.json({
      agreement: agreement ? { name: agreement.name } : null,
      manufacturers: facets.manufacturers || [],
      types: facets.types || [],
      items: r.rows.map((x: any) => ({ ...x, list_price: Number(x.sales_price), price: prices.get(Number(x.id)) ?? Number(x.sales_price), agreement_price: prices.has(Number(x.id)) })),
    });
  });

  // --- Dele hos teknikere
  app.get("/api/parts/at-technicians", requireAuth, async (req, res) => {
    const mine = String(req.query.mine || "") === "true";
    const canAll = req.user!.role === "admin" || (req.user!.permissions || []).some((p) => ["inventory.adjust", "inventory.manage"].includes(p));
    const rows = await partsAtTechnicians(h.partsReminderDays(), req.user, mine || !canAll ? req.user!.id : undefined);
    res.json({ days: h.partsReminderDays(), items: rows });
  });
  app.post("/api/parts/at-technicians/remind", requireAuth, requirePermission("inventory.adjust"), async (_req, res) => {
    try {
      res.json(await sendPartsReminders(h.partsReminderDays(), h.sendMail, h.publicBaseUrl()));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // --- Kundesøgning i e-conomic
  app.get("/api/economic/customers/search", requireAuth, async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json([]);
    try {
      res.json(await h.economicCustomerSearch(q));
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });
}

/** Daglig rykkermail til teknikere (samme klokkeslæt som advarselsmailen). Kun én gang pr. dag. */
export function startPartsReminderTimer(opts: { enabled: () => boolean; hour: () => number; days: () => number; sendMail: SendMail; baseUrl: string }) {
  const tick = async () => {
    try {
      if (!opts.enabled()) return;
      const hour = Number(new Intl.DateTimeFormat("da-DK", { timeZone: "Europe/Copenhagen", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
      if (hour < opts.hour()) return;
      const claimed = await query(
        "UPDATE operations_settings SET last_parts_reminder_date=(now() AT TIME ZONE 'Europe/Copenhagen')::date WHERE id=1 AND (last_parts_reminder_date IS NULL OR last_parts_reminder_date < (now() AT TIME ZONE 'Europe/Copenhagen')::date) RETURNING id",
      );
      if (!claimed.rowCount) return;
      await sendPartsReminders(opts.days(), opts.sendMail, opts.baseUrl);
    } catch (error) {
      console.error("Rykker for dele fejlede", error);
    }
  };
  const timer = setInterval(() => void tick(), 10 * 60_000);
  timer.unref();
  void tick();
}
