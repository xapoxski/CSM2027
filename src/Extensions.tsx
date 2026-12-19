// Udvidelser til csm2026: firmaoplysninger, logistik m.m.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Building2, Check, CircleAlert, ImagePlus, Trash2 } from "lucide-react";
import { api } from "./api";

// ---------------------------------------------------------------------------
// Fælles småkomponenter (samme CSS-klasser som App.tsx)
// ---------------------------------------------------------------------------
export function XButton({
  children,
  kind = "primary",
  ...props
}: { children: ReactNode; kind?: "primary" | "secondary" | "ghost" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`button ${kind}`} {...props}>
      {children}
    </button>
  );
}
export function XField({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Notice({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error && (
        <div className="error">
          <CircleAlert />
          {error}
        </div>
      )}
      {notice && (
        <div className="success-note">
          <Check />
          {notice}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Firmaoplysninger
// ---------------------------------------------------------------------------
export type PublicCompany = { company_name: string; slogan?: string | null; logo_data?: string | null };
let companyPromise: Promise<PublicCompany> | null = null;
const companyListeners = new Set<(c: PublicCompany) => void>();
const fallbackCompany: PublicCompany = { company_name: "FixPhone", slogan: "Service & reparation" };
function loadCompany(force = false) {
  if (!companyPromise || force)
    companyPromise = api<PublicCompany>("/public/company").catch(() => fallbackCompany);
  return companyPromise;
}
/** Firmanavn, slogan og logo til sidemenu, login og portaler. */
export function useCompany(): PublicCompany {
  const [c, setC] = useState<PublicCompany>(fallbackCompany);
  useEffect(() => {
    let alive = true;
    loadCompany().then((x) => alive && setC(x));
    companyListeners.add(setC);
    return () => {
      alive = false;
      companyListeners.delete(setC);
    };
  }, []);
  return c;
}
async function publishCompany() {
  const c = await loadCompany(true);
  companyListeners.forEach((fn) => fn(c));
}

export function CompanyLogo({ size = 22 }: { size?: number }) {
  const c = useCompany();
  if (!c.logo_data) return null;
  return <img src={c.logo_data} alt="" style={{ width: size, height: size, objectFit: "contain" }} />;
}

export function CompanySettings() {
  const [f, setF] = useState<any>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [saving, setSaving] = useState(false);
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  useEffect(() => {
    api("/company")
      .then(setF)
      .catch((e) => setError(e.message));
  }, []);
  function pickLogo(file?: File) {
    setError("");
    if (!file) return;
    if (!/^image\/(png|jpe?g)$/.test(file.type)) return setError("Logoet skal være en PNG- eller JPG-fil");
    if (file.size > 1024 * 1024) return setError("Logoet må højst fylde 1 MB");
    const reader = new FileReader();
    reader.onload = () => set("logo_data", reader.result);
    reader.readAsDataURL(file);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    try {
      setF(await api("/company", { method: "PUT", body: JSON.stringify(f) }));
      setNotice("Firmaoplysningerne er gemt og bruges nu på fakturaer, prisoverslag, rapporter og bonner.");
      await publishCompany();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  if (!f)
    return (
      <section className="card activity-card">
        <div className="card-head">
          <div>
            <h2>Firmaoplysninger</h2>
            <p>{error || "Henter…"}</p>
          </div>
          <Building2 />
        </div>
      </section>
    );
  const input = (k: string, props: any = {}) => <input value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)} {...props} />;
  return (
    <section className="card activity-card company-settings">
      <div className="card-head">
        <div>
          <h2>Firmaoplysninger</h2>
          <p>Firmaets identitet. Bruges i sidemenuen, på login-siden, i kunde- og partnerportalen samt på fakturaer, prisoverslag, rapporter og bonner.</p>
        </div>
        <Building2 />
      </div>
      <form onSubmit={save}>
        <div className="form-grid">
          <XField label="Firmanavn">{input("company_name", { required: true, maxLength: 120 })}</XField>
          <XField label="Slogan / undertitel">{input("slogan", { maxLength: 120 })}</XField>
          <XField label="CVR-nr.">{input("vat_number", { inputMode: "numeric", placeholder: "8 cifre" })}</XField>
          <XField label="Hjemmeside">{input("website", { placeholder: "www.example.dk" })}</XField>
          <XField label="Adresse" wide>{input("street")}</XField>
          <XField label="Postnummer">{input("postal_code", { inputMode: "numeric" })}</XField>
          <XField label="By">{input("city")}</XField>
          <XField label="Land">{input("country")}</XField>
          <XField label="Telefon">{input("phone", { type: "tel" })}</XField>
          <XField label="E-mail" wide>{input("email", { type: "email" })}</XField>
          <XField label="Bank">{input("bank_name", { placeholder: "Banknavn" })}</XField>
          <XField label="Reg.nr.">{input("bank_reg", { inputMode: "numeric" })}</XField>
          <XField label="Kontonr.">{input("bank_account", { inputMode: "numeric" })}</XField>
          <XField label="Betalingsfrist (dage)">{input("payment_terms_days", { type: "number", min: 0, max: 120 })}</XField>
          <XField label="IBAN">{input("iban")}</XField>
          <XField label="SWIFT/BIC">{input("swift")}</XField>
          <XField label="Fodtekst på fakturaer" wide>
            <textarea rows={3} value={f.invoice_footer ?? ""} onChange={(e) => set("invoice_footer", e.target.value)} placeholder="F.eks. betingelser, reklamationsret eller hilsen" />
          </XField>
          <div className="field wide company-logo-field">
            <span>Logo (PNG eller JPG, maks. 1 MB)</span>
            <div>
              <div className="company-logo-preview">{f.logo_data ? <img src={f.logo_data} alt="Logo" /> : <small>Intet logo</small>}</div>
              <label className="button secondary">
                <ImagePlus />
                Vælg logo
                <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => pickLogo(e.target.files?.[0])} />
              </label>
              {f.logo_data && (
                <XButton type="button" kind="ghost" onClick={() => set("logo_data", null)}>
                  <Trash2 />
                  Fjern logo
                </XButton>
              )}
            </div>
          </div>
        </div>
        <div className="company-actions">
          <Notice error={error} notice={notice} />
          <XButton disabled={saving}>{saving ? "Gemmer…" : "Gem firmaoplysninger"}</XButton>
        </div>
      </form>
    </section>
  );
}

/** Firmanavn som JSX-tekst. */
export function CompanyName() {
  return <>{useCompany().company_name}</>;
}
export function CompanySlogan({ fallback = "Service & reparation" }: { fallback?: string }) {
  return <>{useCompany().slogan || fallback}</>;
}
/** Logo hvis uploadet, ellers det medsendte ikon. */
export function CompanyMark({ children }: { children: ReactNode }) {
  const c = useCompany();
  return c.logo_data ? <img src={c.logo_data} alt="" className="company-mark-img" /> : <>{children}</>;
}
/** Synkront firmanavn til document.title o.l. (efter første indlæsning). */
let lastCompanyName = "FixPhone";
loadCompany().then((c) => (lastCompanyName = c.company_name));
export const companyNameSync = () => lastCompanyName;
