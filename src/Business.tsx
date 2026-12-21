// Prisaftaler, reservedelssøgning, dele hos teknikere og kundesøgning i e-conomic.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BadgePercent, Building2, Plus, Search, Send, Trash2, Wrench, X } from "lucide-react";
import { api } from "./api";
import { Notice, XButton, XField } from "./Extensions";

const kr = (v: any) => new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK" }).format(Number(v || 0));

// ---------------------------------------------------------------------------
// Reservedelssøgning (bruges på sagens Reservedele-fane)
// ---------------------------------------------------------------------------
export function PartSearchPicker({ activityId, value, onPick }: { activityId: number; value?: any; onPick: (item: any) => void }) {
  const [q, setQ] = useState(""),
    [manufacturer, setManufacturer] = useState(""),
    [type, setType] = useState(""),
    [inStock, setInStock] = useState(false),
    [data, setData] = useState<any>(),
    [open, setOpen] = useState(!value),
    [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const p = new URLSearchParams({ q, manufacturer, type, in_stock: String(inStock), activity_id: String(activityId) });
      api<any>(`/part-search?${p}`)
        .then((d) => {
          setData(d);
          setError("");
        })
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [q, manufacturer, type, inStock, open, activityId]);
  if (!open && value)
    return (
      <div className="field wide part-picked">
        <span>Vare eller ydelse</span>
        <div>
          <b>{value.part_number} · {value.description}</b>
          <button type="button" className="link-button" onClick={() => setOpen(true)}>Skift vare</button>
        </div>
      </div>
    );
  return (
    <div className="field wide part-search">
      <span>Find vare eller ydelse</span>
      <div className="part-search-filters">
        <label className="part-search-q">
          <Search />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Varenr., beskrivelse, EAN eller leverandørens varenr." />
        </label>
        <select value={manufacturer} onChange={(e) => setManufacturer(e.target.value)}>
          <option value="">Alle producenter</option>
          {(data?.manufacturers || []).sort().map((m: string) => <option key={m}>{m}</option>)}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Alle typer</option>
          {(data?.types || []).sort().map((t: string) => <option key={t}>{t}</option>)}
        </select>
        <label className="check-line"><input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> Kun på lager</label>
      </div>
      {data?.agreement && <small className="agreement-note"><BadgePercent /> Partnerens prisaftale "{data.agreement.name}" gælder – priserne er aftalepriser.</small>}
      <Notice error={error} />
      <div className="part-search-results">
        {(data?.items || []).length === 0 && data && <small className="muted">Ingen varer matcher søgningen.</small>}
        {(data?.items || []).slice(0, 30).map((x: any) => (
          <button
            type="button"
            key={x.id}
            className={`part-search-row ${value?.id === x.id ? "chosen" : ""}`}
            onClick={() => {
              onPick(x);
              setOpen(false);
            }}
          >
            <span className="part-search-main">
              <b>{x.part_number}</b> {x.description}
              <small>{[x.manufacturer, x.part_type, x.supplier_name && `lev. ${x.supplier_name}`].filter(Boolean).join(" · ")}</small>
            </span>
            <span className="part-search-stock">
              {x.part_type === "Ydelse" ? (
                <small>Ydelse</small>
              ) : x.stock.length ? (
                x.stock.slice(0, 3).map((s: any) => <small key={s.warehouse_id}>{s.warehouse}: <b>{s.quantity}</b>{s.location ? ` (${s.location})` : ""}</small>)
              ) : (
                <small className="danger-text">Ikke på lager</small>
              )}
            </span>
            <span className="part-search-price">
              <b>{kr(x.price)}</b>
              {x.agreement_price && x.price !== x.list_price && <small><s>{kr(x.list_price)}</s> aftale</small>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Lille mærkat på sagen, når partnerens prisaftale gælder. */
export function AgreementBadge({ activityId }: { activityId: number }) {
  const [g, setG] = useState<any>();
  useEffect(() => {
    api<any>(`/activities/${activityId}/price-agreement`).then(setG).catch(() => {});
  }, [activityId]);
  if (!g) return null;
  const parts = [g.labor_rate != null && `timepris ${kr(g.labor_rate)}`, Number(g.parts_discount_percent) > 0 && `${Number(g.parts_discount_percent)} % på dele`, Number(g.services_discount_percent) > 0 && `${Number(g.services_discount_percent)} % på ydelser`].filter(Boolean);
  return <div className="agreement-badge"><BadgePercent /> Prisaftale: <b>{g.name}</b>{parts.length ? ` · ${parts.join(" · ")}` : ""}</div>;
}

// ---------------------------------------------------------------------------
// Prisaftaler (Indstillinger)
// ---------------------------------------------------------------------------
export function PriceAgreementSettings({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = useState<any[]>([]),
    [partners, setPartners] = useState<any[]>([]),
    [editing, setEditing] = useState<any>(),
    [error, setError] = useState("");
  const load = () => {
    api<any[]>("/price-agreements").then(setItems).catch((e) => setError(e.message));
    api<any[]>("/price-agreements/partners").then(setPartners).catch(() => {});
  };
  useEffect(load, []);
  async function open(id?: number) {
    setError("");
    if (!id) return setEditing({ name: "", partner_account_id: "", labor_rate: "", parts_discount_percent: 0, services_discount_percent: 0, valid_from: "", valid_to: "", active: true, note: "", items: [] });
    try {
      const g = await api<any>(`/price-agreements/${id}`);
      setEditing({ ...g, labor_rate: g.labor_rate ?? "", valid_from: g.valid_from?.slice(0, 10) || "", valid_to: g.valid_to?.slice(0, 10) || "" });
    } catch (e: any) {
      setError(e.message);
    }
  }
  const free = partners.filter((p) => !p.agreement_id && p.active);
  return (
    <section className="card price-agreements">
      <div className="card-head">
        <div>
          <h2>Prisaftaler</h2>
          <p>Aftalte priser pr. partner: timepris, rabat på dele og ydelser og faste priser på enkelte varer. Bruges automatisk på partnerens sager.</p>
        </div>
        {canEdit && (
          <XButton onClick={() => open()} disabled={!free.length} title={free.length ? "" : "Alle aktive partnere har en aftale"}>
            <Plus /> Ny prisaftale
          </XButton>
        )}
      </div>
      <Notice error={editing ? "" : error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Partner</th><th>Aftale</th><th>Timepris</th><th>Rabat dele</th><th>Rabat ydelser</th><th>Faste priser</th><th>Gyldig</th><th /></tr>
          </thead>
          <tbody>
            {items.map((g) => (
              <tr key={g.id} className="clickable" onClick={() => open(g.id)}>
                <td><b>{g.partner_name}</b><small>{g.partner_code}</small></td>
                <td>{g.name}</td>
                <td>{g.labor_rate != null ? kr(g.labor_rate) : "Standard"}</td>
                <td>{Number(g.parts_discount_percent)} %</td>
                <td>{Number(g.services_discount_percent)} %</td>
                <td>{g.item_count}</td>
                <td>{g.valid_from ? new Date(g.valid_from).toLocaleDateString("da-DK") : "—"} – {g.valid_to ? new Date(g.valid_to).toLocaleDateString("da-DK") : "løbende"}</td>
                <td><span className={`badge ${g.in_force ? "green" : "gray"}`}>{g.in_force ? "Gælder" : g.active ? "Uden for perioden" : "Inaktiv"}</span></td>
              </tr>
            ))}
            {!items.length && <tr><td colSpan={8} className="muted">Ingen prisaftaler endnu. Partnere uden aftale får listepriser og standardtimepris.</td></tr>}
          </tbody>
        </table>
      </div>
      {editing && <AgreementDialog value={editing} partners={editing.id ? partners : free} canEdit={canEdit} close={() => setEditing(undefined)} saved={() => { setEditing(undefined); load(); }} />}
    </section>
  );
}
function AgreementDialog({ value, partners, canEdit, close, saved }: { value: any; partners: any[]; canEdit: boolean; close: () => void; saved: () => void }) {
  const [f, setF] = useState<any>(value),
    [q, setQ] = useState(""),
    [hits, setHits] = useState<any[]>([]),
    [error, setError] = useState("");
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  useEffect(() => {
    if (q.trim().length < 2) return setHits([]);
    const t = setTimeout(() => api<any>(`/part-search?q=${encodeURIComponent(q)}`).then((d) => setHits(d.items.slice(0, 8))).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api(f.id ? `/price-agreements/${f.id}` : "/price-agreements", { method: f.id ? "PUT" : "POST", body: JSON.stringify(f) });
      saved();
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function remove() {
    if (!confirm(`Slet prisaftalen "${f.name}"? Partnerens nye sager får derefter listepriser.`)) return;
    await api(`/price-agreements/${f.id}`, { method: "DELETE" });
    saved();
  }
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <form className="modal profile-modal agreement-modal" onSubmit={save}>
        <div className="modal-head">
          <div>
            <span className="kicker">PRISAFTALE</span>
            <h2>{f.id ? f.partner_name : "Ny prisaftale"}</h2>
          </div>
          <button type="button" onClick={close}><X /></button>
        </div>
        <fieldset disabled={!canEdit} className="profile-body agreement-body">
          <div className="form-grid">
            {!f.id && (
              <XField label="Partner">
                <select required value={f.partner_account_id} onChange={(e) => setF({ ...f, partner_account_id: e.target.value, name: f.name || `Prisaftale ${partners.find((p) => String(p.id) === e.target.value)?.name || ""}`.trim() })}>
                  <option value="">Vælg partner…</option>
                  {partners.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
                </select>
              </XField>
            )}
            <XField label="Navn på aftalen"><input required value={f.name} onChange={(e) => set("name", e.target.value)} /></XField>
            <XField label="Timepris ekskl. moms (tom = standard)"><input type="number" min={0} step="0.01" value={f.labor_rate} onChange={(e) => set("labor_rate", e.target.value)} /></XField>
            <XField label="Rabat på reservedele (%)"><input type="number" min={0} max={100} step="0.1" value={f.parts_discount_percent} onChange={(e) => set("parts_discount_percent", e.target.value)} /></XField>
            <XField label="Rabat på ydelser (%)"><input type="number" min={0} max={100} step="0.1" value={f.services_discount_percent} onChange={(e) => set("services_discount_percent", e.target.value)} /></XField>
            <XField label="Gyldig fra"><input type="date" value={f.valid_from} onChange={(e) => set("valid_from", e.target.value)} /></XField>
            <XField label="Gyldig til (tom = løbende)"><input type="date" value={f.valid_to} onChange={(e) => set("valid_to", e.target.value)} /></XField>
            <XField label="Status">
              <select value={f.active ? "1" : "0"} onChange={(e) => set("active", e.target.value === "1")}><option value="1">Aktiv</option><option value="0">Inaktiv</option></select>
            </XField>
            <XField label="Note" wide><input value={f.note || ""} onChange={(e) => set("note", e.target.value)} placeholder="Fx aftalt med indkøbschef, genforhandles årligt" /></XField>
          </div>
          <h3 className="dialog-sub">Faste priser på enkelte varer</h3>
          <p className="muted">Fast pris går forud for rabatten. Priser er ekskl. moms.</p>
          <table className="agreement-items">
            <thead><tr><th>Vare</th><th>Listepris</th><th>Aftalepris</th><th /></tr></thead>
            <tbody>
              {f.items.map((it: any, i: number) => (
                <tr key={it.part_catalog_id}>
                  <td><b>{it.part_number}</b> {it.description}</td>
                  <td>{kr(it.sales_price)}</td>
                  <td><input type="number" min={0} step="0.01" required value={it.fixed_price} onChange={(e) => set("items", f.items.map((x: any, j: number) => (j === i ? { ...x, fixed_price: e.target.value } : x)))} /></td>
                  <td><button type="button" className="icon-button" onClick={() => set("items", f.items.filter((_: any, j: number) => j !== i))}><Trash2 /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {canEdit && (
            <div className="agreement-add">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søg vare for at tilføje fast pris…" />
              {hits.filter((h) => !f.items.some((x: any) => x.part_catalog_id === h.id)).map((h) => (
                <button type="button" key={h.id} className="part-search-row" onClick={() => { set("items", [...f.items, { part_catalog_id: h.id, part_number: h.part_number, description: h.description, sales_price: h.list_price, fixed_price: h.list_price }]); setQ(""); }}>
                  <span className="part-search-main"><b>{h.part_number}</b> {h.description}</span><span className="part-search-price"><b>{kr(h.list_price)}</b></span>
                </button>
              ))}
            </div>
          )}
        </fieldset>
        <Notice error={error} />
        <div className="modal-actions">
          {canEdit && f.id && <XButton type="button" kind="danger" onClick={remove}>Slet aftale</XButton>}
          <XButton type="button" kind="ghost" onClick={close}>Luk</XButton>
          {canEdit && <XButton>Gem prisaftale</XButton>}
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dele hos teknikere (Overblik)
// ---------------------------------------------------------------------------
export function PartsAtTechniciansCard({ openActivity, canRemind }: { openActivity: (id: number) => void; canRemind: boolean }) {
  const [data, setData] = useState<any>(),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api<any>("/parts/at-technicians").then(setData).catch(() => {});
  }, []);
  if (!data?.items?.length) return null;
  async function remind() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await api<any>("/parts/at-technicians/remind", { method: "POST" });
      setNotice(`Rykker sendt til ${r.sent} tekniker${r.sent === 1 ? "" : "e"}${r.without_email ? ` · ${r.without_email} dele uden tekniker med e-mail` : ""}.`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card stale-cases parts-at-tech">
      <div className="card-head">
        <div>
          <h2><Wrench /> {data.items.length} reservedel{data.items.length === 1 ? "" : "e"} hos teknikere</h2>
          <p>Udleveret for over {data.days} dage siden uden at være monteret/returneret, eller defekte (DOA/WPIB) og ikke afleveret til leverandørretur.</p>
        </div>
        {canRemind && <XButton kind="secondary" disabled={busy} onClick={remind}><Send /> {busy ? "Sender…" : "Send rykker nu"}</XButton>}
      </div>
      <Notice error={error} notice={notice} />
      <div className="table-wrap">
        <table>
          <thead><tr><th>Tekniker</th><th>Del</th><th>Sag</th><th>Type</th><th>Dage</th></tr></thead>
          <tbody>
            {data.items.slice(0, 25).map((x: any) => (
              <tr key={x.id} className="clickable" onClick={() => openActivity(x.activity_id)}>
                <td>{x.technician_name || <span className="muted">Ikke tildelt</span>}</td>
                <td><b>{x.order_number || x.part_number}</b> {x.description}<small>{x.quantity} stk.</small></td>
                <td>#{x.activity_id}<small>{x.customer_name}</small></td>
                <td>{x.kind === "defect" ? `Defekt (${x.status}) – til retur` : "Udleveret, ikke monteret"}</td>
                <td><b>{x.days}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Kundesøgning i e-conomic
// ---------------------------------------------------------------------------
export function EconomicCustomerSearch({ onPick }: { onPick: (c: any) => void }) {
  const [q, setQ] = useState(""),
    [hits, setHits] = useState<any[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    seq = useRef(0);
  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      setError("");
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(() => {
      setBusy(true);
      api<any[]>(`/economic/customers/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => n === seq.current && (setHits(r), setError("")))
        .catch((e) => n === seq.current && (setHits([]), setError(e.message)))
        .finally(() => n === seq.current && setBusy(false));
    }, 400);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="field wide economic-search">
      <span>Hent fra e-conomic</span>
      <label className="part-search-q">
        <Building2 />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søg på navn, CVR eller e-conomic-kundenummer" />
      </label>
      {busy && <small className="muted">Søger i e-conomic…</small>}
      {error && <small className="danger-text">{error}</small>}
      {hits.map((c) => (
        <button type="button" key={c.customerNumber} className="part-search-row" disabled={!!c.csm_customer_id} onClick={() => { onPick(c); setQ(""); setHits([]); }}>
          <span className="part-search-main">
            <b>{c.name}</b> <small>e-conomic nr. {c.customerNumber}{c.cvr ? ` · CVR ${c.cvr}` : ""}{c.barred ? " · SPÆRRET" : ""}</small>
            <small>{[c.address, [c.zip, c.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</small>
          </span>
          <span className="part-search-price">{c.csm_customer_id ? <small>Findes allerede i CSM</small> : <small>Brug kunden</small>}</span>
        </button>
      ))}
      {!busy && q.trim().length >= 2 && !hits.length && !error && <small className="muted">Ingen kunder fundet i e-conomic.</small>}
    </div>
  );
}

/** Systemflag (fx om engelske kundemails er slået til). Hentes én gang pr. side. */
let flagsPromise: Promise<any> | null = null;
export function useOpsFlags() {
  const [flags, setFlags] = useState<any>({});
  useEffect(() => {
    (flagsPromise ||= api<any>("/operations/flags").catch(() => ({}))).then(setFlags);
  }, []);
  return flags as { english_mails_enabled?: boolean };
}
