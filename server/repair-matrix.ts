import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { pool, query } from "./db.js";

const source = "FixPhone";
const bookingUrl = "https://fix-phone-booking-module.vercel.app/";
const sourceBaseUrl = "https://www.fixphone.dk/model/";

export type MatrixModel = { name: string; slug: string; brand: string; category: string };
export type MatrixRepair = { name: string; price: number };

export function parseMatrixModels(html: string): MatrixModel[] {
  const match = html.match(/\\"models\\":(\[\{.*?\}\])/s);
  if (!match) throw new Error("FixPhone-modellisten kunne ikke læses");
  const parsed = JSON.parse(match[1].replace(/\\"/g, '"')) as MatrixModel[];
  return parsed.filter((item) =>
    item && typeof item.name === "string" && typeof item.slug === "string" &&
    typeof item.brand === "string" && typeof item.category === "string" &&
    item.name.length <= 180 && /^[a-z0-9-]+$/.test(item.slug),
  );
}

export function normalizeRepairs(value: unknown): MatrixRepair[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item: any) => ({ name: String(item?.name || "").trim(), price: Number(item?.price) }))
    .filter((item) => item.name && item.name.length <= 180 && Number.isFinite(item.price) && item.price >= 0);
}

async function fetchText(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: { "User-Agent": "FixPhone-CSM-Matrix-Sync/1.0", ...(init?.headers || {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
  return response.text();
}

export async function fetchMatrixModels() {
  return parseMatrixModels(await fetchText(bookingUrl));
}

export async function fetchMatrixRepairs(slug: string) {
  const response = await fetchText(`${bookingUrl}api/get-repair`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug }),
  });
  return normalizeRepairs(JSON.parse(response).repairlist);
}

async function mapLimit<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await worker(item);
    }
  }));
}

let activeSync: Promise<any> | undefined;
export function matrixSyncRunning() { return !!activeSync; }
export function startRepairMatrixSync() {
  if (!activeSync) activeSync = syncRepairMatrix().finally(() => { activeSync = undefined; });
  return activeSync;
}

export async function syncRepairMatrix() {
  const run = await query("INSERT INTO repair_matrix_sync_runs(source) VALUES($1) RETURNING id,started_at", [source]);
  const runId = run.rows[0].id;
  const startedAt = run.rows[0].started_at;
  let modelCount = 0, repairCount = 0, errorCount = 0;
  try {
    const models = await fetchMatrixModels();
    if (models.length < 50) throw new Error(`Modellisten var uventet kort (${models.length})`);
    await mapLimit(models, 8, async (model) => {
      try {
        const modelResult = await query(
          `INSERT INTO repair_matrix_models(source,slug,brand,category,name,source_url,last_seen_at)
           VALUES($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT(source,slug) DO UPDATE SET brand=excluded.brand,category=excluded.category,
             name=excluded.name,source_url=excluded.source_url,active=true,last_seen_at=excluded.last_seen_at,updated_at=now()
           RETURNING id`,
          [source, model.slug, model.brand, model.category, model.name, `${sourceBaseUrl}${model.slug}`, startedAt],
        );
        const modelId = modelResult.rows[0].id;
        const repairs = await fetchMatrixRepairs(model.slug);
        for (const repair of repairs) {
          const net = Math.round((repair.price / 1.25) * 100) / 100;
          await query(
            `INSERT INTO repair_matrix_items(model_id,name,price_incl_vat,price_ex_vat,source_url,last_seen_at)
             VALUES($1,$2,$3,$4,$5,$6)
             ON CONFLICT(model_id,name) DO UPDATE SET price_incl_vat=excluded.price_incl_vat,
               price_ex_vat=excluded.price_ex_vat,source_url=excluded.source_url,active=true,
               last_seen_at=excluded.last_seen_at,updated_at=now()`,
            [modelId, repair.name, repair.price, net, `${sourceBaseUrl}${model.slug}`, startedAt],
          );
        }
        await query("UPDATE repair_matrix_items SET active=false,updated_at=now() WHERE model_id=$1 AND (last_seen_at IS NULL OR last_seen_at<$2)", [modelId, startedAt]);
        modelCount++;
        repairCount += repairs.length;
      } catch (error) {
        errorCount++;
        console.warn(`Matrixfejl for ${model.slug}:`, error);
      }
    });
    await query("UPDATE repair_matrix_models SET active=false,updated_at=now() WHERE source=$1 AND (last_seen_at IS NULL OR last_seen_at<$2)", [source, startedAt]);
    const actual = await query(
      `SELECT (SELECT count(*) FROM repair_matrix_models WHERE source=$1 AND active)::int model_count,
              (SELECT count(*) FROM repair_matrix_items i JOIN repair_matrix_models m ON m.id=i.model_id WHERE m.source=$1 AND m.active AND i.active)::int repair_count`,
      [source],
    );
    modelCount = actual.rows[0].model_count;
    repairCount = actual.rows[0].repair_count;
    const status = errorCount ? "Færdig med advarsler" : "Færdig";
    await query("UPDATE repair_matrix_sync_runs SET status=$1,model_count=$2,repair_count=$3,error_count=$4,completed_at=now() WHERE id=$5", [status, modelCount, repairCount, errorCount, runId]);
    return { run_id: runId, status, model_count: modelCount, repair_count: repairCount, error_count: errorCount };
  } catch (error: any) {
    await query("UPDATE repair_matrix_sync_runs SET status='Fejlet',model_count=$1,repair_count=$2,error_count=$3,error_message=$4,completed_at=now() WHERE id=$5", [modelCount, repairCount, errorCount + 1, String(error.message || error), runId]);
    throw error;
  }
}

