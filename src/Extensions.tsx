// Udvidelser til csm2026: firmaoplysninger, logistik m.m.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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

// ---------------------------------------------------------------------------
// Logistik: Luk sager (scan), Dagens forsendelser, Find pakkeseddel
// ---------------------------------------------------------------------------
const CLOSE_CODES = ["Repareret", "Ombyttet", "Ingen fejl fundet", "Afvist af kunde", "Kan ikke repareres", "Krediteret", "Annulleret"];
type Remark = { text: string; tone: "ok" | "warn" | "err" };
const lsGet = (k: string, d: string) => {
  try {
    return localStorage.getItem(k) ?? d;
  } catch {
    return d;
  }
};
const lsSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
const today = () => new Date().toLocaleDateString("sv-SE");
const dt = (v?: string) => (v ? new Date(v).toLocaleString("da-DK", { dateStyle: "short", timeStyle: "short" }) : "—");

function CloseScan({ openActivity }: { openActivity: (id: number) => void }) {
  const [caseNo, setCaseNo] = useState(""),
    [serial, setSerial] = useState(""),
    [closeCode, setCloseCode] = useState(lsGet("csm.close.code", "Repareret")),
    [label, setLabel] = useState(lsGet("csm.close.label", "0") === "1"),
    [report, setReport] = useState(lsGet("csm.close.report", "uden")),
    [busy, setBusy] = useState(false),
    [remarks, setRemarks] = useState<Remark[]>([]),
    [lastId, setLastId] = useState<number>(),
    [log, setLog] = useState<{ id: number; text: string; ok: boolean; at: string }[]>([]);
  const caseRef = useRef<HTMLInputElement>(null),
    serialRef = useRef<HTMLInputElement>(null);
  useEffect(() => caseRef.current?.focus(), []);
  async function run(confirmNew = false) {
    if (busy) return;
    setBusy(true);
    lsSet("csm.close.code", closeCode);
    lsSet("csm.close.label", label ? "1" : "0");
    lsSet("csm.close.report", report);
    // Åbn udskriftsvinduer synkront, så pop-up-blokering ikke rammer
    const wReport = report ? window.open("about:blank", "_blank") : null;
    const wLabel = label ? window.open("about:blank", "_blank") : null;
    const out: Remark[] = [];
    try {
      const prep = await api<any>("/logistics/close-scan/prepare", {
        method: "POST",
        body: JSON.stringify({ activity_id: caseNo, serial, confirm_new_serial: confirmNew }),
      });
      const a = prep.activity;
      await api(`/activities/${a.id}/status`, {
        method: "POST",
        body: JSON.stringify({ status: "Afsluttet", close_code: closeCode, queue: a.queue, priority: a.priority, note: "Lukket via scanning i Logistik" }),
      });
      out.push({ text: `Sag ${a.id} er lukket (${closeCode})`, tone: "ok" });
      prep.messages.forEach((m: any) => out.push({ text: m.text, tone: m.tone }));
      if (wReport) {
        wReport.location.href = `/api/activities/${a.id}/report.pdf?type=service&prices=${report === "med" ? 1 : 0}`;
        out.push({ text: `Servicerapport ${report} pris sendt til udskrift`, tone: "ok" });
      }
      if (wLabel) {
        wLabel.location.href = `/api/activities/${a.id}/label.print`;
        out.push({ text: "Label sendt til udskrift", tone: "ok" });
      }
      if ((report && !wReport) || (label && !wLabel)) out.push({ text: "Browseren blokerede udskriftsvinduet – tillad pop-ups for CSM", tone: "warn" });
      setLastId(a.id);
      setLog((l) => [{ id: a.id, text: `${a.customer_name} · ${[a.vendor, a.product].filter(Boolean).join(" ")}`, ok: true, at: new Date().toISOString() }, ...l].slice(0, 25));
      setCaseNo("");
      setSerial("");
      setTimeout(() => caseRef.current?.focus(), 0);
    } catch (e: any) {
      wReport?.close();
      wLabel?.close();
      if (/men der er scannet/.test(e.message) && window.confirm(`${e.message}.\n\nEr enheden ombyttet? Tryk OK for at registrere det nye serienr. og lukke sagen.`)) {
        setBusy(false);
        return run(true);
      }
      out.push({ text: e.message, tone: "err" });
      setTimeout(() => serialRef.current?.select(), 0);
    } finally {
      setRemarks(out);
      setBusy(false);
    }
  }
  const allOk = remarks.length > 0 && remarks.every((r) => r.tone !== "err");
  return (
    <div className="scan-layout">
      <form
        className="card scan-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <p className="scan-help">Indtast eller scan stregkoder på sagsnr. og serienr./IMEI. Enter i sagsfeltet hopper videre til serienummer.</p>
        <XField label="Sag">
          <input
            ref={caseRef}
            value={caseNo}
            onChange={(e) => setCaseNo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                serialRef.current?.focus();
              }
            }}
            placeholder="Scan sagsnummer"
            autoComplete="off"
            inputMode="numeric"
          />
        </XField>
        <XField label="Serienr. / IMEI">
          <input ref={serialRef} value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Scan serienr./IMEI" autoComplete="off" />
        </XField>
        <XField label="Lukkekode">
          <select value={closeCode} onChange={(e) => setCloseCode(e.target.value)}>
            {CLOSE_CODES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </XField>
        <label className="scan-check">
          <input type="checkbox" checked={label} onChange={(e) => setLabel(e.target.checked)} /> Udskriv label
        </label>
        <div className="scan-radio">
          <span>Udskriv servicerapport</span>
          {[
            ["uden", "uden pris"],
            ["med", "med pris"],
            ["", "ingen"],
          ].map(([v, t]) => (
            <label key={v}>
              <input type="radio" name="report" checked={report === v} onChange={() => setReport(v)} /> {t}
            </label>
          ))}
        </div>
        <XButton disabled={busy || !caseNo.trim() || !serial.trim()}>{busy ? "Lukker…" : "Luk sag"}</XButton>
      </form>
      <section className="scan-remarks">
        <h2>Bemærkninger</h2>
        {!remarks.length && <p className="scan-idle">Klar til scanning…</p>}
        {remarks.map((r, n) => (
          <div key={n} className={`scan-remark ${r.tone}`}>
            <span>{r.tone === "err" ? "✗" : r.tone === "warn" ? "!" : "✓"}</span>
            {r.text}
          </div>
        ))}
        {allOk && <div className="scan-smiley">😇</div>}
        {lastId && allOk && (
          <XButton kind="ghost" type="button" onClick={() => openActivity(lastId)}>
            Åbn sag #{lastId}
          </XButton>
        )}
        {log.length > 0 && (
          <div className="scan-log">
            <h3>Lukket i denne session ({log.length})</h3>
            {log.map((l) => (
              <button type="button" key={l.id + l.at} onClick={() => openActivity(l.id)}>
                <b>#{l.id}</b> {l.text} <small>{dt(l.at)}</small>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ShipmentTable({ rows, openActivity }: { rows: any[]; openActivity: (id: number) => void }) {
  if (!rows.length) return <p className="scan-idle">Ingen forsendelser fundet.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pakkeseddel / tracking</th>
            <th>Fragtfirma</th>
            <th>Retning</th>
            <th>Modtager</th>
            <th>Sag</th>
            <th>Butik</th>
            <th>Status</th>
            <th>Afsendt</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="mono">
                <b>{r.tracking_number || "—"}</b>
                <small>{r.shipment_number}</small>
              </td>
              <td>{[r.carrier, r.service].filter(Boolean).join(" · ") || "—"}</td>
              <td>{r.direction}</td>
              <td>
                {r.recipient_name || r.customer_name || "—"}
                <small>{[r.postal_code, r.city].filter(Boolean).join(" ")}</small>
              </td>
              <td>
                <button className="text-button" onClick={() => openActivity(r.activity_id)}>
                  #{r.activity_id}
                </button>
              </td>
              <td>{r.store_name || "—"}</td>
              <td>{r.status}</td>
              <td>{dt(r.shipped_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayShipments({ openActivity }: { openActivity: (id: number) => void }) {
  const [stores, setStores] = useState<any[]>([]),
    [storeId, setStoreId] = useState(lsGet("csm.ship.store", "")),
    [date, setDate] = useState(today()),
    [direction, setDirection] = useState("Udgående"),
    [rows, setRows] = useState<any[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    api<any[]>("/stores").then((s) => setStores(s.filter((x) => x.active !== false)));
  }, []);
  useEffect(() => {
    lsSet("csm.ship.store", storeId);
    api<any>(`/logistics/shipments?store_id=${storeId}&date=${date}&direction=${encodeURIComponent(direction)}`)
      .then((r) => {
        setRows(r.rows);
        setError("");
      })
      .catch((e) => setError(e.message));
  }, [storeId, date, direction]);
  const packages = rows.reduce((t, r) => t + Number(r.package_count || 1), 0);
  const storeName = stores.find((s) => String(s.id) === storeId)?.name;
  return (
    <section className="card activity-card">
      <div className="card-head">
        <div>
          <h2>Dagens forsendelser</h2>
          <p>
            Der er {date === today() ? "i dag" : `den ${new Date(date + "T12:00").toLocaleDateString("da-DK")}`} sendt <b>{packages}</b> pakke(r)
            {storeName ? ` fra ${storeName}` : ""}.
          </p>
        </div>
        <XButton kind="secondary" type="button" onClick={() => window.open(`/api/logistics/shipments/day.pdf?store_id=${storeId}&date=${date}`, "_blank")}>
          Udskriv kvitteringsliste
        </XButton>
      </div>
      <div className="form-grid logistics-filters">
        <XField label="Afsender (butik)">
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">Alle butikker</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </XField>
        <XField label="Dato">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} />
        </XField>
        <XField label="Retning">
          <select value={direction} onChange={(e) => setDirection(e.target.value)}>
            <option value="">Alle</option>
            <option>Udgående</option>
            <option>Indgående</option>
            <option>Retur</option>
          </select>
        </XField>
      </div>
      <Notice error={error} />
      <ShipmentTable rows={rows} openActivity={openActivity} />
    </section>
  );
}

function FindShipment({ openActivity }: { openActivity: (id: number) => void }) {
  const [q, setQ] = useState(""),
    [rows, setRows] = useState<any[]>(),
    [error, setError] = useState("");
  async function search(e?: FormEvent) {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    try {
      setRows(await api<any[]>(`/logistics/shipments/search?q=${encodeURIComponent(q.trim())}`));
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="card activity-card">
      <div className="card-head">
        <div>
          <h2>Find pakkeseddel</h2>
          <p>Søg på tracking-/pakkenummer (mellemrum ignoreres), forsendelsesnr., sagsnr. eller modtager.</p>
        </div>
      </div>
      <form className="logistics-search" onSubmit={search}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Scan eller skriv pakkenummer…" />
        <XButton disabled={q.trim().length < 2}>Søg</XButton>
      </form>
      <Notice error={error} />
      {rows && <ShipmentTable rows={rows} openActivity={openActivity} />}
    </section>
  );
}

export function LogisticsPage({ openActivity }: { openActivity: (id: number) => void }) {
  const [tab, setTab] = useState(lsGet("csm.logistics.tab", "close"));
  const tabs: [string, string][] = [
    ["close", "Luk sager"],
    ["day", "Dagens forsendelser"],
    ["find", "Find pakkeseddel"],
  ];
  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">LOGISTIK</span>
          <h1>Logistik</h1>
          <p>Luk sager med scanner, følg dagens forsendelser og find pakkesedler.</p>
        </div>
      </div>
      <div className="logistics-tabs">
        {tabs.map(([k, t]) => (
          <button
            key={k}
            className={tab === k ? "active" : ""}
            onClick={() => {
              setTab(k);
              lsSet("csm.logistics.tab", k);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "close" ? <CloseScan openActivity={openActivity} /> : tab === "day" ? <DayShipments openActivity={openActivity} /> : <FindShipment openActivity={openActivity} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Dubletadvarsel ved oprettelse
// ---------------------------------------------------------------------------
export function SerialDuplicateWarning({ serial, warrantyParentId, onWarranty }: { serial: string; warrantyParentId?: number | null; onWarranty?: (parentId: number | null) => void }) {
  const [hits, setHits] = useState<{ open: any[]; recent: any[]; warranty_months?: number }>({ open: [], recent: [] });
  useEffect(() => {
    const clean = serial.replace(/[\s-]/g, "");
    if (clean.length < 5) return setHits({ open: [], recent: [] });
    const t = setTimeout(() => {
      api<any>(`/activities-serial-check?serial=${encodeURIComponent(clean)}`)
        .then(setHits)
        .catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [serial]);
  if (!hits.open.length && !hits.recent.length) return null;
  const link = (x: any, n: number) =>
    x.other_store ? (
      <span key={`o${n}`} className="duplicate-other">
        Sag i {x.store_name} · {[x.vendor, x.product].filter(Boolean).join(" ")} · {x.closed ? `lukket ${new Date(x.closed_at).toLocaleDateString("da-DK")}` : x.status} – kontakt butikken
      </span>
    ) : (
    <a key={x.id} href={`/sag/${x.id}`} target="_blank" rel="noreferrer">
      #{x.id} · {x.customer_name} · {[x.vendor, x.product].filter(Boolean).join(" ")} · {x.closed ? `lukket ${new Date(x.closed_at).toLocaleDateString("da-DK")}${x.close_code ? ` (${x.close_code})` : ""}` : x.status}
    </a>
    );
  return (
    <div className={`field wide duplicate-warning ${hits.open.length ? "open" : ""}`}>
      <b>{hits.open.length ? `Der findes allerede ${hits.open.length} åben sag(er) på dette serienr./IMEI` : hits.recent.some((x: any) => x.within_warranty) ? `Enheden er repareret inden for reklamationsperioden (${hits.warranty_months} mdr.)` : "Enheden har været inde inden for de seneste 90 dage"}</b>
      <small>{hits.open.length ? "Overvej at genbruge den åbne sag i stedet for at oprette en ny." : "Tjek om der er tale om en reklamation på en tidligere reparation."}</small>
      {[...hits.open, ...hits.recent].map(link)}
      {onWarranty && hits.recent.filter((x: any) => x.within_warranty && x.id).slice(0, 3).map((x: any) =>
        warrantyParentId === x.id ? (
          <span key={`w${x.id}`} className="warranty-chosen">
            <Check /> Oprettes som reklamation på sag #{x.id} (afregning: Garanti/Reklamation)
            <button type="button" className="link-button" onClick={() => onWarranty(null)}>Fortryd</button>
          </span>
        ) : (
          <button key={`w${x.id}`} type="button" className="button secondary warranty-button" onClick={() => onWarranty(x.id)}>
            Opret som reklamation på sag #{x.id}
          </button>
        ),
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fejlsøgningsflows ("Spørge Jørgen")
// ---------------------------------------------------------------------------
type FlowStep = { id: number; title: string; text?: string; yes_step_id?: number; no_step_id?: number; next_step_id?: number; is_result: boolean };
export function TroubleshootingPanel({ activityId, onSaved }: { activityId: number; onSaved: () => void }) {
  const [flows, setFlows] = useState<any[]>([]),
    [flow, setFlow] = useState<any>(),
    [path, setPath] = useState<{ step_id: number; title: string; answer: string }[]>([]),
    [current, setCurrent] = useState<FlowStep>(),
    [note, setNote] = useState(""),
    [runs, setRuns] = useState<any[]>([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const loadRuns = () => api<any[]>(`/activities/${activityId}/troubleshooting-runs`).then(setRuns).catch(() => {});
  useEffect(() => {
    api<any[]>("/troubleshooting/flows").then(setFlows).catch((e) => setError(e.message));
    void loadRuns();
  }, [activityId]);
  const steps = new Map<number, FlowStep>((flow?.steps || []).map((x: FlowStep) => [x.id, x]));
  async function start(id: string) {
    setError("");
    setNotice("");
    setPath([]);
    setNote("");
    if (!id) return setFlow(undefined);
    const f = await api<any>(`/troubleshooting/flows/${id}`);
    setFlow(f);
    setCurrent(f.steps.find((x: FlowStep) => x.id === f.start_step_id));
  }
  function answer(a: "Ja" | "Nej" | "Næste") {
    if (!current) return;
    const nextId = a === "Ja" ? current.yes_step_id : a === "Nej" ? current.no_step_id : current.next_step_id;
    if (!nextId) return;
    setPath((p) => [...p, { step_id: current.id, title: current.title, answer: a }]);
    setCurrent(steps.get(nextId));
  }
  function back() {
    const last = path[path.length - 1];
    if (!last) return;
    setPath((p) => p.slice(0, -1));
    setCurrent(steps.get(last.step_id));
  }
  async function save() {
    setError("");
    try {
      await api("/troubleshooting/runs", { method: "POST", body: JSON.stringify({ flow_id: flow.id, activity_id: activityId, path, note }) });
      setNotice("Fejlsøgningen er gemt i sagens historik.");
      setFlow(undefined);
      setCurrent(undefined);
      setPath([]);
      await loadRuns();
      onSaved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <section className="info-card troubleshooting">
      <div className="card-head">
        <div>
          <h2>Fejlsøgning</h2>
          <p>Følg et fejlsøgningsflow trin for trin. Forløb og resultat gemmes i sagens historik.</p>
        </div>
      </div>
      <div className="ts-start">
        <select value={flow?.id || ""} onChange={(e) => start(e.target.value)}>
          <option value="">Vælg fejlsøgningsflow…</option>
          {flows.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
              {f.vendor ? ` · ${f.vendor}` : ""}
            </option>
          ))}
        </select>
      </div>
      <Notice error={error} notice={notice} />
      {flow && current && (
        <div className={`ts-step ${current.is_result ? "result" : ""}`}>
          {path.length > 0 && (
            <ol className="ts-path">
              {path.map((p, n) => (
                <li key={n}>
                  {p.title} <b>→ {p.answer}</b>
                </li>
              ))}
            </ol>
          )}
          <span className="kicker">{current.is_result ? "RESULTAT" : `TRIN ${path.length + 1}`}</span>
          <h3>{current.title}</h3>
          {current.text && <p>{current.text}</p>}
          {current.is_result ? (
            <>
              <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Egen bemærkning (valgfri)" />
              <div className="ts-actions">
                <XButton kind="ghost" type="button" onClick={back}>
                  ← Tilbage
                </XButton>
                <XButton type="button" onClick={save}>
                  Gem i sagen
                </XButton>
              </div>
            </>
          ) : (
            <div className="ts-actions">
              {path.length > 0 && (
                <XButton kind="ghost" type="button" onClick={back}>
                  ← Tilbage
                </XButton>
              )}
              {current.yes_step_id && (
                <XButton type="button" onClick={() => answer("Ja")}>
                  Ja
                </XButton>
              )}
              {current.no_step_id && (
                <XButton kind="secondary" type="button" onClick={() => answer("Nej")}>
                  Nej
                </XButton>
              )}
              {current.next_step_id && (
                <XButton kind="secondary" type="button" onClick={() => answer("Næste")}>
                  Næste →
                </XButton>
              )}
            </div>
          )}
        </div>
      )}
      {runs.length > 0 && (
        <div className="ts-runs">
          <h3>Tidligere fejlsøgning på sagen</h3>
          {runs.map((r) => (
            <details key={r.id}>
              <summary>
                <b>{r.flow_name}</b> · {r.result_title} <small>{dt(r.created_at)} · {r.user_name}</small>
              </summary>
              <ol>
                {r.path.map((p: any, n: number) => (
                  <li key={n}>
                    {p.title} <b>→ {p.answer}</b>
                  </li>
                ))}
              </ol>
              {r.result_text && <p className="ts-result-text">{r.result_text}</p>}
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

type EditStep = { key: string; title: string; text: string; yes: string; no: string; next: string; result: boolean };
let stepCounter = 0;
const newKey = () => `n${Date.now().toString(36)}${stepCounter++}`;
function FlowEditor({ id, close, saved }: { id?: number; close: () => void; saved: () => void }) {
  const [f, setF] = useState<any>({ name: "", description: "", vendor: "", active: true, start_key: "" }),
    [steps, setSteps] = useState<EditStep[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    if (!id) {
      const k1 = newKey(), k2 = newKey(), k3 = newKey();
      setSteps([
        { key: k1, title: "", text: "", yes: k2, no: k3, next: "", result: false },
        { key: k2, title: "Resultat: ", text: "", yes: "", no: "", next: "", result: true },
        { key: k3, title: "Resultat: ", text: "", yes: "", no: "", next: "", result: true },
      ]);
      setF((x: any) => ({ ...x, start_key: k1 }));
      return;
    }
    api<any>(`/troubleshooting/flows/${id}`).then((x) => {
      setF({ name: x.name, description: x.description || "", vendor: x.vendor || "", active: x.active, start_key: String(x.start_step_id || "") });
      setSteps(
        x.steps.map((st: any) => ({
          key: String(st.id),
          title: st.title,
          text: st.text || "",
          yes: st.yes_step_id ? String(st.yes_step_id) : "",
          no: st.no_step_id ? String(st.no_step_id) : "",
          next: st.next_step_id ? String(st.next_step_id) : "",
          result: st.is_result,
        })),
      );
    });
  }, [id]);
  const upd = (key: string, patch: Partial<EditStep>) => setSteps((s) => s.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const remove = (key: string) =>
    setSteps((s) => s.filter((x) => x.key !== key).map((x) => ({ ...x, yes: x.yes === key ? "" : x.yes, no: x.no === key ? "" : x.no, next: x.next === key ? "" : x.next })));
  const label = (k: string) => {
    const n = steps.findIndex((x) => x.key === k);
    return n < 0 ? "" : `${n + 1}. ${steps[n].title || "(uden titel)"}`;
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(id ? `/troubleshooting/flows/${id}` : "/troubleshooting/flows", { method: id ? "PUT" : "POST", body: JSON.stringify({ ...f, steps }) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const target = (st: EditStep, k: "yes" | "no" | "next", text: string) => (
    <label>
      <span>{text}</span>
      <select value={st[k]} onChange={(e) => upd(st.key, { [k]: e.target.value } as any)} disabled={st.result}>
        <option value="">—</option>
        {steps
          .filter((x) => x.key !== st.key)
          .map((x) => (
            <option key={x.key} value={x.key}>
              {label(x.key)}
            </option>
          ))}
      </select>
    </label>
  );
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal flow-editor" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">FEJLSØGNINGSFLOW</span>
            <h2>{id ? "Rediger flow" : "Nyt flow"}</h2>
          </div>
          <button type="button" onClick={close}>
            ✕
          </button>
        </div>
        <div className="form-grid">
          <XField label="Navn">
            <input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Fx Telefonen tænder ikke" />
          </XField>
          <XField label="Fabrikat (valgfri)">
            <input value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} placeholder="Fx Apple" />
          </XField>
          <XField label="Beskrivelse" wide>
            <input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </XField>
          <XField label="Starttrin">
            <select value={f.start_key} onChange={(e) => setF({ ...f, start_key: e.target.value })}>
              {steps.map((x) => (
                <option key={x.key} value={x.key}>
                  {label(x.key)}
                </option>
              ))}
            </select>
          </XField>
          <label className="field">
            <span>Status</span>
            <select value={f.active ? "1" : "0"} onChange={(e) => setF({ ...f, active: e.target.value === "1" })}>
              <option value="1">Aktiv</option>
              <option value="0">Inaktiv</option>
            </select>
          </label>
        </div>
        <div className="flow-steps">
          {steps.map((st, n) => (
            <div key={st.key} className={`flow-step ${st.result ? "result" : ""}`}>
              <div className="flow-step-head">
                <b>{n + 1}</b>
                <input required value={st.title} onChange={(e) => upd(st.key, { title: e.target.value })} placeholder={st.result ? "Resultat: …" : "Spørgsmål"} />
                <label className="flow-result-toggle">
                  <input type="checkbox" checked={st.result} onChange={(e) => upd(st.key, { result: e.target.checked })} /> Resultat
                </label>
                <button type="button" className="text-button" onClick={() => remove(st.key)} disabled={steps.length < 2}>
                  Slet
                </button>
              </div>
              <textarea rows={2} value={st.text} onChange={(e) => upd(st.key, { text: e.target.value })} placeholder={st.result ? "Anbefalet handling" : "Forklaring / hvad skal teknikeren tjekke?"} />
              {!st.result && (
                <div className="flow-targets">
                  {target(st, "yes", "Ja →")}
                  {target(st, "no", "Nej →")}
                  {target(st, "next", "Næste →")}
                </div>
              )}
            </div>
          ))}
          <XButton kind="secondary" type="button" onClick={() => setSteps((s) => [...s, { key: newKey(), title: "", text: "", yes: "", no: "", next: "", result: false }])}>
            + Tilføj trin
          </XButton>
        </div>
        <Notice error={error} />
        <div className="modal-actions">
          <XButton type="button" kind="ghost" onClick={close}>
            Annuller
          </XButton>
          <XButton>Gem flow</XButton>
        </div>
      </form>
    </div>
  );
}

export function TroubleshootingSettings() {
  const [flows, setFlows] = useState<any[]>([]),
    [editing, setEditing] = useState<number | "new">();
  const load = () => api<any[]>("/troubleshooting/flows?all=1").then(setFlows);
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="card activity-card">
      <div className="card-head">
        <div>
          <h2>Fejlsøgningsflows (“Spørge Jørgen”)</h2>
          <p>Beslutningstræer med Ja/Nej-spørgsmål, som teknikere kan følge under fanen Fejlsøgning på en sag.</p>
        </div>
        <XButton onClick={() => setEditing("new")}>+ Nyt flow</XButton>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Flow</th>
              <th>Fabrikat</th>
              <th>Trin</th>
              <th>Brugt</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {flows.map((f) => (
              <tr key={f.id}>
                <td>
                  <b>{f.name}</b>
                  <small>{f.description}</small>
                </td>
                <td>{f.vendor || "Alle"}</td>
                <td>{f.step_count}</td>
                <td>{f.run_count} gange</td>
                <td>{f.active ? "Aktiv" : "Inaktiv"}</td>
                <td>
                  <XButton kind="ghost" onClick={() => setEditing(f.id)}>
                    Rediger
                  </XButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <FlowEditor
          id={editing === "new" ? undefined : editing}
          close={() => setEditing(undefined)}
          saved={() => {
            setEditing(undefined);
            void load();
          }}
        />
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Servicebulletiner og nyheder
// ---------------------------------------------------------------------------
const sevTone: Record<string, string> = { Info: "info", Vigtig: "warn", Kritisk: "crit" };
function BulletinItem({ b, onRead }: { b: any; onRead: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <article className={`bulletin ${sevTone[b.severity] || "info"} ${b.is_read ? "read" : "unread"}`}>
      <button
        type="button"
        onClick={() => {
          setOpen(!open);
          if (!b.is_read) onRead(b.id);
        }}
      >
        <span className="bulletin-meta">
          {b.pinned && "📌 "}
          {b.category} · {b.severity}
          {b.vendor ? ` · ${b.vendor}${b.product ? " " + b.product : ""}` : ""} · {new Date(b.valid_from).toLocaleDateString("da-DK")}
        </span>
        <b>{b.title}</b>
        {!b.is_read && <i className="bulletin-dot">Ny</i>}
      </button>
      {open && (
        <div className="bulletin-body">
          {b.body}
          <small>— {b.author || "Administrator"}</small>
        </div>
      )}
    </article>
  );
}
export function BulletinBoard({ vendor, product, title = "Nyheder og servicebulletiner", onlyService = false }: { vendor?: string; product?: string; title?: string; onlyService?: boolean }) {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    const qs = new URLSearchParams();
    if (vendor) qs.set("vendor", vendor);
    if (product) qs.set("product", product);
    api<any[]>(`/bulletins?${qs}`)
      .then((x) => setItems(onlyService ? x.filter((b) => b.category !== "Nyhed") : x))
      .catch(() => {});
  }, [vendor, product, onlyService]);
  const read = (id: number) => {
    setItems((x) => x.map((b) => (b.id === id ? { ...b, is_read: true } : b)));
    void api(`/bulletins/${id}/read`, { method: "POST" }).catch(() => {});
  };
  if (!items.length) return null;
  const unread = items.filter((b) => !b.is_read).length;
  return (
    <section className="card bulletin-board">
      <div className="card-head">
        <div>
          <h2>{title}</h2>
          <p>{unread ? `${unread} ulæst${unread === 1 ? "" : "e"}` : "Alle læst"} · klik for at læse</p>
        </div>
      </div>
      <div className="bulletin-list">
        {items.map((b) => (
          <BulletinItem key={b.id} b={b} onRead={read} />
        ))}
      </div>
    </section>
  );
}
function BulletinDialog({ b, close, saved }: { b?: any; close: () => void; saved: () => void }) {
  const [f, setF] = useState<any>(
      b ? { ...b, valid_from: b.valid_from?.slice(0, 10), valid_to: b.valid_to?.slice(0, 10) || "" } : { category: "Nyhed", severity: "Info", active: true, pinned: false, valid_from: today(), valid_to: "" },
    ),
    [error, setError] = useState("");
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api(b ? `/bulletins/${b.id}` : "/bulletins", { method: b ? "PUT" : "POST", body: JSON.stringify(f) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal wide-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">OPSLAG</span>
            <h2>{b ? "Rediger opslag" : "Nyt opslag"}</h2>
          </div>
          <button type="button" onClick={close}>
            ✕
          </button>
        </div>
        <div className="form-grid">
          <XField label="Titel" wide>
            <input required value={f.title || ""} onChange={(e) => set("title", e.target.value)} />
          </XField>
          <XField label="Kategori">
            <select value={f.category} onChange={(e) => set("category", e.target.value)}>
              <option>Nyhed</option>
              <option>Servicebulletin</option>
              <option>Procedure</option>
            </select>
          </XField>
          <XField label="Vigtighed">
            <select value={f.severity} onChange={(e) => set("severity", e.target.value)}>
              <option>Info</option>
              <option>Vigtig</option>
              <option>Kritisk</option>
            </select>
          </XField>
          <XField label="Fabrikat (vises på sager med dette fabrikat)">
            <input value={f.vendor || ""} onChange={(e) => set("vendor", e.target.value)} placeholder="Fx Apple" />
          </XField>
          <XField label="Produkt/model (valgfri)">
            <input value={f.product || ""} onChange={(e) => set("product", e.target.value)} placeholder="Fx iPhone 13" />
          </XField>
          <XField label="Gyldig fra">
            <input type="date" value={f.valid_from || ""} onChange={(e) => set("valid_from", e.target.value)} />
          </XField>
          <XField label="Gyldig til (valgfri)">
            <input type="date" value={f.valid_to || ""} onChange={(e) => set("valid_to", e.target.value)} />
          </XField>
          <XField label="Tekst" wide>
            <textarea required rows={8} value={f.body || ""} onChange={(e) => set("body", e.target.value)} />
          </XField>
          <label className="scan-check">
            <input type="checkbox" checked={!!f.pinned} onChange={(e) => set("pinned", e.target.checked)} /> Fastgjort øverst
          </label>
          <label className="scan-check">
            <input type="checkbox" checked={f.active !== false} onChange={(e) => set("active", e.target.checked)} /> Aktiv
          </label>
        </div>
        <Notice error={error} />
        <div className="modal-actions">
          <XButton type="button" kind="ghost" onClick={close}>
            Annuller
          </XButton>
          <XButton>Gem opslag</XButton>
        </div>
      </form>
    </div>
  );
}
export function BulletinSettings() {
  const [items, setItems] = useState<any[]>([]),
    [editing, setEditing] = useState<any>();
  const load = () => api<any[]>("/bulletins/all").then(setItems);
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="card activity-card">
      <div className="card-head">
        <div>
          <h2>Nyheder og servicebulletiner</h2>
          <p>Opslag til medarbejderne. Servicebulletiner med fabrikat vises også under Fejlsøgning på sager med samme fabrikat.</p>
        </div>
        <XButton onClick={() => setEditing({})}>+ Nyt opslag</XButton>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Titel</th>
              <th>Kategori</th>
              <th>Fabrikat</th>
              <th>Gyldig</th>
              <th>Læst af</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((b) => (
              <tr key={b.id}>
                <td>
                  <b>
                    {b.pinned ? "📌 " : ""}
                    {b.title}
                  </b>
                  <small>{b.severity}</small>
                </td>
                <td>{b.category}</td>
                <td>{[b.vendor, b.product].filter(Boolean).join(" ") || "Alle"}</td>
                <td>
                  {new Date(b.valid_from).toLocaleDateString("da-DK")}
                  {b.valid_to ? ` – ${new Date(b.valid_to).toLocaleDateString("da-DK")}` : ""}
                </td>
                <td>{b.read_count}</td>
                <td>{b.active ? "Aktiv" : "Arkiveret"}</td>
                <td>
                  <XButton kind="ghost" onClick={() => setEditing(b)}>
                    Rediger
                  </XButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items.length && <p className="scan-idle" style={{ padding: "0 25px 20px" }}>Ingen opslag endnu.</p>}
      </div>
      {editing && (
        <BulletinDialog
          b={editing.id ? editing : undefined}
          close={() => setEditing(undefined)}
          saved={() => {
            setEditing(undefined);
            void load();
          }}
        />
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Servicebiler (VanKit)
// ---------------------------------------------------------------------------
export function VanKitPanel({ canManage }: { canManage: boolean }) {
  const [vans, setVans] = useState<any[]>([]),
    [sel, setSel] = useState<number>(),
    [data, setData] = useState<any>(),
    [users, setUsers] = useState<any[]>([]),
    [warehouses, setWarehouses] = useState<any[]>([]),
    [parts, setParts] = useState<any[]>([]),
    [from, setFrom] = useState(""),
    [qty, setQty] = useState<Record<number, number>>({}),
    [addPart, setAddPart] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const loadVans = () => api<any[]>("/vankits").then(setVans);
  const loadItems = async (id: number) => {
    const d = await api<any>(`/vankits/${id}/items`);
    setData(d);
    setQty(Object.fromEntries(d.items.map((x: any) => [x.part_catalog_id, x.suggested])));
  };
  useEffect(() => {
    void loadVans();
    api<any>("/lookups").then((l) => setUsers(l.users || [])).catch(() => {});
    api<any[]>("/warehouses").then(setWarehouses).catch(() => {});
  }, []);
  useEffect(() => {
    if (!sel) return setData(undefined);
    setError("");
    setNotice("");
    void loadItems(sel);
  }, [sel]);
  useEffect(() => {
    if (canManage && sel && !parts.length) api<any[]>("/part-catalog").then(setParts).catch(() => {});
  }, [sel]);
  if (!vans.length && !canManage) return null;
  const van = data?.vankit;
  const sources = warehouses.filter((w) => w.can_operate && w.warehouse_type !== "VanKit");
  async function act(fn: () => Promise<any>, ok: string) {
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(ok);
      await loadVans();
      if (sel) await loadItems(sel);
    } catch (e: any) {
      setError(e.message);
    }
  }
  const refillLines = (data?.items || []).filter((x: any) => Number(qty[x.part_catalog_id]) > 0).map((x: any) => ({ part_catalog_id: x.part_catalog_id, quantity: Number(qty[x.part_catalog_id]) }));
  return (
    <section className="card activity-card vankit-panel">
      <div className="card-head">
        <div>
          <h2>Servicebiler (VanKit)</h2>
          <p>Teknikerens lager i bilen. Sæt standardantal pr. vare, og genopfyld fra butikken – varerne står som undervejs, til teknikeren kvitterer under Overførsler.</p>
        </div>
      </div>
      {!vans.length && <p className="scan-idle" style={{ padding: "0 25px 18px" }}>Ingen servicebiler endnu. Opret et lager af typen VanKit via “Nyt lager”.</p>}
      <div className="vankit-list">
        {vans.map((v) => (
          <button key={v.id} className={sel === v.id ? "active" : ""} onClick={() => setSel(sel === v.id ? undefined : v.id)}>
            <b>{v.name}</b>
            <small>
              {v.store_name || "Ingen butik"} · {v.assigned_user_name || "Ingen tekniker"}
              {v.is_mine ? " (dig)" : ""}
            </small>
            <span>
              {v.units} stk.{v.below_level ? ` · ${v.below_level} under standard` : ""}
              {v.in_transit ? ` · ${v.in_transit} undervejs` : ""}
            </span>
          </button>
        ))}
      </div>
      <Notice error={error} notice={notice} />
      {van && (
        <div className="vankit-detail">
          <div className="form-grid">
            <XField label="Tekniker">
              <select
                disabled={!canManage}
                value={van.assigned_user_id || ""}
                onChange={(e) => act(() => api(`/vankits/${van.id}/assign`, { method: "PUT", body: JSON.stringify({ assigned_user_id: e.target.value || null }) }), "Teknikeren er tilknyttet servicebilen.")}
              >
                <option value="">Ingen tekniker</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </XField>
            <XField label="Genopfyld fra lager">
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                <option value="">Vælg lager…</option>
                {sources.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.store_name} · {w.name}
                  </option>
                ))}
              </select>
            </XField>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Vare</th>
                  <th>I bilen</th>
                  <th>Standard</th>
                  <th>Undervejs</th>
                  <th>I butikken</th>
                  <th>Genopfyld</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((x: any) => (
                  <tr key={x.part_catalog_id} className={x.reorder_level > 0 && x.quantity < x.reorder_level ? "vankit-low" : ""}>
                    <td>
                      <b>{x.part_number}</b>
                      <small>{x.description}</small>
                    </td>
                    <td>{x.quantity}</td>
                    <td>
                      {canManage ? (
                        <input
                          className="vankit-num"
                          type="number"
                          min={0}
                          defaultValue={x.reorder_level}
                          onBlur={(e) =>
                            Number(e.target.value) !== Number(x.reorder_level) &&
                            act(() => api(`/vankits/${van.id}/levels`, { method: "PUT", body: JSON.stringify({ part_catalog_id: x.part_catalog_id, reorder_level: Number(e.target.value) }) }), "Standardantal gemt.")
                          }
                        />
                      ) : (
                        x.reorder_level
                      )}
                    </td>
                    <td>{x.in_transit || "—"}</td>
                    <td>{x.store_available}</td>
                    <td>
                      <input className="vankit-num" type="number" min={0} value={qty[x.part_catalog_id] ?? 0} onChange={(e) => setQty({ ...qty, [x.part_catalog_id]: Number(e.target.value) })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.items.length && <p className="scan-idle" style={{ padding: "0 25px" }}>Bilen har ingen varer eller standardantal endnu.</p>}
          </div>
          <div className="vankit-actions">
            {canManage && (
              <span className="vankit-add">
                <select value={addPart} onChange={(e) => setAddPart(e.target.value)}>
                  <option value="">Tilføj vare til standardlisten…</option>
                  {parts
                    .filter((p) => !data.items.some((x: any) => x.part_catalog_id === p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.part_number} · {p.description}
                      </option>
                    ))}
                </select>
                <XButton
                  kind="secondary"
                  disabled={!addPart}
                  onClick={() =>
                    act(async () => {
                      await api(`/vankits/${van.id}/levels`, { method: "PUT", body: JSON.stringify({ part_catalog_id: Number(addPart), reorder_level: 1 }) });
                      setAddPart("");
                    }, "Varen er tilføjet med standardantal 1.")
                  }
                >
                  Tilføj
                </XButton>
              </span>
            )}
            <XButton
              disabled={!from || !refillLines.length}
              onClick={() =>
                act(
                  () => api(`/vankits/${van.id}/refill`, { method: "POST", body: JSON.stringify({ from_warehouse_id: Number(from), lines: refillLines }) }),
                  `${refillLines.length} vare(r) er sendt til ${van.name} og står som undervejs.`,
                )
              }
            >
              Send genopfyldning ({refillLines.reduce((t: number, l: any) => t + l.quantity, 0)} stk.)
            </XButton>
          </div>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Gemte søgninger
// ---------------------------------------------------------------------------
export function SavedSearches({ current, apply }: { current: any; apply: (payload: any) => void }) {
  const [items, setItems] = useState<any[]>([]),
    [sel, setSel] = useState(""),
    [error, setError] = useState("");
  const load = () => api<any[]>("/saved-searches").then(setItems).catch(() => {});
  useEffect(() => {
    void load();
  }, []);
  async function save() {
    const name = window.prompt("Navn på søgningen (fx 'Mine åbne Apple-sager')");
    if (!name?.trim()) return;
    const shared = window.confirm("Skal søgningen deles med dine kollegaer?\n\nOK = delt · Annuller = kun dig");
    try {
      const r = await api<any>("/saved-searches", { method: "POST", body: JSON.stringify({ name, payload: current, shared }) });
      await load();
      setSel(String(r.id));
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function remove() {
    const it = items.find((x) => String(x.id) === sel);
    if (!it || !window.confirm(`Slet den gemte søgning "${it.name}"?`)) return;
    try {
      await api(`/saved-searches/${it.id}`, { method: "DELETE" });
      setSel("");
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const chosen = items.find((x) => String(x.id) === sel);
  return (
    <div className="saved-searches">
      <select
        value={sel}
        onChange={(e) => {
          setSel(e.target.value);
          const it = items.find((x) => String(x.id) === e.target.value);
          if (it) apply(it.payload);
        }}
      >
        <option value="">Gemte søgninger…</option>
        {items.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
            {x.mine ? (x.shared ? " (delt)" : "") : ` · ${x.owner_name}`}
          </option>
        ))}
      </select>
      <XButton kind="ghost" type="button" onClick={save}>
        Gem søgning
      </XButton>
      {chosen && (chosen.mine || false) && (
        <XButton kind="ghost" type="button" onClick={remove}>
          Slet
        </XButton>
      )}
      {error && <small className="saved-searches-error">{error}</small>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Profil: skift egen adgangskode
// ---------------------------------------------------------------------------
export function ChangePasswordDialog({ close }: { close: () => void }) {
  const [f, setF] = useState({ current: "", next: "", repeat: "" }),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (f.next !== f.repeat) return setError("De to nye adgangskoder er ikke ens");
    try {
      await api("/me/password", { method: "POST", body: JSON.stringify({ current: f.current, next: f.next }) });
      setDone(true);
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <div className="modal-backdrop">
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <span className="kicker">PROFIL</span>
            <h2>Skift adgangskode</h2>
          </div>
          <button type="button" onClick={close}>
            ✕
          </button>
        </div>
        {done ? (
          <>
            <Notice notice="Adgangskoden er skiftet. Andre steder, hvor du var logget ind, er logget ud." />
            <div className="modal-actions">
              <XButton type="button" onClick={close}>
                Luk
              </XButton>
            </div>
          </>
        ) : (
          <>
            <div className="form-grid">
              <XField label="Nuværende adgangskode" wide>
                <input type="password" autoComplete="current-password" required value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
              </XField>
              <XField label="Ny adgangskode (mindst 10 tegn)">
                <input type="password" autoComplete="new-password" required minLength={10} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
              </XField>
              <XField label="Gentag ny adgangskode">
                <input type="password" autoComplete="new-password" required minLength={10} value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} />
              </XField>
            </div>
            <Notice error={error} />
            <div className="modal-actions">
              <XButton type="button" kind="ghost" onClick={close}>
                Annuller
              </XButton>
              <XButton>Skift adgangskode</XButton>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
