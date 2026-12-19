// Leverandørretur (RMA): send defekte dele og lagervarer retur og følg kreditnotaen.
import { useEffect, useState, type FormEvent } from "react";
import { FileText, PackageX, Plus, Trash2, Undo2 } from "lucide-react";
import { api } from "./api";
import { Notice, XButton, XField } from "./Extensions";

const REASONS = ["Defekt", "Fejlbestilling", "Overskud", "Andet"];
const kr = new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK" });
const dkDate = (v?: string) => (v ? new Date(v).toLocaleDateString("da-DK") : "—");
const tone = (s: string) =>
  s === "Krediteret" ? "green" : s === "Afsendt" ? "blue" : s === "Delvist krediteret" ? "amber" : s === "Afvist" ? "red" : s === "Kladde" ? "gray" : "gray";

function Badge({ children, t }: { children: string; t: string }) {
  return (
    <span className={`badge ${t}`}>
      <i />
      {children}
    </span>
  );
}

function Dialog({ kicker, title, children, close, submit, submitLabel, busy }: any) {
  return (
    <div className="modal-backdrop">
      <form
        className="modal"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="modal-head">
          <div>
            <span className="kicker">{kicker}</span>
            <h2>{title}</h2>
          </div>
          <button type="button" onClick={close}>
            ✕
          </button>
        </div>
        {children}
        <div className="modal-actions">
          <XButton type="button" kind="ghost" onClick={close}>
            Annuller
          </XButton>
          <XButton disabled={busy}>{submitLabel}</XButton>
        </div>
      </form>
    </div>
  );
}

