// Leverandørretur (RMA): defekte dele (DOA/WPIB) fra sager og varer fra lager sendes retur
// til leverandøren og følges, indtil kreditnotaen er modtaget. Svarer til det gamle CSM's
// PartReturns / EngineerPartReturns og Excel-eksporten "returdele uden kreditnota".
import type { Express } from "express";
import type { PoolClient } from "pg";
import { pool, query } from "./db.js";
import { requireAuth, requirePermission } from "./auth.js";

type Helpers = {
  pdfBuffer: (build: (doc: PDFKit.PDFDocument) => void) => Promise<Buffer>;
  pdfTitle: (doc: PDFKit.PDFDocument, title: string, subtitle: string) => void;
  canOperateWarehouse: (user: Express.Request["user"], warehouseId: number) => boolean;
  hasPermission: (user: Express.Request["user"], permission: string) => boolean;
};

export const RETURN_REASONS = ["DOA", "WPIB", "Defekt", "Fejlbestilling", "Overskud", "Andet"] as const;
const OPEN_STATUSES = ["Kladde", "Afsendt", "Delvist krediteret"];

const id = (v: any) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
};
const str = (v: any, max = 200) => {
  const s = String(v ?? "").trim();
  return s ? s.slice(0, max) : null;
};
const money = (v: any) => {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
};

export async function initSupplierReturns() {
  await query(`
    CREATE TABLE IF NOT EXISTS supplier_returns (
      id SERIAL PRIMARY KEY, return_number TEXT UNIQUE NOT NULL,
      supplier_id INTEGER NOT NULL REFERENCES suppliers(id), warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
      status TEXT NOT NULL DEFAULT 'Kladde', rma_number TEXT, carrier TEXT, tracking_number TEXT, note TEXT,
      shipped_at TIMESTAMPTZ, shipped_by INTEGER REFERENCES users(id),
      credit_note_number TEXT, credited_amount NUMERIC(12,2), credited_at TIMESTAMPTZ,
      rejection_reason TEXT, closed_by INTEGER REFERENCES users(id),
      created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS supplier_return_lines (
      id SERIAL PRIMARY KEY, supplier_return_id INTEGER NOT NULL REFERENCES supplier_returns(id) ON DELETE CASCADE,
      part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id), part_id INTEGER REFERENCES parts(id),
      activity_id INTEGER REFERENCES activities(id), quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT 'Defekt', serial_number TEXT, note TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_supplier_returns_status ON supplier_returns(status, warehouse_id);
    CREATE INDEX IF NOT EXISTS idx_supplier_return_lines_part ON supplier_return_lines(part_id);
  `);
}

const listSql = `
  SELECT r.*, s.name supplier_name, s.email supplier_email, w.name warehouse_name, st.name store_name,
    cu.name created_by_name, su.name shipped_by_name,
    COALESCE(sum(l.quantity * l.unit_cost), 0)::numeric value,
    COALESCE(sum(l.quantity), 0)::int units,
    CASE WHEN r.shipped_at IS NOT NULL THEN floor(extract(epoch FROM (COALESCE(r.credited_at, now()) - r.shipped_at)) / 86400)::int END days_open,
    COALESCE(json_agg(json_build_object('id', l.id, 'part_catalog_id', l.part_catalog_id, 'part_id', l.part_id, 'activity_id', l.activity_id,
      'part_number', pc.part_number, 'description', pc.description, 'quantity', l.quantity, 'unit_cost', l.unit_cost,
      'reason', l.reason, 'serial_number', l.serial_number, 'order_number', p.order_number, 'note', l.note) ORDER BY l.id)
      FILTER (WHERE l.id IS NOT NULL), '[]') lines
  FROM supplier_returns r
  JOIN suppliers s ON s.id = r.supplier_id
  JOIN warehouses w ON w.id = r.warehouse_id
  LEFT JOIN stores st ON st.id = w.store_id
  LEFT JOIN users cu ON cu.id = r.created_by
  LEFT JOIN users su ON su.id = r.shipped_by
  LEFT JOIN supplier_return_lines l ON l.supplier_return_id = r.id
  LEFT JOIN part_catalog pc ON pc.id = l.part_catalog_id
  LEFT JOIN parts p ON p.id = l.part_id`;

