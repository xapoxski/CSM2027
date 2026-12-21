// Udskrifter: arbejdsliste pr. kø/tekniker og udskriftsmenu på sagen
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Printer } from "lucide-react";
import { api } from "./api";
import { XButton, XField } from "./Extensions";

export function WorklistDialog({ close, me }: { close: () => void; me?: { id: number; store_id?: number } }) {
  const [lookups, setLookups] = useState<any>(),
    [f, setF] = useState({ queue: "", assigned_to: "", store_id: "", status: "" }),
    [count, setCount] = useState<number>();
  useEffect(() => {
    api<any>("/lookups").then(setLookups).catch(() => {});
  }, []);
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  useEffect(() => {
    setCount(undefined);
    const t = setTimeout(() => api<any[]>(`/worklist?${qs}`).then((r) => setCount(r.length)).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [qs]);
  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={(e) => {
          e.preventDefault();
          window.open(`/api/worklist.pdf?${qs}`, "_blank");
        }}
      >
        <div className="modal-head">
          <div>
            <span className="kicker">UDSKRIV KØ</span>
            <h2>Arbejdsliste til teknikere</h2>
          </div>
          <button type="button" onClick={close}>
            ✕
          </button>
        </div>
        <div className="form-grid">
          <XField label="Kø">
            <select value={f.queue} onChange={(e) => setF({ ...f, queue: e.target.value })}>
              <option value="">Alle køer</option>
              {(lookups?.queues || []).map((q: string) => (
                <option key={q}>{q}</option>
              ))}
            </select>
          </XField>
          <XField label="Tekniker">
            <select value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}>
              <option value="">Alle</option>
              {me && <option value={me.id}>Mine sager</option>}
              <option value="none">Ikke tildelt</option>
              {(lookups?.users || []).map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </XField>
          <XField label="Butik">
            <select value={f.store_id} onChange={(e) => setF({ ...f, store_id: e.target.value })}>
              <option value="">Alle butikker</option>
              {(lookups?.stores || []).map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </XField>
          <XField label="Status">
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="">Alle åbne</option>
              {(lookups?.statuses || []).filter((s: string) => s !== "Afsluttet").map((s: string) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </XField>
        </div>
        <p className="scan-idle">
          Sorteret efter prioritet, ETA og alder. Listen viser kunde, produkt og serienr., opgave, status og tekniker, antal arbejdsdage siden oprettelse, ETA og bestilte dele, der endnu ikke er monteret.
          {count !== undefined && <b> {count} sag(er) kommer med.</b>}
        </p>
        <div className="modal-actions">
          <XButton type="button" kind="ghost" onClick={close}>
            Luk
          </XButton>
          <XButton disabled={count === 0}>
            <Printer />
            Udskriv arbejdsliste
          </XButton>
        </div>
      </form>
    </div>
  );
}

/** Udskriftsmenu på sagen (gamle Activity/Print.aspx): vælg rapport. */
export function ActivityPrintMenu({ id, canFinance }: { id: number; canFinance: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);
  const go = (url: string) => {
    window.open(url, "_blank");
    setOpen(false);
  };
  const items: [string, string, string][] = [
    ["Servicerapport", canFinance ? "Med priser og reservedele" : "Med reservedele", `/api/activities/${id}/report.pdf?type=service`],
    ...(canFinance ? ([["Servicerapport uden priser", "Til kunden, når beløb ikke skal vises", `/api/activities/${id}/report.pdf?type=service&prices=0`]] as [string, string, string][]) : []),
    ["Kunderapport / kvittering", "Indlevering: produkt, skader, tilbehør og opgave", `/api/activities/${id}/report.pdf?type=customer`],
    ["Følgeseddel", "Til pakken ved forsendelse", `/api/activities/${id}/report.pdf?type=delivery`],
    ["Label", "Sagslabel til labelprinteren", `/api/activities/${id}/label.print`],
    ["Tilbehørslabels", "Én label pr. stykke medfølgende tilbehør", `/api/activities/${id}/accessory-labels.print`],
  ];
  return (
    <div className="print-menu" ref={ref}>
      <XButton kind="secondary" type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Printer />
        Udskriv
        <ChevronDown />
      </XButton>
      {open && (
        <div className="print-menu-list" role="menu">
          {items.map(([t, d, url]) => (
            <button key={t} type="button" role="menuitem" onClick={() => go(url)}>
              <b>{t}</b>
              <small>{d}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
