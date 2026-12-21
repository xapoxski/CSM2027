import { useEffect, useState, type FormEvent } from "react";
import {
  Camera,
  Check,
  CircleAlert,
  Clock3,
  CreditCard,
  Download,
  LogOut,
  Package,
  QrCode,
  Search,
  ShieldCheck,
  Upload,
  Wrench,
} from "lucide-react";
import { api, date, money } from "./api";
import { CompanyMark, CompanyName } from "./Extensions";

const payments = ["Kundebetalt", "Garanti/Reklamation"];
const deliveries = [
  "Indleveres i butik",
  "Sender selv",
  "Køb selvbetalt label",
];
function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: any;
  wide?: boolean;
}) {
  return (
    <label className={`external-field ${wide ? "wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
function ErrorBox({ text }: { text: string }) {
  return text ? (
    <div className="external-error">
      <CircleAlert />
      {text}
    </div>
  ) : null;
}

function IntakeForm({
  partner,
  onCreated,
}: {
  partner?: any;
  onCreated: (x: any) => void;
}) {
  const [stores, setStores] = useState<any[]>([]),
    [matrixBrands, setMatrixBrands] = useState<any[]>([]),
    [matrixModels, setMatrixModels] = useState<any[]>([]),
    [matrixRepairs, setMatrixRepairs] = useState<any[]>([]),
    [matrixMode, setMatrixMode] = useState(true),
    [form, setForm] = useState<any>({
      payment_type: "Kundebetalt",
      intake_delivery_method: "Indleveres i butik",
    }),
    [photos, setPhotos] = useState<File[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api<any[]>("/public/stores").then(setStores);
    api<any[]>("/public/repair-matrix/brands")
      .then((items) => { setMatrixBrands(items); if (!items.length) setMatrixMode(false); })
      .catch(() => setMatrixMode(false));
  }, []);
  const set = (key: string, value: any) =>
    setForm((x: any) => ({ ...x, [key]: value }));
  async function chooseBrand(brand: string) {
    setMatrixRepairs([]);
    setForm((current: any) => ({ ...current, vendor: brand, product: "", matrix_model_id: "", repair_matrix_item_ids: [] }));
    setMatrixModels(brand ? await api<any[]>(`/public/repair-matrix/models?brand=${encodeURIComponent(brand)}`) : []);
  }
  async function chooseModel(id: number) {
    const model = matrixModels.find((item) => item.id === id);
    setForm((current: any) => ({ ...current, matrix_model_id: id || "", product: model?.name || "", vendor: model?.brand || current.vendor, repair_matrix_item_ids: [] }));
    setMatrixRepairs(id ? await api<any[]>(`/public/repair-matrix/repairs?model_id=${id}`) : []);
  }
  function toggleRepair(id: number) {
    setForm((current: any) => {
      const selected = Array.isArray(current.repair_matrix_item_ids) ? current.repair_matrix_item_ids : [];
      return { ...current, repair_matrix_item_ids: selected.includes(id) ? selected.filter((item: number) => item !== id) : [...selected, id].slice(0, 8) };
    });
  }
  const selectedRepairs = matrixRepairs.filter((item) => (form.repair_matrix_item_ids || []).includes(item.id));
  const discounts = new Map<number, number>();
  const cheapest = [...selectedRepairs].sort((a, b) => Number(a.price_incl_vat) - Number(b.price_incl_vat));
  if (cheapest.length === 2) discounts.set(cheapest[0].id, 15);
  if (cheapest.length > 2) { discounts.set(cheapest[0].id, 30); discounts.set(cheapest[1].id, 15); }
  const matrixTotal = selectedRepairs.reduce((sum, item) => sum + Number(item.price_incl_vat) * (1 - (discounts.get(item.id) || 0) / 100), 0);
  const dkk = new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK" });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (matrixMode && form.matrix_model_id && matrixRepairs.length && !selectedRepairs.length) {
      setError("Vælg mindst én reparation, eller skift til manuel indtastning");
      return;
    }
    setBusy(true);
    try {
      const created = await api<any>(
        partner ? "/partner/activities" : "/public/intake",
        { method: "POST", body: JSON.stringify(form) },
      );
      let photo_upload_error = "";
      if (photos.length) {
        try {
          const fd = new FormData();
          photos.forEach((file) => fd.append("files", file));
          await api(
            `/public/photo-upload/${encodeURIComponent(created.photo_upload_token)}`,
            { method: "POST", body: fd },
          );
        } catch (uploadError: any) {
          photo_upload_error = uploadError.message;
        }
      }
      setForm({
        payment_type: "Kundebetalt",
        intake_delivery_method: "Indleveres i butik",
      });
      setPhotos([]);
      setMatrixRepairs([]);
      setMatrixModels([]);
      onCreated({
        ...created,
        initial_photo_count: photo_upload_error ? 0 : photos.length,
        photo_upload_error,
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="external-form" onSubmit={submit}>
      <input
        className="website-trap"
        tabIndex={-1}
        autoComplete="off"
        value={form.website || ""}
        onChange={(e) => set("website", e.target.value)}
      />
      <section>
        <div className="external-section-head">
          <span>1</span>
          <div>
            <h2>Kunde og kontakt</h2>
            <p>Oplysninger om ejeren eller modtageren af enheden.</p>
          </div>
        </div>
        <div className="external-grid">
          <Field label="Kundens navn">
            <input
              required
              value={form.customer_name_snapshot || ""}
              onChange={(e) => set("customer_name_snapshot", e.target.value)}
            />
          </Field>
          <Field label="Kontaktperson">
            <input
              value={form.contact_name || ""}
              onChange={(e) => set("contact_name", e.target.value)}
            />
          </Field>
          <Field label="Firmanavn (valgfrit)">
            <input
              value={form.company_name || ""}
              onChange={(e) => set("company_name", e.target.value)}
              autoComplete="organization"
            />
          </Field>
          <Field label="CVR-nr. (valgfrit)">
            <input
              inputMode="numeric"
              maxLength={11}
              placeholder="8 cifre"
              value={form.customer_vat_number || ""}
              onChange={(e) => set("customer_vat_number", e.target.value)}
            />
          </Field>
          <Field label="EAN-nr. til offentlig institution (valgfrit)" wide>
            <input
              inputMode="numeric"
              maxLength={16}
              placeholder="13 cifre"
              value={form.customer_ean_number || ""}
              onChange={(e) => set("customer_ean_number", e.target.value)}
            />
          </Field>
          <Field label="E-mail">
            <input
              required
              type="email"
              value={form.customer_email || ""}
              onChange={(e) => set("customer_email", e.target.value)}
            />
          </Field>
          <Field label="Telefon">
            <input
              value={form.customer_phone || ""}
              onChange={(e) => set("customer_phone", e.target.value)}
            />
          </Field>
          <Field label="Adresse">
            <input
              value={form.street || ""}
              onChange={(e) => set("street", e.target.value)}
            />
          </Field>
          <Field label="Postnr. og by">
            <div className="external-inline">
              <input
                placeholder="Postnr."
                value={form.postal_code || ""}
                onChange={(e) => set("postal_code", e.target.value)}
              />
              <input
                placeholder="By"
                value={form.city || ""}
                onChange={(e) => set("city", e.target.value)}
              />
            </div>
          </Field>
          {partner && (
            <Field label="Partnerreference">
              <input
                value={form.partner_reference || ""}
                onChange={(e) => set("partner_reference", e.target.value)}
                placeholder="Jeres ordre- eller sagsnr."
              />
            </Field>
          )}
          <Field label="Kundereference">
            <input
              value={form.customer_reference || ""}
              onChange={(e) => set("customer_reference", e.target.value)}
            />
          </Field>
        </div>
      </section>
      <section>
        <div className="external-section-head">
          <span>2</span>
          <div>
            <h2>Enhed og fejl</h2>
            <p>Beskriv produktet præcist, så sagen kan visiteres korrekt.</p>
          </div>
        </div>
        {matrixBrands.length > 0 && <div className="intake-device-mode">
          <button type="button" className={matrixMode ? "active" : ""} onClick={() => setMatrixMode(true)}>Vælg fra reparationslisten</button>
          <button type="button" className={!matrixMode ? "active" : ""} onClick={() => { setMatrixMode(false); setForm((current: any) => ({ ...current, repair_matrix_item_ids: [], matrix_model_id: "", vendor: "", product: "" })); }}>Andet produkt / manuel indtastning</button>
        </div>}
        {matrixMode && matrixBrands.length > 0 ? <div className="intake-matrix">
          <div className="external-grid">
            <Field label="Mærke">
              <select required value={form.vendor || ""} onChange={(e) => void chooseBrand(e.target.value)}>
                <option value="">Vælg mærke…</option>
                {matrixBrands.map((item) => <option key={item.brand} value={item.brand}>{item.brand} · {item.model_count} modeller</option>)}
              </select>
            </Field>
            <Field label="Produkt / model">
              <select required disabled={!form.vendor} value={form.matrix_model_id || ""} onChange={(e) => void chooseModel(Number(e.target.value))}>
                <option value="">Vælg model…</option>
                {Array.from(new Set(matrixModels.map((item) => item.category))).map((category) => <optgroup key={String(category)} label={String(category)}>{matrixModels.filter((item) => item.category === category).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>)}
              </select>
            </Field>
          </div>
          {!!form.matrix_model_id && <div className="intake-repair-picker">
            <div><b>Vælg reparation</b><small>Du kan vælge flere. Mængderabat beregnes automatisk.</small></div>
            <div className="intake-repair-grid">
              {matrixRepairs.map((item) => { const selected = (form.repair_matrix_item_ids || []).includes(item.id); return <button type="button" key={item.id} className={selected ? "active" : ""} onClick={() => toggleRepair(item.id)}><span>{selected && <Check />}{item.name}</span><strong>{dkk.format(Number(item.price_incl_vat))}</strong></button>; })}
            </div>
            {!matrixRepairs.length && <p className="matrix-empty">Der er ingen faste reparationer på denne model. Brug manuel indtastning.</p>}
            {!!selectedRepairs.length && <div className="matrix-total"><span>{selectedRepairs.map((item) => <small key={item.id}>{item.name}{discounts.get(item.id) ? ` · ${discounts.get(item.id)}% rabat` : ""}</small>)}</span><b>I alt inkl. moms <strong>{dkk.format(matrixTotal)}</strong></b></div>}
          </div>}
        </div> : <div className="external-grid">
          <Field label="Mærke">
            <input value={form.vendor || ""} onChange={(e) => set("vendor", e.target.value)} placeholder="Fx Apple, Samsung eller Lenovo" />
          </Field>
          <Field label="Produkt / model">
            <input required value={form.product || ""} onChange={(e) => set("product", e.target.value)} />
          </Field>
        </div>}
        <div className="external-grid device-details-grid">
          <Field label="Serie- eller IMEI-nummer">
            <input
              value={form.serial_number || ""}
              onChange={(e) => set("serial_number", e.target.value.trim())}
            />
          </Field>
          <Field label="Købsdato">
            <input
              type="date"
              value={form.purchase_date || ""}
              onChange={(e) => set("purchase_date", e.target.value)}
            />
          </Field>
          {!partner && (
            <Field label="Sagstype">
              <select
                value={form.payment_type}
                onChange={(e) => set("payment_type", e.target.value)}
              >
                {payments.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Synlige skader">
            <input
              value={form.visible_damage || ""}
              onChange={(e) => set("visible_damage", e.target.value)}
              placeholder="Fx revne i skærm eller ridser"
            />
          </Field>
          <Field label="Medsendt tilbehør" wide>
            <input
              value={form.accessories || ""}
              onChange={(e) => set("accessories", e.target.value)}
              placeholder="Fx oplader, cover eller taske"
            />
          </Field>
          <Field label="Fejlbeskrivelse" wide>
            <textarea
              required
              rows={5}
              value={form.task || ""}
              onChange={(e) => set("task", e.target.value)}
              placeholder="Hvad er fejlen, hvornår opstår den, og hvad er allerede forsøgt?"
            />
          </Field>
        </div>
      </section>
      <section className="intake-photo-section">
        <div className="external-section-head">
          <span>3</span>
          <div>
            <h2>Stand- og skadefotos</h2>
            <p>
              Tag billeder med telefonens kamera eller vælg eksisterende
              billeder. De gemmes direkte på sagen.
            </p>
          </div>
        </div>
        <div className="intake-photo-actions">
          <label>
            <Camera />
            <b>Tag foto</b>
            <small>Åbner kameraet på telefonen</small>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) =>
                setPhotos(
                  [...photos, ...Array.from(e.target.files || [])].slice(0, 20),
                )
              }
            />
          </label>
          <label>
            <Upload />
            <b>Vælg billeder</b>
            <small>JPG, PNG, HEIC og øvrige billedformater</small>
            <input
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              onChange={(e) =>
                setPhotos(
                  [...photos, ...Array.from(e.target.files || [])].slice(0, 20),
                )
              }
            />
          </label>
        </div>
        {photos.length > 0 && (
          <div className="intake-photo-ready">
            <b>{photos.length} foto(s) klar til upload</b>
            <span>{photos.map((photo) => photo.name).join(", ")}</span>
            <button type="button" onClick={() => setPhotos([])}>
              Fjern alle
            </button>
          </div>
        )}
      </section>
      <section>
        <div className="external-section-head">
          <span>4</span>
          <div>
            <h2>Indlevering</h2>
            <p>Vælg hvordan enheden kommer frem til værkstedet.</p>
          </div>
        </div>
        <div className="delivery-options">
          {deliveries.map((x) => (
            <button
              type="button"
              key={x}
              className={form.intake_delivery_method === x ? "active" : ""}
              onClick={() => setForm((current: any) => ({
                ...current,
                intake_delivery_method: x,
                carrier: "",
                carrier_reference: "",
              }))}
            >
              <Package />
              <b>{x}</b>
              <small>
                {x === "Indleveres i butik"
                  ? "Aflever enheden personligt"
                  : x === "Sender selv"
                    ? "I sørger selv for at sende enheden"
                    : "Køb en selvbetalt fragtlabel"}
              </small>
            </button>
          ))}
        </div>
        {(
          <div className="external-grid">
            <Field label={form.intake_delivery_method === "Indleveres i butik" ? "Vælg butik" : "Vælg modtagende butik"}>
              <select
                required
                value={form.intake_store_id || ""}
                onChange={(e) => set("intake_store_id", Number(e.target.value))}
              >
                <option value="">Vælg indleveringssted…</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ·{" "}
                    {[s.address, s.postal_code, s.city]
                      .filter(Boolean)
                      .join(", ")}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </section>
      <ErrorBox text={error} />
      <div className="external-submit">
        <div>
          <ShieldCheck />
          <span>
            Dine oplysninger bruges kun til behandling af servicesagen.
          </span>
        </div>
        <button disabled={busy}>
          {busy
            ? "Opretter sagen…"
            : partner
              ? "Opret partnersag"
              : "Indskriv enheden"}
        </button>
      </div>
    </form>
  );
}

export function PublicIntakePage() {
  const [created, setCreated] = useState<any>(),
    [lookup, setLookup] = useState<any>({}),
    [status, setStatus] = useState<any>(),
    [lookupError, setLookupError] = useState("");
  async function find(e: FormEvent) {
    e.preventDefault();
    setLookupError("");
    try {
      setStatus(
        await api("/public/status", {
          method: "POST",
          body: JSON.stringify(lookup),
        }),
      );
    } catch (e: any) {
      setStatus(undefined);
      setLookupError(e.message);
    }
  }
  return (
    <main className="external-shell">
      <header className="external-header">
        <a href="/indskrivning" className="external-logo">
          <span>
            <Wrench />
          </span>
          <b>
            <CompanyName /><small>Service & reparation</small>
          </b>
        </a>
        <nav>
          <a href="#status">Se sagsstatus</a>
          <a href="/partner">Partnerportal</a>
          <a href="/">Medarbejderlogin</a>
        </nav>
      </header>
      <div className="external-hero">
        <span>ONLINE INDSKRIVNING</span>
        <h1>Indskriv din enhed hjemmefra</h1>
        <p>
          Beskriv enheden og fejlen, og vælg om du afleverer den i en butik
          eller sender den til os.
        </p>
      </div>
      {created ? (
        <section className="external-success">
          <span>
            <Check />
          </span>
          <h2>Din enhed er indskrevet</h2>
          <p>
            Gem din sagsreference. Den bruges sammen med din e-mail til at følge
            sagen.
          </p>
          <strong>{created.public_reference}</strong>
          {created.initial_photo_count > 0 && (
            <p>{created.initial_photo_count} stand-/skadefoto(s) er gemt på sagen.</p>
          )}
          {created.photo_upload_error && (
            <div className="external-error">
              <CircleAlert /> Sagen blev oprettet, men billederne kunne ikke
              uploades: {created.photo_upload_error}
            </div>
          )}
          {created.photo_upload_qr && (
            <div className="intake-success-qr">
              <img src={created.photo_upload_qr} alt="QR-kode til mobilfoto" />
              <div>
                <b>Tag flere billeder med en telefon</b>
                <p>
                  Scan QR-koden. Linket viser ingen sagsoplysninger og udløber
                  efter 24 timer.
                </p>
                <a href={created.photo_upload_url} target="_blank" rel="noreferrer">
                  <QrCode /> Åbn fotoportalen
                </a>
              </div>
            </div>
          )}
          <div>
            <button onClick={() => setCreated(undefined)}>
              Indskriv en anden enhed
            </button>
            <a href="#status">Se sagsstatus</a>
          </div>
        </section>
      ) : (
        <IntakeForm onCreated={setCreated} />
      )}
      <section className="external-status" id="status">
        <div>
          <span>SAGSSTATUS</span>
          <h2>Følg din indskrivning</h2>
          <p>
            Brug referencen fra kvitteringen og samme e-mailadresse som ved
            indskrivningen.
          </p>
        </div>
        <form onSubmit={find}>
          <Field label="Sagsreference">
            <input
              required
              value={lookup.reference || ""}
              onChange={(e) =>
                setLookup({ ...lookup, reference: e.target.value })
              }
              placeholder="WEB-2026-…"
            />
          </Field>
          <Field label="E-mail">
            <input
              required
              type="email"
              value={lookup.email || ""}
              onChange={(e) => setLookup({ ...lookup, email: e.target.value })}
            />
          </Field>
          <button>
            <Search />
            Find sag
          </button>
          <ErrorBox text={lookupError} />
        </form>
        {status && (
          <article>
            <div>
              <b>
                #{status.id} · {status.public_reference}
              </b>
              <span>{status.status}</span>
            </div>
            <h3>{[status.vendor, status.product].filter(Boolean).join(" ")}</h3>
            <p>
              Oprettet {date(status.created_at)} · senest opdateret{" "}
              {date(status.updated_at)}
            </p>
            {status.eta_at && (
              <small>Forventet færdig: {date(status.eta_at)}</small>
            )}
          </article>
        )}
      </section>
      <footer><CompanyName /> · Online serviceindskrivning</footer>
    </main>
  );
}

export function PartnerPortalPage() {
  const [partner, setPartner] = useState<any>(),
    [ready, setReady] = useState(false),
    [login, setLogin] = useState<any>({}),
    [error, setError] = useState(""),
    [items, setItems] = useState<any[]>([]),
    [selected, setSelected] = useState<any>(),
    [creating, setCreating] = useState(false),
    [created, setCreated] = useState<any>(),
    [view, setView] = useState<"cases" | "invoices">("cases"),
    [invoices, setInvoices] = useState<any[]>([]),
    [details, setDetails] = useState<any>(),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false);
  const load = () =>
    Promise.all([
      api<any[]>("/partner/activities").then(setItems),
      api<any[]>("/partner/invoices").then(setInvoices),
    ]);
  useEffect(() => {
    api("/partner/me")
      .then((p) => {
        setPartner(p);
        return load();
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  async function signIn(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const p = await api("/partner/login", {
        method: "POST",
        body: JSON.stringify(login),
      });
      setPartner(p);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function open(id: number) {
    try {
      setDetails(undefined);
      setSelected(await api(`/partner/activities/${id}`));
      setDetails(await api(`/partner/activities/${id}/details`));
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function respondQuote(quote: any, decision: "accept" | "reject") {
    let comment: string | null = null;
    if (decision === "reject") {
      comment = window.prompt("Begrundelse for afvisning (valgfri)", "") ?? null;
      if (comment === null) return;
    } else if (!window.confirm(`Acceptér prisoverslaget "${quote.title}" på ${money.format(quote.accepted_total)}?`)) return;
    setBusy(true);
    try {
      await api(`/partner/quotes/${quote.id}/respond`, { method: "POST", body: JSON.stringify({ decision, comment }) });
      await open(selected.id);
      await load();
    } catch (e: any) {
      window.alert(e.message);
    } finally {
      setBusy(false);
    }
  }
  const pdfUrl = (inv: any) => `/api/partner/invoices/${inv.id}/pdf`;
  const shownItems = items.filter((a) =>
    !search.trim() ||
    [a.id, a.public_reference, a.partner_reference, a.customer_name_snapshot, a.product, a.serial_number]
      .filter(Boolean).join(" ").toLowerCase().includes(search.trim().toLowerCase().replace(/^#/, "")),
  );
  if (!ready)
    return (
      <main className="external-shell">
        <div className="external-loading">Indlæser partnerportal…</div>
      </main>
    );
  if (!partner)
    return (
      <main className="partner-login">
        <section>
          <a href="/partner" className="external-logo">
            <span>
              <CompanyMark><Wrench /></CompanyMark>
            </span>
            <b>
              <CompanyName /><small>Partnerportal</small>
            </b>
          </a>
          <span className="kicker">SIKKER PARTNERADGANG</span>
          <h1>Indskriv og følg jeres sager</h1>
          <p>Portalen viser jeres sager.</p>
        </section>
        <form onSubmit={signIn}>
          <h2>Partnerlogin</h2>
          <Field label="Partnerkode eller e-mail">
            <input
              required
              value={login.login || ""}
              onChange={(e) => setLogin({ ...login, login: e.target.value })}
            />
          </Field>
          <Field label="Adgangskode">
            <input
              required
              type="password"
              value={login.password || ""}
              onChange={(e) => setLogin({ ...login, password: e.target.value })}
            />
          </Field>
          <ErrorBox text={error} />
          <button>Log ind</button>
          <a href="/indskrivning">Til offentlig indskrivning</a>
        </form>
      </main>
    );
  return (
    <main className="external-shell partner-shell">
      <header className="external-header">
        <a href="/partner" className="external-logo">
          <span>
            <Wrench />
          </span>
          <b>
            <CompanyName /><small>Partnerportal</small>
          </b>
        </a>
        <div className="partner-user">
          <span>
            <b>{partner.name}</b>
            <small>{partner.code}</small>
          </span>
          <button
            onClick={async () => {
              await api("/partner/logout", { method: "POST" });
              setPartner(undefined);
            }}
          >
            <LogOut />
            Log ud
          </button>
        </div>
      </header>
      <div className="partner-toolbar">
        <div>
          <span>PARTNERPORTAL</span>
          <h1>Jeres servicesager</h1>
          <p>
            Opret nye indskrivninger og følg status på igangværende og
            afsluttede sager.
          </p>
        </div>
        <div className="partner-actions">
          <div className="partner-tabs" role="tablist">
            <button className={view === "cases" && !creating ? "active" : ""} onClick={() => { setView("cases"); setCreating(false); }}>
              Sager
            </button>
            <button className={view === "invoices" && !creating ? "active" : ""} onClick={() => { setView("invoices"); setCreating(false); }}>
              Fakturaer{invoices.length ? ` (${invoices.length})` : ""}
            </button>
          </div>
          <button
            onClick={() => {
              setCreating(true);
              setCreated(undefined);
            }}
          >
            Ny indskrivning
          </button>
        </div>
      </div>
      {creating ? (
        <section className="partner-create">
          <button className="back-link" onClick={() => setCreating(false)}>
            ← Tilbage til sager
          </button>
          {created ? (
            <div className="external-success">
              <span>
                <Check />
              </span>
              <h2>Partnersagen er oprettet</h2>
              <strong>{created.public_reference}</strong>
              <button
                onClick={() => {
                  setCreating(false);
                  load();
                }}
              >
                Til sagsoversigten
              </button>
            </div>
          ) : (
            <IntakeForm
              partner={partner}
              onCreated={(x) => {
                setCreated(x);
                load();
              }}
            />
          )}
        </section>
      ) : view === "invoices" ? (
        <section className="partner-cases">
          <div className="partner-case-summary">
            <article>
              <b>{invoices.filter((x) => x.invoice_type !== "Kreditnota").length}</b>
              <span>Fakturaer</span>
            </article>
            <article>
              <b>{invoices.filter((x) => x.invoice_type === "Kreditnota").length}</b>
              <span>Kreditnotaer</span>
            </article>
            <article>
              <b>{money.format(invoices.reduce((t, x) => t + Number(x.total || 0), 0))}</b>
              <span>Samlet inkl. moms</span>
            </article>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nummer</th>
                  <th>Type</th>
                  <th>Sag</th>
                  <th>Dato</th>
                  <th>Forfald</th>
                  <th>Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td><b>{i.invoice_number}</b></td>
                    <td>{i.invoice_type}</td>
                    <td><button className="link-button" onClick={() => open(i.activity_id)}>#{i.activity_id}</button></td>
                    <td>{date(i.invoiced_at)}</td>
                    <td>{i.due_date ? new Date(i.due_date).toLocaleDateString("da-DK") : "—"}</td>
                    <td>{money.format(Number(i.total))}</td>
                    <td><a className="partner-download" href={pdfUrl(i)}>Hent PDF</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!invoices.length && (
            <div className="partner-empty">
              <Package />
              <h2>Ingen fakturaer endnu</h2>
              <p>Fakturaer vises her, når en sag er faktureret.</p>
            </div>
          )}
        </section>
      ) : (
        <section className="partner-cases">
          <div className="partner-case-summary">
            <article>
              <b>{items.filter((x) => !x.closed).length}</b>
              <span>Åbne sager</span>
            </article>
            <article>
              <b>{items.filter((x) => x.closed).length}</b>
              <span>Afsluttede</span>
            </article>
            <article>
              <b>{items.length}</b>
              <span>Sager i alt</span>
            </article>
          </div>
          <input
            className="partner-search"
            placeholder="Søg sagsnr., reference, kunde, produkt eller serienr."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sag</th>
                  <th>Kunde</th>
                  <th>Produkt</th>
                  <th>Serie / IMEI</th>
                  <th>Status</th>
                  <th>Opdateret</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shownItems.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <b>#{a.id}</b>
                      <small>{a.partner_reference || a.public_reference}</small>
                    </td>
                    <td>{a.customer_name_snapshot}</td>
                    <td>
                      <b>{[a.vendor, a.product].filter(Boolean).join(" ")}</b>
                      <small>{a.task}</small>
                    </td>
                    <td>{a.serial_number || "—"}</td>
                    <td>
                      <span
                        className={`partner-status ${a.closed ? "closed" : ""}`}
                      >
                        {a.status}
                      </span>
                      {a.open_quotes > 0 && <small className="partner-flag">Prisoverslag afventer svar</small>}
                      {a.invoice_count > 0 && <small className="partner-flag invoice">Faktura klar</small>}
                    </td>
                    <td>{date(a.updated_at)}</td>
                    <td>
                      <button onClick={() => open(a.id)}>Se status</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!items.length && (
            <div className="partner-empty">
              <Package />
              <h2>Ingen sager endnu</h2>
              <p>Opret den første indskrivning for jeres kunde.</p>
            </div>
          )}
        </section>
      )}
      {selected && (
        <div className="external-modal" onClick={() => setSelected(undefined)}>
          <article onClick={(e) => e.stopPropagation()}>
            <button
              className="modal-close"
              onClick={() => setSelected(undefined)}
            >
              ×
            </button>
            <span>SAG #{selected.id}</span>
            <h2>
              {[selected.vendor, selected.product].filter(Boolean).join(" ")}
            </h2>
            <div className="partner-detail-grid">
              <div>
                <small>Status</small>
                <b>{selected.status}</b>
              </div>
              <div>
                <small>Senest opdateret</small>
                <b>{date(selected.updated_at)}</b>
              </div>
              <div>
                <small>Kunde</small>
                <b>{selected.customer_name_snapshot}</b>
              </div>
              <div>
                <small>Serie / IMEI</small>
                <b>{selected.serial_number || "—"}</b>
              </div>
              <div>
                <small>Partnerreference</small>
                <b>{selected.partner_reference || "—"}</b>
              </div>
              <div>
                <small>Indlevering</small>
                <b>{selected.intake_delivery_method}</b>
              </div>
            </div>
            {selected.eta_at && (
              <div className="partner-eta">
                <Clock3 />
                <span>
                  Forventet færdig: <b>{date(selected.eta_at)}</b>
                </span>
              </div>
            )}
            <section>
              <h3>Fejlbeskrivelse</h3>
              <p>{selected.task}</p>
            </section>
            {selected.shipments?.length > 0 && (
              <section>
                <h3>Forsendelser</h3>
                {selected.shipments.map((s: any) => (
                  <p key={s.shipment_number}>
                    <b>{s.carrier || "Forsendelse"}</b> · {s.status}
                    {s.tracking_number ? ` · ${s.tracking_number}` : ""}
                  </p>
                ))}
              </section>
            )}
            {!details && <p className="partner-loading">Henter status, prisoverslag og fakturaer…</p>}
            {details?.quotes?.length > 0 && (
              <section>
                <h3>Prisoverslag</h3>
                {details.quotes.map((q: any) => (
                  <div className="partner-quote" key={q.id}>
                    <div className="partner-quote-head">
                      <b>{q.title}</b>
                      <span className={`partner-status ${q.status === "Sendt" ? "" : "closed"}`}>{q.status === "Sendt" ? "Afventer jeres svar" : q.status}</span>
                    </div>
                    {q.text && <p>{q.text}</p>}
                    <table>
                      <tbody>
                        {q.lines.filter((l: any) => l.outcome_section === "accepted").map((l: any, n: number) => (
                          <tr key={n}><td>{l.description}</td><td>{Number(l.quantity)} × {money.format(Number(l.unit_price))}</td></tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="partner-quote-total">
                      Ved accept: <b>{money.format(q.accepted_total)}</b> inkl. moms
                      {q.rejected_total > 0 && <> · Ved afvisning: <b>{money.format(q.rejected_total)}</b></>}
                      {q.valid_until && <> · Gyldig til {date(q.valid_until)}</>}
                    </p>
                    {q.status === "Sendt" && (
                      <div className="partner-quote-actions">
                        <button disabled={busy} onClick={() => respondQuote(q, "accept")}>Acceptér</button>
                        <button disabled={busy} className="secondary" onClick={() => respondQuote(q, "reject")}>Afvis</button>
                      </div>
                    )}
                    {q.rejection_reason && <small>Begrundelse: {q.rejection_reason}</small>}
                    <a className="partner-download partner-quote-pdf" href={`/api/partner/quotes/${q.id}/pdf`}>Hent prisoverslag (PDF)</a>
                  </div>
                ))}
              </section>
            )}
            {details?.invoices?.length > 0 && (
              <section>
                <h3>Fakturaer</h3>
                {details.invoices.map((i: any) => (
                  <p key={i.id} className="partner-invoice-row">
                    <span><b>{i.invoice_number}</b> · {i.invoice_type} · {date(i.invoiced_at)} · {money.format(Number(i.total))}</span>
                    <a className="partner-download" href={pdfUrl(i)}>Hent PDF</a>
                  </p>
                ))}
              </section>
            )}
            {details?.events?.length > 0 && (
              <section>
                <h3>Statushistorik</h3>
                <ul className="partner-timeline">
                  {details.events.map((e: any, n: number) => (
                    <li key={n}><b>{e.title}</b><small>{date(e.created_at)}</small></li>
                  ))}
                </ul>
              </section>
            )}
            <div className="partner-privacy">
              <ShieldCheck />
              <span>
                Interne noter og logs vises ikke i partnerportalen.
              </span>
            </div>
          </article>
        </div>
      )}
      <footer><CompanyName /> Partnerportal · {partner.name}</footer>
    </main>
  );
}

export function PublicPhotoUploadPage({ token }: { token: string }) {
  const [info, setInfo] = useState<any>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [uploaded, setUploaded] = useState(0);
  useEffect(() => {
    api(`/public/photo-upload/${encodeURIComponent(token)}`)
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, [token]);
  async function uploadPhotos(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      files.forEach((file) => fd.append("files", file));
      const result = await api<any>(
        `/public/photo-upload/${encodeURIComponent(token)}`,
        { method: "POST", body: fd },
      );
      setUploaded((count) => count + Number(result.count || files.length));
      setInfo({ ...info, remaining_bytes: result.max_bytes - result.used_bytes });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="photo-upload-page">
      <header>
        <a href="/indskrivning" className="external-logo">
          <span><Wrench /></span>
          <b><CompanyName /><small>Sikker fotoportal</small></b>
        </a>
        <ShieldCheck />
      </header>
      <article>
        <span className="kicker">STAND- OG SKADEFOTOS</span>
        <h1>Fotografer enheden</h1>
        {error && !info ? (
          <div className="external-error"><CircleAlert />{error}</div>
        ) : !info ? (
          <div className="external-loading">Kontrollerer fotolink…</div>
        ) : (
          <>
            <p>
              Billederne gemmes direkte på sag #{info.activity_id}
              {info.product ? ` · ${info.product}` : ""}. Du kan tage flere
              billeder ét ad gangen.
            </p>
            <div className="mobile-photo-actions">
              <label className={busy ? "disabled" : ""}>
                <Camera />
                <b>{busy ? "Uploader…" : "Tag foto"}</b>
                <small>Kameraet åbner automatisk</small>
                <input
                  disabled={busy}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => uploadPhotos(Array.from(e.target.files || []))}
                />
              </label>
              <label className={busy ? "disabled" : ""}>
                <Upload />
                <b>Vælg billeder</b>
                <small>Vælg op til 20 fra telefonen</small>
                <input
                  disabled={busy}
                  type="file"
                  accept="image/*,.heic,.heif"
                  multiple
                  onChange={(e) => uploadPhotos(Array.from(e.target.files || []))}
                />
              </label>
            </div>
            {uploaded > 0 && (
              <div className="photo-upload-success">
                <Check />
                <div><b>{uploaded} foto(s) uploadet</b><p>Du kan tage flere billeder eller lukke siden.</p></div>
              </div>
            )}
            {error && <ErrorBox text={error} />}
            <small className="photo-privacy">
              Linket giver kun adgang til at tilføje billeder. Kundedata,
              priser, logs og eksisterende dokumenter kan ikke ses her.
            </small>
          </>
        )}
      </article>
    </main>
  );
}

export function PublicQuoteResponsePage({ token }: { token: string }) {
  const [quote, setQuote] = useState<any>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [comment, setComment] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search),
      sessionId = params.get("session_id"),
      suffix = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : "";
    api(`/public/quotes/${encodeURIComponent(token)}${suffix}`)
      .then(setQuote)
      .catch((e) => setError(e.message));
  }, [token]);
  async function respond(decision: "accept" | "reject") {
    setBusy(true);
    setError("");
    try {
      if (decision === "accept" && quote.online_payment_required) {
        const checkout = await api<any>(
          `/public/quotes/${encodeURIComponent(token)}/checkout`,
          { method: "POST", body: JSON.stringify({ comment }) },
        );
        window.location.assign(checkout.checkout_url);
        return;
      }
      const r = await api<any>(
        `/public/quotes/${encodeURIComponent(token)}/respond`,
        { method: "POST", body: JSON.stringify({ decision, comment }) },
      );
      setQuote({
        ...quote,
        status: r.status,
        responded_at: new Date().toISOString(),
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const sum = (key: string) =>
    quote?.lines
      ?.filter((x: any) => x.outcome_section === key)
      .reduce(
        (n: number, x: any) => n + Number(x.quantity) * Number(x.unit_price),
        0,
      ) || 0;
  return (
    <main className="quote-response-page">
      <header>
        <a href="/indskrivning" className="external-logo">
          <span>
            <Wrench />
          </span>
          <b>
            <CompanyName /><small>Service & reparation</small>
          </b>
        </a>
        <ShieldCheck />
      </header>
      {error && !quote ? (
        <div className="external-success">
          <CircleAlert />
          <h2>Prisoverslaget kunne ikke åbnes</h2>
          <p>{error}</p>
        </div>
      ) : !quote ? (
        <div className="external-loading">Indlæser prisoverslag…</div>
      ) : (
        <article>
          <span className="kicker">PRISOVERSLAG #{quote.id}</span>
          <h1>{quote.title}</h1>
          <p>
            {quote.customer_name} ·{" "}
            {[quote.vendor, quote.product].filter(Boolean).join(" ")}
          </p>
          {quote.text && <div className="quote-public-intro">{quote.text}</div>}
          <a
            className="quote-public-pdf"
            href={`/api/public/quotes/${encodeURIComponent(token)}/pdf`}
          >
            <Download />
            Hent prisoverslaget som PDF
          </a>
          {quote.online_payment_required && quote.status === "Sendt" && (
            <div className="quote-payment-notice">
              <CreditCard />
              <div>
                <b>Online betaling med Stripe</b>
                <p>
                  Når du accepterer, åbnes Stripes sikre betalingsside.
                  Prisoverslaget registreres først som accepteret, når betalingen er gennemført.
                </p>
              </div>
            </div>
          )}
          {new URLSearchParams(window.location.search).get("betaling") === "cancelled" && quote.status === "Sendt" && (
            <div className="external-error"><CircleAlert />Betalingen blev ikke gennemført. Du kan prøve igen nedenfor.</div>
          )}
          {["accepted", "rejected"].map((key) => (
            <section key={key}>
              <h2>
                {key === "accepted" ? "Hvis du accepterer" : "Hvis du afviser"}
              </h2>
              <div className="quote-public-lines">
                {quote.lines
                  .filter((x: any) => x.outcome_section === key)
                  .map((x: any, i: number) => (
                    <div key={i}>
                      <span>
                        <b>{x.description}</b>
                        <small>
                          {x.quantity} ×{" "}
                          {Number(x.unit_price).toLocaleString("da-DK", {
                            style: "currency",
                            currency: "DKK",
                          })}{" "}
                          ekskl. moms
                        </small>
                      </span>
                      <strong>
                        {(
                          Number(x.quantity) * Number(x.unit_price)
                        ).toLocaleString("da-DK", {
                          style: "currency",
                          currency: "DKK",
                        })}
                      </strong>
                    </div>
                  ))}
              </div>
              <div className="quote-public-total">
                <span>
                  Ekskl. moms{" "}
                  <b>
                    {sum(key).toLocaleString("da-DK", {
                      style: "currency",
                      currency: "DKK",
                    })}
                  </b>
                </span>
                <span>
                  Inkl. moms{" "}
                  <strong>
                    {(
                      sum(key) *
                      (1 + Number(quote.vat_rate) / 100)
                    ).toLocaleString("da-DK", {
                      style: "currency",
                      currency: "DKK",
                    })}
                  </strong>
                </span>
              </div>
            </section>
          ))}
          {["Accepteret", "Afvist"].includes(quote.status) ? (
            <div className="quote-response-done">
              <Check />
              <div>
                <b>Dit svar er registreret: {quote.status}</b>
                <p><CompanyName /> kan nu fortsætte behandlingen af sagen.</p>
              </div>
            </div>
          ) : quote.expired ? (
            <div className="external-error">
              <CircleAlert />
              Svarfristen er udløbet. Kontakt <CompanyName /> for et nyt prisoverslag.
            </div>
          ) : (
            <>
              <label className="external-field">
                <span>Kommentar (valgfri)</span>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
              </label>
              {error && <ErrorBox text={error} />}
              <div className="quote-response-actions">
                <button
                  disabled={busy}
                  className="reject"
                  onClick={() => respond("reject")}
                >
                  Nej, afvis prisoverslag
                </button>
                <button disabled={busy} onClick={() => respond("accept")}>
                  {quote.online_payment_required ? <CreditCard /> : <Check />}
                  {quote.online_payment_required
                    ? "Acceptér og betal med Stripe"
                    : "Ja, acceptér prisoverslag"}
                </button>
              </div>
            </>
          )}
        </article>
      )}
    </main>
  );
}