async function loadReturn(rid: number, client?: PoolClient) {
  const run = client ? client.query.bind(client) : query;
  return (await run(`${listSql} WHERE r.id = $1 GROUP BY r.id, s.name, s.email, w.name, st.name, cu.name, su.name`, [rid])).rows[0];
}

async function caseEvent(client: PoolClient, activityId: number, title: string, body: string | null, meta: any, userId: number) {
  await client.query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'part',$2,$3,$4,$5)",
    [activityId, title, body, JSON.stringify(meta), userId],
  );
}

export function registerSupplierReturnRoutes(app: Express, helpers: Helpers) {
  // Kostpriser, værdi og krediterede beløb vises kun for brugere med økonomiadgang
  const withAccess = (user: Express.Request["user"], r: any) => {
    const out = { ...r, can_operate: helpers.canOperateWarehouse(user, Number(r.warehouse_id)), can_credit: helpers.hasPermission(user, "finance.view") };
    if (!out.can_credit) {
      delete out.value;
      delete out.credited_amount;
      out.lines = (out.lines || []).map(({ unit_cost, ...l }: any) => l);
    }
    return out;
  };

  app.get("/api/supplier-returns", requireAuth, async (req, res) => {
    const warehouse = id(req.query.warehouse_id) || 0;
    const status = str(req.query.status, 40);
    const open = req.query.open === "true";
    const r = await query(
      `${listSql} WHERE ($1 = 0 OR r.warehouse_id = $1) AND ($2::text IS NULL OR r.status = $2) AND (NOT $3 OR r.status = ANY($4::text[]))
       GROUP BY r.id, s.name, s.email, w.name, st.name, cu.name, su.name
       ORDER BY CASE r.status WHEN 'Kladde' THEN 0 WHEN 'Afsendt' THEN 1 WHEN 'Delvist krediteret' THEN 2 ELSE 3 END, r.created_at DESC LIMIT 500`,
      [warehouse, status, open, OPEN_STATUSES],
    );
    res.json(r.rows.map((x: any) => withAccess(req.user, x)));
  });

  // Defekte sagsdele (DOA/WPIB), der endnu ikke er sendt retur – forslag til ny retur
  app.get("/api/supplier-returns/candidates", requireAuth, async (req, res) => {
    const warehouse = id(req.query.warehouse_id) || 0;
    const r = await query(
      `SELECT p.id part_id, p.activity_id, p.part_catalog_id, p.part_number, p.description, p.quantity, p.status reason,
         p.order_number, p.returned_at, COALESCE(p.supplier_id, pc.preferred_supplier_id) supplier_id, s.name supplier_name,
         COALESCE(pc.cost_price, p.unit_price, 0)::numeric unit_cost, a.serial_number activity_serial, p.warehouse_id
       FROM parts p
       JOIN part_catalog pc ON pc.id = p.part_catalog_id
       JOIN activities a ON a.id = p.activity_id
       LEFT JOIN suppliers s ON s.id = COALESCE(p.supplier_id, pc.preferred_supplier_id)
       WHERE p.status IN ('DOA', 'WPIB')
         AND ($1 = 0 OR p.warehouse_id = $1 OR p.warehouse_id IS NULL)
         AND NOT EXISTS (SELECT 1 FROM supplier_return_lines l JOIN supplier_returns r ON r.id = l.supplier_return_id
                         WHERE l.part_id = p.id AND r.status <> 'Annulleret')
       ORDER BY p.returned_at DESC NULLS LAST, p.id DESC LIMIT 500`,
      [warehouse],
    );
    res.json(helpers.hasPermission(req.user, "finance.view") ? r.rows : r.rows.map(({ unit_cost, ...x }: any) => x));
  });

  app.get("/api/supplier-returns/:id", requireAuth, async (req, res) => {
    const r = id(req.params.id) && (await loadReturn(id(req.params.id)!));
    if (!r) return res.status(404).json({ error: "Returen findes ikke" });
    res.json(withAccess(req.user, r));
  });

  app.post("/api/supplier-returns", requireAuth, requirePermission("inventory.adjust"), async (req, res) => {
    const b = req.body || {};
    const supplier = id(b.supplier_id), warehouse = id(b.warehouse_id);
    if (!warehouse || !helpers.canOperateWarehouse(req.user, warehouse))
      return res.status(403).json({ error: "Du kan kun oprette returer fra et lager, du må arbejde på" });
    if (!supplier || !(await query("SELECT 1 FROM suppliers WHERE id=$1", [supplier])).rowCount)
      return res.status(400).json({ error: "Vælg leverandør" });
    const raw = Array.isArray(b.lines) ? b.lines : [];
    if (!raw.length) return res.status(400).json({ error: "Returen skal have mindst én linje" });
    if (raw.length > 200) return res.status(400).json({ error: "Højst 200 linjer pr. retur" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const seq = (await client.query("SELECT nextval('supplier_returns_id_seq')::int id")).rows[0].id;
      const number = `LR-${new Date().getFullYear()}-${String(seq).padStart(6, "0")}`;
      await client.query(
        "INSERT INTO supplier_returns(id,return_number,supplier_id,warehouse_id,rma_number,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [seq, number, supplier, warehouse, str(b.rma_number, 80), str(b.note, 2000), req.user!.id],
      );
      const seenParts = new Set<number>();
      for (const l of raw) {
        const partId = id(l.part_id);
        if (partId) {
          if (seenParts.has(partId)) throw new Error("Samme sagsdel er valgt to gange");
          seenParts.add(partId);
          const p = (
            await client.query(
              `SELECT p.*, COALESCE(pc.cost_price, p.unit_price, 0)::numeric cost, a.serial_number activity_serial
               FROM parts p JOIN part_catalog pc ON pc.id = p.part_catalog_id JOIN activities a ON a.id = p.activity_id
               WHERE p.id = $1 FOR UPDATE OF p`,
              [partId],
            )
          ).rows[0];
          if (!p) throw new Error("Sagsdelen findes ikke");
          if (!["DOA", "WPIB"].includes(p.status)) throw new Error(`${p.order_number || p.part_number}: kun dele registreret som DOA eller WPIB kan sendes retur fra en sag`);
          const busy = await client.query(
            "SELECT r.return_number FROM supplier_return_lines l JOIN supplier_returns r ON r.id=l.supplier_return_id WHERE l.part_id=$1 AND r.status<>'Annulleret'",
            [partId],
          );
          if (busy.rowCount) throw new Error(`${p.order_number || p.part_number} er allerede på retur ${busy.rows[0].return_number}`);
          await client.query(
            "INSERT INTO supplier_return_lines(supplier_return_id,part_catalog_id,part_id,activity_id,quantity,unit_cost,reason,serial_number,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
            [seq, p.part_catalog_id, p.id, p.activity_id, p.quantity, p.cost, p.status, str(l.serial_number, 80) || p.activity_serial || null, str(l.note, 500)],
          );
        } else {
          const part = id(l.part_catalog_id), qty = Number(l.quantity);
          if (!part) throw new Error("Vælg en vare på alle linjer");
          if (!Number.isInteger(qty) || qty < 1 || qty > 9999) throw new Error("Antal skal være et helt tal mellem 1 og 9999");
          const reason = RETURN_REASONS.includes(l.reason) ? l.reason : null;
          if (!reason) throw new Error("Vælg en returårsag på alle lagerlinjer");
          const pc = (await client.query("SELECT cost_price FROM part_catalog WHERE id=$1", [part])).rows[0];
          if (!pc) throw new Error("Varen findes ikke");
          const cost = (helpers.hasPermission(req.user, "finance.view") ? money(l.unit_cost) : null) ?? Number(pc.cost_price || 0);
          await client.query(
            "INSERT INTO supplier_return_lines(supplier_return_id,part_catalog_id,quantity,unit_cost,reason,serial_number,note) VALUES($1,$2,$3,$4,$5,$6,$7)",
            [seq, part, qty, cost, reason, str(l.serial_number, 80), str(l.note, 500)],
          );
        }
      }
      await client.query("COMMIT");
      res.status(201).json(withAccess(req.user, await loadReturn(seq)));
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  });

  // Fælles indgang til handlinger: kræver lageradgang og låser returen
  async function act(req: any, res: any, run: (client: PoolClient, r: any) => Promise<void>) {
    const rid = id(req.params.id);
    if (!rid) return res.status(404).json({ error: "Returen findes ikke" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const r = (await client.query("SELECT * FROM supplier_returns WHERE id=$1 FOR UPDATE", [rid])).rows[0];
      if (!r) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Returen findes ikke" });
      }
      if (!helpers.canOperateWarehouse(req.user, Number(r.warehouse_id))) {
        await client.query("ROLLBACK");
        return res.status(403).json({ error: "Du har ikke adgang til lageret for denne retur" });
      }
      await run(client, r);
      await client.query("COMMIT");
      res.json(withAccess(req.user, await loadReturn(rid)));
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  }

  // Ret RMA, fragt, tracking og note (også efter afsendelse)
  app.patch("/api/supplier-returns/:id", requireAuth, requirePermission("inventory.adjust"), (req, res) =>
    act(req, res, async (client, r) => {
      if (["Annulleret", "Krediteret", "Afvist"].includes(r.status)) throw new Error(`Returen er ${r.status.toLowerCase()} og kan ikke ændres`);
      const b = req.body || {};
      await client.query(
        "UPDATE supplier_returns SET rma_number=$1,carrier=$2,tracking_number=$3,note=$4,updated_at=now() WHERE id=$5",
        [
          b.rma_number !== undefined ? str(b.rma_number, 80) : r.rma_number,
          b.carrier !== undefined ? str(b.carrier, 80) : r.carrier,
          b.tracking_number !== undefined ? str(b.tracking_number, 120) : r.tracking_number,
          b.note !== undefined ? str(b.note, 2000) : r.note,
          r.id,
        ],
      );
    }),
  );

  // Afsend: lagerlinjer trækkes fra lageret, sagsdele markeres som sendt retur
  app.post("/api/supplier-returns/:id/ship", requireAuth, requirePermission("inventory.adjust"), (req, res) =>
    act(req, res, async (client, r) => {
      if (r.status !== "Kladde") throw new Error("Kun kladder kan afsendes");
      const b = req.body || {};
      const lines = (await client.query("SELECT l.*,pc.part_number FROM supplier_return_lines l JOIN part_catalog pc ON pc.id=l.part_catalog_id WHERE supplier_return_id=$1 ORDER BY l.id", [r.id])).rows;
      if (!lines.length) throw new Error("Returen har ingen linjer");
      for (const l of lines) {
        if (l.part_id) continue;
        const stock = (
          await client.query(
            "SELECT quantity,reserved_quantity FROM warehouse_stock WHERE warehouse_id=$1 AND part_catalog_id=$2 FOR UPDATE",
            [r.warehouse_id, l.part_catalog_id],
          )
        ).rows[0];
        const available = stock ? Number(stock.quantity) - Number(stock.reserved_quantity) : 0;
        if (available < Number(l.quantity)) throw new Error(`${l.part_number}: kun ${Math.max(0, available)} ledig på lageret – returen kræver ${l.quantity}`);
        await client.query(
          "UPDATE warehouse_stock SET quantity=quantity-$1,updated_at=now() WHERE warehouse_id=$2 AND part_catalog_id=$3",
          [l.quantity, r.warehouse_id, l.part_catalog_id],
        );
        await client.query(
          "INSERT INTO inventory_transactions(part_catalog_id,from_warehouse_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,'leverandørretur',$3,$4,$5,$6,$7)",
          [l.part_catalog_id, r.warehouse_id, l.quantity, `Leverandørretur · ${l.reason}`, r.return_number, l.note, req.user!.id],
        );
      }
      const rma = b.rma_number !== undefined ? str(b.rma_number, 80) : r.rma_number;
      await client.query(
        "UPDATE supplier_returns SET status='Afsendt',shipped_at=now(),shipped_by=$1,rma_number=$2,carrier=$3,tracking_number=$4,updated_at=now() WHERE id=$5",
        [req.user!.id, rma, b.carrier !== undefined ? str(b.carrier, 80) : r.carrier, b.tracking_number !== undefined ? str(b.tracking_number, 120) : r.tracking_number, r.id],
      );
      const supplier = (await client.query("SELECT name FROM suppliers WHERE id=$1", [r.supplier_id])).rows[0]?.name || "leverandør";
      for (const l of lines.filter((x: any) => x.part_id)) {
        await client.query(
          "UPDATE parts SET return_number=COALESCE(NULLIF(return_number,''),$1),supplier_reference=COALESCE(supplier_reference,$2),updated_at=now() WHERE id=$3",
          [r.return_number, rma, l.part_id],
        );
        await caseEvent(client, l.activity_id, `Defekt del sendt retur til ${supplier} · ${r.return_number}`, rma ? `RMA ${rma}` : null, { supplier_return_id: r.id, part_id: l.part_id }, req.user!.id);
      }
    }),
  );

  // Kreditnota modtaget (fuldt eller delvist)
  app.post("/api/supplier-returns/:id/credit", requireAuth, requirePermission("inventory.adjust"), (req, res) =>
    act(req, res, async (client, r) => {
      if (!helpers.hasPermission(req.user, "finance.view")) throw new Error("Registrering af kreditnota kræver økonomiadgang");
      if (!["Afsendt", "Delvist krediteret"].includes(r.status)) throw new Error("Kun afsendte returer kan krediteres");
      const b = req.body || {};
      const note = str(b.credit_note_number, 80);
      if (!note) throw new Error("Angiv kreditnotanummer");
      const amount = money(b.credited_amount);
      if (amount === null) throw new Error("Angiv det krediterede beløb (0 eller mere)");
      const total = Number((await client.query("SELECT COALESCE(sum(quantity*unit_cost),0)::numeric v FROM supplier_return_lines WHERE supplier_return_id=$1", [r.id])).rows[0].v);
      const credited = Math.round((Number(r.status === "Delvist krediteret" ? r.credited_amount || 0 : 0) + amount) * 100) / 100;
      const status = credited + 0.005 >= total || b.final === true ? "Krediteret" : "Delvist krediteret";
      const notes = r.status === "Delvist krediteret" && r.credit_note_number && r.credit_note_number !== note ? `${r.credit_note_number}, ${note}` : note;
      await client.query(
        "UPDATE supplier_returns SET status=$1,credit_note_number=$2,credited_amount=$3,credited_at=now(),closed_by=$4,updated_at=now() WHERE id=$5",
        [status, notes, credited, req.user!.id, r.id],
      );
      const lines = (await client.query("SELECT DISTINCT activity_id FROM supplier_return_lines WHERE supplier_return_id=$1 AND activity_id IS NOT NULL", [r.id])).rows;
      for (const l of lines)
        await caseEvent(client, l.activity_id, `Kreditnota modtaget for leverandørretur ${r.return_number}`, `Kreditnota ${note}`, { supplier_return_id: r.id }, req.user!.id);
    }),
  );

  // Leverandøren afviser returen – lagervarer kan lægges tilbage på lager, hvis de kommer retur
  app.post("/api/supplier-returns/:id/reject", requireAuth, requirePermission("inventory.adjust"), (req, res) =>
    act(req, res, async (client, r) => {
      if (!["Afsendt", "Delvist krediteret"].includes(r.status)) throw new Error("Kun afsendte returer kan afvises");
      const reason = str(req.body?.reason, 1000);
      if (!reason) throw new Error("Angiv leverandørens begrundelse");
      if (req.body?.restock === true) {
        const lines = (await client.query("SELECT * FROM supplier_return_lines WHERE supplier_return_id=$1 AND part_id IS NULL", [r.id])).rows;
        for (const l of lines) {
          await client.query(
            "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity) VALUES($1,$2,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=warehouse_stock.quantity+$3,updated_at=now()",
            [r.warehouse_id, l.part_catalog_id, l.quantity],
          );
          await client.query(
            "INSERT INTO inventory_transactions(part_catalog_id,to_warehouse_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,'leverandørretur afvist',$3,'Afvist retur tilbage på lager',$4,$5,$6)",
            [l.part_catalog_id, r.warehouse_id, l.quantity, r.return_number, reason, req.user!.id],
          );
        }
      }
      await client.query(
        "UPDATE supplier_returns SET status='Afvist',rejection_reason=$1,closed_by=$2,credited_at=COALESCE(credited_at,now()),updated_at=now() WHERE id=$3",
        [reason, req.user!.id, r.id],
      );
      const lines = (await client.query("SELECT DISTINCT activity_id FROM supplier_return_lines WHERE supplier_return_id=$1 AND activity_id IS NOT NULL", [r.id])).rows;
      for (const l of lines)
        await caseEvent(client, l.activity_id, `Leverandørretur ${r.return_number} afvist`, reason, { supplier_return_id: r.id }, req.user!.id);
    }),
  );

  // Annullér kladde – sagsdelene bliver frie igen
  app.post("/api/supplier-returns/:id/cancel", requireAuth, requirePermission("inventory.adjust"), (req, res) =>
    act(req, res, async (client, r) => {
      if (r.status !== "Kladde") throw new Error("Kun kladder kan annulleres – en afsendt retur afsluttes med kreditnota eller afvisning");
      await client.query("UPDATE supplier_returns SET status='Annulleret',closed_by=$1,updated_at=now() WHERE id=$2", [req.user!.id, r.id]);
    }),
  );

  // Returseddel til leverandøren (følger pakken)
  app.get("/api/supplier-returns/:id/slip.pdf", requireAuth, async (req, res) => {
    const r = id(req.params.id) && (await loadReturn(id(req.params.id)!));
    if (!r) return res.status(404).json({ error: "Returen findes ikke" });
    const supplier = (await query("SELECT * FROM suppliers WHERE id=$1", [r.supplier_id])).rows[0];
    const buffer = await helpers.pdfBuffer((doc) => {
      helpers.pdfTitle(doc, `Returseddel ${r.return_number}`, `Til ${supplier.name}${r.rma_number ? ` · RMA ${r.rma_number}` : ""}`);
      const left = 48;
      const info: [string, string][] = [
        ["Leverandør", [supplier.name, supplier.contact_name, supplier.email, supplier.phone].filter(Boolean).join(" · ")],
        ["Afsendt fra", [r.store_name, r.warehouse_name].filter(Boolean).join(" · ")],
        ["RMA / returaftale", r.rma_number || "—"],
        ["Fragt", [r.carrier, r.tracking_number].filter(Boolean).join(" · ") || "—"],
        ["Dato", new Date(r.shipped_at || r.created_at).toLocaleDateString("da-DK")],
      ];
      for (const [k, v] of info) {
        const y = doc.y;
        doc.font("Helvetica-Bold").fontSize(7.5).fillColor("#718095").text(k.toUpperCase(), left, y, { width: 110 });
        doc.font("Helvetica").fontSize(9).fillColor("#26384d").text(v, left + 115, y, { width: 384 });
        doc.y = Math.max(doc.y, y + 12) + 3;
      }
      doc.moveDown(0.8);
      const cols = [0, 85, 230, 300, 350, 410], widths = [85, 145, 70, 50, 60, 89];
      const head = () => {
        const y = doc.y;
        doc.rect(left, y, 499, 18).fill("#eaf1f8");
        ["Varenr.", "Beskrivelse", "Årsag", "Antal", "Sag", "Serie / IMEI"].forEach((t, n) =>
          doc.font("Helvetica-Bold").fillColor("#34506d").fontSize(7.5).text(t.toUpperCase(), left + cols[n] + 4, y + 5, { width: widths[n] - 8 }));
        doc.y = y + 22;
      };
      head();
      for (const l of r.lines) {
        if (doc.y > 700) { doc.addPage(); head(); }
        const y = doc.y;
        const vals = [l.part_number, l.description, l.reason, String(l.quantity), l.activity_id ? `#${l.activity_id}` : "Lager", l.serial_number || "—"];
        vals.forEach((v, n) => doc.font("Helvetica").fillColor("#26384d").fontSize(8.5).text(String(v), left + cols[n] + 4, y, { width: widths[n] - 8 }));
        const h = Math.max(14, doc.heightOfString(String(vals[1]), { width: widths[1] - 8 }), doc.heightOfString(String(vals[5]), { width: widths[5] - 8 })) + 4;
        doc.strokeColor("#e3e8ee").moveTo(left, y + h).lineTo(left + 499, y + h).stroke();
        doc.y = y + h + 3;
      }
      doc.moveDown(0.6).font("Helvetica-Bold").fontSize(9).fillColor("#26384d")
        .text(`Enheder i alt: ${r.units}`, left, doc.y, { width: 499 });
      if (r.note) doc.moveDown(0.8).font("Helvetica").fontSize(9).fillColor("#26384d").text(r.note, left, doc.y, { width: 499 });
      doc.moveDown(1.2).font("Helvetica").fontSize(8.5).fillColor("#607086")
        .text(`Henvis venligst til ${r.return_number}${r.rma_number ? ` / RMA ${r.rma_number}` : ""} på kreditnotaen.`, left, doc.y, { width: 499 });
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=${r.return_number}.pdf`);
    res.end(buffer);
  });
}
