// Arbejdsliste / udskriv kø (gamle PrintList.aspx og ActivityList.aspx): åbne sager for en kø, tekniker,
// butik eller status med kunde, produkt, åbningstid, ETA, opgave og bestilte dele – til teknikerbordet.
import type { Express } from "express";
import PDFDocument from "pdfkit";
import { query } from "./db.js";
import { requireAuth } from "./auth.js";
import { andStoreScope } from "./store-scope.js";
import { company, companyLogoBuffer } from "./extensions.js";

const PRIORITY_ORDER = "CASE a.priority WHEN 'Kritisk' THEN 0 WHEN 'Høj' THEN 1 WHEN 'Normal' THEN 2 ELSE 3 END";
const str = (v: any, max = 120) => String(v ?? "").trim().slice(0, max);

async function loadWorklist(user: Express.Request["user"], q: any) {
  const values: any[] = [];
  const where = ["NOT a.closed"];
  const add = (sql: string, v: any) => {
    values.push(v);
    where.push(sql.replace("?", `$${values.length}`));
  };
  const queue = str(q.queue);
  if (queue) add("a.queue=?", queue);
  const tech = Number(q.assigned_to || 0);
  if (q.assigned_to === "none") where.push("a.assigned_to IS NULL");
  else if (tech) add("a.assigned_to=?", tech);
  const store = Number(q.store_id || 0);
  if (store) add("COALESCE(a.store_id,a.intake_store_id)=?", store);
  const status = str(q.status);
  if (status) add("a.status=?", status);
  const r = await query(
    `SELECT a.id,a.status,a.substatus,a.queue,a.priority,a.vendor,a.product,a.serial_number,a.task,a.eta_at,a.created_at,
       COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,
       COALESCE(NULLIF(a.customer_phone,''),c.phone) customer_phone, u.name assigned_name, s.name store_name,
       GREATEST(0,(SELECT count(*)::int FROM generate_series(a.created_at::date,now()::date,interval '1 day') d WHERE extract(isodow FROM d)<6)-1) working_days,
       COALESCE((SELECT json_agg(json_build_object('part_number',p.part_number,'description',p.description,'quantity',p.quantity,'status',p.status) ORDER BY p.id)
         FROM parts p WHERE p.activity_id=a.id AND p.status NOT IN ('Annulleret','Forbrugt','Returneret','DOA','WPIB','Udleveret') AND p.type NOT IN ('freight_label','Ydelse')),'[]') open_parts
     FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=a.assigned_to
     LEFT JOIN stores s ON s.id=COALESCE(a.store_id,a.intake_store_id)
     WHERE ${where.join(" AND ")}${andStoreScope(user)}
     ORDER BY ${PRIORITY_ORDER}, a.eta_at NULLS LAST, a.created_at LIMIT 500`,
    values,
  );
  return r.rows;
}

const dk = (d: any) => (d ? new Date(d).toLocaleDateString("da-DK", { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "Europe/Copenhagen" }) : "—");