export function SupplierReturnsPanel({
  warehouseId,
  canOperate,
  canAdjust,
  openActivity,
}: {
  warehouseId: number;
  canOperate: boolean;
  canAdjust: boolean;
  openActivity: (id: number) => void;
}) {
  const [rows, setRows] = useState<any[]>([]),
    [candidates, setCandidates] = useState<any[]>([]),
    [onlyOpen, setOnlyOpen] = useState(true),
    [creating, setCreating] = useState(false),
    [dialog, setDialog] = useState<{ kind: "ship" | "credit" | "reject"; r: any }>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const canAct = canOperate && canAdjust;
  const load = async () => {
    try {
      const [r, c] = await Promise.all([
        api<any[]>(`/supplier-returns?warehouse_id=${warehouseId}${onlyOpen ? "&open=true" : ""}`),
        api<any[]>(`/supplier-returns/candidates?warehouse_id=${warehouseId}`),
      ]);
      setRows(r);
      setCandidates(c);
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    setError("");
    setNotice("");
    void load();
  }, [warehouseId, onlyOpen]);
  async function run(path: string, body: any, ok: string) {
    setError("");
    setNotice("");
    try {
      await api(path, { method: "POST", body: JSON.stringify(body) });
      setNotice(ok);
      setDialog(undefined);
      await load();
    } catch (e: any) {
      setError(e.message);
    }
  }
  const showMoney = rows.some((r) => r.can_credit) || candidates.some((c) => c.unit_cost !== undefined);
  return (
    <section className="card activity-card supplier-returns">
      <div className="card-head">
        <div>
          <h2>Leverandørretur (RMA)</h2>
          <p>Send defekte dele (DOA/WPIB) fra sager og varer fra lageret retur til leverandøren, og følg returen, til kreditnotaen er modtaget.</p>
        </div>
        <div className="row-actions">
          <label className="inline-check">
            <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Kun åbne
          </label>
          {canAct && (
            <XButton onClick={() => setCreating(true)}>
              <Plus />
              Ny retur
            </XButton>
          )}
        </div>
      </div>
      {candidates.length > 0 && (
        <div className="warehouse-lock-note return-candidates">
          <Undo2 />
          <div>
            <b>{candidates.length} defekte del(e) fra sager venter på at blive sendt retur</b>
            <span>
              {candidates
                .slice(0, 4)
                .map((c) => `${c.part_number} (${c.reason}, #${c.activity_id})`)
                .join(" · ")}
              {candidates.length > 4 ? " …" : ""}
            </span>
          </div>
        </div>
      )}
      <Notice error={error} notice={notice} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Retur</th>
              <th>Leverandør</th>
              <th>Dele</th>
              {showMoney && <th>Værdi</th>}
              <th>Afsendt</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <b className="activity-no">{r.return_number}</b>
                  <small>{r.rma_number ? `RMA ${r.rma_number}` : "Intet RMA-nr."}</small>
                </td>
                <td>
                  {r.supplier_name}
                  {r.tracking_number && (
                    <small>
                      {[r.carrier, r.tracking_number].filter(Boolean).join(" · ")}
                    </small>
                  )}
                </td>
                <td>
                  {r.lines.map((l: any) => (
                    <small key={l.id}>
                      {l.quantity} × {l.part_number} · {l.reason}
                      {l.activity_id ? (
                        <>
                          {" · "}
                          <a
                            href="#"
                            onClick={(e) => {
                              e.preventDefault();
                              openActivity(l.activity_id);
                            }}
                          >
                            #{l.activity_id}
                          </a>
                        </>
                      ) : (
                        " · lager"
                      )}
                    </small>
                  ))}
                </td>
                {showMoney && (
                  <td>
                    {r.value !== undefined ? kr.format(Number(r.value)) : "—"}
                    {r.credited_amount != null && <small>Krediteret {kr.format(Number(r.credited_amount))}</small>}
                  </td>
                )}
                <td>
                  {dkDate(r.shipped_at)}
                  {r.days_open != null && !["Krediteret", "Afvist"].includes(r.status) && (
                    <small className={r.days_open > 30 ? "overdue" : ""}>{r.days_open} dage uden kreditnota</small>
                  )}
                </td>
                <td>
                  <Badge t={tone(r.status)}>{r.status}</Badge>
                  {r.credit_note_number && <small>Kreditnota {r.credit_note_number}</small>}
                  {r.rejection_reason && <small>{r.rejection_reason}</small>}
                </td>
                <td>
                  <div className="row-actions">
                    <a className="button ghost" href={`/api/supplier-returns/${r.id}/slip.pdf`} target="_blank" rel="noreferrer" title="Returseddel til pakken">
                      <FileText />
                      Returseddel
                    </a>
                    {r.can_operate && canAdjust && r.status === "Kladde" && (
                      <>
                        <XButton kind="secondary" onClick={() => setDialog({ kind: "ship", r })}>
                          Afsend
                        </XButton>
                        <XButton
                          kind="ghost"
                          onClick={() => window.confirm(`Annullér ${r.return_number}? Delene kan derefter vælges på en ny retur.`) && run(`/supplier-returns/${r.id}/cancel`, {}, `${r.return_number} er annulleret.`)}
                        >
                          Annullér
                        </XButton>
                      </>
                    )}
                    {r.can_operate && canAdjust && ["Afsendt", "Delvist krediteret"].includes(r.status) && (
                      <>
                        {r.can_credit && (
                          <XButton kind="secondary" onClick={() => setDialog({ kind: "credit", r })}>
                            Kreditnota
                          </XButton>
                        )}
                        <XButton kind="ghost" onClick={() => setDialog({ kind: "reject", r })}>
                          Afvist
                        </XButton>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <div className="empty">
          <PackageX />
          <h3>{onlyOpen ? "Ingen åbne leverandørreturer" : "Ingen leverandørreturer"}</h3>
          <p>Opret en retur for defekte dele eller varer, der skal tilbage til leverandøren.</p>
        </div>
      )}
      {creating && (
        <NewReturnDialog
          warehouseId={warehouseId}
          candidates={candidates}
          close={() => setCreating(false)}
          saved={(r: any) => {
            setCreating(false);
            setNotice(`${r.return_number} er oprettet som kladde. Udskriv returseddel og afsend, når pakken sendes.`);
            void load();
          }}
        />
      )}
      {dialog?.kind === "ship" && <ShipDialog r={dialog.r} close={() => setDialog(undefined)} submit={(b: any) => run(`/supplier-returns/${dialog.r.id}/ship`, b, `${dialog.r.return_number} er afsendt. Lagervarer er trukket fra lageret.`)} />}
      {dialog?.kind === "credit" && <CreditDialog r={dialog.r} close={() => setDialog(undefined)} submit={(b: any) => run(`/supplier-returns/${dialog.r.id}/credit`, b, `Kreditnota registreret på ${dialog.r.return_number}.`)} />}
      {dialog?.kind === "reject" && <RejectDialog r={dialog.r} close={() => setDialog(undefined)} submit={(b: any) => run(`/supplier-returns/${dialog.r.id}/reject`, b, `${dialog.r.return_number} er markeret som afvist.`)} />}
    </section>
  );
}

