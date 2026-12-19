// Udvidelser til csm2026: firmaoplysninger, logistik (luk sager, dagens forsendelser),
// overførsler med "undervejs", fejlsøgningsflows, servicebulletiner m.m.
import type { Express } from "express";
import { pool, query } from "./db.js";
import { requireAuth, requirePermission } from "./auth.js";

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
}

type PdfHelpers = {
  pdfBuffer: (build: (doc: PDFKit.PDFDocument) => void) => Promise<Buffer>;
  pdfTitle: (doc: PDFKit.PDFDocument, title: string, subtitle: string) => void;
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

  // Dubletadvarsel ved oprettelse: åbne sager og sager lukket inden for 90 dage med samme serienr./IMEI
  app.get("/api/activities-serial-check", requireAuth, async (req, res) => {
    const serial = String(req.query.serial || "").replace(/[\s-]/g, "").toUpperCase();
    if (serial.length < 5) return res.json({ open: [], recent: [] });
    const r = await query(
      `SELECT a.id,a.status,a.closed,a.closed_at,a.created_at,a.vendor,a.product,a.close_code,
              COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ukendt kunde') customer_name
       FROM activities a LEFT JOIN customers c ON c.id=a.customer_id
       WHERE upper(regexp_replace(COALESCE(a.serial_number,''),'[\\s-]','','g'))=$1
         AND (NOT a.closed OR a.closed_at > now() - interval '90 days')
       ORDER BY a.closed, a.created_at DESC LIMIT 20`,
      [serial],
    );
    res.json({ open: r.rows.filter((x: any) => !x.closed), recent: r.rows.filter((x: any) => x.closed) });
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
       FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE a.id=$1`, [id])).rows[0];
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
  const dayQuery = (storeId: number | null, date: string, direction: string) =>
    query(`${shipmentSelect}
      WHERE sh.status IN ('Afsendt','Leveret') AND ($1::int IS NULL OR st.id=$1)
        AND (sh.shipped_at AT TIME ZONE 'Europe/Copenhagen')::date=$2::date
        AND ($3='' OR sh.direction=$3)
      ORDER BY sh.carrier NULLS LAST, sh.shipped_at`, [storeId, date, direction]);

  // Dagens forsendelser pr. afsenderbutik og dato
  app.get("/api/logistics/shipments", requireAuth, async (req, res) => {
    const storeId = validId(req.query.store_id), date = isoDate(req.query.date);
    const direction = ["Udgående", "Indgående", "Retur"].includes(String(req.query.direction)) ? String(req.query.direction) : "";
    res.json({ date, rows: (await dayQuery(storeId, date, direction)).rows });
  });
  // Find pakkeseddel (trackingnr., forsendelsesnr., sagsnr. eller modtager)
  app.get("/api/logistics/shipments/search", requireAuth, async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) return res.json([]);
    const compact = q.replace(/\s/g, "");
    const r = await query(`${shipmentSelect}
      WHERE replace(COALESCE(sh.tracking_number,''),' ','') ILIKE $1 OR sh.shipment_number ILIKE $1
         OR sh.activity_id::text=$2 OR sh.recipient_name ILIKE $3
      ORDER BY sh.created_at DESC LIMIT 100`, [`%${compact}%`, compact.replace(/^#/, ""), `%${q}%`]);
    res.json(r.rows);
  });
  // Kvitteringsliste til fragtførerens underskrift
  app.get("/api/logistics/shipments/day.pdf", requireAuth, async (req, res) => {
    const storeId = validId(req.query.store_id), date = isoDate(req.query.date);
    const rows = (await dayQuery(storeId, date, "Udgående")).rows;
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

export { pool };