function assetNumber(modelSlug: string, repairName: string) {
  return `FFM-${crypto.createHash("sha1").update(`${modelSlug}:${repairName}`).digest("hex").slice(0, 14).toUpperCase()}`;
}

export async function ensureRepairMatrixAssets(client: PoolClient, itemId: number) {
  const found = await client.query(
    `SELECT i.*,m.name model_name,m.slug model_slug,m.brand,m.category
     FROM repair_matrix_items i JOIN repair_matrix_models m ON m.id=i.model_id
     WHERE i.id=$1 AND i.active AND m.active`, [itemId],
  );
  if (!found.rowCount) throw new Error("Den valgte reparation findes ikke længere");
  const item = found.rows[0];
  const description = `${item.model_name} · ${item.name}`;
  const part = await client.query(
    `INSERT INTO part_catalog(part_number,description,manufacturer,part_type,warehouse,location,cost_price,sales_price,stock_quantity,reorder_level,active)
     VALUES($1,$2,$3,'Ydelse','Ikke lagerført','—',0,$4,0,0,true)
     ON CONFLICT(part_number) DO UPDATE SET description=excluded.description,manufacturer=excluded.manufacturer,
       part_type='Ydelse',warehouse='Ikke lagerført',sales_price=excluded.sales_price,active=true,updated_at=now()
     RETURNING id`,
    [assetNumber(item.model_slug, item.name), description, item.brand, item.price_ex_vat],
  );
  const partId = part.rows[0].id;
  const templateName = `Prismatrix · ${description}`.slice(0, 240);
  const acceptedText = `${item.name} udføres på ${item.model_name}. Efter arbejdet funktionstestes enheden, og reparationsnotatet tilpasses det faktisk udførte arbejde.`;
  const rejectedText = `Det valgte arbejde (${item.name}) blev ikke godkendt. Reparationen udføres derfor ikke, og enheden klargøres til returnering efter aftale.`;
  const template = await client.query(
    `INSERT INTO repair_templates(name,vendor,product_pattern,description,default_hours,hourly_rate,fixed_price,accepted_repair_text,rejected_repair_text)
     VALUES($1,$2,$3,$4,0,0,$5,$6,$7)
     ON CONFLICT(name) DO UPDATE SET vendor=excluded.vendor,product_pattern=excluded.product_pattern,
       description=excluded.description,fixed_price=excluded.fixed_price,accepted_repair_text=excluded.accepted_repair_text,
       rejected_repair_text=excluded.rejected_repair_text,active=true,updated_at=now() RETURNING id`,
    [templateName, item.brand, item.model_name, `Standardydelse fra den importerede prismatrix: ${description}.`, item.price_ex_vat, acceptedText, rejectedText],
  );
  const templateId = template.rows[0].id;
  await client.query("DELETE FROM repair_template_lines WHERE repair_template_id=$1", [templateId]);
  await client.query(
    "INSERT INTO repair_template_lines(repair_template_id,outcome_section,line_type,part_catalog_id,description,quantity,unit_price,sort_order) VALUES($1,'accepted','Ydelse',$2,$3,1,$4,0)",
    [templateId, partId, description, item.price_ex_vat],
  );
  await client.query("UPDATE repair_matrix_items SET part_catalog_id=$1,repair_template_id=$2,updated_at=now() WHERE id=$3", [partId, templateId, itemId]);
  return { ...item, part_catalog_id: partId, repair_template_id: templateId, accepted_text: acceptedText, rejected_text: rejectedText };
}

if (process.argv[1]?.endsWith("repair-matrix.js")) {
  syncRepairMatrix()
    .then((summary) => { console.log(JSON.stringify(summary)); })
    .catch((error) => { console.error(error); process.exitCode = 1; })
    .finally(() => pool.end());
}