function NewReturnDialog({ warehouseId, candidates, close, saved }: any) {
  const [suppliers, setSuppliers] = useState<any[]>([]),
    [stock, setStock] = useState<any[]>([]),
    [supplier, setSupplier] = useState(""),
    [picked, setPicked] = useState<number[]>([]),
    [lines, setLines] = useState<any[]>([]),
    [rma, setRma] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    api<any[]>("/suppliers").then((s) => setSuppliers(s.filter((x) => x.active))).catch((e) => setError(e.message));
    api<any[]>(`/inventory?warehouse_id=${warehouseId}`).then((s) => setStock(s.filter((x) => x.available > 0))).catch(() => {});
  }, [warehouseId]);
  const visible = candidates.filter((c: any) => !supplier || !c.supplier_id || String(c.supplier_id) === supplier);
  function toggle(c: any) {
    if (!supplier && c.supplier_id) setSupplier(String(c.supplier_id));
    setPicked(picked.includes(c.part_id) ? picked.filter((x) => x !== c.part_id) : [...picked, c.part_id]);
  }
  async function submit() {
    setError("");
    setBusy(true);
    try {
      const r = await api<any>("/supplier-returns", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: Number(supplier),
          warehouse_id: warehouseId,
          rma_number: rma,
          note,
          lines: [
            ...picked.map((part_id) => ({ part_id })),
            ...lines.filter((l) => l.part_catalog_id).map((l) => ({ part_catalog_id: Number(l.part_catalog_id), quantity: Number(l.quantity), reason: l.reason, serial_number: l.serial_number })),
          ],
        }),
      });
      saved(r);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog kicker="LEVERANDØRRETUR" title="Ny retur til leverandør" close={close} submit={submit} submitLabel="Opret kladde" busy={busy || !supplier || (!picked.length && !lines.some((l) => l.part_catalog_id))}>
      <div className="form-grid">
        <XField label="Leverandør">
          <select required value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">Vælg leverandør…</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </XField>
        <XField label="RMA / returaftale (kan udfyldes senere)">
          <input value={rma} maxLength={80} onChange={(e) => setRma(e.target.value)} />
        </XField>
      </div>
      <h3 className="dialog-sub">Defekte dele fra sager</h3>
      {visible.length ? (
        <div className="return-pick">
          {visible.map((c: any) => (
            <label key={c.part_id}>
              <input type="checkbox" checked={picked.includes(c.part_id)} onChange={() => toggle(c)} />
              <span>
                <b>
                  {c.part_number} · {c.reason}
                </b>
                <small>
                  {c.description} · sag #{c.activity_id} · {c.order_number}
                  {c.supplier_name ? ` · ${c.supplier_name}` : " · ingen leverandør registreret"}
                </small>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="scan-idle">Ingen defekte sagsdele {supplier ? "for denne leverandør" : ""} venter på retur.</p>
      )}
      <h3 className="dialog-sub">Varer fra lageret</h3>
      {lines.map((l, n) => (
        <div className="return-line" key={n}>
          <select value={l.part_catalog_id} onChange={(e) => setLines(lines.map((x, i) => (i === n ? { ...x, part_catalog_id: e.target.value } : x)))}>
            <option value="">Vælg vare…</option>
            {stock.map((s) => (
              <option key={s.part_catalog_id} value={s.part_catalog_id}>
                {s.part_number} · {s.description} ({s.available} ledig)
              </option>
            ))}
          </select>
          <input type="number" min={1} value={l.quantity} onChange={(e) => setLines(lines.map((x, i) => (i === n ? { ...x, quantity: e.target.value } : x)))} title="Antal" />
          <select value={l.reason} onChange={(e) => setLines(lines.map((x, i) => (i === n ? { ...x, reason: e.target.value } : x)))}>
            {REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <input placeholder="Serie / IMEI" value={l.serial_number} onChange={(e) => setLines(lines.map((x, i) => (i === n ? { ...x, serial_number: e.target.value } : x)))} />
          <button type="button" className="icon-button" title="Fjern linje" onClick={() => setLines(lines.filter((_, i) => i !== n))}>
            <Trash2 />
          </button>
        </div>
      ))}
      <XButton type="button" kind="ghost" onClick={() => setLines([...lines, { part_catalog_id: "", quantity: 1, reason: "Defekt", serial_number: "" }])}>
        <Plus />
        Tilføj lagervare
      </XButton>
      <div className="form-grid">
        <XField label="Note til leverandøren" wide>
          <textarea rows={2} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
        </XField>
      </div>
      <Notice error={error} />
    </Dialog>
  );
}

function ShipDialog({ r, close, submit }: any) {
  const [f, setF] = useState({ rma_number: r.rma_number || "", carrier: r.carrier || "", tracking_number: r.tracking_number || "" });
  const stockLines = r.lines.filter((l: any) => !l.activity_id).length;
  return (
    <Dialog kicker={r.return_number} title="Afsend retur" close={close} submit={() => submit(f)} submitLabel="Afsend">
      <p className="scan-idle">
        {stockLines ? `${stockLines} lagerlinje(r) trækkes fra lageret ved afsendelse. ` : ""}Sagerne får en note om, at den defekte del er sendt retur.
      </p>
      <div className="form-grid">
        <XField label="RMA / returaftale">
          <input value={f.rma_number} onChange={(e) => setF({ ...f, rma_number: e.target.value })} />
        </XField>
        <XField label="Fragtfirma">
          <input value={f.carrier} onChange={(e) => setF({ ...f, carrier: e.target.value })} placeholder="GLS, PostNord …" />
        </XField>
        <XField label="Pakkenummer / tracking" wide>
          <input value={f.tracking_number} onChange={(e) => setF({ ...f, tracking_number: e.target.value })} />
        </XField>
      </div>
    </Dialog>
  );
}

function CreditDialog({ r, close, submit }: any) {
  const remaining = Math.max(0, Number(r.value || 0) - (r.status === "Delvist krediteret" ? Number(r.credited_amount || 0) : 0));
  const [f, setF] = useState({ credit_note_number: "", credited_amount: remaining.toFixed(2), final: false });
  return (
    <Dialog kicker={r.return_number} title="Registrér kreditnota" close={close} submit={() => submit({ ...f, credited_amount: Number(String(f.credited_amount).replace(",", ".")) })} submitLabel="Gem kreditnota">
      <p className="scan-idle">
        Returens værdi: {kr.format(Number(r.value || 0))}
        {r.status === "Delvist krediteret" ? ` · allerede krediteret ${kr.format(Number(r.credited_amount || 0))}` : ""}. Et mindre beløb giver status “Delvist krediteret”.
      </p>
      <div className="form-grid">
        <XField label="Kreditnotanummer">
          <input required value={f.credit_note_number} onChange={(e) => setF({ ...f, credit_note_number: e.target.value })} />
        </XField>
        <XField label="Krediteret beløb (kr.)">
          <input required inputMode="decimal" value={f.credited_amount} onChange={(e) => setF({ ...f, credited_amount: e.target.value })} />
        </XField>
      </div>
      <label className="inline-check">
        <input type="checkbox" checked={f.final} onChange={(e) => setF({ ...f, final: e.target.checked })} /> Afslut returen, selv om beløbet er mindre (leverandøren krediterer ikke mere)
      </label>
    </Dialog>
  );
}

function RejectDialog({ r, close, submit }: any) {
  const stockLines = r.lines.filter((l: any) => !l.activity_id).length;
  const [f, setF] = useState({ reason: "", restock: false });
  return (
    <Dialog kicker={r.return_number} title="Leverandøren har afvist returen" close={close} submit={() => submit(f)} submitLabel="Markér som afvist">
      <div className="form-grid">
        <XField label="Leverandørens begrundelse" wide>
          <textarea required rows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        </XField>
      </div>
      {stockLines > 0 && (
        <label className="inline-check">
          <input type="checkbox" checked={f.restock} onChange={(e) => setF({ ...f, restock: e.target.checked })} /> Varerne er kommet retur – læg {stockLines} lagerlinje(r) tilbage på lager
        </label>
      )}
    </Dialog>
  );
}
