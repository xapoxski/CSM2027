// Drift og kundeservice: offentlig sagsstatus, advarsler om sager der står stille,
// reklamationsvindue, backupstatus, SMS (forberedt) og mailskabeloner.
import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Check, CircleAlert, Clock3, DatabaseBackup, MapPin, MessageSquare, PackageCheck, Search, ShieldCheck, Truck, Wrench } from "lucide-react";
import { api } from "./api";
import { CompanyName, Notice, XButton, XField } from "./Extensions";

const dkDate = (v: any) => (v ? new Date(v).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" }) : "");
const dkDateTime = (v: any) => (v ? new Date(v).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

// ---------------------------------------------------------------------------
// 1. Offentlig sagsstatus (/status)
// ---------------------------------------------------------------------------
export function PublicCaseStatusPage() {
  const params = new URLSearchParams(window.location.search);
  const [caseNo, setCaseNo] = useState(params.get("sag") || ""),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<any>();
  async function lookup(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      setResult(await api(`/public/case-status?case=${encodeURIComponent(caseNo)}&code=${encodeURIComponent(code)}`));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="photo-upload-page case-status-page">
      <header>
        <a href="/indskrivning" className="external-logo">
          <span><Wrench /></span>
          <b><CompanyName /><small>Status på din reparation</small></b>
        </a>
        <ShieldCheck />
      </header>
      <article>
        <span className="kicker">SAGSSTATUS</span>
        <h1>Hvor langt er din reparation?</h1>
        <p>Skriv sagsnummeret fra din kvittering og det telefonnummer (eller postnummer), du oplyste ved indlevering.</p>
        <form className="case-status-form" onSubmit={lookup}>
          <label className="external-field">
            <span>Sagsnummer</span>
            <input required inputMode="numeric" value={caseNo} onChange={(e) => setCaseNo(e.target.value)} placeholder="Fx 10482" />
          </label>
          <label className="external-field">
            <span>Telefonnummer eller postnummer</span>
            <input required inputMode="numeric" autoComplete="tel" value={code} onChange={(e) => setCode(e.target.value)} placeholder="8 cifre eller 4 cifre" />
          </label>
          <button disabled={busy}>
            <Search />
            {busy ? "Søger…" : "Vis status"}
          </button>
        </form>
        {error && <div className="external-error"><CircleAlert />{error}</div>}
        {result && (
          <section className={`case-status-result ${result.ready ? "ready" : result.closed ? "closed" : ""}`}>
            <div className="case-status-head">
              <span>{result.ready ? <PackageCheck /> : result.closed ? <Check /> : <Clock3 />}</span>
              <div>
                <small>Sag #{result.id}{result.product ? ` · ${result.product}` : ""}</small>
                <h2>{result.status_text}</h2>
              </div>
            </div>
            <dl>
              <div><dt>Status</dt><dd>{result.status}</dd></div>
              <div><dt>Indleveret</dt><dd>{dkDate(result.created_at)}</dd></div>
              {result.eta_at && <div><dt>Forventet færdig</dt><dd>{dkDate(result.eta_at)}</dd></div>}
              {result.closed_at && <div><dt>Afsluttet</dt><dd>{dkDate(result.closed_at)}</dd></div>}
              {result.tracking && <div><dt><Truck /> Forsendelse</dt><dd>{[result.carrier, result.tracking].filter(Boolean).join(" · ")}</dd></div>}
            </dl>
            {result.ready && result.store && (
              <div className="case-status-store"><MapPin /><div><b>Afhentes i {result.store.name}</b>{result.store.address && <small>{result.store.address}</small>}<small>Husk din kvittering eller sagsnummer.</small></div></div>
            )}
            {result.events?.length > 0 && (
              <ol className="case-status-events">
                {result.events.map((e: any, i: number) => (
                  <li key={i}><b>{e.title}</b><small>{dkDateTime(e.created_at)}</small></li>
                ))}
              </ol>
            )}
          </section>
        )}
      </article>
    </main>
  );
}

// ---------------------------------------------------------------------------
// 4. Sager der står stille (overblik)
// ---------------------------------------------------------------------------
export function StaleCasesCard({ openActivity }: { openActivity: (id: number) => void }) {
  const [data, setData] = useState<any>(),
    [tab, setTab] = useState<"ready" | "customer" | "idle">("ready");
  useEffect(() => {
    api<any>("/alerts/stale")
      .then((d) => {
        setData(d);
        setTab(d.ready.length ? "ready" : d.customer.length ? "customer" : "idle");
      })
      .catch(() => {});
  }, []);
  if (!data) return null;
  const total = data.ready.length + data.customer.length + data.idle.length;
  if (!total) return null;
  const t = data.thresholds;
  const tabs: [typeof tab, string, number][] = [
    ["ready", `Ikke afhentet > ${t.ready_pickup_days} dage`, data.ready.length],
    ["customer", `Afventer kunde > ${t.waiting_customer_days} dage`, data.customer.length],
    ["idle", `Ingen ændringer > ${t.no_change_days} dage`, data.idle.length],
  ];
  const rows = data[tab] as any[];
  return (
    <section className="card stale-cases">
      <div className="card-head">
        <div>
          <h2><AlertTriangle /> {total} sag{total === 1 ? "" : "er"} kræver opmærksomhed</h2>
          <p>Sager der står stille. Grænserne ændres under Indstillinger › Drift.</p>
        </div>
      </div>
      <div className="stale-tabs" role="tablist">
        {tabs.map(([key, label, count]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} disabled={!count} onClick={() => setTab(key)}>
            {label} <b>{count}</b>
          </button>
        ))}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Sag</th><th>Kunde</th><th>Produkt</th><th>Status</th><th>Dage</th><th>Ansvarlig</th></tr>
          </thead>
          <tbody>
            {rows.slice(0, 25).map((x) => (
              <tr key={x.id} className="clickable" onClick={() => openActivity(x.id)}>
                <td><b>#{x.id}</b></td>
                <td>{x.customer_name}<small>{x.store_name || ""}</small></td>
                <td>{[x.vendor, x.product].filter(Boolean).join(" ") || "—"}</td>
                <td>{x.status}</td>
                <td><b className={x.days >= 2 * (tab === "ready" ? t.ready_pickup_days : tab === "customer" ? t.waiting_customer_days : t.no_change_days) ? "danger-text" : ""}>{x.days}</b></td>
                <td>{x.assigned_name || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > 25 && <small className="muted">Viser 25 af {rows.length}.</small>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 6. Reklamation – banner på sagen
// ---------------------------------------------------------------------------
export function WarrantyBanner({ activityId, openActivity }: { activityId: number; openActivity?: (id: number) => void }) {
  const [data, setData] = useState<any>();
  useEffect(() => {
    api<any>(`/activities/${activityId}/warranty-history`).then(setData).catch(() => {});
  }, [activityId]);
  if (!data || (!data.parent && !data.previous?.length)) return null;
  const open = (id: number) => (openActivity ? openActivity(id) : window.open(`/sag/${id}`, "_blank"));
  return (
    <div className={`warranty-banner ${data.parent ? "linked" : ""}`}>
      <ShieldCheck />
      <div>
        {data.parent ? (
          <>
            <b>Reklamation på sag #{data.parent.id}</b>
            <small>
              Repareret {dkDate(data.parent.closed_at)}{data.parent.close_code ? ` (${data.parent.close_code})` : ""}
              {data.parent.repair_description ? ` · ${String(data.parent.repair_description).slice(0, 120)}` : ""}
            </small>
            <button type="button" className="link-button" onClick={() => open(data.parent.id)}>Åbn den tidligere sag</button>
          </>
        ) : (
          <>
            <b>Enheden er repareret inden for de seneste {data.warranty_months} måneder</b>
            <small>Tjek om det er en reklamation på en tidligere reparation.</small>
            {data.previous.map((p: any) => (
              <button key={p.id} type="button" className="link-button" onClick={() => open(p.id)}>
                #{p.id} · afsluttet {dkDate(p.closed_at)}{p.close_code ? ` (${p.close_code})` : ""}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Skabeloner til manuelle mails
// ---------------------------------------------------------------------------
export function MessageTemplatePicker({ activityId, onPick }: { activityId: number; onPick: (t: { subject: string; body: string }) => void }) {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    api<any[]>(`/activities/${activityId}/message-templates`).then(setItems).catch(() => setItems([]));
  }, [activityId]);
  if (!items.length) return null;
  return (
    <XField label="Skabelon">
      <select
        value=""
        onChange={(e) => {
          const t = items.find((x) => String(x.id) === e.target.value);
          if (t) onPick({ subject: t.subject, body: t.body });
        }}
      >
        <option value="">Vælg skabelon – teksten kan rettes bagefter…</option>
        {items.map((t) => (
          <option key={t.id} value={t.id}>{t.name}</option>
        ))}
      </select>
    </XField>
  );
}

// ---------------------------------------------------------------------------
// Indstillinger › Drift
// ---------------------------------------------------------------------------
export function OperationsSettingsCard() {
  const [f, setF] = useState<any>(),
    [backup, setBackup] = useState<any>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [sending, setSending] = useState(false);
  useEffect(() => {
    api<any>("/operations/settings").then(setF).catch((e) => setError(e.message));
    api<any>("/system/backup-status").then(setBackup).catch(() => {});
  }, []);
  if (!f) return error ? <Notice error={error} /> : null;
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      setF({ ...f, ...(await api<any>("/operations/settings", { method: "PUT", body: JSON.stringify(f) })) });
      setNotice("Driftsindstillingerne er gemt.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function sendNow() {
    setError("");
    setNotice("");
    setSending(true);
    try {
      const r = await api<any>("/alerts/stale/send-now", { method: "POST" });
      setNotice(r.sent ? `Advarselsmail sendt (${r.count} sager).` : r.reason);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }
  return (
    <section className="card operations-settings">
      <div className="card-head">
        <div>
          <h2>Drift</h2>
          <p>Kundernes statusside, reklamationsperiode, advarsler om sager der står stille, og backup.</p>
        </div>
      </div>
      <form onSubmit={save}>
        <div className="form-grid">
          <XField label="Statusside for kunder">
            <select value={f.public_status_enabled ? "1" : "0"} onChange={(e) => set("public_status_enabled", e.target.value === "1")}>
              <option value="1">Slået til</option>
              <option value="0">Slået fra</option>
            </select>
          </XField>
          <XField label="Link til kunderne">
            <input readOnly value={f.status_url || "/status"} onFocus={(e) => e.target.select()} />
          </XField>
          <XField label="Reklamationsperiode (måneder)">
            <input type="number" min={0} max={60} value={f.warranty_months} onChange={(e) => set("warranty_months", e.target.value)} />
          </XField>
          <XField label="Ingen ændringer i (dage)">
            <input type="number" min={1} max={365} value={f.stale_no_change_days} onChange={(e) => set("stale_no_change_days", e.target.value)} />
          </XField>
          <XField label="Afventer kunde i (dage)">
            <input type="number" min={1} max={365} value={f.stale_waiting_customer_days} onChange={(e) => set("stale_waiting_customer_days", e.target.value)} />
          </XField>
          <XField label="Klar til afhentning i (dage)">
            <input type="number" min={1} max={365} value={f.stale_ready_pickup_days} onChange={(e) => set("stale_ready_pickup_days", e.target.value)} />
          </XField>
          <XField label="Daglig advarselsmail til" wide>
            <input value={f.alert_emails} onChange={(e) => set("alert_emails", e.target.value)} placeholder="fx drift@fixphone.dk – tom = ingen mail" />
          </XField>
          <XField label="Rykker for dele hos teknikere">
            <select value={f.parts_reminder_enabled ? "1" : "0"} onChange={(e) => set("parts_reminder_enabled", e.target.value === "1")}>
              <option value="0">Ingen automatisk rykker</option>
              <option value="1">Daglig mail til teknikeren</option>
            </select>
          </XField>
          <XField label="Rykker efter (dage)">
            <input type="number" min={1} max={90} value={f.parts_reminder_days} onChange={(e) => set("parts_reminder_days", e.target.value)} />
          </XField>
          <label className="check-line field wide">
            <input type="checkbox" checked={!!f.english_mails_enabled} onChange={(e) => set("english_mails_enabled", e.target.checked)} />
            Kundemails på engelsk, når kunden ikke taler dansk (vælges pr. kunde/sag; skabelonerne skal have en engelsk tekst)
          </label>
          <XField label="Sendes kl.">
            <select value={f.alert_hour} onChange={(e) => set("alert_hour", Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
          </XField>
        </div>
        <p className="muted">
          {"Brug {{statuslink}} i beskedskabelonerne for at sende kunden et direkte link til statussiden."}
          {f.last_alert_date ? ` Seneste advarselsmail: ${dkDate(f.last_alert_date)}.` : ""}
        </p>
        <Notice error={error} notice={notice} />
        <div className="mail-actions">
          <XButton type="button" kind="secondary" disabled={sending || !f.alert_emails} onClick={sendNow}>{sending ? "Sender…" : "Send advarselsmail nu"}</XButton>
          <XButton>Gem driftsindstillinger</XButton>
        </div>
      </form>
      <div className={`backup-status ${!backup?.configured ? "" : backup.ok === false || backup.stale ? "bad" : "good"}`}>
        <DatabaseBackup />
        <div>
          <b>Automatisk backup</b>
          {!backup ? (
            <small>Henter status…</small>
          ) : !backup.configured ? (
            <small>Ingen backup fundet. Backup-tjenesten i Docker Compose skriver til mappen <code>backups</code> hver nat – se README.</small>
          ) : backup.ok === false ? (
            <small>Seneste backup fejlede {dkDateTime(backup.finished_at)}: {backup.error}</small>
          ) : (
            <small>
              Seneste backup {dkDateTime(backup.finished_at)} ({backup.age_hours} timer siden){backup.database_bytes ? ` · database ${(backup.database_bytes / 1048576).toFixed(1)} MB` : ""}
              {backup.uploads_bytes ? ` · dokumenter ${(backup.uploads_bytes / 1048576).toFixed(1)} MB` : ""}
              {backup.kept != null ? ` · ${backup.kept} backups gemt` : ""}
              {backup.stale ? " – ADVARSEL: over 30 timer gammel" : ""}
            </small>
          )}
        </div>
      </div>
      <div className="backup-status future">
        <ShieldCheck />
        <div>
          <b>Tofaktor-login (forberedt)</b>
          <small>Systemet er klar til koder fra en authenticator-app (fx Microsoft Authenticator). Opsætning pr. bruger bliver slået til senere.</small>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// SMS (forberedt) – erstatter pladsholderen under mailserver-indstillinger
// ---------------------------------------------------------------------------
export function SmsSettingsCard() {
  const [f, setF] = useState<any>(),
    [token, setToken] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    api<any>("/sms-settings").then(setF).catch((e) => setError(e.message));
  }, []);
  if (!f) return null;
  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      setF(await api("/sms-settings", { method: "PUT", body: JSON.stringify({ ...f, token }) }));
      setToken("");
      setNotice("SMS-indstillingerne er gemt.");
    } catch (e: any) {
      setError(e.message);
    }
  }
  return (
    <form className="future-channel" onSubmit={save}>
      <div className="channel-head">
        <span><MessageSquare /></span>
        <div>
          <h3>SMS-gateway</h3>
          <p>{f.status}</p>
        </div>
      </div>
      <p className="muted">
        Forberedt til GatewayAPI (dansk udbyder). Når SMS er slået til, sendes SMS-skabelonerne automatisk på de valgte hændelser – ellers står de som "Afventer SMS-gateway".
      </p>
      <div className="form-grid single">
        <XField label="Udbyder">
          <select value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value, enabled: e.target.value === "none" ? false : f.enabled })}>
            <option value="none">Ingen</option>
            <option value="gatewayapi">GatewayAPI</option>
          </select>
        </XField>
        {f.provider !== "none" && (
          <>
            <XField label="Afsendernavn (højst 11 tegn)">
              <input maxLength={11} value={f.sender || ""} onChange={(e) => setF({ ...f, sender: e.target.value })} placeholder="FixPhone" />
            </XField>
            <XField label={f.has_token ? "API-token (gemt – udfyld kun for at skifte)" : "API-token"}>
              <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
            </XField>
            <label className="check-line">
              <input type="checkbox" checked={!!f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Send SMS til kunder
            </label>
          </>
        )}
      </div>
      <Notice error={error} notice={notice} />
      <XButton kind="secondary">Gem SMS</XButton>
    </form>
  );
}