export function registerWorklistRoutes(app: Express) {
  app.get("/api/worklist", requireAuth, async (req, res) => res.json(await loadWorklist(req.user, req.query)));

  app.get("/api/worklist.pdf", requireAuth, async (req, res) => {
    const rows = await loadWorklist(req.user, req.query);
    const filters: string[] = [];
    if (req.query.queue) filters.push(`Kø: ${str(req.query.queue)}`);
    if (req.query.assigned_to === "none") filters.push("Ikke tildelt");
    else if (Number(req.query.assigned_to)) {
      const u = (await query("SELECT name FROM users WHERE id=$1", [Number(req.query.assigned_to)])).rows[0];
      if (u) filters.push(`Tekniker: ${u.name}`);
    }
    if (Number(req.query.store_id)) {
      const s = (await query("SELECT name FROM stores WHERE id=$1", [Number(req.query.store_id)])).rows[0];
      if (s) filters.push(s.name);
    }
    if (req.query.status) filters.push(`Status: ${str(req.query.status)}`);

    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    const done = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(chunks))));
    const L = 36, W = 770;
    const c = company(), logo = companyLogoBuffer();
    let top = 36;
    if (logo) {
      try {
        doc.image(logo, L, top, { fit: [100, 32] });
        top += 36;
      } catch {}
    }
    doc.font("Helvetica-Bold").fontSize(16).fillColor("#102a43").text(`${c.company_name} · Arbejdsliste`, L, top);
    doc.font("Helvetica").fontSize(9).fillColor("#607086")
      .text(`${filters.length ? filters.join(" · ") : "Alle åbne sager"} · ${rows.length} sag(er) · Udskrevet ${new Date().toLocaleString("da-DK", { timeZone: "Europe/Copenhagen" })}`, L, doc.y + 2);
    doc.moveDown(0.8);
    const cols = [
      { t: "Sag", w: 52 }, { t: "Kunde", w: 112 }, { t: "Produkt / serie", w: 128 }, { t: "Opgave", w: 170 },
      { t: "Status / tekniker", w: 108 }, { t: "Åben", w: 38 }, { t: "ETA", w: 48 }, { t: "Bestilte dele", w: 114 },
    ];
    const head = () => {
      const y = doc.y;
      doc.rect(L, y, W, 18).fill("#eaf1f8");
      let x = L;
      for (const col of cols) {
        doc.font("Helvetica-Bold").fontSize(7).fillColor("#34506d").text(col.t.toUpperCase(), x + 4, y + 6, { width: col.w - 8 });
        x += col.w;
      }
      doc.y = y + 22;
    };
    head();
    if (!rows.length) doc.font("Helvetica").fontSize(10).fillColor("#718095").text("Ingen åbne sager matcher valget.", L, doc.y + 6);
    for (const r of rows) {
      const parts = (r.open_parts as any[]).map((p) => `${p.quantity}× ${p.part_number} (${p.status})`).join("\n") || "—";
      const vals = [
        `#${r.id}${r.priority !== "Normal" ? `\n${r.priority}` : ""}`,
        `${r.customer_name}${r.customer_phone ? `\n${r.customer_phone}` : ""}`,
        `${[r.vendor, r.product].filter(Boolean).join(" ") || "—"}${r.serial_number ? `\n${r.serial_number}` : ""}`,
        r.task || "—",
        `${r.status}${r.substatus ? ` · ${r.substatus}` : ""}\n${r.assigned_name || "Ikke tildelt"}`,
        `${r.working_days} d.`,
        dk(r.eta_at),
        parts,
      ];
      doc.font("Helvetica").fontSize(8);
      const h = Math.max(16, ...vals.map((v, n) => doc.heightOfString(String(v), { width: cols[n].w - 8 }))) + 6;
      if (doc.y + h > 560) {
        doc.addPage();
        doc.y = 36;
        head();
      }
      const y = doc.y;
      if (r.priority === "Kritisk" || r.priority === "Høj") doc.rect(L, y - 2, 3, h - 2).fill(r.priority === "Kritisk" ? "#c84444" : "#ad7014");
      let x = L;
      vals.forEach((v, n) => {
        doc.font(n === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(8)
          .fillColor(n === 5 && r.working_days >= 6 ? "#c84444" : "#26384d")
          .text(String(v), x + 4, y, { width: cols[n].w - 8 });
        x += cols[n].w;
      });
      doc.strokeColor("#e3e8ee").moveTo(L, y + h - 3).lineTo(L + W, y + h - 3).stroke();
      doc.y = y + h;
    }
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      doc.page.margins.bottom = 0;
      doc.font("Helvetica").fontSize(7).fillColor("#9aa4b3").text(`Side ${i + 1} af ${range.count}`, L, 572, { width: W, align: "right", lineBreak: false });
    }
    doc.end();
    const buffer = await done;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("Content-Disposition", "inline; filename=arbejdsliste.pdf");
    res.end(buffer);
  });
}
