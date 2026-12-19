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

export function registerExtensionRoutes(app: Express) {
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
}

export { pool };
