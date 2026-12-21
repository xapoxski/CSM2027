import express from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import nodemailer from "nodemailer";
import PDFDocument from "pdfkit";
import bwipjs from "bwip-js/node";
import Stripe from "stripe";
import {
  initializeDatabase,
  passwordHash,
  passwordValid,
  pool,
  query,
} from "./db.js";
import {
  createSession,
  endSession,
  loadSessionUser,
  requireAuth,
  requirePermission,
} from "./auth.js";
import { registerPosRoutes } from "./pos.js";
import { andStoreScope, isStoreScoped, initStoreScope, storeScopeGuard, storeScopeSql } from "./store-scope.js";
import { initProfiles, registerProfileRoutes } from "./profiles.js";
import { registerWorklistRoutes } from "./worklist.js";
import { initSupplierReturns, registerSupplierReturnRoutes } from "./supplier-returns.js";
import { company, companyAddressLines, companyBankLine, companyLogoBuffer, initExtensions, registerExtensionRoutes, sendStockRequest } from "./extensions.js";
import { consumeReservedActivityParts } from "./inventory.js";
import { initOperations, registerOperationsRoutes, startStaleAlertTimer, sendSms, operationsSettings } from "./operations.js";
import { verifyTotp } from "./totp.js";
import { initBusiness, registerBusinessRoutes, startPartsReminderTimer, assertStatusQueueAllowed, activeAgreement, agreementForActivity, agreedPrices } from "./business.js";
import {
  ensureRepairMatrixAssets,
  matrixSyncRunning,
  startRepairMatrixSync,
} from "./repair-matrix.js";

const app = express();
const port = Number(process.env.PORT || 3000);
app.set("trust proxy", Math.max(0, Number(process.env.TRUST_PROXY_HOPS || 1)));
app.disable("x-powered-by");
const uploadDir =
  process.env.UPLOAD_DIR || path.join(process.cwd(), "data", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });
const maxCaseDocumentBytes = 200 * 1024 * 1024;
const allowedDocumentExtensions = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".bmp", ".tif", ".tiff",
  ".pdf", ".txt", ".rtf", ".csv", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".odp",
  ".zip",
  ".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v", ".mpeg", ".mpg",
]);
const allowedPhotoExtensions = new Set([
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".bmp", ".tif", ".tiff",
]);
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: maxCaseDocumentBytes, files: 20 },
  fileFilter: (_req, file, done) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (allowedDocumentExtensions.has(extension)) return done(null, true);
    done(new Error(`Filtypen ${extension || "uden filendelse"} er ikke tilladt`));
  },
});
app.use(express.json({
  limit: "2mb",
  verify: (req, _res, buffer) => {
    if (String(req.url || "").startsWith("/api/public/stripe/webhook"))
      (req as any).rawBody = Buffer.from(buffer);
  },
}));
app.use(cookieParser());
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  if (req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https")
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(storeScopeGuard());
// Uploadede filer udleveres kun via /api/documents/:id/download (med adgangskontrol pr. sag)
app.get("/api/health", async (_req, res) => {
  try {
    await query("SELECT 1");
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "unavailable" });
  }
});

const activityWritable = [
  "customer_id",
  "customer_language",
  "warranty_parent_activity_id",
  "intake_source",
  "serial_number",
  "customer_reference",
  "vendor",
  "product",
  "task",
  "payment_type",
  "payment_method",
  "queue",
  "status",
  "priority",
  "assigned_to",
  "policy_no",
  "delivery_contact",
  "delivery_address",
  "warranty_until",
  "team",
  "status_note",
  "substatus",
  "close_code",
  "eta_comment",
  "partner_account_id",
  "partner_name",
  "partner_reference",
  "partner_received_at",
  "damage_number",
  "claim_handler_name",
  "claim_handler_phone",
  "claim_handler_email",
  "customer_case_type",
  "purchase_date",
  "device_age_months",
  "depreciation_percent",
  "settlement_choice",
  "customer_name_snapshot",
  "company_name",
  "customer_vat_number",
  "customer_ean_number",
  "contact_name",
  "customer_email",
  "customer_phone",
  "street",
  "postal_code",
  "city",
  "customer_street2",
  "customer_fax",
  "sp_contact_name",
  "sp_contact_phone",
  "preferred_contact_time",
  "appointment_at",
  "eta_at",
  "customer_note",
  "configuration",
  "install_date",
  "visible_damage",
  "other_damage",
  "accessories",
  "new_price",
  "used_price",
  "acquisition_price",
  "max_indemnity_price",
  "fmi_status",
  "vendor_reference",
  "vendor_email",
  "service_type",
  "service_description",
  "error_code",
  "warranty_type",
  "goodwill",
  "vip",
  "vip_note",
  "repair_description",
  "labor_hours",
  "labor_rate",
  "calculated_price",
  "offer_price",
  "rejection_fee",
  "self_pickup",
  "carrier",
  "carrier_reference",
  "delivery_customer_name",
  "delivery_street",
  "delivery_postal_code",
  "delivery_city",
  "delivery_note",
  "invoice_customer_name",
  "invoice_street",
  "invoice_postal_code",
  "invoice_city",
  "invoice_contact_name",
  "invoice_note",
  "debtor_number",
  "flat_rate_price",
  "bonus_price",
  "vendor_invoice_reference",
  "intake_delivery_method",
  "intake_store_id",
  "intake_label_requested",
  "intake_label_price",
  "activity_verified",
  "activity_invoiced",
  "closed",
  "store_id",
];
const cleanValue = (value: any) => (value === "" ? null : value);
const hasPermission = (user: Express.Request["user"], permission: string) =>
  !!user &&
  (user.role === "admin" ||
    (user.role === "auditor" &&
      [
        "finance.view",
        "finance.manage",
        "finance.reports",
        "reports.view",
      ].includes(permission)) ||
    user.permissions?.includes(permission));
const financeActivityFields = [
  "new_price",
  "used_price",
  "acquisition_price",
  "max_indemnity_price",
  "labor_rate",
  "calculated_price",
  "offer_price",
  "rejection_fee",
  "flat_rate_price",
  "bonus_price",
  "invoice_customer_name",
  "invoice_street",
  "invoice_postal_code",
  "invoice_city",
  "invoice_contact_name",
  "debtor_number",
  "vendor_invoice_reference",
  "activity_verified",
  "activity_invoiced",
];
function hideFinance(row: any, user: Express.Request["user"]) {
  if (hasPermission(user, "finance.view")) return row;
  const clean = { ...row };
  for (const key of financeActivityFields) delete clean[key];
  return clean;
}
const canOperateWarehouse = (
  user: Express.Request["user"],
  warehouseId: number,
) =>
  !!user &&
  (user.role === "admin" ||
    !user.warehouse_locked ||
    Number(user.default_warehouse_id) === Number(warehouseId) ||
    (user.vankit_ids || []).map(Number).includes(Number(warehouseId)));
const integrationKey = crypto
  .createHash("sha256")
  .update(process.env.SESSION_SECRET || "development-secret")
  .digest();
function encryptCredential(value: string) {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv("aes-256-gcm", integrationKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}
function decryptCredential(value: string) {
  const [iv, tag, encrypted] = value.split(".");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    integrationKey,
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
async function activeStripeConfiguration(requireEnabled = true) {
  const found = await query("SELECT * FROM payment_integrations WHERE id=1");
  const configuration = found.rows[0];
  if (!configuration || (requireEnabled && !configuration.enabled))
    throw new Error("Stripe er ikke aktiveret under Indstillinger → Online betaling");
  if (!configuration.secret_key_encrypted)
    throw new Error("Stripe Secret key mangler i betalingsopsætningen");
  return {
    configuration,
    stripe: new Stripe(decryptCredential(configuration.secret_key_encrypted)),
  };
}
function economicBaseUrl(value?: string | null) {
  // Kun til automatiske tests mod en lokal e-conomic-attrap. Må aldrig sættes i produktion.
  if (process.env.ECONOMIC_TEST_BASE_URL && process.env.NODE_ENV !== "production")
    return new URL(process.env.ECONOMIC_TEST_BASE_URL).origin;
  const url = new URL(value || "https://restapi.e-conomic.com");
  if (url.protocol !== "https:" || url.hostname !== "restapi.e-conomic.com")
    throw new Error("e-conomic API-adressen skal være https://restapi.e-conomic.com");
  return url.origin;
}
const economicTransferDelayMinutes = 60;
function economicError(payload: any, fallback: string) {
  if (typeof payload === "string" && payload.trim()) return payload.trim().slice(0, 500);
  const errors = payload?.errors;
  if (errors && typeof errors === "object") {
    const messages = Object.values(errors).flatMap((value: any) =>
      Array.isArray(value) ? value.map((x) => x?.developerHint || x?.message || String(x)) : [value?.developerHint || value?.message || String(value)],
    );
    if (messages.length) return messages.join(" · ").slice(0, 500);
  }
  return String(payload?.developerHint || payload?.message || payload?.error || fallback).slice(0, 500);
}
class EconomicApiError extends Error {
  constructor(message: string, public status: number, public retryAfterSeconds: number | null = null) {
    super(message);
  }
}
// e-conomic REST: sendBy skal være "none", "EAN" eller "Email" (store/små bogstaver tæller).
function economicSendBy(value: any) {
  const v = String(value || "none").toLowerCase();
  return v === "ean" ? "EAN" : v === "email" ? "Email" : "none";
}
function economicText(value: any, max: number) {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, max) : undefined;
}
const economicMoney = (value: any) => Math.round(Number(value || 0) * 100) / 100;
// Fakturadato i dansk tid (ikke UTC), så en faktura lavet kl. 00.30 får den rigtige dato.
const economicToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date());
async function economicRequest(integration: any, path: string, init: RequestInit = {}, meta?: { fromCache?: boolean }) {
  if (!integration?.credential_encrypted || !integration?.agreement_grant_encrypted)
    throw new Error("App Secret Token og Agreement Grant Token skal gemmes først");
  const response = await fetch(`${economicBaseUrl(integration.base_url)}${path.startsWith("/") ? path : `/${path}`}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-AppSecretToken": decryptCredential(integration.credential_encrypted),
      "X-AgreementGrantToken": decryptCredential(integration.agreement_grant_encrypted),
      ...(init.headers || {}),
    },
  });
  const raw = await response.text();
  let payload: any = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch { payload = raw; }
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("retry-after"));
    const message = response.status === 429
      ? `e-conomic beder om en pause (for mange kald)${Number.isFinite(retryAfter) && retryAfter > 0 ? ` – prøver igen om ${Math.ceil(retryAfter)} sek.` : ""}`
      : economicError(payload, `e-conomic svarede med HTTP ${response.status}`);
    throw new EconomicApiError(message, response.status, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
  }
  if (meta) meta.fromCache = response.headers.get("x-resultfromcache") === "true";
  return payload;
}
function economicFilterValue(value: string) {
  return value.replaceAll("$", "$$").replaceAll("(", "$(").replaceAll(")", "$)").replaceAll("*", "$*").replaceAll(",", "$,");
}
async function activeEconomicIntegration() {
  const found = await query(
    "SELECT * FROM accounting_integrations WHERE enabled AND provider='e-conomic' ORDER BY id LIMIT 1",
  );
  if (!found.rowCount)
    throw new Error("Aktivér en e-conomic-forbindelse under Indstillinger → Økonomi");
  const integration = found.rows[0];
  const missing = [
    !integration.credential_encrypted && "App Secret Token",
    !integration.agreement_grant_encrypted && "Agreement Grant Token",
    !integration.customer_group_number && "kundegruppe",
    !integration.payment_terms_number && "betalingsbetingelse",
    !integration.layout_number && "fakturalayout",
    !integration.service_product_number && "varenr. til ydelser",
    !integration.parts_product_number && "varenr. til reservedele",
    !integration.freight_product_number && "varenr. til fragt",
  ].filter(Boolean);
  if (missing.length) throw new Error(`e-conomic mangler: ${missing.join(", ")}`);
  return integration;
}
/** Søg kunder i e-conomic (navn, CVR eller kundenummer) – bruges ved oprettelse af kunder i CSM. */
async function economicCustomerSearch(q: string) {
  const integration = (await query("SELECT * FROM accounting_integrations WHERE enabled AND provider='e-conomic' ORDER BY id LIMIT 1")).rows[0];
  if (!integration) throw new Error("e-conomic er ikke forbundet (Indstillinger › Økonomi)");
  const digits = q.replace(/\D/g, ""), text = q.trim().slice(0, 100);
  const filters = new Set<string>();
  if (digits.length === 8) filters.add(`corporateIdentificationNumber$eq:${digits}`);
  if (digits && digits.length <= 9 && digits === text) filters.add(`customerNumber$eq:${digits}`);
  if (!/^\d+$/.test(text)) filters.add(`name$like:*${economicFilterValue(text)}*`);
  const found = new Map<number, any>();
  for (const filter of filters) {
    const r = await economicRequest(integration, `/customers?filter=${encodeURIComponent(filter)}&pagesize=10`);
    for (const c of r?.collection || []) found.set(Number(c.customerNumber), c);
  }
  const linked = new Map<number, number>(
    (await query("SELECT economic_customer_number,id FROM customers WHERE economic_customer_number = ANY($1::int[])", [[...found.keys()]])).rows.map((x: any) => [Number(x.economic_customer_number), Number(x.id)]),
  );
  return [...found.values()].slice(0, 15).map((c: any) => ({
    customerNumber: c.customerNumber, name: c.name, address: c.address || null, zip: c.zip || null, city: c.city || null, country: c.country || null,
    email: c.email || null, phone: c.mobilePhone || c.telephoneAndFaxNumber || null, cvr: c.corporateIdentificationNumber || null, ean: c.ean || null,
    barred: !!c.barred, csm_customer_id: linked.get(Number(c.customerNumber)) || null,
  }));
}
async function ensureEconomicCustomer(integration: any, invoice: any) {
  if (invoice.economic_customer_number) {
    try {
      return await economicRequest(integration, `/customers/${invoice.economic_customer_number}`);
    } catch (error: any) {
      // Kunden er slettet i e-conomic: find/opret den igen nedenfor.
      if (!(error instanceof EconomicApiError && error.status === 404)) throw error;
    }
  }
  const vatNumber = String(invoice.customer_vat_number || invoice.vat_number || "").replace(/\D/g, "");
  if (vatNumber) {
    const filter = `corporateIdentificationNumber$eq:${economicFilterValue(vatNumber)}`;
    const matches = await economicRequest(integration, `/customers?filter=${encodeURIComponent(filter)}&pagesize=1`);
    const existing = matches?.collection?.[0];
    if (existing) {
      if (invoice.customer_id)
        await query("UPDATE customers SET economic_customer_number=$1,updated_at=now() WHERE id=$2", [existing.customerNumber, invoice.customer_id]);
      return existing;
    }
  }
  const name = String(invoice.bill_to_name || invoice.company_name || invoice.customer_name || "").trim();
  if (!name) throw new Error("Kundens fakturanavn mangler");
  const ean = String(invoice.customer_ean_number || "").replace(/\D/g, "");
  const created = await economicRequest(integration, "/customers", {
    method: "POST",
    headers: { "Idempotency-Key": `csm-customer-${invoice.customer_id || invoice.activity_id}` },
    body: JSON.stringify({
      // Feltlængder efter e-conomics skema customers.post.schema.json
      currency: "DKK",
      customerGroup: { customerGroupNumber: Number(integration.customer_group_number) },
      name: name.slice(0, 255),
      paymentTerms: { paymentTermsNumber: Number(integration.payment_terms_number) },
      vatZone: { vatZoneNumber: Number(integration.vat_zone_number || 1) },
      address: economicText(invoice.bill_to_street || invoice.street, 510),
      zip: economicText(invoice.bill_to_postal_code || invoice.postal_code, 30),
      city: economicText(invoice.bill_to_city || invoice.city, 50),
      country: economicText(invoice.country || "Danmark", 50),
      corporateIdentificationNumber: economicText(vatNumber, 40),
      ean: /^\d{13}$/.test(ean) ? ean : undefined,
      email: economicText(invoice.customer_email || invoice.email, 255),
      mobilePhone: economicText(invoice.customer_phone || invoice.phone, 50),
    }),
  });
  if (invoice.customer_id && created?.customerNumber)
    await query("UPDATE customers SET economic_customer_number=$1,updated_at=now() WHERE id=$2", [created.customerNumber, invoice.customer_id]);
  return created;
}
async function ensureEconomicContact(integration: any, customerNumber: number, invoice: any) {
  const name = String(invoice.contact_name || invoice.customer_contact_name || invoice.bill_to_name || "").trim();
  if (!name) throw new Error("EAN-afsendelse kræver en kontaktperson på sagen");
  const filter = `name$eq:${economicFilterValue(name)}`;
  const matches = await economicRequest(integration, `/customers/${customerNumber}/contacts?filter=${encodeURIComponent(filter)}&pagesize=1`);
  if (matches?.collection?.[0]) return matches.collection[0];
  return economicRequest(integration, `/customers/${customerNumber}/contacts`, {
    method: "POST",
    headers: { "Idempotency-Key": `csm-contact-${invoice.customer_id || invoice.activity_id}` },
    body: JSON.stringify({
      name: name.slice(0, 255),
      email: economicText(invoice.customer_email || invoice.email, 255),
      phone: economicText(invoice.customer_phone || invoice.phone, 50),
    }),
  });
}
async function ensureShipmentLabelCharge(
  db: { query: (sql: string, values?: any[]) => Promise<any> },
  activityId: number,
  shipmentId: number,
  price: number,
  userId?: number,
) {
  const amount = Math.max(0, Number(price || 0));
  await db.query("UPDATE activities SET intake_label_price=$1,updated_at=now() WHERE id=$2", [amount, activityId]);
  if (!amount) return;
  await db.query(
    `INSERT INTO parts(activity_id,part_number,description,quantity,unit_price,type,status,reference,note,source_type,created_by)
     VALUES($1,'FRAGT-GLS-LABEL','Pakkelabel · GLS',1,$2,'freight_label','Ydelse',$3,'Automatisk tilføjet fra forsendelsen','Ydelse',$4)
     ON CONFLICT(reference) WHERE type='freight_label' DO UPDATE SET unit_price=excluded.unit_price,description=excluded.description,updated_at=now()`,
    [activityId, amount, `shipment-label:${shipmentId}`, userId || null],
  );
}
async function configuredMailTransport() {
  const r = await query("SELECT * FROM email_settings WHERE id=1 AND enabled");
  if (!r.rowCount) throw new Error("Mailserveren er ikke aktiveret");
  const s = r.rows[0];
  if (!s.smtp_host || !s.from_email)
    throw new Error("Mailserveren mangler SMTP-vært eller afsenderadresse");
  return {
    settings: s,
    transport: nodemailer.createTransport({
      host: s.smtp_host,
      port: Number(s.smtp_port || 587),
      secure: s.encryption === "ssl_tls",
      requireTLS: s.encryption === "starttls",
      auth: s.username
        ? {
            user: s.username,
            pass: s.password_encrypted
              ? decryptCredential(s.password_encrypted)
              : "",
          }
        : undefined,
      tls: { rejectUnauthorized: true },
    }),
  };
}
type MailAttachment = { filename: string; content: Buffer; contentType?: string };
type MailIdentity = { fromName?: string | null; replyTo?: string | null };
async function sendConfiguredMail(to: string, subject: string, body: string, attachments: MailAttachment[] = [], copies: { cc?: string | null; bcc?: string | null } = {}, identity: MailIdentity = {}) {
  const { settings, transport } = await configuredMailTransport();
  await transport.sendMail({
    // Afsenderadressen er altid mailserverens (SPF/DKIM), men navn og svaradresse kan komme fra partneren.
    from: {
      name: identity.fromName || settings.from_name || company().company_name,
      address: settings.from_email,
    },
    replyTo: identity.replyTo || settings.reply_to || undefined,
    to,
    cc: copies.cc || undefined,
    bcc: copies.bcc || undefined,
    subject,
    text: body,
    attachments: attachments.length ? attachments : undefined,
  });
}
const communicationTriggers = ["ONLINE_CREATED","STORE_RECEIVED","PART_ORDERED","CUSTOMER_CONTACT_REQUIRED","READY_FOR_PICKUP","READY_FOR_PAYMENT","CLOSED"];
// "MANUAL" = skabelon der vælges, når man skriver en mail fra sagen (sendes aldrig automatisk)
const templateTriggers = [...communicationTriggers, "MANUAL"];
/** Partnerens navn og svaradresse på mails om partnerens sager (sat under Partnerkonti). */
async function mailIdentityForActivity(activityId: number): Promise<MailIdentity> {
  const r = await query(
    "SELECT p.mail_from_name,p.mail_reply_to FROM activities a JOIN partner_accounts p ON p.id=a.partner_account_id WHERE a.id=$1 AND p.active",
    [activityId],
  );
  const p = r.rows[0];
  return p ? { fromName: p.mail_from_name || null, replyTo: p.mail_reply_to || null } : {};
}
/** Engelske kundemails: kun når det er slået til under Indstillinger › Drift og sagen er sat til Engelsk. */
function useEnglish(activity: any) {
  return operationsSettings().english_mails_enabled && activity?.customer_language === "Engelsk";
}
const englishStatus: Record<string, string> = {
  Ny: "Registered", "Under diagnose": "Under diagnosis", "Afventer reservedel": "Waiting for spare part", "Afventer kunde": "Waiting for your reply",
  "Afventer betaling": "Waiting for payment", "Klar til afhentning": "Ready for pick-up", Afsluttet: "Completed",
};
function englishValues(values: Record<string, string>) {
  return { ...values, kunde: values.kunde === "kunde" ? "customer" : values.kunde, produkt: values.produkt === "enhed" ? "device" : values.produkt, status: englishStatus[values.status] || values.status };
}
/** Flettefelter til beskedskabeloner. {{statuslink}} er kundens link til sagsstatus. */
function messageTemplateValues(activity: any) {
  const base = String(process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
  return {
    kunde: String(activity.customer_name || "kunde"),
    produkt: String([activity.vendor, activity.product].filter(Boolean).join(" ") || "enhed"),
    sagsnr: String(activity.id),
    status: String(activity.status || ""),
    butik: String(activity.store_name || company().company_name),
    serienummer: String(activity.serial_number || ""),
    tracking: String(activity.carrier_reference || ""),
    statuslink: base ? `${base}/status?sag=${activity.id}` : `/status?sag=${activity.id}`,
    firma: String(company().company_name || ""),
  };
}
function renderCommunicationTemplate(text:string, values:Record<string,string>){return String(text||"").replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g,(_m,key)=>values[key]??"");}
async function dispatchAutomaticMessages(activityId:number, triggerEvent:string, createdBy:number|null=null){
  if(!communicationTriggers.includes(triggerEvent)) return [];
  const activity=(await query("SELECT a.*,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Kunde') customer_name,COALESCE(NULLIF(a.customer_email,''),c.email) contact_email,COALESCE(NULLIF(a.customer_phone,''),c.phone) contact_phone,COALESCE(s.name,'FixPhone') store_name FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN stores s ON s.id=COALESCE(a.store_id,a.intake_store_id) WHERE a.id=$1",[activityId])).rows[0];
  if(!activity||!activity.notifications_enabled) return [];
  const templates=(await query("SELECT * FROM communication_templates WHERE active ORDER BY id")).rows.filter((t:any)=>String(t.trigger_events).split(',').map((x:string)=>x.trim()).includes(triggerEvent)&&((String(t.source_types).split(',').map((x:string)=>x.trim()).includes('Alle'))||String(t.source_types).split(',').map((x:string)=>x.trim()).includes(activity.intake_source)));
  const values:Record<string,string>=messageTemplateValues(activity);
  const identity=await mailIdentityForActivity(activity.id);
  const results:any[]=[];
  for(const t of templates){
    const channel=t.channel==="SMS"?"SMS":"E-mail";
    if(channel==="E-mail"&&!activity.email_notifications_enabled) continue;
    if(channel==="SMS"&&!activity.sms_notifications_enabled) continue;
    const recipient=channel==="E-mail"?activity.contact_email:activity.contact_phone;
    if(!recipient) continue;
    const english=useEnglish(activity)&&!!String(t.body_en||"").trim(),vals=english?englishValues(values):values;
    const subject=renderCommunicationTemplate((english?t.subject_en:null)||t.subject||`Status på sag ${activity.id}`,vals),body=renderCommunicationTemplate(english?t.body_en:t.body,vals);
    const inserted=await query("INSERT INTO communication_deliveries(activity_id,template_id,trigger_event,channel,recipient,subject,body,status) VALUES($1,$2,$3,$4,$5,$6,$7,'Klargjort') ON CONFLICT(activity_id,template_id,trigger_event) DO NOTHING RETURNING id",[activity.id,t.id,triggerEvent,channel,recipient,subject,body]);
    if(!inserted.rowCount) continue;
    let status="Afsendt",errorMessage:string|null=null;
    if(channel==="SMS"){
      // SMS er forberedt: sendes kun, hvis en SMS-udbyder er sat op og slået til under Indstillinger.
      try{await sendSms(recipient,body,decryptCredential);}catch(e:any){status=String(e.message).includes("ikke slået til")?"Afventer SMS-gateway":"Kunne ikke sendes";errorMessage=String(e.message||e).slice(0,500);}
    }
    else try{await sendConfiguredMail(recipient,subject,body,[],{},identity);}catch(e:any){status="Kunne ikke sendes";errorMessage=String(e.message||e).slice(0,500);}
    await query("UPDATE communication_deliveries SET status=$1,error_message=$2,sent_at=CASE WHEN $1='Afsendt' THEN now() ELSE NULL END WHERE id=$3",[status,errorMessage,inserted.rows[0].id]);
    await query("INSERT INTO messages(activity_id,channel,recipient,subject,body,status,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)",[activity.id,channel,recipient,subject,body,status,createdBy]);
    await query("INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'message',$2,$3,$4,$5)",[activity.id,`${channel} automatisk · ${t.name}`,status+(errorMessage?` · ${errorMessage}`:""),JSON.stringify({template_id:t.id,trigger_event:triggerEvent,delivery_id:inserted.rows[0].id,status}),createdBy]);
    results.push({template_id:t.id,channel,status});
  }
  return results;
}
async function pdfBuffer(build: (doc: PDFKit.PDFDocument) => void) {
  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true }),
      chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    build(doc);
    doc.end();
  });
}
function pdfTitle(doc: PDFKit.PDFDocument, title: string, subtitle: string) {
  const c = company(), logo = companyLogoBuffer(), top = doc.y;
  let textLeft = 48;
  if (logo) {
    try {
      doc.image(logo, 48, top, { fit: [120, 40] });
      textLeft = 48;
      doc.y = top + 44;
    } catch {
      doc.y = top;
    }
  }
  const address = companyAddressLines();
  if (address.length)
    doc.font("Helvetica").fillColor("#607086").fontSize(7.5).text(address.join("\n"), 347, top, { width: 200, align: "right" });
  doc.y = Math.max(doc.y, logo ? top + 44 : top);
  doc
    .font("Helvetica")
    .fillColor("#102a43")
    .fontSize(22)
    .text(c.company_name, textLeft, logo ? doc.y : top, { width: 290 })
    .fontSize(15)
    .text(title)
    .moveDown(0.2)
    .fillColor("#607086")
    .fontSize(9)
    .text(subtitle)
    .moveDown(1)
    .strokeColor("#dce3ea")
    .moveTo(48, Math.max(doc.y, top + address.length * 9 + 6))
    .lineTo(547, Math.max(doc.y, top + address.length * 9 + 6))
    .stroke()
    .moveDown(1);
  doc.x = 48;
}
function pdfRow(doc: PDFKit.PDFDocument, label: string, value: any) {
  const top = doc.y,
    text = String(value ?? "-");
  doc
    .font("Helvetica-Bold")
    .fillColor("#718095")
    .fontSize(7.5)
    .text(label.toUpperCase(), 48, top, { width: 118 });
  doc
    .font("Helvetica")
    .fillColor("#23354b")
    .fontSize(9.5)
    .text(text, 176, top, { width: 371, lineGap: 1 });
  doc.y =
    Math.max(
      doc.y,
      top + doc.heightOfString(text, { width: 371, lineGap: 1 }),
    ) + 7;
}
function formatDkk(value: number) {
  return new Intl.NumberFormat("da-DK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}
function shortDate(value: any) {
  return value ? new Date(value).toLocaleDateString("da-DK") : "-";
}
const escapeHtml = (value: any) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
async function printerSettings(userId: number) {
  await query(
    "INSERT INTO user_printer_settings(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",
    [userId],
  );
  return (
    await query("SELECT * FROM user_printer_settings WHERE user_id=$1", [
      userId,
    ])
  ).rows[0];
}
function printableHtml(
  title: string,
  pageSize: string,
  body: string,
  profileName?: string,
) {
  const profile = profileName
    ? `Printerprofil: ${escapeHtml(profileName)}`
    : "Printerprofilen er ikke navngivet endnu";
  return `<!doctype html><html lang="da"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:${pageSize};margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#111;font-family:Arial,sans-serif}.sheet{width:100%;height:100%;overflow:hidden;break-after:page}.sheet:last-child{break-after:auto}.print-toolbar{display:none}@media screen{body{background:#e9edf2;padding:66px 16px 16px}.sheet{background:#fff;margin:0 auto 16px;box-shadow:0 4px 22px #0002}.print-toolbar{position:fixed;z-index:5;inset:0 0 auto;height:52px;background:#102a43;color:#fff;display:flex;align-items:center;justify-content:center;gap:14px;padding:8px 16px;box-shadow:0 3px 15px #0003}.print-toolbar span{font-size:12px}.print-toolbar b{color:#9fcbff}.print-toolbar button{border:0;border-radius:7px;padding:8px 12px;background:#1f6feb;color:#fff;font-weight:700;cursor:pointer}.print-toolbar button:last-child{background:#ffffff18}}</style></head><body><div class="print-toolbar"><span>${escapeHtml(title)} · <b>${profile}</b></span><button onclick="window.print()">Udskriv igen</button><button onclick="window.close()">Luk</button></div>${body}<script>addEventListener("load",()=>setTimeout(()=>window.print(),180));</script></body></html>`;
}
async function buildServiceReport(
  a: any,
  parts: any[],
  barcode: Buffer,
  includePrices: boolean,
) {
  return pdfBuffer((doc) => {
    const left = 48,
      right = 547,
      width = right - left,
      navy = "#15283d",
      muted = "#607086",
      line = "#d9e0e7",
      green = "#52b448",
      pale = "#f5f8fa";
    let y = 45;
    const header = (compact = false) => {
      doc
        .font("Helvetica-Bold")
        .fillColor(navy)
        .fontSize(compact ? 17 : 26)
        .text("Fix", left, y, { continued: true })
        .fillColor(green)
        .text("Phone");
      doc
        .font("Helvetica")
        .fontSize(7.5)
        .fillColor(muted)
        .text(
          compact
            ? `SERVICERAPPORT - ORDRE #${a.id}`
            : "SERVICE & REPAIR CENTER",
          left,
          y + (compact ? 22 : 31),
        );
      if (!compact) {
        doc
          .font("Helvetica")
          .fontSize(17)
          .fillColor(navy)
          .text("Ordrenummer", 330, y + 2, { continued: true })
          .font("Helvetica-Bold")
          .text(` #${a.id}`);
        doc.image(barcode, 383, y + 29, { width: 150, height: 27 });
      }
      y += compact ? 48 : 67;
    };
    const ensure = (height: number) => {
      if (y + height > 754) {
        doc.addPage();
        y = 45;
        header(true);
      }
    };
    const divider = (gap = 14) => {
      doc
        .strokeColor(line)
        .lineWidth(0.7)
        .moveTo(left, y)
        .lineTo(right, y)
        .stroke();
      y += gap;
    };
    const label = (text: string, x: number, top: number, w = 220) =>
      doc
        .font("Helvetica-Bold")
        .fontSize(7.4)
        .fillColor(muted)
        .text(text.toUpperCase(), x, top, { width: w, characterSpacing: 0.25 });
    const value = (
      text: any,
      x: number,
      top: number,
      w: number,
      bold = false,
    ) =>
      doc
        .font(bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(9.4)
        .fillColor(navy)
        .text(String(text || "-"), x, top, { width: w, lineGap: 1.5 });
    const field = (
      title: string,
      text: any,
      x: number,
      top: number,
      w: number,
      bold = false,
    ) => {
      label(title, x, top, w);
      value(text, x, top + 13, w, bold);
      return (
        13 + doc.heightOfString(String(text || "-"), { width: w, lineGap: 1.5 })
      );
    };
    const section = (title: string, text: any) => {
      const body = String(text || "Ikke registreret"),
        h = Math.max(
          55,
          34 + doc.heightOfString(body, { width: width - 28, lineGap: 2 }),
        );
      ensure(h + 12);
      doc.roundedRect(left, y, width, h, 5).fillAndStroke(pale, line);
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor(navy)
        .text(title, left + 14, y + 12, { width: width - 28 });
      doc
        .font("Helvetica")
        .fontSize(9.4)
        .fillColor(navy)
        .text(body, left + 14, y + 29, { width: width - 28, lineGap: 2 });
      y += h + 12;
    };
    header();
    divider(16);
    const gap = 24,
      col = (width - gap) / 2,
      rightCol = left + col + gap,
      customerAddress = [
        a.street,
        a.customer_street2,
        [a.postal_code, a.city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join("\n"),
      storeAddress = [
        a.store_address,
        [a.store_postal_code, a.store_city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join("\n");
    const customerText = [
      a.customer_name_snapshot || a.customer_name || "Ukendt kunde",
      customerAddress,
      `Tlf.: ${a.customer_phone || "-"}`,
      `E-mail: ${a.customer_email || "-"}`,
    ]
      .filter(Boolean)
      .join("\n");
    const storeText = [
      a.store_name || "Afdeling ikke valgt",
      storeAddress || null,
      `Sagsnummer: #${a.id}`,
      `Kontakt: ${a.sp_contact_name || a.assigned_name || "-"}`,
    ]
      .filter(Boolean)
      .join("\n");
    const contactHeight = Math.max(
      doc.heightOfString(customerText, { width: col, lineGap: 2 }),
      doc.heightOfString(storeText, { width: col, lineGap: 2 }),
    );
    label("Kunde", left, y, col);
    label("Servicecenter", rightCol, y, col);
    y += 14;
    value(customerText, left, y, col, true);
    value(storeText, rightCol, y, col, true);
    y += contactHeight + 18;
    divider(16);
    const product =
        [a.vendor, a.product].filter(Boolean).join(" ") ||
        "Produkt ikke angivet",
      caseInfo = [
        `Afregning: ${a.payment_type || "-"}${a.payment_method ? ` / ${a.payment_method}` : ""}`,
        `Servicetype: ${a.service_type || "-"}`,
        `Tekniker: ${a.assigned_name || "Ikke tildelt"}`,
        `Status: ${a.status || "-"}`,
        `Indleveret: ${shortDate(a.created_at)}`,
        `Afsluttet: ${shortDate(a.closed_at)}`,
      ].join("\n");
    const productInfo = [
      product,
      a.configuration || null,
      `IMEI/Serienr.: ${a.serial_number || "-"}`,
    ]
      .filter(Boolean)
      .join("\n");
    const productHeight = Math.max(
      field("Produkt", productInfo, left, y, col, true),
      field("Sagsoplysninger", caseInfo, rightCol, y, col),
    );
    y += productHeight + 17;
    divider(14);
    const damageTop = y,
      damageHeight = Math.max(
        field(
          "Synlige skader",
          a.visible_damage || a.other_damage || "Ingen registrerede",
          left,
          damageTop,
          col,
        ),
        field(
          "Medsendt tilbehør",
          a.accessories || "Intet registreret",
          rightCol,
          damageTop,
          col,
        ),
      );
    y += damageHeight + 14;
    section("Fejlbeskrivelse", a.task);
    section(
      "Beskrivelse af reparationen",
      a.repair_description || a.service_description,
    );
    ensure(120);
    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(navy)
      .text("Reservedele og ydelser", left, y);
    y += 20;
    doc.rect(left, y, width, 22).fill(pale);
    doc
      .font("Helvetica-Bold")
      .fontSize(7.6)
      .fillColor(muted)
      .text("VARENR.", left + 8, y + 7, { width: 100 })
      .text("ANTAL", 160, y + 7, { width: 40, align: "right" })
      .text("NAVN", 215, y + 7, { width: 245 });
    if (includePrices)
      doc.text("PRIS", 485, y + 7, { width: 54, align: "right" });
    y += 28;
    const rows = [
      ...parts.map((p) => ({
        number: p.part_number || "-",
        quantity: Number(p.quantity || 1),
        name: p.description || "Reservedel",
        price: Number(p.unit_price || 0) * Number(p.quantity || 1),
      })),
    ];
    if (Number(a.labor_hours || 0) > 0)
      rows.push({
        number: "SERVICE",
        quantity: Number(a.labor_hours),
        name: `Teknikerarbejde (${formatDkk(Number(a.labor_rate || 0))} kr./time)`,
        price: Number(a.labor_hours) * Number(a.labor_rate || 0),
      });
    if (!rows.length)
      rows.push({
        number: "-",
        quantity: 0,
        name: "Ingen reservedele eller ydelser registreret",
        price: 0,
      });
    for (const row of rows) {
      const rowHeight = Math.max(
        22,
        doc.heightOfString(String(row.name), { width: 245, lineGap: 1 }) + 10,
      );
      ensure(rowHeight + 28);
      doc
        .font("Helvetica")
        .fontSize(8.8)
        .fillColor(navy)
        .text(String(row.number), left + 8, y + 5, { width: 100 })
        .text(String(row.quantity), 160, y + 5, { width: 40, align: "right" })
        .text(String(row.name), 215, y + 5, { width: 245, lineGap: 1 });
      if (includePrices)
        doc.text(formatDkk(row.price), 485, y + 5, {
          width: 54,
          align: "right",
        });
      y += rowHeight;
      doc.strokeColor(line).moveTo(left, y).lineTo(right, y).stroke();
    }
    if (includePrices) {
      const subtotal = rows.reduce((n, r) => n + r.price, 0),
        vat = subtotal * 0.25,
        total = subtotal + vat;
      ensure(76);
      y += 9;
      for (const [name, amount, bold] of [
        ["I alt ekskl. moms", subtotal, false],
        ["Moms", vat, false],
        ["I alt inkl. moms", total, true],
      ] as [string, number, boolean][]) {
        doc
          .font(bold ? "Helvetica-Bold" : "Helvetica")
          .fontSize(bold ? 10 : 9)
          .fillColor(navy)
          .text(name, 350, y, { width: 125 })
          .text(formatDkk(amount), 485, y, { width: 54, align: "right" });
        y += 17;
      }
    }
    if (y > 752) {
      doc.addPage();
      y = 45;
      header(true);
      y = 170;
    } else y = Math.max(y + 25, 720);
    doc
      .strokeColor(navy)
      .lineWidth(0.8)
      .moveTo(left, y)
      .lineTo(310, y)
      .stroke();
    y += 7;
    doc
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor(muted)
      .text(
        `Dato og underskrift - ${a.customer_name_snapshot || a.customer_name || "kunde"}`,
        left,
        y,
        { width: 300 },
      );
    const pages = doc.bufferedPageRange();
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .font("Helvetica")
        .fontSize(7)
        .fillColor(muted)
        .text(
          `${company().company_name}  |  Ordre #${a.id}  |  Side ${i - pages.start + 1} af ${pages.count}`,
          left,
          810,
          { width, align: "center", lineBreak: false },
        );
      doc.page.margins.bottom = bottom;
    }
  });
}

const partnerSessionSecret = process.env.SESSION_SECRET || "development-secret";
const photoUploadDigest = (token: string) =>
  crypto
    .createHmac("sha256", partnerSessionSecret)
    .update(`case-photo:${token}`)
    .digest("hex");
const publicBaseUrl = (req: any) =>
  String(process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
async function issuePhotoUploadLink(activityId: number, createdBy: number | null, req: any) {
  const token = crypto.randomBytes(32).toString("base64url"),
    url = `${publicBaseUrl(req)}/foto/${encodeURIComponent(token)}`;
  await query("UPDATE case_photo_upload_tokens SET active=false WHERE activity_id=$1 AND active", [activityId]);
  const link = await query(
    "INSERT INTO case_photo_upload_tokens(activity_id,token_hash,expires_at,created_by) VALUES($1,$2,now()+interval '24 hours',$3) RETURNING expires_at",
    [activityId, photoUploadDigest(token), createdBy],
  );
  const qr = await bwipjs.toBuffer({ bcid: "qrcode", text: url, scale: 5, padding: 4 });
  return {
    photo_upload_token: token,
    photo_upload_url: url,
    photo_upload_expires_at: link.rows[0].expires_at,
    photo_upload_qr: `data:image/png;base64,${qr.toString("base64")}`,
  };
}
const partnerDigest = (token: string) =>
  crypto
    .createHmac("sha256", partnerSessionSecret)
    .update(`partner:${token}`)
    .digest("hex");
async function requirePartner(req: any, res: any, next: any) {
  try {
    const token = req.cookies?.sp_partner_session;
    if (!token)
      return res.status(401).json({ error: "Ikke logget ind som partner" });
    const r = await query(
      "SELECT p.id,p.code,p.name,p.email,p.contact_name,p.phone FROM partner_sessions s JOIN partner_accounts p ON p.id=s.partner_account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND p.active",
      [partnerDigest(token)],
    );
    if (!r.rowCount)
      return res.status(401).json({ error: "Partnersessionen er udløbet" });
    req.partner = r.rows[0];
    next();
  } catch (e) {
    next(e);
  }
}
const requestBuckets = new Map<string, { count: number; reset: number }>();
const requestIp = (req: any) =>
  String(req.headers["cf-connecting-ip"] || req.ip || req.socket?.remoteAddress || "unknown");
function rateLimit(scope: string, limit: number, windowMs: number, message: string) {
  return (req: any, res: any, next: any) => {
    const key = `${scope}:${requestIp(req)}`,
      now = Date.now(),
      current = requestBuckets.get(key);
    if (!current || current.reset < now) {
      requestBuckets.set(key, { count: 1, reset: now + windowMs });
      return next();
    }
    if (current.count >= limit) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((current.reset - now) / 1000))));
      return res.status(429).json({ error: message });
    }
    current.count++;
    next();
  };
}
const intakeRateLimit = rateLimit(
  "public-intake",
  20,
  10 * 60_000,
  "Der er oprettet for mange indskrivninger. Prøv igen om lidt.",
);
const statusRateLimit = rateLimit("public-status", 100, 10 * 60_000, "For mange statusopslag. Prøv igen om lidt.");
const loginRateLimit = rateLimit("login", 50, 15 * 60_000, "For mange loginforsøg. Prøv igen senere.");
const partnerLoginRateLimit = rateLimit("partner-login", 50, 15 * 60_000, "For mange partnerloginforsøg. Prøv igen senere.");
const photoReadRateLimit = rateLimit("photo-read", 120, 60 * 60_000, "For mange forespørgsler til fotolinket.");
const photoWriteRateLimit = rateLimit("photo-write", 60, 60 * 60_000, "For mange fotouploads. Prøv igen senere.");
const quoteReadRateLimit = rateLimit("quote-read", 120, 60 * 60_000, "For mange opslag af prisoverslag.");
const quoteRespondRateLimit = rateLimit("quote-respond", 20, 60 * 60_000, "For mange svarforsøg på prisoverslag.");
/* Fjern udløbne IP-buckets løbende uden at holde processen i live. */
const rateLimitCleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of requestBuckets) if (bucket.reset < now) requestBuckets.delete(key);
}, 15 * 60_000);
rateLimitCleanup.unref();
function externalReference(prefix = "WEB") {
  return `${prefix}-${new Date().getFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}
async function createExternalActivity(b: any, partner?: any) {
  const source = partner ? "Partner" : "Online kunde",
    name = String(b.customer_name_snapshot || "").trim(),
    email = String(b.customer_email || "").trim(),
    task = String(b.task || "").trim(),
    product = String(b.product || "").trim(),
    companyName = String(b.company_name || "").trim() || null,
    vatNumber = String(b.customer_vat_number || "").replace(/[^0-9]/g, "") || null,
    eanNumber = String(b.customer_ean_number || "").replace(/[^0-9]/g, "") || null;
  if (!name || !email || !task || !product)
    throw new Error("Navn, e-mail, produkt og fejlbeskrivelse er påkrævet");
  if (!/^\S+@\S+\.\S+$/.test(email))
    throw new Error("Indtast en gyldig e-mailadresse");
  if (vatNumber && !/^\d{8}$/.test(vatNumber))
    throw new Error("CVR-nummer skal bestå af 8 cifre");
  if (eanNumber && !/^\d{13}$/.test(eanNumber))
    throw new Error("EAN-nummer til offentlig fakturering skal bestå af 13 cifre");
  if (String(b.website || "").trim())
    throw new Error("Indskrivningen kunne ikke valideres");
  const payment = partner
      ? "Faktura"
      : ["Kundebetalt", "Garanti/Reklamation"].includes(b.payment_type)
        ? b.payment_type
        : "Kundebetalt",
    reference = externalReference(partner ? "PARTNER" : "WEB"),
    delivery = [
      "Indleveres i butik",
      "Sender selv",
      "Køb selvbetalt label",
    ].includes(b.intake_delivery_method)
      ? b.intake_delivery_method
      : "Indleveres i butik",
    storeId = Number(b.intake_store_id || 0) || null;
  if (!storeId) throw new Error("Vælg hvilken butik der skal modtage enheden");
  const matrixIds = Array.from(new Set(
    (Array.isArray(b.repair_matrix_item_ids)
      ? b.repair_matrix_item_ids
      : b.repair_matrix_item_id ? [b.repair_matrix_item_id] : [])
      .map(Number).filter((id: number) => Number.isInteger(id) && id > 0),
  )) as number[];
  if (matrixIds.length > 8) throw new Error("Vælg højst 8 reparationer ad gangen");
  const client = await pool.connect();
  let automaticLabelShipmentId: number | undefined;
  try {
    await client.query("BEGIN");
    const matrixSelections = [] as any[];
    for (const itemId of matrixIds) matrixSelections.push(await ensureRepairMatrixAssets(client, itemId));
    if (matrixSelections.some((item) => item.model_id !== matrixSelections[0]?.model_id))
      throw new Error("Valgte reparationer skal høre til samme model");
    const discountById = new Map<number, number>();
    const lowestFirst = [...matrixSelections].sort((a, z) => Number(a.price_incl_vat) - Number(z.price_incl_vat));
    if (lowestFirst.length === 2) discountById.set(Number(lowestFirst[0].id), 15);
    if (lowestFirst.length > 2) {
      discountById.set(Number(lowestFirst[0].id), 30);
      discountById.set(Number(lowestFirst[1].id), 15);
    }
    const selectedGross = matrixSelections.reduce((sum, item) => sum + Number(item.price_incl_vat) * (1 - (discountById.get(Number(item.id)) || 0) / 100), 0);
    const selectedNet = matrixSelections.reduce((sum, item) => sum + Number(item.price_ex_vat) * (1 - (discountById.get(Number(item.id)) || 0) / 100), 0);
    const destinationStore = (
      await client.query("SELECT name,address,postal_code,city FROM stores WHERE id=$1 AND active", [storeId])
    ).rows[0];
    if (!destinationStore) throw new Error("Den valgte butik findes ikke eller er inaktiv");
    const r = await client.query(
      `INSERT INTO activities(partner_account_id,intake_source,partner_name,partner_reference,customer_name_snapshot,contact_name,customer_email,customer_phone,street,postal_code,city,customer_reference,vendor,product,serial_number,task,payment_type,payment_method,service_type,purchase_date,visible_damage,accessories,customer_note,intake_delivery_method,intake_store_id,intake_label_requested,carrier,carrier_reference,team,queue,status,priority,store_id,public_reference) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,'Ny','Normal',$31,$32) RETURNING id,public_reference,status,created_at`,
      [
        partner?.id || null,
        source,
        partner?.name || null,
        partner ? String(b.partner_reference || "").trim() || null : null,
        name,
        String(b.contact_name || "").trim() || name,
        email,
        String(b.customer_phone || "").trim() || null,
        String(b.street || "").trim() || null,
        String(b.postal_code || "").trim() || null,
        String(b.city || "").trim() || null,
        String(b.customer_reference || "").trim() || null,
        matrixSelections[0]?.brand || String(b.vendor || "").trim() || null,
        matrixSelections[0]?.model_name || product,
        String(b.serial_number || "").trim() || null,
        task,
        payment,
        partner ? null : "Online betaling",
        String(b.service_type || "").trim() || null,
        b.purchase_date || null,
        String(b.visible_damage || "").trim() || null,
        String(b.accessories || "").trim() || null,
        String(b.customer_note || "").trim() || null,
        delivery,
        storeId,
        delivery === "Køb selvbetalt label",
        String(b.carrier || "").trim() || null,
        String(b.carrier_reference || "").trim() || null,
        partner ? "Partner" : "Service",
        partner ? "Partner" : "Online indskrivning",
        storeId,
        reference,
      ],
    );
    await client.query(
      "UPDATE activities SET company_name=$1,customer_vat_number=$2,customer_ean_number=$3,repair_matrix_item_id=$4,selected_repair_name=$5,selected_repair_price_ex_vat=$6,selected_repair_price_incl_vat=$7 WHERE id=$8",
      [companyName, vatNumber, eanNumber, matrixSelections[0]?.id || null, matrixSelections.map((item) => item.name).join(" + ") || null, matrixSelections.length ? Math.round(selectedNet * 100) / 100 : null, matrixSelections.length ? Math.round(selectedGross * 100) / 100 : null, r.rows[0].id],
    );
    for (const item of matrixSelections) {
      const discount = discountById.get(Number(item.id)) || 0;
      await client.query(
        "INSERT INTO activity_repair_matrix_items(activity_id,repair_matrix_item_id,price_incl_vat,price_ex_vat,discount_percent) VALUES($1,$2,$3,$4,$5)",
        [r.rows[0].id, item.id, Number(item.price_incl_vat) * (1 - discount / 100), Number(item.price_ex_vat) * (1 - discount / 100), discount],
      );
    }
    await client.query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata) VALUES($1,'created',$2,$3,$4)",
      [
        r.rows[0].id,
        partner
          ? "Oprettet via partnerportal"
          : "Offentlig indskrivning modtaget",
        task,
        JSON.stringify({ source, partner_account_id: partner?.id || null }),
      ],
    );
    if (matrixSelections.length) {
      const acceptedText = matrixSelections.map((item) => item.accepted_text).join("\n\n");
      const rejectedText = matrixSelections.map((item) => item.rejected_text).join("\n\n");
      const quote = await client.query(
        `INSERT INTO quotes(activity_id,title,text,recipient,valid_until,vat_rate,repair_template_id,accepted_repair_text,rejected_repair_text)
         VALUES($1,$2,$3,$4,CURRENT_DATE+14,25,$5,$6,$7) RETURNING id`,
        [r.rows[0].id, `Prisoverslag · ${matrixSelections[0].model_name}`, "Kladde oprettet ud fra kundens valg i online indskrivning. Kontrollér indholdet før afsendelse.", email, matrixSelections.length === 1 ? matrixSelections[0].repair_template_id : null, acceptedText, rejectedText],
      );
      for (const item of matrixSelections) {
        const discount = discountById.get(Number(item.id)) || 0;
        const unitPrice = Math.round(Number(item.price_ex_vat) * (1 - discount / 100) * 100) / 100;
        await client.query(
          "INSERT INTO quote_lines(quote_id,line_type,part_catalog_id,description,quantity,unit_price,outcome_section) VALUES($1,'Ydelse',$2,$3,1,$4,'accepted')",
          [quote.rows[0].id, item.part_catalog_id, `${item.model_name} · ${item.name}${discount ? ` · ${discount}% mængderabat` : ""}`, unitPrice],
        );
      }
    }
    if (["Sender selv", "Køb selvbetalt label"].includes(delivery)) {
      const settings = (
          await client.query("SELECT * FROM freight_integrations WHERE id=1")
        ).rows[0],
        seq = await client.query("SELECT nextval('shipments_id_seq')::int id"),
        shipmentId = seq.rows[0].id,
        number = `FS-${new Date().getFullYear()}-${String(shipmentId).padStart(6, "0")}`,
        paid = delivery === "Køb selvbetalt label";
      await client.query(
        "INSERT INTO shipments(id,shipment_number,activity_id,direction,carrier,service,status,recipient_name,address,postal_code,city,integration_provider,label_price,label_paid,note) VALUES($1,$2,$3,'Indgående',$4,$5,$6,$7,$8,$9,$10,$11,$12,false,$13)",
        [
          shipmentId,
          number,
          r.rows[0].id,
          settings?.default_carrier || "GLS",
          settings?.default_service || null,
          paid ? "Kladde" : "Afventer modtagelse",
          destinationStore.name,
          destinationStore.address,
          destinationStore.postal_code,
          destinationStore.city,
          settings?.provider || "Manuel",
          paid ? Number(settings?.label_price || 0) : null,
          paid
            ? "Selvbetalt label bestilt ved ekstern indskrivning"
            : "Afsender sender selv",
        ],
      );
      if (paid) {
        await ensureShipmentLabelCharge(client, r.rows[0].id, shipmentId, Number(settings?.label_price || 0));
        automaticLabelShipmentId = shipmentId;
      }
    }
    await client.query("COMMIT");
    if (automaticLabelShipmentId) {
      const integration = (await query("SELECT provider,enabled FROM freight_integrations WHERE id=1")).rows[0];
      if (integration?.provider === "GLS direkte" && integration.enabled)
        await createGlsShipmentLabel(automaticLabelShipmentId).catch(async (error: any) => {
          await query(
            "INSERT INTO activity_events(activity_id,type,title,body,metadata) VALUES($1,'shipment','GLS-label afventer',$2,$3)",
            [r.rows[0].id, error.message, JSON.stringify({ shipment_id: automaticLabelShipmentId })],
          );
        });
    }
    await dispatchAutomaticMessages(r.rows[0].id,"ONLINE_CREATED").catch(()=>[]);
    return r.rows[0];
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

app.get("/api/public/stores", async (_req, res) => {
  const r = await query(
    "SELECT id,name,address,postal_code,city FROM stores WHERE active ORDER BY name",
  );
  res.json(r.rows);
});
app.get("/api/public/repair-matrix/brands", async (_req, res) => {
  const r = await query(
    "SELECT brand,count(*)::int model_count FROM repair_matrix_models WHERE active GROUP BY brand ORDER BY brand",
  );
  res.json(r.rows);
});
app.get("/api/public/repair-matrix/models", async (req, res) => {
  const brand = String(req.query.brand || "").trim();
  const r = await query(
    "SELECT id,brand,category,name,slug FROM repair_matrix_models WHERE active AND ($1='' OR brand=$1) ORDER BY brand,category,name",
    [brand],
  );
  res.json(r.rows);
});
app.get("/api/public/repair-matrix/repairs", async (req, res) => {
  const modelId = Number(req.query.model_id || 0);
  if (!modelId) return res.status(400).json({ error: "Vælg en model" });
  const r = await query(
    "SELECT id,name,price_incl_vat,price_ex_vat,vat_rate,currency FROM repair_matrix_items WHERE active AND model_id=$1 ORDER BY price_incl_vat,name",
    [modelId],
  );
  res.json(r.rows);
});
app.post("/api/public/intake", intakeRateLimit, async (req, res) => {
  try {
    const created = await createExternalActivity(req.body);
    const photoLink = await issuePhotoUploadLink(created.id, null, req);
    res
      .status(201)
      .json({ ...created, ...photoLink, message: "Tak. Din enhed er nu indskrevet." });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/public/photo-upload/:token", photoReadRateLimit, async (req, res) => {
  const result = await query(
    `SELECT t.expires_at,a.id activity_id,a.vendor,a.product,
      COALESCE((SELECT sum(size_bytes) FROM documents WHERE activity_id=a.id),0)::bigint used_bytes
     FROM case_photo_upload_tokens t JOIN activities a ON a.id=t.activity_id
     WHERE t.token_hash=$1 AND t.active AND t.expires_at>now()`,
    [photoUploadDigest(String(req.params.token))],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Fotolinket er ugyldigt eller udløbet" });
  const item = result.rows[0];
  res.json({
    activity_id: item.activity_id,
    product: [item.vendor, item.product].filter(Boolean).join(" "),
    expires_at: item.expires_at,
    remaining_bytes: Math.max(0, maxCaseDocumentBytes - Number(item.used_bytes || 0)),
  });
});

app.post(
  "/api/public/photo-upload/:token",
  photoWriteRateLimit,
  upload.array("files", 20),
  async (req, res, next) => {
    const files = (req.files || []) as Express.Multer.File[],
      removeFiles = () => Promise.all(files.map(file => fs.promises.rm(path.join(uploadDir, file.filename), { force: true })));
    if (!files.length) return res.status(400).json({ error: "Tag eller vælg mindst ét foto" });
    const unsupported = files.find(file => !allowedPhotoExtensions.has(path.extname(file.originalname).toLowerCase()));
    if (unsupported) {
      await removeFiles();
      return res.status(415).json({ error: "Fotoportalen modtager kun billedfiler" });
    }
    const tokenHash = photoUploadDigest(String(req.params.token)),
      client = await pool.connect();
    try {
      await client.query("BEGIN");
      const token = await client.query(
        "SELECT id,activity_id FROM case_photo_upload_tokens WHERE token_hash=$1 AND active AND expires_at>now() FOR UPDATE",
        [tokenHash],
      );
      if (!token.rowCount) {
        await client.query("ROLLBACK");
        await removeFiles();
        return res.status(404).json({ error: "Fotolinket er ugyldigt eller udløbet" });
      }
      const activityId = Number(token.rows[0].activity_id);
      await client.query("SELECT pg_advisory_xact_lock(7421,$1)", [activityId]);
      const usage = await client.query("SELECT COALESCE(sum(size_bytes),0)::bigint used_bytes FROM documents WHERE activity_id=$1", [activityId]),
        usedBytes = Number(usage.rows[0].used_bytes || 0),
        uploadedBytes = files.reduce((sum, file) => sum + file.size, 0);
      if (usedBytes + uploadedBytes > maxCaseDocumentBytes) {
        await client.query("ROLLBACK");
        await removeFiles();
        return res.status(413).json({ error: "Sagen må højst have 200 MB filer" });
      }
      for (const file of files)
        await client.query(
          "INSERT INTO documents(activity_id,original_name,stored_name,mime_type,size_bytes,source) VALUES($1,$2,$3,$4,$5,'Mobilfoto via QR')",
          [activityId, file.originalname, file.filename, file.mimetype, file.size],
        );
      await client.query("UPDATE case_photo_upload_tokens SET last_upload_at=now() WHERE id=$1", [token.rows[0].id]);
      await client.query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata) VALUES($1,'document',$2,$3,$4)",
        [activityId, `${files.length} mobilfoto(s) uploadet`, files.map(file => file.originalname).join(", "), JSON.stringify({ source: "QR-fotoportal" })],
      );
      await client.query("COMMIT");
      res.status(201).json({ count: files.length, used_bytes: usedBytes + uploadedBytes, max_bytes: maxCaseDocumentBytes });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      await removeFiles().catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  },
);
app.post("/api/public/status", statusRateLimit, async (req, res) => {
  const reference = String(req.body.reference || "")
      .trim()
      .toUpperCase(),
    email = String(req.body.email || "").trim();
  const r = await query(
    "SELECT id,public_reference,vendor,product,serial_number,status,eta_at,closed,created_at,updated_at FROM activities WHERE public_reference=$1 AND lower(customer_email)=lower($2) AND partner_account_id IS NULL",
    [reference, email],
  );
  if (!r.rowCount)
    return res
      .status(404)
      .json({ error: "Sagen blev ikke fundet med den reference og e-mail" });
  res.json(r.rows[0]);
});

app.post("/api/partner/login", partnerLoginRateLimit, async (req, res) => {
  const login = String(req.body.login || "").trim(),
    r = await query(
      "SELECT * FROM partner_accounts WHERE (lower(email)=lower($1) OR lower(code)=lower($1)) AND active",
      [login],
    ),
    partner = r.rows[0];
  if (
    !partner ||
    !passwordValid(String(req.body.password || ""), partner.password_hash)
  )
    return res
      .status(401)
      .json({ error: "Forkert partnerlogin eller adgangskode" });
  const token = crypto.randomBytes(32).toString("base64url");
  await query(
    "INSERT INTO partner_sessions(token_hash,partner_account_id,expires_at) VALUES($1,$2,now()+interval '7 days')",
    [partnerDigest(token), partner.id],
  );
  res.cookie("sp_partner_session", token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.COOKIE_SECURE === "true",
    maxAge: 604800000,
  });
  res.json({
    id: partner.id,
    code: partner.code,
    name: partner.name,
    email: partner.email,
    contact_name: partner.contact_name,
  });
});
app.post("/api/partner/logout", async (req, res) => {
  const token = req.cookies?.sp_partner_session;
  if (token)
    await query("DELETE FROM partner_sessions WHERE token_hash=$1", [
      partnerDigest(token),
    ]);
  res.clearCookie("sp_partner_session");
  res.status(204).end();
});
app.get("/api/partner/me", requirePartner, (req: any, res) =>
  res.json(req.partner),
);
app.get("/api/partner/activities", requirePartner, async (req: any, res) => {
  const r = await query(
    "SELECT a.id,a.public_reference,a.partner_reference,a.customer_reference,a.customer_name_snapshot,a.contact_name,a.vendor,a.product,a.serial_number,a.task,a.service_type,a.intake_delivery_method,a.status,a.eta_at,a.closed,a.created_at,a.updated_at,s.name intake_store_name,(SELECT count(*)::int FROM quotes q WHERE q.activity_id=a.id AND q.status='Sendt') open_quotes,(SELECT count(*)::int FROM invoices i WHERE i.activity_id=a.id AND i.status IN ('Faktureret','Krediteret')) invoice_count FROM activities a LEFT JOIN stores s ON s.id=a.intake_store_id WHERE a.partner_account_id=$1 ORDER BY a.updated_at DESC LIMIT 500",
    [req.partner.id],
  );
  res.json(r.rows);
});
app.get(
  "/api/partner/activities/:id",
  requirePartner,
  async (req: any, res) => {
    const r = await query(
      "SELECT a.id,a.public_reference,a.partner_reference,a.customer_reference,a.customer_name_snapshot,a.contact_name,a.customer_email,a.customer_phone,a.vendor,a.product,a.serial_number,a.task,a.service_type,a.purchase_date,a.visible_damage,a.accessories,a.intake_delivery_method,a.status,a.eta_at,a.closed,a.created_at,a.updated_at,s.name intake_store_name FROM activities a LEFT JOIN stores s ON s.id=a.intake_store_id WHERE a.id=$1 AND a.partner_account_id=$2",
      [Number(req.params.id), req.partner.id],
    );
    if (!r.rowCount)
      return res.status(404).json({ error: "Sagen findes ikke" });
    const shipments = await query(
      "SELECT shipment_number,direction,carrier,tracking_number,status,shipped_at,delivered_at FROM shipments WHERE activity_id=$1 ORDER BY id DESC",
      [Number(req.params.id)],
    );
    res.json({ ...r.rows[0], shipments: shipments.rows });
  },
);
app.post("/api/partner/activities", requirePartner, async (req: any, res) => {
  try {
    const created = await createExternalActivity(req.body, req.partner);
    const photoLink = await issuePhotoUploadLink(created.id, null, req);
    res.status(201).json({ ...created, ...photoLink });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

// ---- Partnerportal: status, prisoverslag og fakturaer (kun partnerens egne sager) ----
async function partnerQuotes(activityId: number) {
  const quotes = (await query(
    "SELECT id,title,text,status,valid_until,vat_rate,sent_at,responded_at,rejection_reason FROM quotes WHERE activity_id=$1 AND status IN ('Sendt','Accepteret','Afvist') ORDER BY id DESC",
    [activityId],
  )).rows;
  for (const q of quotes) {
    q.lines = (await query("SELECT line_type,description,quantity,unit_price,outcome_section FROM quote_lines WHERE quote_id=$1 ORDER BY id", [q.id])).rows;
    const sum = (section: string) => q.lines.filter((l: any) => l.outcome_section === section).reduce((t: number, l: any) => t + Number(l.quantity) * Number(l.unit_price), 0);
    const vat = 1 + Number(q.vat_rate) / 100;
    q.accepted_total = Math.round(sum("accepted") * vat * 100) / 100;
    q.rejected_total = Math.round(sum("rejected") * vat * 100) / 100;
  }
  return quotes;
}
const partnerInvoiceSelect = "SELECT i.id,i.invoice_number,i.invoice_type,i.activity_id,i.status,i.subtotal,i.total,i.due_date,i.payment_terms,COALESCE(i.invoiced_at,i.updated_at) invoiced_at FROM invoices i JOIN activities a ON a.id=i.activity_id WHERE a.partner_account_id=$1 AND i.status IN ('Faktureret','Krediteret')";
const validId = (v: any) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null; };
app.get("/api/partner/activities/:id/details", requirePartner, async (req: any, res) => {
  const id = validId(req.params.id);
  if (!id) return res.status(404).json({ error: "Sagen findes ikke" });
  const own = await query("SELECT id FROM activities WHERE id=$1 AND partner_account_id=$2", [id, req.partner.id]);
  if (!own.rowCount) return res.status(404).json({ error: "Sagen findes ikke" });
  const events = (await query(
    "SELECT type,title,created_at FROM activity_events WHERE activity_id=$1 AND type IN ('created','status','shipment','quote') ORDER BY created_at DESC,id DESC",
    [id],
  )).rows;
  const invoices = (await query(partnerInvoiceSelect + " AND a.id=$2 ORDER BY i.id DESC", [req.partner.id, id])).rows;
  res.json({ events, quotes: await partnerQuotes(id), invoices });
});
app.get("/api/partner/invoices", requirePartner, async (req: any, res) => {
  res.json((await query(partnerInvoiceSelect + " ORDER BY i.id DESC LIMIT 500", [req.partner.id])).rows);
});
app.get("/api/partner/invoices/:id/pdf", requirePartner, async (req: any, res) => {
  const invoiceId = validId(req.params.id);
  const out = invoiceId ? await invoicePdf(invoiceId, req.partner.id) : null;
  if (!out) return res.status(404).json({ error: "Fakturaen findes ikke" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename=${out.invoice.invoice_number}.pdf`);
  res.end(out.buffer);
});
app.post("/api/partner/quotes/:id/respond", requirePartner, async (req: any, res) => {
  const decision = String(req.body.decision || "");
  if (!["accept", "reject"].includes(decision)) return res.status(400).json({ error: "Vælg acceptér eller afvis" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT q.id,a.payment_method FROM quotes q JOIN activities a ON a.id=q.activity_id WHERE q.id=$1 AND a.partner_account_id=$2",
      [validId(req.params.id), req.partner.id],
    );
    if (!found.rowCount) throw new Error("Prisoverslaget findes ikke");
    if (decision === "accept" && ["online betaling", "stripe"].includes(String(found.rows[0].payment_method || "").toLowerCase()))
      throw new Error("Online betaling skal gennemføres, før prisoverslaget godkendes");
    await decideQuote(client, found.rows[0].id, decision as "accept" | "reject", req.body.comment || null, null, `Partnerportal · ${req.partner.code}`);
    await client.query("COMMIT");
    res.json({ status: decision === "accept" ? "Accepteret" : "Afvist" });
  } catch (e: any) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
});

app.get(
  "/api/partner-accounts",
  requireAuth,
  requirePermission("users.manage"),
  async (_req, res) => {
    const r = await query(
      "SELECT p.id,p.code,p.name,p.email,p.contact_name,p.phone,p.active,p.created_at,p.mail_from_name,p.mail_reply_to,count(a.id)::int activity_count FROM partner_accounts p LEFT JOIN activities a ON a.partner_account_id=p.id GROUP BY p.id ORDER BY p.active DESC,p.name",
    );
    res.json(r.rows);
  },
);
app.post(
  "/api/partner-accounts",
  requireAuth,
  requirePermission("users.manage"),
  async (req, res) => {
    const b = req.body;
    if (!b.code?.trim() || !b.name?.trim() || !b.email?.trim() || !b.password)
      return res
        .status(400)
        .json({ error: "Kode, navn, e-mail og adgangskode er påkrævet" });
    if (String(b.password).length < 10)
      return res
        .status(400)
        .json({ error: "Adgangskoden skal være mindst 10 tegn" });
    const r = await query(
      "INSERT INTO partner_accounts(code,name,email,password_hash,contact_name,phone,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,code,name,email,contact_name,phone,active",
      [
        b.code.trim().toUpperCase(),
        b.name.trim(),
        b.email.trim().toLowerCase(),
        passwordHash(b.password),
        b.contact_name || null,
        b.phone || null,
        req.user!.id,
      ],
    );
    res.status(201).json(r.rows[0]);
  },
);
app.patch(
  "/api/partner-accounts/:id",
  requireAuth,
  requirePermission("users.manage"),
  async (req, res) => {
    const b = req.body;
    if (b.password && String(b.password).length < 10)
      return res
        .status(400)
        .json({ error: "Adgangskoden skal være mindst 10 tegn" });
    const r = await query(
      "UPDATE partner_accounts SET name=COALESCE($1,name),email=COALESCE($2,email),contact_name=COALESCE($3,contact_name),phone=COALESCE($4,phone),active=COALESCE($5,active),password_hash=CASE WHEN NULLIF($6,'') IS NULL THEN password_hash ELSE $7 END,updated_at=now() WHERE id=$8 RETURNING id,code,name,email,contact_name,phone,active",
      [
        b.name || null,
        b.email || null,
        b.contact_name || null,
        b.phone || null,
        b.active ?? null,
        b.password || null,
        b.password ? passwordHash(b.password) : null,
        Number(req.params.id),
      ],
    );
    res.json(r.rows[0]);
  },
);

// Afsender på mails om partnerens sager: visningsnavn og svaradresse (afsenderadressen er mailserverens).
app.put("/api/partner-accounts/:id/mail-identity", requireAuth, requirePermission("users.manage"), async (req, res) => {
  const name = String(req.body.mail_from_name || "").trim().slice(0, 100) || null;
  const replyTo = String(req.body.mail_reply_to || "").trim().toLowerCase() || null;
  if (replyTo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo)) return res.status(400).json({ error: "Ugyldig svaradresse" });
  if (name && /[<>"\r\n]/.test(name)) return res.status(400).json({ error: "Afsendernavnet må ikke indeholde < > \" eller linjeskift" });
  const r = await query("UPDATE partner_accounts SET mail_from_name=$1,mail_reply_to=$2,updated_at=now() WHERE id=$3 RETURNING id,mail_from_name,mail_reply_to", [name, replyTo, validId(req.params.id)]);
  if (!r.rowCount) return res.status(404).json({ error: "Partneren findes ikke" });
  res.json(r.rows[0]);
});
app.post("/api/login", loginRateLimit, async (req, res) => {
  const result = await query(
    "SELECT * FROM users WHERE (lower(email)=lower($1) OR lower(username)=lower($1)) AND active",
    [req.body.login || req.body.email || ""],
  );
  const user = result.rows[0];
  if (!user || !passwordValid(req.body.password || "", user.password_hash))
    return res.status(401).json({ error: "Forkert e-mail eller adgangskode" });
  // Tofaktor (forberedt): kun brugere med totp_enabled skal angive en kode fra authenticator-appen.
  if (user.totp_enabled) {
    if (!req.body.totp_code) return res.status(401).json({ error: "Indtast koden fra din authenticator-app", totp_required: true });
    if (!user.totp_secret_encrypted || !verifyTotp(decryptCredential(user.totp_secret_encrypted), String(req.body.totp_code)))
      return res.status(401).json({ error: "Koden er forkert eller udløbet", totp_required: true });
  }
  await createSession(user.id, res);
  res.json(await loadSessionUser(user.id));
});
app.post("/api/logout", async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});
app.get("/api/me", requireAuth, (req, res) => res.json(req.user));

app.get("/api/dashboard", requireAuth, async (req, res) => {
  const [counts, stores, recent] = await Promise.all([
    query(
      `SELECT count(*) FILTER(WHERE NOT closed)::int AS open,count(*) FILTER(WHERE NOT closed AND (created_at AT TIME ZONE 'Europe/Copenhagen')::date=(now() AT TIME ZONE 'Europe/Copenhagen')::date)::int AS new,count(*) FILTER(WHERE priority IN ('Høj','Kritisk') AND NOT closed)::int AS urgent,count(*) FILTER(WHERE status='Afventer reservedel' AND NOT closed)::int AS waiting FROM activities a WHERE true${andStoreScope(req.user)}`,
    ),
    query(
      `WITH open_cases AS (SELECT a.*,COALESCE(a.store_id,a.intake_store_id,u.store_id) effective_store_id FROM activities a LEFT JOIN users u ON u.id=a.assigned_to WHERE NOT a.closed${andStoreScope(req.user)}),store_rows AS (SELECT s.id,s.name,count(a.id) FILTER(WHERE a.status='Ny')::int new_count,count(a.id) FILTER(WHERE a.status='Under diagnose')::int repair_count,count(a.id) FILTER(WHERE a.status='Afventer reservedel')::int parts_count,count(a.id)::int total,0 sort_group FROM stores s LEFT JOIN open_cases a ON a.effective_store_id=s.id WHERE s.active AND s.name ILIKE 'FixPhone %' GROUP BY s.id,s.name),unassigned AS (SELECT 0 id,'Ikke tilknyttet' name,count(*) FILTER(WHERE status='Ny')::int new_count,count(*) FILTER(WHERE status='Under diagnose')::int repair_count,count(*) FILTER(WHERE status='Afventer reservedel')::int parts_count,count(*)::int total,1 sort_group FROM open_cases WHERE effective_store_id IS NULL HAVING count(*)>0) SELECT id,name,new_count,repair_count,parts_count,total FROM (SELECT * FROM store_rows UNION ALL SELECT * FROM unassigned) rows ORDER BY sort_group,name`,
    ),
    query(
      `SELECT a.*,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,u.name assigned_name FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=a.assigned_to WHERE true${andStoreScope(req.user)} ORDER BY a.updated_at DESC LIMIT 8`,
    ),
  ]);
  res.json({
    counts: counts.rows[0],
    stores: stores.rows,
    recent: recent.rows.map((x) => hideFinance(x, req.user)),
  });
});
app.get("/api/overview", requireAuth, async (req, res) => {
  const values: any[] = [];
  const where: string[] = [];
  const add = (sql: string, value: any) => {
    values.push(value);
    where.push(sql.replace("?", `$${values.length}`));
  };
  const search = String(req.query.search || "").trim();
  if (search)
    add(
      "(a.id::text ILIKE ? OR COALESCE(a.serial_number,'') ILIKE $1 OR COALESCE(a.task,'') ILIKE $1 OR COALESCE(a.customer_name_snapshot,c.name,'') ILIKE $1)",
      `%${search}%`,
    );
  const assignedTo = Number(req.query.assigned_to || 0);
  if (assignedTo) add("a.assigned_to=?", assignedTo);
  const storeId = Number(req.query.store_id || 0);
  if (storeId) add("COALESCE(a.store_id,u.store_id)=?", storeId);
  const customerId = Number(req.query.customer_id || 0);
  if (customerId) add("a.customer_id=?", customerId);
  const status = String(req.query.status || "");
  if (status) add("a.status=?", status);
  const queue = String(req.query.queue || "");
  if (queue.startsWith("tech:")) add("a.assigned_to=?", Number(queue.slice(5)));
  else if (queue) add("a.queue=?", queue);
  if (storeScopeSql(req.user)) where.push(storeScopeSql(req.user));
  const closedState = String(req.query.closed_state || "open");
  if (closedState === "open") where.push("NOT a.closed");
  if (closedState === "closed") where.push("a.closed");
  const result = await query(
    `SELECT a.id,a.customer_id,a.serial_number,a.vendor,a.product,a.task,a.status,a.queue,a.priority,a.closed,a.created_at,a.updated_at,a.closed_at,
    COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,u.name assigned_name,COALESCE(a.store_id,u.store_id) store_id,s.name store_name,
    GREATEST(0,(SELECT count(*)::int FROM generate_series(a.created_at::date,COALESCE(a.closed_at,now())::date,interval '1 day') day WHERE extract(isodow FROM day)<6)-1) working_days
    FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=a.assigned_to LEFT JOIN stores s ON s.id=COALESCE(a.store_id,u.store_id)
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY a.closed,a.created_at,a.id LIMIT 500`,
    values,
  );
  const items = result.rows,
    open = items.filter((x) => !x.closed);
  const summary = {
    total: items.length,
    closed: items.length - open.length,
    green: open.filter((x) => Number(x.working_days) <= 1).length,
    yellow: open.filter(
      (x) => Number(x.working_days) >= 2 && Number(x.working_days) <= 4,
    ).length,
    red: open.filter((x) => Number(x.working_days) === 5).length,
    black: open.filter((x) => Number(x.working_days) >= 6).length,
  };
  res.json({ items, summary });
});
app.get("/api/lookups", requireAuth, async (req, res) => {
  const [customers, users, stores, vendors, partners, teams, master] =
    await Promise.all([
      query("SELECT * FROM customers WHERE active ORDER BY name"),
      query("SELECT id,name FROM users WHERE active ORDER BY name"),
      query(
        "SELECT id,code,name,address,postal_code,city FROM stores WHERE active ORDER BY name",
      ),
      query(
        "SELECT DISTINCT vendor value FROM activities WHERE NULLIF(vendor,'') IS NOT NULL ORDER BY vendor",
      ),
      query(
        "SELECT DISTINCT partner_name value FROM activities WHERE NULLIF(partner_name,'') IS NOT NULL ORDER BY partner_name",
      ),
      query(
        "SELECT DISTINCT team value FROM activities WHERE NULLIF(team,'') IS NOT NULL ORDER BY team",
      ),
      query(
        "SELECT category,code,name,config,valid_from,valid_to FROM master_data WHERE active AND valid_from<=CURRENT_DATE AND (valid_to IS NULL OR valid_to>=CURRENT_DATE) ORDER BY category,sort_order,name",
      ),
    ]);
  const values = (category: string, fallback: string[]) => {
    const rows = master.rows
      .filter((x) => x.category === category)
      .map((x) => x.name);
    return rows.length ? rows : fallback;
  };
  const lookupResult: any = {
    customers: customers.rows,
    users: users.rows,
    stores: stores.rows,
    queues: values("queue", [
      "Indskrivning",
      "Reparation",
      "Partner",
    ]),
    technicianQueues: users.rows,
    statuses: values("status", [
      "Ny",
      "Under diagnose",
      "Afventer reservedel",
      "Afventer kunde",
      "Afventer betaling",
      "Klar til afhentning",
      "Afsluttet",
    ]),
    priorities: ["Lav", "Normal", "Høj", "Kritisk"],
    paymentTypes: values("payment_type", [
      "Kundebetalt",
      "Garanti/Reklamation",
      "Faktura",
      "Kulance",
    ]),
    intakeSources: ["Online kunde", "Walk-in", "Partner"],
    vendors: vendors.rows.map((x) => x.value),
    partners: partners.rows.map((x) => x.value),
    teams: [
      ...new Set([
        "Service",
        "Partner",
        ...teams.rows.map((x) => x.value).filter((x: string) => x !== "Forsikring"),
      ]),
    ],
    serviceTypes: values("service_type", [
      "Kundebetalt",
      "Garanti/reklamation",
      "Kulance",
      "Faktura",
    ]),
    errorCodes: values("error_code", []),
    carriers: values("carrier", []),
    masterData: master.rows,
  };
  // Statusser/køer som medarbejderen må sætte (rettighedsprofil). Tom profil-liste = alle.
  const u: any = req.user;
  const limit = (all: string[], allowed?: string[]) => (u?.role === "admin" || !allowed?.length ? all : all.filter((x) => allowed.includes(x)));
  lookupResult.settable_statuses = limit(lookupResult.statuses, u?.allowed_statuses);
  lookupResult.settable_queues = limit(lookupResult.queues, u?.allowed_queues);
  res.json(lookupResult);
});
app.get("/api/activities", requireAuth, async (req, res) => {
  const values: any[] = [];
  const where: string[] = [];
  const add = (sql: string, value: any) => {
    values.push(value);
    where.push(sql.replace("?", `$${values.length}`));
  };
  const search = String(req.query.search || "").trim();
  if (search)
    add(
      `(a.id::text ILIKE ? OR COALESCE(a.serial_number,'') ILIKE $${values.length + 1} OR COALESCE(a.customer_reference,'') ILIKE $${values.length + 1} OR COALESCE(a.vendor_reference,'') ILIKE $${values.length + 1} OR COALESCE(a.damage_number,'') ILIKE $${values.length + 1} OR COALESCE(a.policy_no,'') ILIKE $${values.length + 1} OR COALESCE(a.product,'') ILIKE $${values.length + 1} OR COALESCE(a.task,'') ILIKE $${values.length + 1} OR COALESCE(a.partner_name,'') ILIKE $${values.length + 1} OR COALESCE(a.customer_name_snapshot,'') ILIKE $${values.length + 1} OR COALESCE(a.contact_name,c.contact_name,'') ILIKE $${values.length + 1} OR COALESCE(a.customer_phone,c.phone,'') ILIKE $${values.length + 1} OR COALESCE(a.postal_code,c.postal_code,'') ILIKE $${values.length + 1} OR COALESCE(a.street,c.street,'') ILIKE $${values.length + 1} OR COALESCE(c.name,'') ILIKE $${values.length + 1})`,
      `%${search}%`,
    );
  const filters: [string, string][] = [
    ["status", "a.status"],
    ["team", "a.team"],
    ["vendor", "a.vendor"],
    ["payment_type", "a.payment_type"],
    ["partner", "a.partner_name"],
    ["intake_source", "a.intake_source"],
    ["priority", "a.priority"],
  ];
  for (const [key, column] of filters) {
    const value = String(req.query[key] || "");
    if (value) add(`${column}=?`, value);
  }
  const queue = String(req.query.queue || "");
  if (queue.startsWith("tech:")) add("a.assigned_to=?", Number(queue.slice(5)));
  else if (queue) add("a.queue=?", queue);
  const assigned = Number(req.query.assigned_to || 0);
  if (assigned) add("a.assigned_to=?", assigned);
  if (storeScopeSql(req.user)) where.push(storeScopeSql(req.user));
  const closedState = String(req.query.closed_state || "open");
  if (closedState === "open") where.push("NOT a.closed");
  if (closedState === "closed") where.push("a.closed");
  const dateColumns: Record<string, string> = {
    created: "a.created_at",
    updated: "a.updated_at",
    eta: "a.eta_at",
    partner_received: "a.partner_received_at",
  };
  const dateColumn =
    dateColumns[String(req.query.date_field || "updated")] || "a.updated_at";
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  if (from) add(`${dateColumn}>=?::date`, from);
  if (to) add(`${dateColumn}<(?::date + interval '1 day')`, to);
  if (String(req.query.include_old || "false") !== "true" && !from)
    where.push("a.created_at>=now()-interval '1 year'");
  const sortColumns: Record<string, string> = {
    updated: "a.updated_at",
    created: "a.created_at",
    id: "a.id",
    status: "a.status",
    priority: "a.priority",
    customer: "c.name",
    vendor: "a.vendor",
    serial: "a.serial_number",
    eta: "a.eta_at",
  };
  const sort =
    sortColumns[String(req.query.sort || "updated")] || "a.updated_at";
  const direction =
    String(req.query.direction || "desc").toLowerCase() === "asc"
      ? "ASC"
      : "DESC";
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(
    250,
    Math.max(25, Number(req.query.page_size || 100)),
  );
  values.push(pageSize, (page - 1) * pageSize);
  const result = await query(
    `SELECT a.*,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,COALESCE(NULLIF(a.contact_name,''),c.contact_name) contact_name,COALESCE(NULLIF(a.customer_email,''),c.email) customer_email,COALESCE(NULLIF(a.customer_phone,''),c.phone) customer_phone,u.name assigned_name,count(*) OVER()::int total_count
    FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=a.assigned_to
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY ${sort} ${direction} NULLS LAST,a.id DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  res.json(result.rows.map((x) => hideFinance(x, req.user)));
});
app.get("/api/history", requireAuth, async (req, res) => {
  const search = `%${String(req.query.search || "").trim()}%`;
  const customerId = Number(req.query.customer_id || 0);
  const result = await query(
    `SELECT a.*,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,COALESCE(NULLIF(a.contact_name,''),c.contact_name) contact_name,COALESCE(NULLIF(a.customer_email,''),c.email) customer_email,u.name assigned_name,
  count(*) OVER(PARTITION BY NULLIF(a.serial_number,''))::int AS serial_visit_count,
  min(a.created_at) OVER(PARTITION BY NULLIF(a.serial_number,'')) AS serial_first_seen,
  max(a.created_at) OVER(PARTITION BY NULLIF(a.serial_number,'')) AS serial_last_seen
  FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=a.assigned_to
  WHERE ($1='%%' OR a.serial_number ILIKE $1 OR a.customer_reference ILIKE $1 OR a.customer_name_snapshot ILIKE $1 OR a.contact_name ILIKE $1 OR c.name ILIKE $1 OR c.contact_name ILIKE $1)
  AND ($2=0 OR a.customer_id=$2)${andStoreScope(req.user)} ORDER BY a.updated_at DESC LIMIT 500`,
    [search, customerId],
  );
  const summary = await query(
    `SELECT count(*)::int total_visits,count(DISTINCT customer_id)::int customers,count(DISTINCT NULLIF(serial_number,''))::int devices,count(*) FILTER(WHERE NOT closed)::int open FROM activities a WHERE ($1=0 OR customer_id=$1)${andStoreScope(req.user)}`,
    [customerId],
  );
  res.json({
    items: result.rows.map((x) => hideFinance(x, req.user)),
    summary: summary.rows[0],
  });
});
app.post("/api/activities", requireAuth, async (req, res) => {
  const b: any = { ...req.body };
  if (!b.task?.trim())
    return res.status(400).json({ error: "Opgavebeskrivelse er påkrævet" });
  const source = String(b.intake_source || "Walk-in");
  if (!["Online kunde", "Walk-in", "Partner"].includes(source))
    return res
      .status(400)
      .json({ error: "Vælg Online kunde, Walk-in eller Partner" });
  const defaults: any =
    source === "Partner"
      ? { team: "Partner", queue: "Partner", payment_type: "Faktura", payment_method: null }
      : source === "Online kunde"
        ? {
            team: "Service",
            queue: "Online indskrivning",
            payment_type: "Kundebetalt",
            payment_method: "Online betaling",
          }
        : {
            team: "Service",
            queue: "Indskrivning",
            payment_type: "Kundebetalt",
            payment_method: "Betal ved afhentning",
          };
  const payload: any = {
    ...defaults,
    ...b,
    intake_source: source,
    status: b.status || defaults.status || "Ny",
    priority: b.priority || "Normal",
    assigned_to: b.assigned_to || req.user!.id,
    store_id: (isStoreScoped(req.user) ? req.user!.store_id : b.store_id) || req.user!.store_id || null,
    payment_type:
      b.payment_type || defaults.payment_type || "Garanti/Reklamation",
  };
  try {
    assertStatusQueueAllowed(req.user, payload.status, payload.queue);
  } catch (e: any) {
    return res.status(e.status || 400).json({ error: e.message });
  }
  // Prisaftale: partnerens aftalte timepris bruges på nye sager
  if (payload.partner_account_id && b.labor_rate == null) {
    const agreement = await activeAgreement(Number(payload.partner_account_id));
    if (agreement?.labor_rate != null) payload.labor_rate = Number(agreement.labor_rate);
  }
  // Sprog på kundemails arves fra kunden, hvis det ikke er valgt på sagen
  if (!b.customer_language && payload.customer_id) {
    const c = (await query("SELECT language FROM customers WHERE id=$1", [Number(payload.customer_id)])).rows[0];
    if (c?.language) payload.customer_language = c.language;
  }
  if (!["Dansk", "Engelsk"].includes(String(payload.customer_language || "Dansk"))) payload.customer_language = "Dansk";
  payload.intake_delivery_method =
    payload.intake_delivery_method || "Indleveres i butik";
  payload.intake_label_requested =
    payload.intake_delivery_method === "Køb selvbetalt label";
  if (payload.intake_label_requested && !payload.intake_store_id)
    return res.status(400).json({ error: "Vælg modtagende butik før en selvbetalt label kan bestilles" });
  const intakeDestination = payload.intake_store_id
    ? (await query("SELECT name,address,postal_code,city FROM stores WHERE id=$1 AND active", [payload.intake_store_id])).rows[0]
    : null;
  if (payload.intake_label_requested && !intakeDestination)
    return res.status(400).json({ error: "Den valgte modtagende butik findes ikke eller er inaktiv" });
  if (payload.customer_id && !payload.customer_name_snapshot) {
    const c = await query("SELECT name FROM customers WHERE id=$1", [
      payload.customer_id,
    ]);
    payload.customer_name_snapshot = c.rows[0]?.name || null;
  }
  const entries = activityWritable
    .filter(
      (k) =>
        payload[k] !== undefined &&
        (hasPermission(req.user, "finance.manage") ||
          !financeActivityFields.includes(k)),
    )
    .map((k) => [k, cleanValue(payload[k])] as const);
  entries.push(["created_by", req.user!.id] as const);
  const columns = entries.map(([k]) => k).join(",");
  const params = entries.map((_, i) => `$${i + 1}`).join(",");
  const result = await query(
    `INSERT INTO activities(${columns}) VALUES(${params}) RETURNING *`,
    entries.map(([, v]) => v),
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,created_by) VALUES($1,'created','Aktivitet oprettet',$2,$3)",
    [result.rows[0].id, b.task, req.user!.id],
  );
  if (
    ["Sender selv", "Køb selvbetalt label"].includes(
      payload.intake_delivery_method,
    )
  ) {
    const paidLabel = payload.intake_delivery_method === "Køb selvbetalt label";
    const settings = (
      await query("SELECT * FROM freight_integrations WHERE id=1")
    ).rows[0];
    const destinationStore = intakeDestination;
    const seq = await query("SELECT nextval('shipments_id_seq')::int id"),
      shipmentId = seq.rows[0].id,
      number = `FS-${new Date().getFullYear()}-${String(shipmentId).padStart(6, "0")}`;
    await query(
      "INSERT INTO shipments(id,shipment_number,activity_id,direction,carrier,service,status,recipient_name,address,postal_code,city,integration_provider,label_price,label_paid,note,created_by) VALUES($1,$2,$3,'Indgående',$4,$5,$6,$7,$8,$9,$10,$11,$12,false,$13,$14)",
      [
        shipmentId,
        number,
        result.rows[0].id,
        settings?.default_carrier || "GLS",
        settings?.default_service || null,
        paidLabel ? "Kladde" : "Afventer modtagelse",
        destinationStore?.name || payload.customer_name_snapshot || null,
        destinationStore?.address || payload.street || null,
        destinationStore?.postal_code || payload.postal_code || null,
        destinationStore?.city || payload.city || null,
        settings?.provider || "Manuel",
        paidLabel ? Number(settings?.label_price || 0) : null,
        paidLabel
          ? "Selvbetalt label bestilt ved indskrivning"
          : "Kunden eller partneren sender selv",
        req.user!.id,
      ],
    );
    if (paidLabel) {
      await ensureShipmentLabelCharge({ query }, result.rows[0].id, shipmentId, Number(settings?.label_price || 0), req.user!.id);
      if (settings?.provider === "GLS direkte" && settings?.enabled)
        await createGlsShipmentLabel(shipmentId, req.user!.id).catch(async (error: any) => {
          await query(
            "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'shipment','GLS-label afventer',$2,$3,$4)",
            [result.rows[0].id, error.message, JSON.stringify({ shipment_id: shipmentId }), req.user!.id],
          );
        });
    }
  }
  await dispatchAutomaticMessages(result.rows[0].id,source==="Walk-in"?"STORE_RECEIVED":"ONLINE_CREATED",req.user!.id).catch(()=>[]);
  res.status(201).json(hideFinance(result.rows[0], req.user));
});
app.post("/api/activities/:id/copy", requireAuth, async (req, res) => {
  const source = (await query("SELECT * FROM activities WHERE id=$1", [Number(req.params.id)])).rows[0];
  if (!source) return res.status(404).json({ error: "Aktiviteten findes ikke" });
  const task = String(req.body.task || "").trim();
  const visibleDamage = String(req.body.visible_damage || "").trim();
  const otherDamage = String(req.body.other_damage || "").trim();
  if (!task) return res.status(400).json({ error: "Ny fejlbeskrivelse er påkrævet" });
  if (!visibleDamage && !otherDamage)
    return res.status(400).json({ error: "Beskriv enhedens aktuelle tilstand eller synlige skader" });
  const customerFields = ["customer_id","customer_name_snapshot","company_name","customer_vat_number","customer_ean_number","contact_name","customer_email","customer_phone","street","postal_code","city","customer_street2","customer_fax","preferred_contact_time","customer_note"];
  const deviceFields = ["serial_number","customer_reference","vendor","product","configuration","install_date","accessories","purchase_date","fmi_status"];
  const payload: any = {
    intake_source: "Walk-in",
    task,
    visible_damage: visibleDamage || null,
    other_damage: otherDamage || null,
    status: "Ny",
    priority: "Normal",
    queue: "Indskrivning",
    team: "Service",
    payment_type: "Kundebetalt",
    assigned_to: req.user!.id,
    store_id: req.user!.store_id || source.store_id || null,
    intake_store_id: req.user!.store_id || source.intake_store_id || source.store_id || null,
    intake_delivery_method: "Indleveres i butik",
  };
  if (req.body.copy_customer !== false)
    for (const field of customerFields) payload[field] = source[field];
  if (req.body.copy_device !== false)
    for (const field of deviceFields) payload[field] = source[field];
  const entries = activityWritable
    .filter((key) => payload[key] !== undefined && (hasPermission(req.user, "finance.manage") || !financeActivityFields.includes(key)))
    .map((key) => [key, cleanValue(payload[key])] as const);
  entries.push(["created_by", req.user!.id] as const);
  const columns = entries.map(([key]) => key).join(","),
    params = entries.map((_, index) => `$${index + 1}`).join(",");
  const created = await query(
    `INSERT INTO activities(${columns}) VALUES(${params}) RETURNING *`,
    entries.map(([, value]) => value),
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'created','Aktivitet kopieret',$2,$3,$4)",
    [created.rows[0].id, `Oprettet som ny sag fra aktivitet #${source.id}`, JSON.stringify({ copied_from_activity_id: source.id, customer: req.body.copy_customer !== false, device: req.body.copy_device !== false }), req.user!.id],
  );
  res.status(201).json(hideFinance(created.rows[0], req.user));
});
app.get("/api/activities/:id", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const [activity, events, parts, quotes, docs, messages, deliveries] = await Promise.all([
    query(
      "SELECT a.*,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,COALESCE(NULLIF(a.contact_name,''),c.contact_name) contact_name,COALESCE(NULLIF(a.customer_email,''),c.email) customer_email,COALESCE(NULLIF(a.customer_phone,''),c.phone) customer_phone,COALESCE(NULLIF(a.street,''),c.street) street,COALESCE(NULLIF(a.postal_code,''),c.postal_code) postal_code,COALESCE(NULLIF(a.city,''),c.city) city,u.name assigned_name FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=a.assigned_to WHERE a.id=$1",
      [id],
    ),
    query(
      "SELECT e.*,u.name created_by_name FROM activity_events e LEFT JOIN users u ON u.id=e.created_by WHERE activity_id=$1 ORDER BY created_at DESC",
      [id],
    ),
    query(
      "SELECT p.*,w.name warehouse_name,w.code warehouse_code,sw.name source_warehouse_name,ss.name source_store_name,s.name supplier_name,pc.tracking_mode FROM parts p LEFT JOIN warehouses w ON w.id=p.warehouse_id LEFT JOIN warehouses sw ON sw.id=p.source_warehouse_id LEFT JOIN stores ss ON ss.id=sw.store_id LEFT JOIN suppliers s ON s.id=p.supplier_id LEFT JOIN part_catalog pc ON pc.id=p.part_catalog_id WHERE p.activity_id=$1 ORDER BY p.created_at DESC",
      [id],
    ),
    query(
      "SELECT q.*,u.name responded_by_name,COALESCE((SELECT sum(l.quantity*l.unit_price) FROM quote_lines l WHERE l.quote_id=q.id AND l.outcome_section='accepted'),0)::numeric accepted_total,COALESCE((SELECT sum(l.quantity*l.unit_price) FROM quote_lines l WHERE l.quote_id=q.id AND l.outcome_section='rejected'),0)::numeric rejected_total,COALESCE((SELECT json_agg(l ORDER BY l.id) FROM quote_lines l WHERE l.quote_id=q.id),'[]'::json) lines FROM quotes q LEFT JOIN users u ON u.id=q.responded_by WHERE q.activity_id=$1 ORDER BY q.created_at DESC",
      [id],
    ),
    query(
      "SELECT * FROM documents WHERE activity_id=$1 ORDER BY created_at DESC",
      [id],
    ),
    query(
      "SELECT * FROM messages WHERE activity_id=$1 ORDER BY created_at DESC",
      [id],
    ),
    query("SELECT d.*,t.name template_name FROM communication_deliveries d JOIN communication_templates t ON t.id=d.template_id WHERE d.activity_id=$1 ORDER BY d.created_at DESC",[id]),
  ]);
  if (!activity.rowCount)
    return res.status(404).json({ error: "Aktiviteten findes ikke" });
  const canFinance = hasPermission(req.user, "finance.view"),
    safeParts = canFinance
      ? parts.rows
      : parts.rows.map(({ unit_price, ...p }) => p),
    safeQuotes = canFinance
      ? quotes.rows
      : quotes.rows.map(({ lines, total, text, recipient, ...q }) => q),
    safeEvents = canFinance
      ? events.rows
      : events.rows.filter((x) => !["invoice", "quote"].includes(x.type));
  res.json({
    ...hideFinance(activity.rows[0], req.user),
    events: safeEvents,
    parts: safeParts,
    quotes: safeQuotes,
    documents: docs.rows,
    messages: messages.rows,
    automatic_deliveries: deliveries.rows,
  });
});
app.patch("/api/activities/:id/communication-preferences",requireAuth,async(req,res)=>{
  const b=req.body,r=await query("UPDATE activities SET notifications_enabled=COALESCE($1,notifications_enabled),email_notifications_enabled=COALESCE($2,email_notifications_enabled),sms_notifications_enabled=COALESCE($3,sms_notifications_enabled),updated_at=now() WHERE id=$4 RETURNING notifications_enabled,email_notifications_enabled,sms_notifications_enabled",[b.notifications_enabled??null,b.email_notifications_enabled??null,b.sms_notifications_enabled??null,Number(req.params.id)]);
  if(!r.rowCount)return res.status(404).json({error:"Aktiviteten findes ikke"});
  await query("INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'message','Automatiske beskeder ændret',$2,$3,$4)",[Number(req.params.id),r.rows[0].notifications_enabled?"Automatiske kundebeskeder er aktive":"Automatiske kundebeskeder er slået fra",JSON.stringify(r.rows[0]),req.user!.id]);
  res.json(r.rows[0]);
});
app.post("/api/activities/:id/communication-trigger",requireAuth,async(req,res)=>{
  const trigger=String(req.body.trigger_event||"");
  if(!communicationTriggers.includes(trigger))return res.status(400).json({error:"Ukendt beskedhændelse"});
  const results=await dispatchAutomaticMessages(Number(req.params.id),trigger,req.user!.id);
  res.json({sent:results.length,results,duplicate:results.length===0});
});
app.patch("/api/activities/:id", requireAuth, async (req, res) => {
  // Beskyttelse mod samtidig redigering: afvis, hvis sagen er ændret siden klienten hentede den
  if (req.body.expected_updated_at) {
    const expected = Date.parse(String(req.body.expected_updated_at));
    const cur = (await query("SELECT floor(extract(epoch FROM updated_at)*1000)::bigint ms,closed FROM activities WHERE id=$1", [Number(req.params.id) || 0])).rows[0];
    if (!cur) return res.status(404).json({ error: "Aktiviteten findes ikke" });
    if (Number.isFinite(expected) && Number(cur.ms) !== expected)
      return res.status(409).json({ error: "Sagen er ændret af en anden, siden du åbnede den. Genindlæs sagen og indtast ændringerne igen." });
  }
  try {
    assertStatusQueueAllowed(req.user, req.body.status, req.body.queue);
  } catch (e: any) {
    return res.status(e.status || 400).json({ error: e.message });
  }
  if (req.body.customer_language != null && !["Dansk", "Engelsk"].includes(String(req.body.customer_language)))
    return res.status(400).json({ error: "Sprog skal være Dansk eller Engelsk" });
  const entries = Object.entries(req.body)
    .filter(
      ([k]) =>
        activityWritable.includes(k) &&
        (hasPermission(req.user, "finance.manage") ||
          !financeActivityFields.includes(k)),
    )
    .map(([k, v]) => [k, cleanValue(v)] as const);
  if (!entries.length)
    return res.status(400).json({ error: "Ingen gyldige felter" });
  const set = entries.map(([k], i) => `${k}=$${i + 1}`).join(",");
  const values = entries.map(([, v]) => v);
  const result = await query(
    `UPDATE activities SET ${set},updated_at=now() WHERE id=$${values.length + 1} RETURNING *`,
    [...values, Number(req.params.id)],
  );
  const loggedEntries = entries.filter(([key]) => key !== "invoice_note");
  if (loggedEntries.length)
    await query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'updated','Aktivitet opdateret',$2,$3,$4)",
      [
        Number(req.params.id),
        loggedEntries.map(([k]) => k).join(", "),
        JSON.stringify(Object.fromEntries(loggedEntries)),
        req.user!.id,
      ],
    );
  res.json(hideFinance(result.rows[0], req.user));
});
app.get("/api/activities/:id/closure-check", requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const [parts, quotes] = await Promise.all([
    query(
      "SELECT id,order_number,part_number FROM parts WHERE activity_id=$1 AND status IN ('Bestilt','Modtaget')",
      [id],
    ),
    query(
      "SELECT id,title FROM quotes WHERE activity_id=$1 AND status='Sendt'",
      [id],
    ),
  ]);
  res.json({
    can_close: !parts.rowCount && !quotes.rowCount,
    parts: parts.rows,
    quotes: quotes.rows,
  });
});
app.post("/api/activities/:id/status", requireAuth, async (req, res, next) => {
  if (req.body.status !== "Afventer betaling") return next();
  const id = Number(req.params.id),
    current = (await query("SELECT * FROM activities WHERE id=$1", [id]))
      .rows[0];
  if (!current)
    return res.status(404).json({ error: "Aktiviteten findes ikke" });
  if (current.closed)
    return res
      .status(400)
      .json({
        error: "En lukket aktivitet kan ikke sættes til afventer betaling",
      });
  if (
    ![
      "Under diagnose",
      "Afventer kunde",
      "Klar til afhentning",
      "Afventer betaling",
    ].includes(current.status)
  )
    return res
      .status(400)
      .json({
        error: `Status kan ikke ændres fra ${current.status} til Afventer betaling`,
      });
  await query(
    "UPDATE activities SET status='Afventer betaling',queue=COALESCE($1,queue),priority=COALESCE($2,priority),status_note=$3,substatus=$4,eta_at=$5,eta_comment=$6,updated_at=now() WHERE id=$7",
    [
      req.body.queue || null,
      req.body.priority || null,
      req.body.note || null,
      req.body.substatus || null,
      req.body.eta_at || null,
      req.body.eta_comment || null,
      id,
    ],
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'status','Status ændret til Afventer betaling',$2,$3,$4)",
    [
      id,
      req.body.note || null,
      JSON.stringify({ from: current.status, to: "Afventer betaling" }),
      req.user!.id,
    ],
  );
  await dispatchAutomaticMessages(id,"READY_FOR_PAYMENT",req.user!.id).catch(()=>[]);
  res.status(204).end();
});
app.post("/api/activities/:id/status", requireAuth, async (req, res) => {
  try {
    assertStatusQueueAllowed(req.user, req.body.status, req.body.queue);
  } catch (e: any) {
    return res.status(e.status || 400).json({ error: e.message });
  }
  const id = Number(req.params.id),
    b = req.body,
    current = await query("SELECT * FROM activities WHERE id=$1", [id]);
  if (!current.rowCount)
    return res.status(404).json({ error: "Aktiviteten findes ikke" });
  const old = current.rows[0];
  const transitions: Record<string, string[]> = {
    Ny: [
      "Ny",
      "Under diagnose",
      "Afventer reservedel",
      "Afventer kunde",
      "Afsluttet",
    ],
    "Under diagnose": [
      "Under diagnose",
      "Afventer reservedel",
      "Afventer kunde",
      "Klar til afhentning",
      "Afsluttet",
    ],
    "Afventer reservedel": [
      "Afventer reservedel",
      "Under diagnose",
      "Afventer kunde",
      "Afsluttet",
    ],
    "Afventer kunde": [
      "Afventer kunde",
      "Under diagnose",
      "Afventer reservedel",
      "Klar til afhentning",
      "Afsluttet",
    ],
    "Klar til afhentning": [
      "Klar til afhentning",
      "Under diagnose",
      "Afsluttet",
    ],
    Afsluttet: ["Afsluttet", "Ny", "Under diagnose"],
  };
  const configuredStatus =
    ((
      await query(
        "SELECT id FROM master_data WHERE category='status' AND name=$1 AND active AND valid_from<=CURRENT_DATE AND (valid_to IS NULL OR valid_to>=CURRENT_DATE)",
        [b.status],
      )
    ).rowCount ?? 0) > 0;
  if (!(transitions[old.status] || []).includes(b.status) && !configuredStatus)
    return res
      .status(400)
      .json({
        error: `Status kan ikke ændres fra ${old.status} til ${b.status}`,
      });
  if (old.closed && b.status !== "Afsluttet" && req.user!.role !== "admin")
    return res
      .status(403)
      .json({
        error: "Kun en administrator kan genåbne en afsluttet aktivitet",
      });
  const closed = b.status === "Afsluttet";
  if (closed) {
    const codes = [
      "Repareret",
      "Ombyttet",
      "Krediteret",
      "Ingen fejl fundet",
      "Afvist af kunde",
      "Kan ikke repareres",
      "Annulleret",
    ];
    if (!codes.includes(b.close_code))
      return res.status(400).json({ error: "Vælg en gyldig lukkekode" });
    const blockers = await query(
      "SELECT (SELECT count(*) FROM parts WHERE activity_id=$1 AND status IN ('Afventer bestilling','Afventer udlevering','Del bestilt','På vej','Bestilt'))::int open_parts,(SELECT count(*) FROM quotes WHERE activity_id=$1 AND status='Sendt')::int pending_quotes",
      [id],
    );
    if (
      (blockers.rows[0].open_parts || blockers.rows[0].pending_quotes) &&
      !(b.override_close && req.user!.role === "admin")
    )
      return res
        .status(409)
        .json({
          error: `Aktiviteten har ${blockers.rows[0].open_parts} aktive reservedelsbestilling(er) og ${blockers.rows[0].pending_quotes} prisoverslag, der afventer svar`,
        });
  }
  if (closed) {
    const inventoryClient = await pool.connect();
    try {
      await inventoryClient.query("BEGIN");
      await consumeReservedActivityParts(
        inventoryClient,
        id,
        req.user!.id,
        `Sag afsluttet · ${b.close_code}`,
      );
      await inventoryClient.query("COMMIT");
    } catch (e) {
      await inventoryClient.query("ROLLBACK");
      throw e;
    } finally {
      inventoryClient.release();
    }
  }
  await query(
    "UPDATE activities SET status=$1,queue=$2,priority=$3,status_note=$4,substatus=$5,close_code=$6,eta_at=$7,eta_comment=$8,closed=$9,closed_at=CASE WHEN $9 THEN COALESCE(closed_at,now()) ELSE NULL END,updated_at=now() WHERE id=$10",
    [
      b.status,
      b.queue,
      b.priority,
      b.note || null,
      b.substatus || null,
      closed ? b.close_code : null,
      b.eta_at || null,
      b.eta_comment || null,
      closed,
      id,
    ],
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'status',$2,$3,$4,$5)",
    [
      id,
      closed
        ? `Aktivitet afsluttet · ${b.close_code}`
        : `Status ændret til ${b.status}`,
      b.note || null,
      JSON.stringify({
        from: old.status,
        to: b.status,
        queue: b.queue,
        priority: b.priority,
        substatus: b.substatus,
        close_code: b.close_code,
        eta_at: b.eta_at,
      }),
      req.user!.id,
    ],
  );
  if (b.channel === "E-mail" && b.recipient) {
    const subject = `Status på aktivitet ${id}`,
      body = b.note || `Status er ændret til ${b.status}`;
    let mailStatus = "Klar til afsendelse";
    try {
      await sendConfiguredMail(b.recipient, subject, body);
      mailStatus = "Afsendt";
    } catch {}
    await query(
      "INSERT INTO messages(activity_id,channel,recipient,subject,body,status,created_by) VALUES($1,'E-mail',$2,$3,$4,$5,$6)",
      [id, b.recipient, subject, body, mailStatus, req.user!.id],
    );
  }
  const automaticTrigger=closed?"CLOSED":b.status==="Klar til afhentning"?"READY_FOR_PICKUP":b.status==="Afventer kunde"?"CUSTOMER_CONTACT_REQUIRED":b.status==="Afventer betaling"?"READY_FOR_PAYMENT":(old.intake_source==="Online kunde"&&b.status==="Ny"&&String(b.substatus||"").toLowerCase().includes("modtag"))?"STORE_RECEIVED":"";
  if(automaticTrigger) await dispatchAutomaticMessages(id,automaticTrigger,req.user!.id).catch(()=>[]);
  res.status(204).end();
});
app.post("/api/activities/:id/parts", requireAuth, async (req, res) => {
  const b = req.body,
    activityId = Number(req.params.id),
    qty = Number(b.quantity || 1),
    warehouseId = Number(b.warehouse_id || req.user!.default_warehouse_id || 0);
  if (!Number.isInteger(qty) || qty < 1)
    return res
      .status(400)
      .json({ error: "Antal skal være et positivt helt tal" });
  const catalog = (
    await query("SELECT * FROM part_catalog WHERE id=$1 AND active", [
      Number(b.part_catalog_id),
    ])
  ).rows[0];
  if (!catalog)
    return res
      .status(400)
      .json({ error: "Varen eller ydelsen findes ikke i kataloget" });
  // Pris: angivet pris, ellers partnerens aftalepris, ellers listepris
  const unitPrice = Number(
    b.unit_price ?? (await agreedPrices(await agreementForActivity(activityId), [catalog])).get(Number(catalog.id)) ?? catalog.sales_price ?? 0,
  );
  if (catalog.part_type === "Ydelse") {
    const seq = await query("SELECT nextval('parts_id_seq')::int id"),
      id = seq.rows[0].id,
      reference = `YD-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`,
      result = await query(
        "INSERT INTO parts(id,activity_id,part_catalog_id,part_number,description,quantity,unit_price,type,status,order_number,source_type,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,'Ydelse','Ydelse',$8,'Ikke lagerført',$9,$10) RETURNING *",
        [
          id,
          activityId,
          catalog.id,
          catalog.part_number,
          catalog.description,
          qty,
          unitPrice,
          reference,
          b.note || null,
          req.user!.id,
        ],
      );
    await query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'part',$2,$3,$4,$5)",
      [
        activityId,
        `Ydelse tilføjet · ${catalog.description}`,
        `${qty} × ${unitPrice.toFixed(2)} kr. ekskl. moms`,
        JSON.stringify({ part_id: id, action: "service" }),
        req.user!.id,
      ],
    );
    return res.status(201).json(result.rows[0]);
  }
  if (!warehouseId || !canOperateWarehouse(req.user, warehouseId))
    return res
      .status(403)
      .json({ error: "Vælg det lager, som skal modtage og forbruge delen" });
  const stocks = (
    await query(
      "SELECT w.id,w.name,s.name store_name,COALESCE(ws.quantity-ws.reserved_quantity,0)::int available FROM warehouses w LEFT JOIN stores s ON s.id=w.store_id LEFT JOIN warehouse_stock ws ON ws.warehouse_id=w.id AND ws.part_catalog_id=$1 WHERE w.active ORDER BY (w.id=$2) DESC,available DESC",
      [catalog.id, warehouseId],
    )
  ).rows;
  let sourceType = String(b.source_type || "Automatisk"),
    sourceWarehouseId = Number(b.source_warehouse_id || 0) || null;
  const own = stocks.find((x: any) => Number(x.id) === warehouseId),
    other = stocks.find(
      (x: any) => Number(x.id) !== warehouseId && Number(x.available) >= qty,
    );
  if (sourceType === "Automatisk") {
    if (Number(own?.available) >= qty) {
      sourceType = "Eget lager";
      sourceWarehouseId = warehouseId;
    } else if (other) {
      sourceType = "Anden butik";
      sourceWarehouseId = Number(other.id);
    } else sourceType = "Leverandør";
  }
  if (sourceType === "Eget lager") sourceWarehouseId = warehouseId;
  if (
    sourceType === "Anden butik" &&
    (!sourceWarehouseId ||
      Number(
        stocks.find((x: any) => Number(x.id) === sourceWarehouseId)
          ?.available || 0,
      ) < qty)
  )
    return res
      .status(400)
      .json({ error: "Det valgte lager har ikke nok tilgængelige dele" });
  if (sourceType === "Eget lager" && Number(own?.available || 0) < qty)
    return res
      .status(400)
      .json({ error: "Der er ikke nok tilgængeligt på eget lager" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const seq = await client.query("SELECT nextval('parts_id_seq')::int id"),
      id = seq.rows[0].id,
      orderNumber = `RB-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`;
    let status =
        sourceType === "Eget lager"
          ? "Reserveret"
          : sourceType === "Anden butik"
            ? "Afventer udlevering"
            : b.supplier_order_number
              ? "Del bestilt"
              : "Afventer bestilling",
      reservedAt: any = null;
    if (sourceType === "Eget lager") {
      const locked = (
        await client.query(
          "SELECT quantity-reserved_quantity available FROM warehouse_stock WHERE warehouse_id=$1 AND part_catalog_id=$2 FOR UPDATE",
          [warehouseId, catalog.id],
        )
      ).rows[0];
      if (!locked || Number(locked.available) < qty)
        throw new Error(
          "Lagerbeholdningen er ændret; der er ikke længere nok på eget lager",
        );
      await client.query(
        "UPDATE warehouse_stock SET reserved_quantity=reserved_quantity+$1,updated_at=now() WHERE warehouse_id=$2 AND part_catalog_id=$3",
        [qty, warehouseId, catalog.id],
      );
      if (catalog.tracking_mode !== "Ingen")
        await client.query(
          "WITH chosen AS (SELECT id FROM tracked_stock_units WHERE part_catalog_id=$1 AND warehouse_id=$2 AND status='På lager' ORDER BY id LIMIT $3 FOR UPDATE) UPDATE tracked_stock_units SET status='Reserveret',activity_id=$4,updated_at=now() WHERE id IN (SELECT id FROM chosen)",
          [catalog.id, warehouseId, qty, activityId],
        );
      reservedAt = new Date();
    }
    const result = (
      await client.query(
        "INSERT INTO parts(id,activity_id,part_catalog_id,part_number,description,quantity,unit_price,type,status,reference,note,order_number,supplier_reference,warehouse_id,source_type,source_warehouse_id,supplier_id,supplier_order_number,tracking_number,tracking_url,expected_at,reserved_at,ordered_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,'Bestilling',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,now(),$22) RETURNING *",
        [
          id,
          activityId,
          catalog.id,
          catalog.part_number,
          catalog.description,
          qty,
          unitPrice,
          status,
          b.reference || null,
          b.note || null,
          orderNumber,
          b.supplier_reference || null,
          warehouseId,
          sourceType,
          sourceWarehouseId,
          b.supplier_id || catalog.preferred_supplier_id || null,
          b.supplier_order_number || null,
          b.tracking_number || null,
          b.tracking_url || null,
          b.expected_at || null,
          reservedAt,
          req.user!.id,
        ],
      )
    ).rows[0];
    const sourceName =
      sourceType === "Eget lager"
        ? own?.name
        : sourceType === "Anden butik"
          ? stocks.find((x: any) => Number(x.id) === sourceWarehouseId)?.name
          : "leverandør";
    await client.query(
      "UPDATE activities SET status='Afventer reservedel',substatus=$1,status_note=$2,updated_at=now() WHERE id=$3 AND NOT closed",
      [
        status,
        `${catalog.description} · ${status} via ${sourceName}`,
        activityId,
      ],
    );
    await client.query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'part',$2,$3,$4,$5)",
      [
        activityId,
        `Reservedelsbehov · ${orderNumber}`,
        `${catalog.part_number} · ${qty} stk. · ${status} via ${sourceName}`,
        JSON.stringify({
          part_id: id,
          action: "need",
          source_type: sourceType,
          source_warehouse_id: sourceWarehouseId,
          warehouse_id: warehouseId,
        }),
        req.user!.id,
      ],
    );
    await client.query("COMMIT");
    if(["Del bestilt","Bestilt"].includes(status)) await dispatchAutomaticMessages(activityId,"PART_ORDERED",req.user!.id).catch(()=>[]);
    res.status(201).json({ ...result, availability: stocks });
  } catch (e: any) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
});
app.post("/api/parts/:id/action", requireAuth, async (req, res) => {
  const action = String(req.body.action || "").toLowerCase(),
    allowed = [
      "confirm_order",
      "dispatch",
      "receive",
      "ready",
      "consume",
      "return",
      "doa",
      "wpib",
      "cancel",
      "reorder",
      "supply",
    ];
  if (!allowed.includes(action))
    return res.status(400).json({ error: "Ukendt reservedelshandling" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const p = (
      await client.query(
        "SELECT p.*,pc.tracking_mode,pc.preferred_supplier_id FROM parts p LEFT JOIN part_catalog pc ON pc.id=p.part_catalog_id WHERE p.id=$1 FOR UPDATE OF p",
        [Number(req.params.id)],
      )
    ).rows[0];
    if (!p) throw new Error("Reservedelen findes ikke");
    const warehouseId = Number(
        p.warehouse_id || req.user!.default_warehouse_id || 0,
      ),
      sourceWarehouseId = Number(p.source_warehouse_id || 0);
    let title = "",
      replacement: any = null;
    if (action === "confirm_order") {
      if (!["Afventer bestilling", "Del bestilt"].includes(p.status))
        throw new Error("Delen afventer ikke en leverandørbestilling");
      const supplierOrder = String(
        req.body.supplier_order_number || p.supplier_order_number || "",
      ).trim();
      if (!supplierOrder)
        throw new Error("Indtast leverandørens ordre- eller bestillingsnummer");
      await client.query(
        "UPDATE parts SET source_type='Leverandør',supplier_id=COALESCE($1,supplier_id,preferred_supplier_id),supplier_order_number=$2,supplier_reference=COALESCE($3,supplier_reference),tracking_number=COALESCE($4,tracking_number),tracking_url=COALESCE($5,tracking_url),expected_at=COALESCE($6,expected_at),status='Del bestilt',ordered_at=COALESCE(ordered_at,now()),updated_at=now() FROM part_catalog pc WHERE parts.id=$7 AND pc.id=parts.part_catalog_id",
        [
          req.body.supplier_id || null,
          supplierOrder,
          req.body.supplier_reference || null,
          req.body.tracking_number || null,
          req.body.tracking_url || null,
          req.body.expected_at || null,
          p.id,
        ],
      );
      title = `Del bestilt · ${p.order_number} · ${supplierOrder}`;
      await client.query(
        "UPDATE activities SET status='Afventer reservedel',substatus='Del bestilt',status_note=$1,updated_at=now() WHERE id=$2 AND NOT closed",
        [`${p.description} · ordre ${supplierOrder}`, p.activity_id],
      );
    } else if (action === "dispatch") {
      if (p.source_type !== "Anden butik" || !sourceWarehouseId)
        throw new Error("Delen er ikke valgt fra en anden butik");
      if (!["Afventer udlevering", "Del bestilt"].includes(p.status))
        throw new Error("Delen kan ikke markeres på vej fra denne status");
      if (!canOperateWarehouse(req.user, sourceWarehouseId))
        throw new Error("Kun den afgivende butik kan markere delen som på vej");
      const stock = (
        await client.query(
          "SELECT quantity-reserved_quantity available FROM warehouse_stock WHERE warehouse_id=$1 AND part_catalog_id=$2 FOR UPDATE",
          [sourceWarehouseId, p.part_catalog_id],
        )
      ).rows[0];
      if (!stock || Number(stock.available) < Number(p.quantity))
        throw new Error(
          "Det afgivende lager har ikke længere nok tilgængelige dele",
        );
      await client.query(
        "UPDATE warehouse_stock SET quantity=quantity-$1,updated_at=now() WHERE warehouse_id=$2 AND part_catalog_id=$3",
        [p.quantity, sourceWarehouseId, p.part_catalog_id],
      );
      if (p.tracking_mode !== "Ingen")
        await client.query(
          "WITH chosen AS (SELECT id FROM tracked_stock_units WHERE part_catalog_id=$1 AND warehouse_id=$2 AND status='På lager' ORDER BY id LIMIT $3 FOR UPDATE) UPDATE tracked_stock_units SET status='På vej',activity_id=$4,updated_at=now() WHERE id IN (SELECT id FROM chosen)",
          [p.part_catalog_id, sourceWarehouseId, p.quantity, p.activity_id],
        );
      await client.query(
        "INSERT INTO inventory_transactions(part_catalog_id,from_warehouse_id,activity_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,$3,'intern afsendelse',$4,'Del til sag',$5,$6,$7)",
        [
          p.part_catalog_id,
          sourceWarehouseId,
          p.activity_id,
          p.quantity,
          p.order_number,
          req.body.note || null,
          req.user!.id,
        ],
      );
      await client.query(
        "UPDATE parts SET status='På vej',dispatched_at=now(),tracking_number=COALESCE($1,tracking_number),tracking_url=COALESCE($2,tracking_url),updated_at=now() WHERE id=$3",
        [req.body.tracking_number || null, req.body.tracking_url || null, p.id],
      );
      title = `Del på vej fra anden butik · ${p.order_number}`;
      await client.query(
        "UPDATE activities SET status='Afventer reservedel',substatus='Del bestilt',status_note=$1,updated_at=now() WHERE id=$2 AND NOT closed",
        [
          `${p.description} er på vej${req.body.tracking_number ? ` · tracking ${req.body.tracking_number}` : ""}`,
          p.activity_id,
        ],
      );
    } else if (action === "receive") {
      if (!["Del bestilt", "På vej", "Afventer bestilling"].includes(p.status))
        throw new Error("Delen kan ikke modtages fra denne status");
      if (!warehouseId || !canOperateWarehouse(req.user, warehouseId))
        throw new Error("Du kan kun modtage delen på dit eget lager");
      const identifiers = (req.body.identifiers || [])
        .map((x: any) => String(x).trim())
        .filter(Boolean);
      if (
        p.tracking_mode !== "Ingen" &&
        identifiers.length !== Number(p.quantity)
      )
        throw new Error(
          `Indtast ${p.quantity} ${p.tracking_mode === "IMEI" ? "IMEI-numre" : "serienumre"} ved modtagelsen`,
        );
      if (
        p.tracking_mode === "IMEI" &&
        identifiers.some((x: string) => !/^[0-9]{15}$/.test(x))
      )
        throw new Error("IMEI skal være præcis 15 cifre");
      await client.query(
        "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity,reserved_quantity) VALUES($1,$2,$3,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=warehouse_stock.quantity+$3,reserved_quantity=warehouse_stock.reserved_quantity+$3,updated_at=now()",
        [warehouseId, p.part_catalog_id, p.quantity],
      );
      if (p.source_type === "Anden butik" && p.tracking_mode !== "Ingen")
        await client.query(
          "UPDATE tracked_stock_units SET warehouse_id=$1,status='Reserveret',updated_at=now() WHERE part_catalog_id=$2 AND activity_id=$3 AND status='På vej'",
          [warehouseId, p.part_catalog_id, p.activity_id],
        );
      if (p.source_type !== "Anden butik")
        for (const identifier of identifiers)
          await client.query(
            "INSERT INTO tracked_stock_units(part_catalog_id,warehouse_id,identifier,tracking_type,status,activity_id) VALUES($1,$2,$3,$4,'Reserveret',$5)",
            [
              p.part_catalog_id,
              warehouseId,
              identifier,
              p.tracking_mode,
              p.activity_id,
            ],
          );
      await client.query(
        "UPDATE parts SET status='Del modtaget',received_at=now(),reserved_at=now(),tracking_number=COALESCE($1,tracking_number),tracking_url=COALESCE($2,tracking_url),updated_at=now() WHERE id=$3",
        [req.body.tracking_number || null, req.body.tracking_url || null, p.id],
      );
      await client.query(
        "INSERT INTO inventory_transactions(part_catalog_id,to_warehouse_id,activity_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,$3,'modtagelse',$4,$5,$6,$7,$8)",
        [
          p.part_catalog_id,
          warehouseId,
          p.activity_id,
          p.quantity,
          p.source_type === "Anden butik"
            ? "Intern overførsel"
            : "Leverandørordre",
          p.supplier_order_number || p.order_number,
          req.body.note || null,
          req.user!.id,
        ],
      );
      await client.query(
        "UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",
        [p.part_catalog_id],
      );
      title = `Del modtaget og reserveret · ${p.order_number}`;
      await client.query(
        "UPDATE activities SET status='Afventer reservedel',substatus='Del modtaget',status_note=$1,updated_at=now() WHERE id=$2 AND NOT closed",
        [
          `${p.description} er modtaget og mærkes til sag #${p.activity_id}`,
          p.activity_id,
        ],
      );
    } else if (action === "ready" || action === "supply") {
      if (
        !["Reserveret", "Del modtaget", "Klar til montering"].includes(p.status)
      )
        throw new Error("Delen skal være reserveret eller modtaget først");
      await client.query(
        "UPDATE parts SET status='Klar til montering',supplied_at=COALESCE(supplied_at,now()),updated_at=now() WHERE id=$1",
        [p.id],
      );
      title = `Del klar til tekniker · ${p.order_number}`;
      await client.query(
        "UPDATE activities SET status='Under diagnose',substatus='Del klar',status_note=$1,updated_at=now() WHERE id=$2 AND status='Afventer reservedel'",
        [`${p.description} er klar til montering`, p.activity_id],
      );
    } else if (action === "consume") {
      const count = await consumeReservedActivityParts(
        client,
        p.activity_id,
        req.user!.id,
        req.body.reference || `Manuelt forbrug · ${p.order_number}`,
      );
      if (!count) throw new Error("Der er ingen reserverede dele at forbruge");
      title = `Reservedel forbrugt · ${p.order_number}`;
    } else if (action === "cancel") {
      if (["Forbrugt", "På vej", "Returneret"].includes(p.status))
        throw new Error("Denne del kan ikke annulleres");
      if (p.reserved_at && p.warehouse_id) {
        await client.query(
          "UPDATE warehouse_stock SET reserved_quantity=GREATEST(0,reserved_quantity-$1),updated_at=now() WHERE warehouse_id=$2 AND part_catalog_id=$3",
          [p.quantity, p.warehouse_id, p.part_catalog_id],
        );
        await client.query(
          "UPDATE tracked_stock_units SET status='På lager',activity_id=NULL,updated_at=now() WHERE part_catalog_id=$1 AND warehouse_id=$2 AND activity_id=$3 AND status='Reserveret'",
          [p.part_catalog_id, p.warehouse_id, p.activity_id],
        );
      }
      await client.query(
        "UPDATE parts SET status='Annulleret',reserved_at=NULL,updated_at=now() WHERE id=$1",
        [p.id],
      );
      title = `Reservedelsbehov annulleret · ${p.order_number}`;
    } else if (action === "return") {
      if (p.status !== "Forbrugt")
        throw new Error("Kun forbrugte dele kan returneres");
      await client.query(
        "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity) VALUES($1,$2,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=warehouse_stock.quantity+$3,updated_at=now()",
        [warehouseId, p.part_catalog_id, p.quantity],
      );
      await client.query(
        "UPDATE tracked_stock_units SET status='På lager',activity_id=NULL,updated_at=now() WHERE part_catalog_id=$1 AND warehouse_id=$2 AND activity_id=$3 AND status='Forbrugt'",
        [p.part_catalog_id, warehouseId, p.activity_id],
      );
      await client.query(
        "UPDATE parts SET status='Returneret',type='Retur',return_number=$1,returned_at=now(),updated_at=now() WHERE id=$2",
        [req.body.return_number || null, p.id],
      );
      await client.query(
        "INSERT INTO inventory_transactions(part_catalog_id,to_warehouse_id,activity_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,$3,'retur',$4,'Retur fra sag',$5,$6,$7)",
        [
          p.part_catalog_id,
          warehouseId,
          p.activity_id,
          p.quantity,
          p.order_number,
          req.body.note || null,
          req.user!.id,
        ],
      );
      title = `Reservedel returneret · ${p.order_number}`;
    } else {
      if (
        !["Forbrugt", "Returneret", "DOA", "WPIB", "Annulleret"].includes(
          p.status,
        )
      )
        throw new Error(
          "DOA/WPIB eller genbestilling kræver et afsluttet reservedelsforløb",
        );
      if (action !== "reorder")
        await client.query(
          "UPDATE parts SET status=$1,type=$1,return_number=$2,returned_at=now(),updated_at=now() WHERE id=$3",
          [action.toUpperCase(), req.body.return_number || null, p.id],
        );
      const seq = await client.query("SELECT nextval('parts_id_seq')::int id"),
        rid = seq.rows[0].id,
        orderNumber = `RB-${new Date().getFullYear()}-${String(rid).padStart(6, "0")}`;
      replacement = (
        await client.query(
          "INSERT INTO parts(id,activity_id,part_catalog_id,part_number,description,quantity,unit_price,type,status,note,order_number,parent_part_id,warehouse_id,source_type,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,'Bestilling','Afventer bestilling',$8,$9,$10,$11,'Ikke valgt',$12) RETURNING *",
          [
            rid,
            p.activity_id,
            p.part_catalog_id,
            p.part_number,
            p.description,
            p.quantity,
            p.unit_price,
            req.body.note || `Erstatning for ${p.order_number}`,
            orderNumber,
            p.id,
            warehouseId || null,
            req.user!.id,
          ],
        )
      ).rows[0];
      title = `${action === "doa" ? "DOA" : action === "wpib" ? "WPIB" : "Genbestilling"} registreret · ny ${orderNumber}`;
      await client.query(
        "UPDATE activities SET status='Afventer reservedel',substatus='Afventer bestilling',updated_at=now() WHERE id=$1 AND NOT closed",
        [p.activity_id],
      );
    }
    await client.query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'part',$2,$3,$4,$5)",
      [
        p.activity_id,
        title,
        req.body.note || p.description,
        JSON.stringify({
          part_id: p.id,
          action,
          replacement_id: replacement?.id,
          warehouse_id: warehouseId || null,
          tracking_number:
            req.body.tracking_number || p.tracking_number || null,
        }),
        req.user!.id,
      ],
    );
    await client.query("COMMIT");
    if(["confirm_order","dispatch"].includes(action)) await dispatchAutomaticMessages(p.activity_id,"PART_ORDERED",req.user!.id).catch(()=>[]);
    res.json({ ok: true, replacement });
  } catch (e: any) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
});
app.delete("/api/parts/:id", requireAuth, async (req, res) => {
  const r = await query(
    "UPDATE parts SET status='Annulleret',updated_at=now() WHERE id=$1 AND status='Bestilt' RETURNING id",
    [Number(req.params.id)],
  );
  if (!r.rowCount)
    return res
      .status(400)
      .json({ error: "Kun en aktiv bestilling kan annulleres" });
  res.status(204).end();
});
app.get("/api/part-orders", requireAuth, async (req, res) => {
  const warehouseId = Number(
      req.query.warehouse_id || req.user!.default_warehouse_id || 0,
    ),
    all = req.user!.role === "admin" || !req.user!.warehouse_locked;
  const r = await query(
    `SELECT p.*,pc.tracking_mode,a.serial_number,a.product,a.vendor,a.status activity_status,a.substatus activity_substatus,
    COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,dw.name warehouse_name,ds.name store_name,
    sw.name source_warehouse_name,ss.name source_store_name,sup.name supplier_name,u.name technician_name,
    COALESCE((SELECT json_agg(json_build_object('warehouse_id',w.id,'warehouse_name',w.name,'store_name',st.name,'available',COALESCE(ws.quantity-ws.reserved_quantity,0)) ORDER BY (w.id=p.warehouse_id) DESC,COALESCE(ws.quantity-ws.reserved_quantity,0) DESC) FROM warehouses w LEFT JOIN stores st ON st.id=w.store_id LEFT JOIN warehouse_stock ws ON ws.warehouse_id=w.id AND ws.part_catalog_id=p.part_catalog_id WHERE w.active),'[]') availability
    FROM parts p JOIN activities a ON a.id=p.activity_id LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN part_catalog pc ON pc.id=p.part_catalog_id
    LEFT JOIN warehouses dw ON dw.id=p.warehouse_id LEFT JOIN stores ds ON ds.id=dw.store_id LEFT JOIN warehouses sw ON sw.id=p.source_warehouse_id LEFT JOIN stores ss ON ss.id=sw.store_id
    LEFT JOIN suppliers sup ON sup.id=p.supplier_id LEFT JOIN users u ON u.id=a.assigned_to
    WHERE p.status NOT IN ('Annulleret','Returneret','DOA','WPIB','Forbrugt') AND ($1 OR $2=0 OR p.warehouse_id=$2 OR p.source_warehouse_id=$2)${andStoreScope(req.user)}
    ORDER BY CASE p.status WHEN 'Del modtaget' THEN 0 WHEN 'På vej' THEN 1 WHEN 'Afventer udlevering' THEN 2 WHEN 'Afventer bestilling' THEN 3 ELSE 4 END,p.updated_at DESC`,
    [all, warehouseId],
  );
  res.json(
    r.rows.map((x: any) => ({
      ...x,
      can_dispatch:
        x.source_type === "Anden butik" &&
        canOperateWarehouse(req.user, Number(x.source_warehouse_id)),
      can_receive: canOperateWarehouse(req.user, Number(x.warehouse_id)),
      can_order: canOperateWarehouse(req.user, Number(x.warehouse_id)),
    })),
  );
});
app.get("/api/parts/:id/label.print", requireAuth, async (req, res) => {
  const p = (
    await query(
      "SELECT p.*,a.serial_number,a.product,a.vendor,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,w.name warehouse_name,s.name store_name FROM parts p JOIN activities a ON a.id=p.activity_id LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN warehouses w ON w.id=p.warehouse_id LEFT JOIN stores s ON s.id=w.store_id WHERE p.id=$1",
      [Number(req.params.id)],
    )
  ).rows[0];
  if (!p) return res.status(404).send("Reservedelen findes ikke");
  if (
    req.user!.warehouse_locked &&
    Number(p.warehouse_id) !== Number(req.user!.default_warehouse_id) &&
    Number(p.source_warehouse_id) !== Number(req.user!.default_warehouse_id)
  )
    return res.status(403).send("Ingen adgang til denne label");
  const barcode = await bwipjs.toBuffer({
    bcid: "code128",
    text: String(p.activity_id),
    scale: 3,
    height: 8,
    includetext: false,
    padding: 0,
  });
  await query(
    "UPDATE parts SET label_printed_at=now(),updated_at=now() WHERE id=$1",
    [p.id],
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'part',$2,$3,$4,$5)",
    [
      p.activity_id,
      `Reservedelslabel udskrevet · ${p.order_number}`,
      p.description,
      JSON.stringify({ part_id: p.id }),
      req.user!.id,
    ],
  );
  res
    .type("html")
    .send(
      `<!doctype html><html lang="da"><head><meta charset="utf-8"><title>Del til sag #${p.activity_id}</title><style>@page{size:50mm 30mm;margin:1.5mm}*{box-sizing:border-box}body{margin:0;width:47mm;height:27mm;font-family:Arial,sans-serif;color:#000;overflow:hidden}.top{display:flex;justify-content:space-between;align-items:start}.case{font-size:6mm;font-weight:900}.order{font-size:2.4mm;text-align:right}.customer{font-size:3.1mm;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.product,.part{font-size:2.5mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.part{font-weight:700;margin-top:.5mm}.barcode{display:block;width:31mm;height:6mm;margin:1mm auto 0}.print{display:none}@media screen{body{margin:20px auto;border:1px solid #bbb}.print{display:block;position:fixed;top:-18px;left:0}}</style></head><body><button class="print" onclick="print()">Udskriv</button><div class="top"><div class="case">SAG #${p.activity_id}</div><div class="order">${escapeHtml(p.order_number)}<br>${escapeHtml(p.store_name || "")}</div></div><div class="customer">${escapeHtml(p.customer_name)}</div><div class="product">${escapeHtml([p.vendor, p.product, p.serial_number].filter(Boolean).join(" · "))}</div><div class="part">${p.quantity} × ${escapeHtml(p.part_number)} · ${escapeHtml(p.description)}</div><img class="barcode" src="data:image/png;base64,${barcode.toString("base64")}"><script>addEventListener("load",()=>setTimeout(()=>print(),180))</script></body></html>`,
    );
});
app.get("/api/parts-history", requireAuth, async (req, res) => {
  const search = `%${String(req.query.search || "").trim()}%`,
    action = String(req.query.action || "");
  const r = await query(
    `SELECT p.*,a.serial_number,a.product,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,pc.manufacturer,parent.order_number parent_order_number,u.name created_by_name FROM parts p JOIN activities a ON a.id=p.activity_id LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN part_catalog pc ON pc.id=p.part_catalog_id LEFT JOIN parts parent ON parent.id=p.parent_part_id LEFT JOIN users u ON u.id=p.created_by WHERE ($1='%%' OR p.part_number ILIKE $1 OR p.description ILIKE $1 OR p.order_number ILIKE $1 OR p.return_number ILIKE $1 OR a.serial_number ILIKE $1 OR a.customer_name_snapshot ILIKE $1 OR c.name ILIKE $1) AND ($2='' OR p.status=$2 OR p.type=$2)${andStoreScope(req.user)} ORDER BY p.created_at DESC LIMIT 1000`,
    [search, action],
  );
  const summary = await query(
    `SELECT count(*)::int total,count(*) FILTER(WHERE p.status='Bestilt')::int ordered,count(*) FILTER(WHERE p.status IN ('Reserveret','Del modtaget','Klar til montering','Forbrugt','Udleveret'))::int supplied,count(*) FILTER(WHERE p.status IN ('DOA','WPIB'))::int exceptions FROM parts p JOIN activities a ON a.id=p.activity_id WHERE true${andStoreScope(req.user)}`,
  );
  res.json({ items: r.rows, summary: summary.rows[0] });
});

async function decideQuote(client: any, quoteId: number, decision: "accept" | "reject", reason: string | null, actorId: number | null, responseMethod: string | null = null) {
  const locked = await client.query("SELECT * FROM quotes WHERE id=$1 FOR UPDATE", [quoteId]);
  if (!locked.rowCount) throw new Error("Prisoverslaget findes ikke");
  const q = locked.rows[0];
  const allowedStatuses = actorId ? ["Kladde", "Sendt"] : ["Sendt"];
  if (!allowedStatuses.includes(q.status)) throw new Error("Prisoverslaget er allerede besvaret eller kan ikke besvares");
  if (q.response_token_expires_at && new Date(q.response_token_expires_at) < new Date()) throw new Error("Svarfristen på prisoverslaget er udløbet");
  if (decision === "accept") {
    await client.query("UPDATE quotes SET status='Accepteret',responded_at=now(),accepted_at=now(),locked_at=COALESCE(locked_at,now()),response_method=$1,response_note=$2,responded_by=$3,updated_at=now() WHERE id=$4", [responseMethod, reason, actorId, q.id]);
    const lines = await client.query(
      "SELECT l.*,pc.part_number,pc.description catalog_description FROM quote_lines l LEFT JOIN part_catalog pc ON pc.id=l.part_catalog_id WHERE l.quote_id=$1 AND l.outcome_section='accepted' AND l.line_type='Reservedel' AND l.part_catalog_id IS NOT NULL",
      [q.id],
    );
    for (const line of lines.rows) {
      const seq = await client.query("SELECT nextval('parts_id_seq')::int id");
      const pid = seq.rows[0].id, orderNumber = `RB-${new Date().getFullYear()}-${String(pid).padStart(6, "0")}`;
      await client.query(
        "INSERT INTO parts(id,activity_id,part_catalog_id,part_number,description,quantity,unit_price,type,status,note,order_number,ordered_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,'Bestilling','Bestilt',$8,$9,now(),$10)",
        [pid,q.activity_id,line.part_catalog_id,line.part_number,line.catalog_description||line.description,Math.ceil(Number(line.quantity)),line.unit_price,`Fra accepteret prisoverslag ${q.id}`,orderNumber,actorId],
      );
    }
    if (lines.rowCount) await client.query("UPDATE activities SET status='Afventer reservedel',updated_at=now() WHERE id=$1 AND NOT closed", [q.activity_id]);
  } else {
    await client.query("UPDATE quotes SET status='Afvist',rejection_reason=$1,responded_at=now(),rejected_at=now(),locked_at=COALESCE(locked_at,now()),response_method=$2,response_note=$1,responded_by=$3,updated_at=now() WHERE id=$4", [reason, responseMethod, actorId, q.id]);
  }
  const repairText = String(decision === "accept" ? q.accepted_repair_text || "" : q.rejected_repair_text || "").trim();
  if (repairText)
    await client.query(
      "UPDATE activities SET repair_description=CASE WHEN NULLIF(trim(COALESCE(repair_description,'')),'') IS NULL THEN $1 ELSE repair_description||E'\\n\\n'||$1 END,updated_at=now() WHERE id=$2",
      [repairText, q.activity_id],
    );
  await client.query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'quote',$2,$3,$4,$5)",
    [q.activity_id,decision === "accept" ? "Prisoverslag accepteret af kunde" : "Prisoverslag afvist af kunde",reason || q.title,JSON.stringify({quote_id:q.id,action:decision,source:actorId ? "medarbejder" : "kundelink",response_method:responseMethod}),actorId],
  );
  return q;
}

async function finalizeStripeQuotePayment(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return false;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query(
      "SELECT p.*,q.status quote_status FROM quote_payments p JOIN quotes q ON q.id=p.quote_id WHERE p.checkout_session_id=$1 FOR UPDATE",
      [session.id],
    );
    if (!found.rowCount) throw new Error("Betalingen er ikke knyttet til et prisoverslag");
    const payment = found.rows[0];
    if (payment.status === "Betalt") {
      await client.query("COMMIT");
      return true;
    }
    if (payment.quote_status === "Sendt")
      await decideQuote(client, Number(payment.quote_id), "accept", "Betalt online via Stripe", null);
    else if (payment.quote_status !== "Accepteret")
      throw new Error("Prisoverslaget kan ikke godkendes i sin nuværende status");
    await client.query(
      "UPDATE quote_payments SET status='Betalt',payment_intent_id=$1,paid_at=now(),updated_at=now() WHERE id=$2",
      [typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id || null, payment.id],
    );
    await client.query("UPDATE activities SET payment_method='Online betaling',updated_at=now() WHERE id=$1", [payment.activity_id]);
    await client.query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata) VALUES($1,'payment','Online betaling modtaget',$2,$3)",
      [payment.activity_id, `${(Number(payment.amount_total) / 100).toFixed(2)} ${String(payment.currency).toUpperCase()}`, JSON.stringify({ provider: "Stripe", quote_id: payment.quote_id, checkout_session_id: session.id, payment_intent_id: session.payment_intent })],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

app.post(
  "/api/activities/:id/quotes",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const b = req.body,
        lines = (b.lines || []).filter((x: any) => x.description?.trim()),
        revisionMode = ["Nyt","Erstatter","Supplerer"].includes(b.revision_mode) ? b.revision_mode : "Nyt",
        parentId = b.parent_quote_id ? Number(b.parent_quote_id) : null;
      if (!b.title?.trim() || !lines.length)
        throw new Error("Prisoverslaget skal have en titel og mindst én linje");
      if (revisionMode !== "Nyt") {
        const parent = await client.query("SELECT id FROM quotes WHERE id=$1 AND activity_id=$2", [parentId,Number(req.params.id)]);
        if (!parent.rowCount) throw new Error("Vælg det tidligere prisoverslag, som dette prisoverslag erstatter eller supplerer");
      }
      const q = await client.query(
        "INSERT INTO quotes(activity_id,title,text,repair_days,status,recipient,valid_until,vat_rate,revision_mode,parent_quote_id,repair_template_id,accepted_repair_text,rejected_repair_text) VALUES($1,$2,$3,$4,'Kladde',$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
        [
          Number(req.params.id),
          b.title.trim(),
          b.text || null,
          b.repair_days || null,
          b.recipient || null,
          b.valid_until || null,
          Number(b.vat_rate ?? 25),
          revisionMode,
          parentId,
          b.repair_template_id || null,
          String(b.accepted_repair_text || "").trim() || null,
          String(b.rejected_repair_text || "").trim() || null,
        ],
      );
      for (const line of lines)
        await client.query(
          "INSERT INTO quote_lines(quote_id,line_type,part_catalog_id,description,quantity,unit_price,outcome_section) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            q.rows[0].id,
            line.line_type || "Andet",
            line.part_catalog_id || null,
            line.description,
            Number(line.quantity || 1),
            Number(line.unit_price || 0),
            line.outcome_section === "rejected" ? "rejected" : "accepted",
          ],
        );
      await client.query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'quote',$2,$3,$4,$5)",
        [
          Number(req.params.id),
          `Prisoverslag oprettet · ${q.rows[0].id}`,
          b.title,
          JSON.stringify({ quote_id: q.rows[0].id }),
          req.user!.id,
        ],
      );
      await client.query("COMMIT");
      res.status(201).json(q.rows[0]);
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);
app.patch(
  "/api/quotes/:id",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const current = await client.query(
        "SELECT * FROM quotes WHERE id=$1 FOR UPDATE",
        [Number(req.params.id)],
      );
      if (!current.rowCount || current.rows[0].status !== "Kladde")
        throw new Error("Kun kladder til prisoverslag kan redigeres");
      const b = req.body,
        lines = (b.lines || []).filter((x: any) => x.description?.trim());
      if (!lines.length) throw new Error("Prisoverslaget skal have mindst én linje");
      await client.query(
        "UPDATE quotes SET title=$1,text=$2,repair_days=$3,recipient=$4,valid_until=$5,vat_rate=$6,revision_mode=$7,parent_quote_id=$8,repair_template_id=$9,accepted_repair_text=$10,rejected_repair_text=$11,updated_at=now() WHERE id=$12",
        [
          b.title,
          b.text || null,
          b.repair_days || null,
          b.recipient || null,
          b.valid_until || null,
          Number(b.vat_rate ?? 25),
          ["Nyt","Erstatter","Supplerer"].includes(b.revision_mode) ? b.revision_mode : "Nyt",
          b.parent_quote_id || null,
          b.repair_template_id || null,
          String(b.accepted_repair_text || "").trim() || null,
          String(b.rejected_repair_text || "").trim() || null,
          Number(req.params.id),
        ],
      );
      await client.query("DELETE FROM quote_lines WHERE quote_id=$1", [
        Number(req.params.id),
      ]);
      for (const line of lines)
        await client.query(
          "INSERT INTO quote_lines(quote_id,line_type,part_catalog_id,description,quantity,unit_price,outcome_section) VALUES($1,$2,$3,$4,$5,$6,$7)",
          [
            Number(req.params.id),
            line.line_type || "Andet",
            line.part_catalog_id || null,
            line.description,
            Number(line.quantity || 1),
            Number(line.unit_price || 0),
            line.outcome_section === "rejected" ? "rejected" : "accepted",
          ],
        );
      await client.query("COMMIT");
      res.status(204).end();
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);
app.post(
  "/api/quotes/:id/action",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const action = String(req.body.action || "").toLowerCase(),
      found = await query(
        "SELECT q.*,a.id activity_number,a.payment_method,a.customer_language,COALESCE((SELECT sum(quantity*unit_price) FROM quote_lines WHERE quote_id=q.id AND outcome_section='accepted'),0)::numeric accepted_total,COALESCE((SELECT sum(quantity*unit_price) FROM quote_lines WHERE quote_id=q.id AND outcome_section='rejected'),0)::numeric rejected_total FROM quotes q JOIN activities a ON a.id=q.activity_id WHERE q.id=$1",
        [Number(req.params.id)],
      );
    if (!found.rowCount)
      return res.status(404).json({ error: "Prisoverslaget findes ikke" });
    const q = found.rows[0];
    if (action === "send") {
      if (q.status !== "Kladde")
        return res.status(400).json({ error: "Kun kladder kan sendes" });
      const recipient = req.body.recipient || q.recipient;
      if (!recipient)
        return res.status(400).json({ error: "Modtagerens e-mail mangler" });
      const rawToken = crypto.randomBytes(32).toString("base64url"), tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const publicBase = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
      const responseUrl = `${publicBase}/prisoverslag/${rawToken}`;
      const english = useEnglish(q);
      const body = (english
        ? [
            q.text || `Quote for repair case ${q.activity_id}`,
            `If accepted, excl. VAT: ${Number(q.accepted_total).toFixed(2)} DKK`,
            Number(q.rejected_total) ? `If declined, excl. VAT: ${Number(q.rejected_total).toFixed(2)} DKK` : null,
            `Valid until: ${q.valid_until || "not specified"}`,
            `Please reply securely to the quote here:\n${responseUrl}`,
          ]
        : [
            q.text || `Prisoverslag vedrørende aktivitet ${q.activity_id}`,
            `Ved accept, ekskl. moms: ${Number(q.accepted_total).toFixed(2)} DKK`,
            Number(q.rejected_total) ? `Ved afvisning, ekskl. moms: ${Number(q.rejected_total).toFixed(2)} DKK` : null,
            `Gyldigt til: ${q.valid_until || "ikke angivet"}`,
            `Svar sikkert på prisoverslaget her:\n${responseUrl}`,
          ]
      ).filter(Boolean).join("\n\n");
      try {
        const pdf = await quotePdf(q.id);
        await sendConfiguredMail(recipient, q.title, body, pdf ? [{ filename: `prisoverslag-${q.id}.pdf`, content: pdf.buffer, contentType: "application/pdf" }] : [], {}, await mailIdentityForActivity(Number(q.activity_id)));
      } catch (e: any) {
        return res.status(400).json({ error: e.message });
      }
      await query(
        "UPDATE quotes SET status='Sendt',recipient=$1,sent_at=now(),locked_at=now(),response_token_hash=$2,response_token_expires_at=COALESCE(valid_until::timestamptz+interval '1 day',now()+interval '30 days'),updated_at=now() WHERE id=$3",
        [recipient, tokenHash, q.id],
      );
      if (q.revision_mode === "Erstatter" && q.parent_quote_id) await query("UPDATE quotes SET active_for_billing=false,updated_at=now() WHERE id=$1", [q.parent_quote_id]);
      await query(
        "INSERT INTO messages(activity_id,channel,recipient,subject,body,status,created_by,attachments,attachment_specs,sent_at) VALUES($1,'E-mail',$2,$3,$4,'Afsendt',$5,$6,$7,now())",
        [q.activity_id, recipient, q.title, body, req.user!.id, JSON.stringify([`prisoverslag-${q.id}.pdf`]), JSON.stringify([{ kind: "quote", id: String(q.id) }])],
      );
    } else if (action === "accept") {
      if (!["Kladde", "Sendt"].includes(q.status))
        return res
          .status(400)
          .json({ error: "Prisoverslaget kan ikke accepteres i sin nuværende status" });
      if (["online betaling", "stripe"].includes(String(q.payment_method || "").toLowerCase()))
        return res.status(400).json({ error: "Sagen kræver online betaling. Kunden skal bruge betalingslinket i prisoverslaget." });
      const responseMethod = ["I butik", "Telefon", "Andet mundtligt"].includes(String(req.body.response_method || ""))
        ? String(req.body.response_method)
        : "Medarbejderregistreret";
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await decideQuote(client,q.id,"accept",req.body.reason||null,req.user!.id,responseMethod);
        await client.query("COMMIT");
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    } else if (action === "reject") {
      if (!["Kladde", "Sendt"].includes(q.status))
        return res.status(400).json({ error: "Prisoverslaget kan ikke afvises i sin nuværende status" });
      const responseMethod = ["I butik", "Telefon", "Andet mundtligt"].includes(String(req.body.response_method || ""))
        ? String(req.body.response_method)
        : "Medarbejderregistreret";
      const client = await pool.connect();
      try { await client.query("BEGIN"); await decideQuote(client,q.id,"reject",req.body.reason||null,req.user!.id,responseMethod); await client.query("COMMIT"); }
      catch(e){ await client.query("ROLLBACK"); throw e; } finally { client.release(); }
    } else if (action === "cancel") {
      if (!["Kladde", "Sendt"].includes(q.status))
        return res.status(400).json({ error: "Prisoverslaget kan ikke annulleres" });
      await query(
        "UPDATE quotes SET status='Annulleret',updated_at=now() WHERE id=$1",
        [q.id],
      );
    } else return res.status(400).json({ error: "Ukendt handling for prisoverslag" });
    if (!["accept","reject"].includes(action)) await query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'quote',$2,$3,$4,$5)",
      [
        q.activity_id,
        `Prisoverslag ${action === "send" ? "sendt" : action === "accept" ? "accepteret" : action === "reject" ? "afvist" : "annulleret"}`,
        req.body.reason || q.title,
        JSON.stringify({ quote_id: q.id, action }),
        req.user!.id,
      ],
    );
    res.status(204).end();
  },
);

app.post("/api/public/stripe/webhook", async (req, res) => {
  try {
    const signature = String(req.headers["stripe-signature"] || "");
    const { configuration, stripe } = await activeStripeConfiguration(false);
    if (!configuration.webhook_secret_encrypted) throw new Error("Stripe webhook secret mangler");
    const event = stripe.webhooks.constructEvent(
      (req as any).rawBody,
      signature,
      decryptCredential(configuration.webhook_secret_encrypted),
    );
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded")
      await finalizeStripeQuotePayment(event.data.object as Stripe.Checkout.Session);
    res.json({ received: true });
  } catch (error: any) {
    res.status(400).json({ error: `Webhook blev afvist: ${error.message}` });
  }
});

app.get("/api/public/quotes/:token", quoteReadRateLimit, async (req,res) => {
  const hash = crypto.createHash("sha256").update(String(req.params.token)).digest("hex");
  const r = await query(
    "SELECT q.id,q.title,q.text,q.status,q.valid_until,q.vat_rate,q.responded_at,q.response_token_expires_at,a.id activity_id,a.vendor,a.product,a.serial_number,a.payment_method,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Kunde') customer_name,COALESCE((SELECT json_agg(json_build_object('line_type',l.line_type,'description',l.description,'quantity',l.quantity,'unit_price',l.unit_price,'outcome_section',l.outcome_section) ORDER BY l.id) FROM quote_lines l WHERE l.quote_id=q.id),'[]'::json) lines FROM quotes q JOIN activities a ON a.id=q.activity_id LEFT JOIN customers c ON c.id=a.customer_id WHERE q.response_token_hash=$1",
    [hash],
  );
  if (!r.rowCount) return res.status(404).json({error:"Linket til prisoverslaget er ugyldigt"});
  const q=r.rows[0], requestedSession=String(req.query.session_id||"");
  if (requestedSession) {
    const payment = await query("SELECT checkout_session_id FROM quote_payments WHERE quote_id=$1 AND checkout_session_id=$2", [q.id, requestedSession]);
    if (payment.rowCount) {
      try {
        const { stripe } = await activeStripeConfiguration();
        const session = await stripe.checkout.sessions.retrieve(requestedSession);
        await finalizeStripeQuotePayment(session);
        const refreshed = await query("SELECT status,responded_at FROM quotes WHERE id=$1", [q.id]);
        q.status = refreshed.rows[0].status;
        q.responded_at = refreshed.rows[0].responded_at;
      } catch {}
    }
  }
  const payment=(await query("SELECT status,amount_total,currency,paid_at FROM quote_payments WHERE quote_id=$1 ORDER BY created_at DESC LIMIT 1",[q.id])).rows[0]||null;
  const onlinePayment=["online betaling","stripe"].includes(String(q.payment_method||"").toLowerCase());
  res.json({...q,online_payment_required:onlinePayment,payment,expired:!!q.response_token_expires_at&&new Date(q.response_token_expires_at)<new Date()});
});

app.post("/api/public/quotes/:token/checkout", quoteRespondRateLimit, async (req,res) => {
  try {
    const token=String(req.params.token), hash=crypto.createHash("sha256").update(token).digest("hex");
    const found=await query(
      `SELECT q.*,a.payment_method,a.customer_email,COALESCE((SELECT sum(quantity*unit_price) FROM quote_lines WHERE quote_id=q.id AND outcome_section='accepted'),0)::numeric accepted_total
       FROM quotes q JOIN activities a ON a.id=q.activity_id WHERE q.response_token_hash=$1`,
      [hash],
    );
    if(!found.rowCount) throw new Error("Linket til prisoverslaget er ugyldigt");
    const q=found.rows[0];
    if(q.status!=="Sendt") throw new Error("Prisoverslaget er allerede besvaret eller er ikke sendt");
    if(q.response_token_expires_at&&new Date(q.response_token_expires_at)<new Date()) throw new Error("Svarfristen på prisoverslaget er udløbet");
    if(!["online betaling","stripe"].includes(String(q.payment_method||"").toLowerCase())) throw new Error("Sagen er sat til betaling ved afhentning");
    const existing=await query("SELECT checkout_url FROM quote_payments WHERE quote_id=$1 AND status='Afventer' AND expires_at>now() ORDER BY created_at DESC LIMIT 1",[q.id]);
    if(existing.rowCount) return res.json({checkout_url:existing.rows[0].checkout_url});
    const { configuration,stripe }=await activeStripeConfiguration();
    const amountTotal=Math.round(Number(q.accepted_total)*(1+Number(q.vat_rate)/100)*100);
    if(amountTotal<1) throw new Error("Prisoverslaget har intet beløb, der kan betales");
    const publicBase=process.env.PUBLIC_BASE_URL||`${req.protocol}://${req.get("host")}`;
    const returnUrl=`${publicBase}/prisoverslag/${encodeURIComponent(token)}`;
    const expiresAt=Math.floor(Date.now()/1000)+60*60;
    const session=await stripe.checkout.sessions.create({
      mode:"payment",
      locale:"da",
      customer_email:q.customer_email||q.recipient||undefined,
      line_items:[{quantity:1,price_data:{currency:String(configuration.currency||"dkk"),unit_amount:amountTotal,product_data:{name:`Prisoverslag #${q.id} · sag #${q.activity_id}`,description:q.title}}}],
      metadata:{quote_id:String(q.id),activity_id:String(q.activity_id)},
      payment_intent_data:{metadata:{quote_id:String(q.id),activity_id:String(q.activity_id)}},
      success_url:`${returnUrl}?betaling=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:`${returnUrl}?betaling=cancelled`,
      expires_at:expiresAt,
    });
    await query(
      "INSERT INTO quote_payments(quote_id,activity_id,amount_total,currency,status,checkout_session_id,checkout_url,expires_at) VALUES($1,$2,$3,$4,'Afventer',$5,$6,to_timestamp($7))",
      [q.id,q.activity_id,amountTotal,configuration.currency||"dkk",session.id,session.url,expiresAt],
    );
    await query("INSERT INTO activity_events(activity_id,type,title,body,metadata) VALUES($1,'payment','Online betaling startet',$2,$3)",[q.activity_id,`${(amountTotal/100).toFixed(2)} DKK`,JSON.stringify({provider:"Stripe",quote_id:q.id,checkout_session_id:session.id})]);
    res.json({checkout_url:session.url});
  }catch(error:any){res.status(400).json({error:error.message});}
});

app.post("/api/public/quotes/:token/respond", quoteRespondRateLimit, async (req,res) => {
  const hash=crypto.createHash("sha256").update(String(req.params.token)).digest("hex"), decision=String(req.body.decision||"");
  if(!["accept","reject"].includes(decision)) return res.status(400).json({error:"Vælg acceptér eller afvis"});
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const found=await client.query("SELECT q.id,a.payment_method FROM quotes q JOIN activities a ON a.id=q.activity_id WHERE q.response_token_hash=$1",[hash]);
    if(!found.rowCount) throw new Error("Linket til prisoverslaget er ugyldigt");
    if(decision==="accept"&&["online betaling","stripe"].includes(String(found.rows[0].payment_method||"").toLowerCase())) throw new Error("Online betaling skal gennemføres, før prisoverslaget godkendes");
    await decideQuote(client,found.rows[0].id,decision as "accept"|"reject",req.body.comment||null,null);
    await client.query("COMMIT"); res.json({status:decision==="accept"?"Accepteret":"Afvist"});
  }catch(e:any){await client.query("ROLLBACK");res.status(400).json({error:e.message});}finally{client.release();}
});
// Vedhæftninger til e-mails fra sagen: sagsdokumenter, sagsrapporter, prisoverslag og fakturaer som PDF.
const MAIL_ATTACHMENT_LIMIT = 15 * 1024 * 1024;
const mailReportTypes: Record<string, { type: string; prices: boolean; label: string }> = {
  service: { type: "service", prices: true, label: "Servicerapport med priser" },
  "service-noprices": { type: "service", prices: false, label: "Servicerapport uden priser" },
  customer: { type: "customer", prices: true, label: "Kunderapport / kvittering" },
  delivery: { type: "delivery", prices: true, label: "Følgeseddel" },
};
async function mailAttachmentOptions(activityId: number, user: Express.Request["user"]) {
  const finance = hasPermission(user, "finance.view");
  const documents = (await query("SELECT id,original_name name,size_bytes,mime_type FROM documents WHERE activity_id=$1 ORDER BY id DESC", [activityId])).rows;
  const reports = Object.entries(mailReportTypes)
    .filter(([key]) => finance || key !== "service")
    .map(([key, r]) => ({ id: key, name: r.label }));
  const quotes = finance ? (await query("SELECT id,title name,status FROM quotes WHERE activity_id=$1 ORDER BY id DESC", [activityId])).rows : [];
  const invoices = finance ? (await query("SELECT id,invoice_number name,invoice_type,status FROM invoices WHERE activity_id=$1 AND status IN ('Faktureret','Krediteret') ORDER BY id DESC", [activityId])).rows : [];
  return { documents, reports, quotes, invoices };
}
async function buildMailAttachments(activityId: number, specs: any, user: Express.Request["user"]) {
  if (specs == null) return [] as MailAttachment[];
  if (!Array.isArray(specs) || specs.length > 10) throw new Error("Vælg højst 10 vedhæftninger");
  const finance = hasPermission(user, "finance.view");
  const out: MailAttachment[] = [];
  const seen = new Set<string>();
  for (const spec of specs) {
    const kind = String(spec?.kind || ""), key = `${kind}:${spec?.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (kind === "document") {
      const id = validId(spec.id);
      const d = id ? (await query("SELECT * FROM documents WHERE id=$1 AND activity_id=$2", [id, activityId])).rows[0] : null;
      if (!d) throw new Error("Dokumentet findes ikke på sagen");
      const file = path.join(uploadDir, path.basename(d.stored_name));
      if (!fs.existsSync(file)) throw new Error(`Filen ${d.original_name} mangler på serveren`);
      out.push({ filename: d.original_name, content: await fs.promises.readFile(file), contentType: d.mime_type || undefined });
    } else if (kind === "report") {
      const r = mailReportTypes[String(spec.id)];
      if (!r || (r.prices && r.type === "service" && !finance)) throw new Error("Rapporttypen kan ikke vedhæftes");
      const pdf = await activityReportPdf(activityId, r.type, user, r.prices);
      if (!pdf) throw new Error("Sagen findes ikke");
      out.push({ filename: pdf.filename, content: pdf.buffer, contentType: "application/pdf" });
    } else if (kind === "quote" || kind === "invoice") {
      if (!finance) throw new Error("Prisoverslag og fakturaer kræver økonomiadgang");
      const id = validId(spec.id);
      const table = kind === "quote" ? "quotes" : "invoices";
      const own = id ? await query(`SELECT id FROM ${table} WHERE id=$1 AND activity_id=$2${kind === "invoice" ? " AND status IN ('Faktureret','Krediteret')" : ""}`, [id, activityId]) : { rowCount: 0 };
      if (!own.rowCount) throw new Error(kind === "quote" ? "Prisoverslaget findes ikke på sagen" : "Fakturaen findes ikke på sagen eller er ikke faktureret endnu");
      if (kind === "quote") {
        const pdf = await quotePdf(id!);
        out.push({ filename: `prisoverslag-${id}.pdf`, content: pdf!.buffer, contentType: "application/pdf" });
      } else {
        const pdf = await invoicePdf(id!);
        out.push({ filename: `${pdf!.invoice.invoice_number}.pdf`, content: pdf!.buffer, contentType: "application/pdf" });
      }
    } else throw new Error("Ukendt vedhæftning");
  }
  if (out.reduce((t, a) => t + a.content.length, 0) > MAIL_ATTACHMENT_LIMIT) throw new Error("Vedhæftningerne fylder over 15 MB tilsammen");
  return out;
}
app.get("/api/activities/:id/mail-attachments", requireAuth, async (req, res) => {
  const id = validId(req.params.id);
  if (!id || !(await query("SELECT 1 FROM activities WHERE id=$1", [id])).rowCount) return res.status(404).json({ error: "Sagen findes ikke" });
  res.json(await mailAttachmentOptions(id, req.user));
});
// Modtagerlister: kommaseparerede e-mailadresser (højst 10). Tom → null.
function emailList(value: any, label: string) {
  const list = String(value || "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  if (list.length > 10) throw new Error(`Højst 10 adresser i ${label}`);
  for (const x of list) if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)) throw new Error(`Ugyldig e-mailadresse i ${label}: ${x}`);
  return list.length ? list.join(", ") : null;
}
async function deliverActivityMail(m: any, user: Express.Request["user"]) {
  let status = "Klar til afsendelse", error: string | null = null;
  try {
    const attachments = await buildMailAttachments(Number(m.activity_id), m.attachment_specs || [], user);
    await sendConfiguredMail(m.recipient, m.subject || `Vedrørende aktivitet ${m.activity_id}`, m.body, attachments, { cc: m.cc, bcc: m.bcc }, await mailIdentityForActivity(Number(m.activity_id)));
    status = "Afsendt";
  } catch (e: any) {
    error = String(e.message || e).slice(0, 500);
  }
  return { status, error };
}
// Skabeloner til manuelle mails ("MANUAL"), flettet med sagens oplysninger
app.get("/api/activities/:id/message-templates", requireAuth, async (req, res) => {
  const id = validId(req.params.id);
  const activity = id ? (await query("SELECT a.*,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Kunde') customer_name,COALESCE(s.name,'') store_name FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN stores s ON s.id=COALESCE(a.store_id,a.intake_store_id) WHERE a.id=$1", [id])).rows[0] : null;
  if (!activity) return res.status(404).json({ error: "Sagen findes ikke" });
  const values = messageTemplateValues(activity);
  const templates = (await query("SELECT id,name,subject,body,subject_en,body_en,trigger_events FROM communication_templates WHERE active AND channel='E-mail' ORDER BY name")).rows
    .filter((t: any) => String(t.trigger_events).split(",").map((x: string) => x.trim()).includes("MANUAL"));
  const english = useEnglish(activity), ev = englishValues(values);
  res.json(templates.map((t: any) => {
    const en = english && !!String(t.body_en || "").trim();
    return { id: t.id, name: t.name + (en ? " (engelsk)" : ""), language: en ? "Engelsk" : "Dansk", subject: renderCommunicationTemplate((en ? t.subject_en : null) || t.subject || "", en ? ev : values), body: renderCommunicationTemplate(en ? t.body_en : t.body, en ? ev : values) };
  }));
});
app.post("/api/activities/:id/messages", requireAuth, async (req, res) => {
  const b = req.body, activityId = validId(req.params.id);
  if (!activityId || !(await query("SELECT 1 FROM activities WHERE id=$1", [activityId])).rowCount)
    return res.status(404).json({ error: "Sagen findes ikke" });
  if (b.channel !== "E-mail")
    return res.status(400).json({ error: "Kun e-mail er en aktiv kundekanal" });
  let recipient: string | null, cc: string | null, bcc: string | null;
  try {
    recipient = emailList(b.recipient, "Til");
    cc = emailList(b.cc, "Cc");
    bcc = emailList(b.bcc, "Bcc");
  } catch (e: any) {
    return res.status(400).json({ error: e.message });
  }
  if (!recipient || !String(b.body || "").trim())
    return res.status(400).json({ error: "Modtager og besked skal udfyldes" });
  let attachments: MailAttachment[] = [];
  const specs = Array.isArray(b.attachments) ? b.attachments.map((x: any) => ({ kind: String(x?.kind || ""), id: String(x?.id ?? "") })) : [];
  try {
    attachments = await buildMailAttachments(activityId, specs, req.user);
  } catch (e: any) {
    return res.status(400).json({ error: e.message });
  }
  const subject = b.subject || `Vedrørende aktivitet ${activityId}`;
  let mailStatus = b.send ? "Klar til afsendelse" : "Kladde", mailError: string | null = null;
  if (b.send) {
    try {
      await sendConfiguredMail(recipient, subject, b.body, attachments, { cc, bcc }, await mailIdentityForActivity(activityId));
      mailStatus = "Afsendt";
    } catch (e: any) {
      mailError = String(e.message || e).slice(0, 500);
    }
  }
  const names = attachments.map((x) => x.filename);
  const result = await query(
    "INSERT INTO messages(activity_id,channel,recipient,subject,body,status,created_by,attachments,attachment_specs,cc,bcc,sent_at,error_message) VALUES($1,'E-mail',$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $5='Afsendt' THEN now() END,$11) RETURNING *",
    [activityId, recipient, b.subject || null, b.body, mailStatus, req.user!.id, JSON.stringify(names), JSON.stringify(specs), cc, bcc, mailError],
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,created_by) VALUES($1,'message',$2,$3,$4)",
    [
      activityId,
      `E-mail til ${recipient}${names.length ? ` · ${names.length} vedhæftning${names.length > 1 ? "er" : ""}` : ""}`,
      (b.subject || b.body) + (names.length ? `\nVedhæftet: ${names.join(", ")}` : ""),
      req.user!.id,
    ],
  );
  res.status(201).json(result.rows[0]);
});
// Gensend en mail fra sagen (fx når mailserveren var nede, eller kunden ikke har modtaget den). Vedhæftninger dannes på ny.
app.post("/api/activities/:id/messages/:messageId/resend", requireAuth, async (req, res) => {
  const activityId = validId(req.params.id), messageId = validId(req.params.messageId);
  const m = activityId && messageId ? (await query("SELECT * FROM messages WHERE id=$1 AND activity_id=$2 AND channel='E-mail'", [messageId, activityId])).rows[0] : null;
  if (!m) return res.status(404).json({ error: "Mailen findes ikke" });
  if (!m.recipient || !String(m.body || "").trim()) return res.status(400).json({ error: "Mailen mangler modtager eller tekst" });
  const { status, error } = await deliverActivityMail(m, req.user);
  const updated = await query(
    "UPDATE messages SET status=$1,error_message=$2,sent_at=CASE WHEN $1='Afsendt' THEN now() ELSE sent_at END WHERE id=$3 RETURNING *",
    [status, error, m.id],
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,created_by) VALUES($1,'message',$2,$3,$4)",
    [activityId, `E-mail ${status === "Afsendt" ? "gensendt" : "kunne ikke gensendes"} til ${m.recipient}`, error || m.subject || "", req.user!.id],
  );
  if (status !== "Afsendt") return res.status(400).json({ error: `Mailen kunne ikke sendes: ${error}`, message: updated.rows[0] });
  res.json(updated.rows[0]);
});
app.post("/api/activities/:id/photo-upload-link", requireAuth, async (req, res) => {
  const activityId = Number(req.params.id),
    activity = await query("SELECT id FROM activities WHERE id=$1", [activityId]);
  if (!activity.rowCount) return res.status(404).json({ error: "Sagen findes ikke" });
  res.status(201).json(await issuePhotoUploadLink(activityId, req.user!.id, req));
});
app.post(
  "/api/activities/:id/documents",
  requireAuth,
  upload.array("files", 20),
  async (req, res, next) => {
    const files = (req.files || []) as Express.Multer.File[],
      activityId = Number(req.params.id),
      uploadedBytes = files.reduce((total, file) => total + file.size, 0),
      removeUploadedFiles = () =>
        Promise.all(
          files.map((file) =>
            fs.promises.rm(path.join(uploadDir, file.filename), { force: true }),
          ),
        );
    if (!files.length)
      return res.status(400).json({ error: "Vælg mindst én fil" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(7421,$1)", [activityId]);
      const activity = await client.query("SELECT id FROM activities WHERE id=$1", [
          activityId,
        ]),
        usage = await client.query(
          "SELECT COALESCE(sum(size_bytes),0)::bigint used_bytes FROM documents WHERE activity_id=$1",
          [activityId],
        ),
        usedBytes = Number(usage.rows[0].used_bytes || 0);
      if (!activity.rowCount) {
        await client.query("ROLLBACK");
        await removeUploadedFiles();
        return res.status(404).json({ error: "Sagen findes ikke" });
      }
      if (usedBytes + uploadedBytes > maxCaseDocumentBytes) {
        await client.query("ROLLBACK");
        await removeUploadedFiles();
        const remainingMb = Math.max(
          0,
          Math.floor((maxCaseDocumentBytes - usedBytes) / 1024 / 1024),
        );
        return res.status(413).json({
          error: `Sagen må højst have 200 MB filer. Der er ${remainingMb} MB ledig plads.`,
        });
      }
      for (const file of files)
        await client.query(
          "INSERT INTO documents(activity_id,original_name,stored_name,mime_type,size_bytes,created_by) VALUES($1,$2,$3,$4,$5,$6)",
          [
            activityId,
            file.originalname,
            file.filename,
            file.mimetype,
            file.size,
            req.user!.id,
          ],
        );
      await client.query(
        "INSERT INTO activity_events(activity_id,type,title,body,created_by) VALUES($1,'document',$2,$3,$4)",
        [
          activityId,
          `${files.length} dokument(er) uploadet`,
          files.map((file) => file.originalname).join(", "),
          req.user!.id,
        ],
      );
      await client.query("COMMIT");
      res.status(201).json({
        count: files.length,
        used_bytes: usedBytes + uploadedBytes,
        max_bytes: maxCaseDocumentBytes,
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      await removeUploadedFiles().catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  },
);
app.get("/api/documents/:id/download", requireAuth, async (req, res) => {
  const d = await query("SELECT * FROM documents WHERE id=$1", [
    Number(req.params.id),
  ]);
  if (!d.rowCount) return res.status(404).end();
  res.download(
    path.join(uploadDir, d.rows[0].stored_name),
    d.rows[0].original_name,
  );
});
app.delete("/api/documents/:id", requireAuth, async (req, res) => {
  const d = await query(
    "DELETE FROM documents WHERE id=$1 RETURNING *",
    [Number(req.params.id) || 0],
  );
  if (d.rowCount) {
    fs.rm(
      path.join(uploadDir, d.rows[0].stored_name),
      { force: true },
      () => {},
    );
    const doc = d.rows[0];
    if (doc.activity_id)
      await query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'document',$2,$3,$4,$5)",
        [doc.activity_id, `Dokument slettet · ${doc.original_name || doc.stored_name}`, null, JSON.stringify({ document_id: doc.id, size: doc.size_bytes ?? doc.size ?? null }), req.user!.id],
      );
  }
  res.status(204).end();
});
app.get("/api/customers", requireAuth, async (req, res) => {
  const search = `%${String(req.query.search || "").trim()}%`;
  const r = await query(
    "SELECT c.*,count(a.id)::int activity_count,count(a.id) FILTER(WHERE NOT a.closed)::int open_activity_count FROM customers c LEFT JOIN activities a ON a.customer_id=c.id WHERE ($1='%%' OR c.name ILIKE $1 OR c.customer_number ILIKE $1 OR c.contact_name ILIKE $1 OR c.email ILIKE $1) AND ($2 OR c.active) GROUP BY c.id ORDER BY c.active DESC,c.name",
    [search, String(req.query.all || "") === "true"],
  );
  res.json(r.rows);
});
app.get("/api/customers/:id", requireAuth, async (req, res) => {
  const [customer, activities] = await Promise.all([
    query("SELECT * FROM customers WHERE id=$1", [Number(req.params.id)]),
    query(
      "SELECT * FROM activities WHERE customer_id=$1 ORDER BY updated_at DESC",
      [Number(req.params.id)],
    ),
  ]);
  if (!customer.rowCount)
    return res.status(404).json({ error: "Kunden findes ikke" });
  res.json({ ...customer.rows[0], activities: activities.rows });
});
app.get("/api/cvr/:number", requireAuth, async (req, res) => {
  const vat = String(req.params.number || "").replace(/\D/g, "");
  if (!/^\d{8}$/.test(vat))
    return res.status(400).json({ error: "CVR-nummer skal bestå af 8 cifre" });
  try {
    const base = process.env.CVR_API_URL || "https://apicvr.dk/api/v1";
    const isApiCvr = base.includes("apicvr.dk");
    const url = new URL(isApiCvr ? `${base.replace(/\/$/, "")}/${vat}` : base);
    if (!isApiCvr) {
      url.searchParams.set("search", vat);
      url.searchParams.set("country", "dk");
      const token = process.env.CVR_API_TOKEN;
      if (token) url.searchParams.set("token", token);
    }
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          process.env.CVR_API_USER_AGENT ||
          "FixPhone-CSM/1.0 (CVR lookup)",
      },
    });
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok || data.error)
      return res
        .status(response.status === 404 ? 404 : 502)
        .json({
          error:
            data.message || data.error || "CVR-opslaget kunne ikke gennemføres",
        });
    res.json({
      vat_number: vat,
      name: data.name || "",
      street: data.address || "",
      postal_code: String(data.zipcode || data.zip || ""),
      city: data.city || data.cityname || "",
      phone: data.phone || "",
      email: data.email || "",
      customer_type: "Erhverv",
      source: new URL(base).hostname,
    });
  } catch {
    return res
      .status(502)
      .json({ error: "Der kunne ikke oprettes forbindelse til CVR-tjenesten" });
  }
});
app.post("/api/customers", requireAuth, async (req, res) => {
  const b = req.body;
  if (!b.name?.trim())
    return res.status(400).json({ error: "Kundenavn er påkrævet" });
  const r = await query(
    "INSERT INTO customers(customer_number,name,customer_type,vat_number,contact_name,email,phone,street,postal_code,city,country,notes,language,economic_customer_number) VALUES(COALESCE(NULLIF($1,''),'K-'||lpad(nextval('customers_id_seq')::text,5,'0')),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
    [
      b.customer_number || "",
      b.name,
      b.customer_type || "Erhverv",
      b.vat_number || null,
      b.contact_name || null,
      b.email || null,
      b.phone || null,
      b.street || null,
      b.postal_code || null,
      b.city || null,
      b.country || "Danmark",
      b.notes || null,
      b.language === "Engelsk" ? "Engelsk" : "Dansk",
      Number.isInteger(Number(b.economic_customer_number)) && Number(b.economic_customer_number) > 0 ? Number(b.economic_customer_number) : null,
    ],
  ).catch((e: any) => (e.code === "23505" ? null : Promise.reject(e)));
  if (!r) return res.status(409).json({ error: "Kunden findes allerede (samme kundenummer eller e-conomic-kundenummer)" });
  res.status(201).json(r.rows[0]);
});
app.patch("/api/customers/:id", requireAuth, async (req, res) => {
  const allowed = [
    "customer_number",
    "name",
    "customer_type",
    "vat_number",
    "contact_name",
    "email",
    "phone",
    "street",
    "postal_code",
    "city",
    "country",
    "notes",
    "active",
    "language",
  ];
  if (req.body.language != null && !["Dansk", "Engelsk"].includes(String(req.body.language)))
    return res.status(400).json({ error: "Sprog skal være Dansk eller Engelsk" });
  const entries = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (!entries.length)
    return res.status(400).json({ error: "Ingen gyldige felter" });
  const set = entries.map(([k], i) => `${k}=$${i + 1}`).join(",");
  const values = entries.map(([, v]) => v);
  const r = await query(
    `UPDATE customers SET ${set},updated_at=now() WHERE id=$${values.length + 1} RETURNING *`,
    [...values, Number(req.params.id)],
  );
  res.json(r.rows[0]);
});

app.get("/api/part-catalog", requireAuth, async (req, res) => {
  const search = `%${String(req.query.search || "").trim()}%`;
  const r = await query(
    "SELECT p.*,(SELECT name FROM suppliers WHERE id=p.preferred_supplier_id) preferred_supplier_name,COALESCE(sum(s.quantity),0)::int movement_total,count(s.id)::int movement_count FROM part_catalog p LEFT JOIN stock_movements s ON s.part_catalog_id=p.id WHERE ($1='%%' OR p.part_number ILIKE $1 OR p.ean ILIKE $1 OR p.description ILIKE $1 OR p.manufacturer ILIKE $1 OR p.supplier_part_number ILIKE $1) AND ($2 OR p.active) GROUP BY p.id ORDER BY p.active DESC,p.description",
    [search, String(req.query.all || "") === "true"],
  );
  // Med ?activity_id= vises partnerens aftalepris som salgspris (listeprisen i list_price)
  const agreement = await agreementForActivity(validId(req.query.activity_id));
  if (agreement) {
    const prices = await agreedPrices(agreement, r.rows);
    for (const row of r.rows) if (prices.has(Number(row.id))) Object.assign(row, { list_price: row.sales_price, sales_price: prices.get(Number(row.id)), agreement_price: true });
  }
  res.json(
    hasPermission(req.user, "finance.view")
      ? r.rows
      : r.rows.map(({ cost_price, ...p }) => p),
  );
});
app.get("/api/part-catalog/:id", requireAuth, async (req, res) => {
  const [part, movements] = await Promise.all([
    query("SELECT * FROM part_catalog WHERE id=$1", [Number(req.params.id)]),
    query(
      "SELECT s.*,u.name created_by_name,a.serial_number FROM stock_movements s LEFT JOIN users u ON u.id=s.created_by LEFT JOIN activities a ON a.id=s.activity_id WHERE s.part_catalog_id=$1 ORDER BY s.created_at DESC",
      [Number(req.params.id)],
    ),
  ]);
  if (!part.rowCount)
    return res.status(404).json({ error: "Reservedelen findes ikke" });
  const safe = hasPermission(req.user, "finance.view")
    ? part.rows[0]
    : (({ cost_price, ...p }) => p)(part.rows[0]);
  res.json({ ...safe, movements: movements.rows });
});
app.post("/api/part-catalog", requireAuth, async (req, res) => {
  const b = req.body;
  if (!b.part_number?.trim() || !b.description?.trim())
    return res
      .status(400)
      .json({ error: "Varenummer og beskrivelse er påkrævet" });
  if (!["Ingen", "Serienummer", "IMEI"].includes(b.tracking_mode || "Ingen"))
    return res.status(400).json({ error: "Ugyldig sporingstype" });
  const ean = String(b.ean || "").replace(/[\s-]/g, "") || null;
  if (ean && !/^\d{8,14}$/.test(ean))
    return res.status(400).json({ error: "EAN-nummer skal bestå af 8-14 cifre" });
  const r = await query(
    "INSERT INTO part_catalog(part_number,ean,description,manufacturer,part_type,warehouse,location,cost_price,sales_price,stock_quantity,reorder_level,preferred_supplier_id,supplier_part_number,tracking_mode) VALUES($1,$2,$3,$4,$5,'',NULL,$6,$7,0,0,$8,$9,$10) RETURNING *",
    [
      b.part_number.trim(),
      ean,
      b.description.trim(),
      b.manufacturer || null,
      b.part_type || "Reservedel",
      b.cost_price || 0,
      b.sales_price || 0,
      b.preferred_supplier_id || null,
      b.supplier_part_number || null,
      b.tracking_mode || "Ingen",
    ],
  );
  res.status(201).json(r.rows[0]);
});
app.patch("/api/part-catalog/:id", requireAuth, async (req, res) => {
  const allowed = [
    "part_number",
    "ean",
    "description",
    "manufacturer",
    "part_type",
    "cost_price",
    "sales_price",
    "preferred_supplier_id",
    "supplier_part_number",
    "tracking_mode",
    "active",
  ];
  const entries = Object.entries(req.body).filter(([k]) => allowed.includes(k));
  if (!entries.length)
    return res.status(400).json({ error: "Ingen gyldige felter" });
  if (
    req.body.tracking_mode &&
    !["Ingen", "Serienummer", "IMEI"].includes(req.body.tracking_mode)
  )
    return res.status(400).json({ error: "Ugyldig sporingstype" });
  if (Object.prototype.hasOwnProperty.call(req.body, "ean")) {
    const ean = String(req.body.ean || "").replace(/[\s-]/g, "");
    if (ean && !/^\d{8,14}$/.test(ean))
      return res.status(400).json({ error: "EAN-nummer skal bestå af 8-14 cifre" });
    req.body.ean = ean || null;
  }
  const set = entries.map(([k], i) => `${k}=$${i + 1}`).join(",");
  const values = entries.map(([k, v]) => (k === "ean" ? req.body.ean : v));
  const r = await query(
    `UPDATE part_catalog SET ${set},updated_at=now() WHERE id=$${values.length + 1} RETURNING *`,
    [...values, Number(req.params.id)],
  );
  res.json(r.rows[0]);
});
app.post(
  "/api/part-catalog/:id/movements",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (_req, res) =>
    res
      .status(410)
      .json({
        error:
          "Direkte totalregulering er lukket i multilager. Brug Lagre → Lagerbevægelse eller en lageroptælling.",
      }),
);

app.get(
  "/api/payment-integration",
  requireAuth,
  requirePermission("finance.settings"),
  async (_req, res) => {
    await query("INSERT INTO payment_integrations(id) VALUES(1) ON CONFLICT(id) DO NOTHING");
    const result = await query(
      "SELECT id,provider,mode,publishable_key,currency,enabled,status,account_name,last_tested_at,(secret_key_encrypted IS NOT NULL) has_secret_key,(webhook_secret_encrypted IS NOT NULL) has_webhook_secret,updated_at FROM payment_integrations WHERE id=1",
    );
    res.json(result.rows[0]);
  },
);
app.put(
  "/api/payment-integration",
  requireAuth,
  requirePermission("finance.settings"),
  async (req, res) => {
    const mode = req.body.mode === "live" ? "live" : "test";
    const publishableKey = String(req.body.publishable_key || "").trim() || null;
    const secret = String(req.body.secret_key || "").trim();
    const webhookSecret = String(req.body.webhook_secret || "").trim();
    if (publishableKey && !publishableKey.startsWith(mode === "live" ? "pk_live_" : "pk_test_"))
      return res.status(400).json({ error: `Public key passer ikke til ${mode === "live" ? "live" : "test"}-tilstand` });
    if (secret && !secret.startsWith(mode === "live" ? "sk_live_" : "sk_test_"))
      return res.status(400).json({ error: `Secret key passer ikke til ${mode === "live" ? "live" : "test"}-tilstand` });
    if (webhookSecret && !webhookSecret.startsWith("whsec_"))
      return res.status(400).json({ error: "Webhook secret skal begynde med whsec_" });
    await query("INSERT INTO payment_integrations(id) VALUES(1) ON CONFLICT(id) DO NOTHING");
    const result = await query(
      `UPDATE payment_integrations SET provider='Stripe',mode=$1,publishable_key=$2,
       secret_key_encrypted=CASE WHEN $3::text IS NULL THEN secret_key_encrypted ELSE $3 END,
       webhook_secret_encrypted=CASE WHEN $4::text IS NULL THEN webhook_secret_encrypted ELSE $4 END,
       currency='dkk',enabled=$5,status='Konfigureret',updated_by=$6,updated_at=now()
       WHERE id=1 RETURNING id,provider,mode,publishable_key,currency,enabled,status,account_name,last_tested_at,
       (secret_key_encrypted IS NOT NULL) has_secret_key,(webhook_secret_encrypted IS NOT NULL) has_webhook_secret,updated_at`,
      [mode, publishableKey, secret ? encryptCredential(secret) : null, webhookSecret ? encryptCredential(webhookSecret) : null, !!req.body.enabled, req.user!.id],
    );
    res.json(result.rows[0]);
  },
);
app.post(
  "/api/payment-integration/validate",
  requireAuth,
  requirePermission("finance.settings"),
  async (_req, res) => {
    try {
      const { stripe } = await activeStripeConfiguration(false);
      const account = await stripe.accounts.retrieve();
      const accountName = account.business_profile?.name || account.settings?.dashboard?.display_name || account.id;
      const result = await query(
        "UPDATE payment_integrations SET status='Forbindelsen virker',account_name=$1,last_tested_at=now(),updated_at=now() WHERE id=1 RETURNING status,account_name,last_tested_at",
        [accountName],
      );
      res.json(result.rows[0]);
    } catch (error: any) {
      await query("UPDATE payment_integrations SET status='Forbindelsen fejlede',last_tested_at=now(),updated_at=now() WHERE id=1");
      res.status(400).json({ error: `Stripe kunne ikke forbindes: ${error.message}` });
    }
  },
);

app.get(
  "/api/freight-integration",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    await query(
      "INSERT INTO freight_integrations(id) VALUES(1) ON CONFLICT(id) DO NOTHING",
    );
    const r = await query(
      "SELECT id,provider,base_url,username,gls_customer_id,gls_contact_id,default_carrier,default_service,label_price,enabled,status,last_tested_at,(credential_encrypted IS NOT NULL) has_credential,updated_at FROM freight_integrations WHERE id=1",
    );
    res.json(r.rows[0]);
  },
);
app.put(
  "/api/freight-integration",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    const b = req.body,
      providers = ["Manuel", "Shipmondo", "GLS direkte"];
    if (!providers.includes(b.provider))
      return res
        .status(400)
        .json({ error: "Vælg Manuel, Shipmondo eller GLS direkte" });
    const credential = b.credential?.trim()
      ? encryptCredential(b.credential.trim())
      : null;
    await query(
      "INSERT INTO freight_integrations(id) VALUES(1) ON CONFLICT(id) DO NOTHING",
    );
    const r = await query(
      "UPDATE freight_integrations SET provider=$1,base_url=$2,username=$3,credential_encrypted=CASE WHEN $4::text IS NULL THEN credential_encrypted ELSE $4 END,default_carrier=$5,default_service=$6,label_price=$7,enabled=$8,gls_customer_id=$9,gls_contact_id=$10,status='Konfigureret',updated_by=$11,updated_at=now() WHERE id=1 RETURNING id,provider,base_url,username,gls_customer_id,gls_contact_id,default_carrier,default_service,label_price,enabled,status,last_tested_at,(credential_encrypted IS NOT NULL) has_credential,updated_at",
      [
        b.provider,
        b.provider === "GLS direkte"
          ? cleanValue(b.base_url) || "https://api.gls.dk/ws"
          : cleanValue(b.base_url),
        cleanValue(b.username),
        credential,
        b.default_carrier || "GLS",
        cleanValue(b.default_service),
        Number(b.label_price || 0),
        !!b.enabled,
        cleanValue(b.gls_customer_id),
        cleanValue(b.gls_contact_id),
        req.user!.id,
      ],
    );
    res.json(r.rows[0]);
  },
);
app.post(
  "/api/freight-integration/validate",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    const found = await query("SELECT * FROM freight_integrations WHERE id=1");
    if (!found.rowCount)
      return res.status(400).json({ error: "Gem fragtopsætningen først" });
    const f = found.rows[0],
      missing = f.provider === "Manuel" ? [] : f.provider === "GLS direkte"
        ? [!f.username && "GLS-brugernavn", !f.credential_encrypted && "GLS-adgangskode", !f.gls_customer_id && "GLS-kundenr.", !f.gls_contact_id && "GLS-kontakt-id"].filter(Boolean)
        : [!f.base_url && "API-adresse", !f.credential_encrypted && "API-nøgle"].filter(Boolean);
    const status = missing.length
      ? `Mangler: ${missing.join(", ")}`
      : f.provider === "Manuel"
        ? "Manuel forsendelse klar"
        : f.provider === "GLS direkte" ? "Klar til automatisk GLS-label" : "Klar til leverandørconnector";
    const r = await query(
      "UPDATE freight_integrations SET status=$1,last_tested_at=now(),updated_at=now() WHERE id=1 RETURNING status,last_tested_at",
      [status],
    );
    res.json(r.rows[0]);
  },
);

app.get(
  "/api/accounting-integrations",
  requireAuth,
  requirePermission("finance.settings"),
  async (req, res) => {
    const r = await query(
      "SELECT id,provider,display_name,base_url,tenant_id,customer_group_number,payment_terms_number,layout_number,vat_zone_number,service_product_number,parts_product_number,freight_product_number,send_by,enabled,status,last_tested_at,(credential_encrypted IS NOT NULL) has_app_secret,(agreement_grant_encrypted IS NOT NULL) has_agreement_grant,created_at,updated_at FROM accounting_integrations ORDER BY enabled DESC,display_name",
    );
    res.json(r.rows);
  },
);
app.post(
  "/api/accounting-integrations",
  requireAuth,
  requirePermission("finance.settings"),
  async (req, res) => {
    const b = req.body,
      providers = ["e-conomic", "Navision", "Billy", "Dinero", "Anden"];
    if (!providers.includes(b.provider) || !b.display_name?.trim())
      return res
        .status(400)
        .json({ error: "Vælg økonomisystem og angiv et navn" });
    const credential = (b.app_secret_token || b.credential)?.trim()
        ? encryptCredential(String(b.app_secret_token || b.credential).trim())
        : null,
      agreementGrant = b.agreement_grant_token?.trim()
        ? encryptCredential(b.agreement_grant_token.trim())
        : null;
    const r = await query(
      "INSERT INTO accounting_integrations(provider,display_name,base_url,tenant_id,credential_encrypted,agreement_grant_encrypted,customer_group_number,payment_terms_number,layout_number,vat_zone_number,service_product_number,parts_product_number,freight_product_number,send_by,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id,provider,display_name,base_url,tenant_id,customer_group_number,payment_terms_number,layout_number,vat_zone_number,service_product_number,parts_product_number,freight_product_number,send_by,enabled,status,(credential_encrypted IS NOT NULL) has_app_secret,(agreement_grant_encrypted IS NOT NULL) has_agreement_grant,created_at,updated_at",
      [
        b.provider,
        b.display_name.trim(),
        b.provider === "e-conomic" ? economicBaseUrl(b.base_url) : cleanValue(b.base_url),
        cleanValue(b.tenant_id),
        credential,
        agreementGrant,
        Number(b.customer_group_number) || null,
        Number(b.payment_terms_number) || null,
        Number(b.layout_number) || null,
        Number(b.vat_zone_number) || 1,
        cleanValue(b.service_product_number),
        cleanValue(b.parts_product_number),
        cleanValue(b.freight_product_number),
        ["none", "Email", "ean"].includes(b.send_by) ? b.send_by : "none",
        req.user!.id,
      ],
    );
    res.status(201).json(r.rows[0]);
  },
);
app.patch(
  "/api/accounting-integrations/:id",
  requireAuth,
  requirePermission("finance.settings"),
  async (req, res) => {
    const b = req.body,
      providers = ["e-conomic", "Navision", "Billy", "Dinero", "Anden"];
    if (b.provider && !providers.includes(b.provider))
      return res.status(400).json({ error: "Ukendt økonomisystem" });
    const credential = (b.app_secret_token || b.credential)?.trim()
        ? encryptCredential(String(b.app_secret_token || b.credential).trim())
        : null,
      agreementGrant = b.agreement_grant_token?.trim()
        ? encryptCredential(b.agreement_grant_token.trim())
        : null;
    const r = await query(
      "UPDATE accounting_integrations SET provider=COALESCE($1,provider),display_name=COALESCE(NULLIF($2,''),display_name),base_url=$3,tenant_id=$4,credential_encrypted=CASE WHEN $5::text IS NULL THEN credential_encrypted ELSE $5 END,agreement_grant_encrypted=CASE WHEN $6::text IS NULL THEN agreement_grant_encrypted ELSE $6 END,customer_group_number=$7,payment_terms_number=$8,layout_number=$9,vat_zone_number=$10,service_product_number=$11,parts_product_number=$12,freight_product_number=$13,send_by=$14,status='Konfigureret',updated_at=now() WHERE id=$15 RETURNING id,provider,display_name,base_url,tenant_id,customer_group_number,payment_terms_number,layout_number,vat_zone_number,service_product_number,parts_product_number,freight_product_number,send_by,enabled,status,last_tested_at,(credential_encrypted IS NOT NULL) has_app_secret,(agreement_grant_encrypted IS NOT NULL) has_agreement_grant,created_at,updated_at",
      [
        b.provider || null,
        b.display_name ?? null,
        b.provider === "e-conomic" ? economicBaseUrl(b.base_url) : cleanValue(b.base_url),
        cleanValue(b.tenant_id),
        credential,
        agreementGrant,
        Number(b.customer_group_number) || null,
        Number(b.payment_terms_number) || null,
        Number(b.layout_number) || null,
        Number(b.vat_zone_number) || 1,
        cleanValue(b.service_product_number),
        cleanValue(b.parts_product_number),
        cleanValue(b.freight_product_number),
        ["none", "Email", "ean"].includes(b.send_by) ? b.send_by : "none",
        Number(req.params.id),
      ],
    );
    if (!r.rowCount)
      return res.status(404).json({ error: "Integrationen findes ikke" });
    res.json(r.rows[0]);
  },
);
app.post(
  "/api/accounting-integrations/:id/activate",
  requireAuth,
  requirePermission("finance.settings"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const candidate = await client.query(
        "SELECT provider,status FROM accounting_integrations WHERE id=$1 FOR UPDATE",
        [Number(req.params.id)],
      );
      if (!candidate.rowCount) throw new Error("Integrationen findes ikke");
      if (candidate.rows[0].provider === "e-conomic" && !String(candidate.rows[0].status || "").startsWith("Forbundet til "))
        throw new Error("Kontrollér e-conomic-forbindelsen før den aktiveres");
      await client.query(
        "UPDATE accounting_integrations SET enabled=false,updated_at=now() WHERE enabled",
      );
      const r = await client.query(
        "UPDATE accounting_integrations SET enabled=true,updated_at=now() WHERE id=$1 RETURNING id",
        [Number(req.params.id)],
      );
      await client.query("COMMIT");
      res.status(204).end();
    } catch (e) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: (e as Error).message });
    } finally {
      client.release();
    }
  },
);
app.post(
  "/api/accounting-integrations/:id/validate",
  requireAuth,
  requirePermission("finance.settings"),
  async (req, res) => {
    const found = await query(
      "SELECT * FROM accounting_integrations WHERE id=$1",
      [Number(req.params.id)],
    );
    if (!found.rowCount)
      return res.status(404).json({ error: "Integrationen findes ikke" });
    const x = found.rows[0];
    if (x.provider !== "e-conomic") {
      const missing = [!x.base_url && "API-adresse", !x.tenant_id && "Firma-/organisations-ID", !x.credential_encrypted && "API-nøgle"].filter(Boolean),
        status = missing.length ? `Mangler: ${missing.join(", ")}` : "Konfigureret - connector mangler";
      const r = await query("UPDATE accounting_integrations SET status=$1,last_tested_at=now(),updated_at=now() WHERE id=$2 RETURNING id,status,last_tested_at", [status, x.id]);
      return res.json(r.rows[0]);
    }
    const missing = [
      !x.credential_encrypted && "App Secret Token",
      !x.agreement_grant_encrypted && "Agreement Grant Token",
      !x.customer_group_number && "kundegruppe",
      !x.payment_terms_number && "betalingsbetingelse",
      !x.layout_number && "fakturalayout",
      !x.service_product_number && "varenr. til ydelser",
      !x.parts_product_number && "varenr. til reservedele",
      !x.freight_product_number && "varenr. til fragt",
    ].filter(Boolean);
    if (missing.length) {
      const status = `Mangler: ${missing.join(", ")}`;
      const r = await query("UPDATE accounting_integrations SET status=$1,last_tested_at=now(),updated_at=now() WHERE id=$2 RETURNING id,status,last_tested_at", [status, x.id]);
      return res.status(400).json({ error: status, ...r.rows[0] });
    }
    try {
      const [agreement] = await Promise.all([
        economicRequest(x, "/self"),
        economicRequest(x, `/customer-groups/${x.customer_group_number}`),
        economicRequest(x, `/payment-terms/${x.payment_terms_number}`),
        economicRequest(x, `/layouts/${x.layout_number}`),
        economicRequest(x, `/vat-zones/${Number(x.vat_zone_number || 1)}`),
        economicRequest(x, `/products/${encodeURIComponent(x.service_product_number)}`),
        economicRequest(x, `/products/${encodeURIComponent(x.parts_product_number)}`),
        economicRequest(x, `/products/${encodeURIComponent(x.freight_product_number)}`),
      ]);
      const accountName = agreement?.company?.name || agreement?.agreementNumber || "e-conomic-aftale";
      if (economicSendBy(x.send_by) === "EAN" && agreement?.canSendElectronicInvoice === false)
        throw new Error("Aftalen kan ikke sende elektroniske fakturaer (EAN/NemHandel). Vælg en anden afsendelse eller aktivér det i e-conomic.");
      const r = await query("UPDATE accounting_integrations SET status=$1,tenant_id=COALESCE($2,tenant_id),last_tested_at=now(),updated_at=now() WHERE id=$3 RETURNING id,status,tenant_id,last_tested_at", [`Forbundet til ${accountName}`, String(agreement?.agreementNumber || "") || null, x.id]);
      res.json(r.rows[0]);
    } catch (error: any) {
      await query("UPDATE accounting_integrations SET status='Forbindelsen fejlede',last_tested_at=now(),updated_at=now() WHERE id=$1", [x.id]);
      res.status(400).json({ error: `e-conomic kunne ikke forbindes: ${error.message}` });
    }
  },
);

app.get(
  "/api/email-settings",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    const r = await query(
      "SELECT id,smtp_host,smtp_port,encryption,username,from_name,from_email,reply_to,enabled,status,last_tested_at,(password_encrypted IS NOT NULL) has_password,updated_at FROM email_settings WHERE id=1",
    );
    res.json(
      r.rows[0] || {
        id: 1,
        smtp_port: 587,
        encryption: "starttls",
        enabled: false,
        status: "Ikke konfigureret",
        has_password: false,
      },
    );
  },
);
app.put(
  "/api/email-settings",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    const b = req.body,
      encryptions = ["ssl_tls", "starttls", "none"];
    if (
      !encryptions.includes(b.encryption) ||
      Number(b.smtp_port) < 1 ||
      Number(b.smtp_port) > 65535
    )
      return res
        .status(400)
        .json({ error: "Port eller kryptering er ugyldig" });
    const password = b.password?.trim() ? encryptCredential(b.password) : null;
    const r = await query(
      `INSERT INTO email_settings(id,smtp_host,smtp_port,encryption,username,password_encrypted,from_name,from_email,reply_to,enabled,status,updated_by) VALUES(1,$1,$2,$3,$4,$5,$6,$7,$8,$9,'Konfigureret',$10) ON CONFLICT(id) DO UPDATE SET smtp_host=excluded.smtp_host,smtp_port=excluded.smtp_port,encryption=excluded.encryption,username=excluded.username,password_encrypted=CASE WHEN $5::text IS NULL THEN email_settings.password_encrypted ELSE $5 END,from_name=excluded.from_name,from_email=excluded.from_email,reply_to=excluded.reply_to,enabled=excluded.enabled,status='Konfigureret',updated_by=excluded.updated_by,updated_at=now() RETURNING id,smtp_host,smtp_port,encryption,username,from_name,from_email,reply_to,enabled,status,last_tested_at,(password_encrypted IS NOT NULL) has_password,updated_at`,
      [
        cleanValue(b.smtp_host),
        Number(b.smtp_port),
        b.encryption,
        cleanValue(b.username),
        password,
        cleanValue(b.from_name),
        cleanValue(b.from_email),
        cleanValue(b.reply_to),
        !!b.enabled,
        req.user!.id,
      ],
    );
    res.json(r.rows[0]);
  },
);
app.post(
  "/api/email-settings/validate",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    try {
      const { transport } = await configuredMailTransport();
      await transport.verify();
      const r = await query(
        "UPDATE email_settings SET status='Forbindelse godkendt',last_tested_at=now(),updated_at=now() WHERE id=1 RETURNING status,last_tested_at",
      );
      res.json(r.rows[0]);
    } catch (e: any) {
      await query(
        "UPDATE email_settings SET status=$1,last_tested_at=now(),updated_at=now() WHERE id=1",
        [`Fejl: ${String(e.message).slice(0, 180)}`],
      );
      res.status(400).json({ error: e.message });
    }
  },
);

app.get("/api/communication-templates",requireAuth,requirePermission("settings.manage"),async(_req,res)=>{
  const r=await query("SELECT t.*,COALESCE((SELECT count(*) FROM communication_deliveries d WHERE d.template_id=t.id),0)::int delivery_count,COALESCE((SELECT count(*) FROM communication_deliveries d WHERE d.template_id=t.id AND d.status='Afsendt'),0)::int sent_count FROM communication_templates t GROUP BY t.id ORDER BY t.active DESC,t.name");
  res.json(r.rows.map((x:any)=>({...x,trigger_events:String(x.trigger_events||'').split(',').filter(Boolean),source_types:String(x.source_types||'Alle').split(',').filter(Boolean)})));
});
app.post("/api/communication-templates",requireAuth,requirePermission("settings.manage"),async(req,res)=>{
  const b=req.body,channel=b.channel==="SMS"?"SMS":"E-mail",events=Array.isArray(b.trigger_events)?b.trigger_events.filter((x:any)=>templateTriggers.includes(x)):[],sources=Array.isArray(b.source_types)?b.source_types.filter((x:any)=>["Alle","Online kunde","Walk-in","Partner"].includes(x)):[];
  if(!String(b.name||'').trim()||!String(b.body||'').trim()||!events.length)return res.status(400).json({error:"Navn, beskedtekst og mindst én hændelse er påkrævet"});
  if(channel==="E-mail"&&!String(b.subject||'').trim())return res.status(400).json({error:"E-mailskabeloner skal have et emne"});
  const r=await query("INSERT INTO communication_templates(name,channel,subject,body,trigger_events,source_types,active,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",[String(b.name).trim(),channel,b.subject||null,String(b.body).trim(),events.join(','),(sources.length?sources:["Alle"]).join(','),b.active!==false,req.user!.id]);await query("UPDATE communication_templates SET subject_en=$1,body_en=$2 WHERE id=$3",[String(b.subject_en||"").trim()||null,String(b.body_en||"").trim()||null,r.rows[0].id]);res.status(201).json({...r.rows[0],subject_en:String(b.subject_en||"").trim()||null,body_en:String(b.body_en||"").trim()||null});
});
app.patch("/api/communication-templates/:id",requireAuth,requirePermission("settings.manage"),async(req,res)=>{
  const b=req.body,events=Array.isArray(b.trigger_events)?b.trigger_events.filter((x:any)=>templateTriggers.includes(x)):null,sources=Array.isArray(b.source_types)?b.source_types.filter((x:any)=>["Alle","Online kunde","Walk-in","Partner"].includes(x)):null;
  if(events&&!events.length)return res.status(400).json({error:"Vælg mindst én hændelse"});
  const r=await query("UPDATE communication_templates SET name=COALESCE(NULLIF($1,''),name),channel=COALESCE($2,channel),subject=CASE WHEN $3::boolean THEN $4 ELSE subject END,body=COALESCE(NULLIF($5,''),body),trigger_events=COALESCE($6,trigger_events),source_types=COALESCE($7,source_types),active=COALESCE($8,active),updated_at=now() WHERE id=$9 RETURNING *",[b.name||null,b.channel||null,Object.prototype.hasOwnProperty.call(b,'subject'),b.subject||null,b.body||null,events?.join(',')||null,sources?(sources.length?sources:["Alle"]).join(','):null,b.active??null,Number(req.params.id)]);
  if(!r.rowCount)return res.status(404).json({error:"Skabelonen findes ikke"});if(Object.prototype.hasOwnProperty.call(b,"subject_en")||Object.prototype.hasOwnProperty.call(b,"body_en")){const en=await query("UPDATE communication_templates SET subject_en=$1,body_en=$2 WHERE id=$3 RETURNING *",[String(b.subject_en||"").trim()||null,String(b.body_en||"").trim()||null,r.rows[0].id]);return res.json(en.rows[0]);}res.json(r.rows[0]);
});

app.get(
  "/api/invoices",
  requireAuth,
  requirePermission("finance.view"),
  async (req, res) => {
    const status = String(req.query.status || "");
    const r = await query(
      `SELECT i.*,a.serial_number,a.task,a.payment_type,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,u.name created_by_name,ctrl.name controlled_by_name,ai.provider accounting_provider,ai.display_name accounting_name,COALESCE((SELECT json_agg(l ORDER BY l.id) FROM invoice_lines l WHERE l.invoice_id=i.id),'[]'::json) lines FROM invoices i JOIN activities a ON a.id=i.activity_id LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=i.created_by LEFT JOIN users ctrl ON ctrl.id=i.controlled_by LEFT JOIN accounting_integrations ai ON ai.id=i.accounting_integration_id WHERE ($1='' OR i.status=$1)${andStoreScope(req.user)} ORDER BY i.created_at DESC`,
      [status],
    );
    res.json(r.rows);
  },
);
app.get(
  "/api/invoice-candidates",
  requireAuth,
  requirePermission("finance.view"),
  async (_req, res) => {
    const r = await query(
      `SELECT a.id,a.serial_number,a.task,a.payment_type,COALESCE(NULLIF(a.invoice_customer_name,''),NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,a.labor_hours,COALESCE(a.flat_rate_price,0) flat_rate_price,(SELECT COALESCE(sum(p.quantity*p.unit_price),0) FROM parts p WHERE p.activity_id=a.id AND p.status IN ('Reserveret','Del modtaget','Klar til montering','Forbrugt','Udleveret','Ydelse'))::numeric parts_total,(SELECT q.id FROM quotes q WHERE q.activity_id=a.id AND q.active_for_billing AND q.status IN ('Accepteret','Afvist') ORDER BY q.responded_at DESC NULLS LAST,q.id DESC LIMIT 1) accepted_quote_id,(SELECT COALESCE(sum(l.quantity*l.unit_price),0) FROM quotes q JOIN quote_lines l ON l.quote_id=q.id WHERE q.activity_id=a.id AND q.active_for_billing AND ((q.status='Accepteret' AND l.outcome_section='accepted') OR (q.status='Afvist' AND l.outcome_section='rejected')))::numeric accepted_quote_total FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE NOT EXISTS(SELECT 1 FROM invoices i WHERE i.activity_id=a.id AND i.invoice_type='Faktura') ORDER BY a.updated_at DESC`,
    );
    res.json(r.rows);
  },
);
app.post(
  "/api/invoices",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const b = req.body,
      client = await pool.connect();
    try {
      await client.query("BEGIN");
      const activity = (
        await client.query(
          "SELECT a.*,COALESCE(NULLIF(a.invoice_customer_name,''),NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') bill_name,COALESCE(a.invoice_street,c.street) bill_street,COALESCE(a.invoice_postal_code,c.postal_code) bill_postal,COALESCE(a.invoice_city,c.city) bill_city FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE a.id=$1",
          [Number(b.activity_id)],
        )
      ).rows[0];
      if (!activity) throw new Error("Aktiviteten findes ikke");
      const exists = await client.query(
        "SELECT id FROM invoices WHERE activity_id=$1 AND invoice_type='Faktura'",
        [activity.id],
      );
      if (exists.rowCount)
        throw new Error("Aktiviteten har allerede en faktura");
      let lines: any[] = [];
      if (b.quote_id) {
        const quote = await client.query(
          "SELECT * FROM quotes WHERE id=$1 AND activity_id=$2 AND active_for_billing AND status IN ('Accepteret','Afvist')",
          [Number(b.quote_id), activity.id],
        );
        if (!quote.rowCount)
          throw new Error("Det valgte prisoverslag er ikke besvaret eller er erstattet");
        lines = (
          await client.query(
            "SELECT l.line_type,l.description,l.quantity,l.unit_price,$2::numeric vat_rate FROM quotes q JOIN quote_lines l ON l.quote_id=q.id WHERE q.activity_id=$1 AND q.active_for_billing AND ((q.status='Accepteret' AND l.outcome_section='accepted') OR (q.status='Afvist' AND l.outcome_section='rejected')) ORDER BY q.id,l.id",
            [activity.id, Number(b.vat_rate ?? 25)],
          )
        ).rows;
      } else {
        const hours = Number(b.labor_hours || activity.labor_hours || 0),
          rate = Number(b.labor_rate || 895);
        if (hours > 0)
          lines.push({
            line_type: "Arbejde",
            description: "Teknikerarbejde",
            quantity: hours,
            unit_price: rate,
            vat_rate: Number(b.vat_rate ?? 25),
          });
        const supplied = await client.query(
          "SELECT CASE WHEN type='freight_label' THEN 'Fragt' WHEN status='Ydelse' THEN 'Ydelse' ELSE 'Reservedel' END line_type,description,quantity,unit_price,$2::numeric vat_rate FROM parts WHERE activity_id=$1 AND status IN ('Reserveret','Del modtaget','Klar til montering','Forbrugt','Udleveret','Ydelse') ORDER BY id",
          [activity.id, Number(b.vat_rate ?? 25)],
        );
        lines.push(...supplied.rows);
        if (!lines.length && Number(activity.flat_rate_price) > 0)
          lines.push({
            line_type: "Fast pris",
            description: "Aftalt fast pris",
            quantity: 1,
            unit_price: Number(activity.flat_rate_price),
            vat_rate: Number(b.vat_rate ?? 25),
          });
      }
      const freightCharges = (
        await client.query(
          "SELECT 'Fragt' line_type,description,quantity,unit_price,$2::numeric vat_rate FROM parts WHERE activity_id=$1 AND type='freight_label' AND status='Ydelse' ORDER BY id",
          [activity.id, Number(b.vat_rate ?? 25)],
        )
      ).rows;
      for (const charge of freightCharges)
        if (!lines.some((line) => line.description === charge.description)) lines.push(charge);
      if (!lines.length) throw new Error("Der er ingen fakturerbare linjer");
      const subtotal = lines.reduce(
          (n, l) => n + Number(l.quantity) * Number(l.unit_price),
          0,
        ),
        total = lines.reduce(
          (n, l) =>
            n +
            Number(l.quantity) *
              Number(l.unit_price) *
              (1 + Number(l.vat_rate) / 100),
          0,
        ),
        vatAmount = total - subtotal,
        vatRate = subtotal
          ? (vatAmount / subtotal) * 100
          : Number(b.vat_rate ?? 25);
      const seq = await client.query(
        "SELECT nextval('invoices_id_seq')::int id",
      );
      const active = await client.query(
          "SELECT id FROM accounting_integrations WHERE enabled LIMIT 1",
        ),
        id = seq.rows[0].id,
        number =
          b.invoice_number ||
          `F-${new Date().getFullYear()}-${String(id).padStart(5, "0")}`;
      const invoice = await client.query(
        "INSERT INTO invoices(id,invoice_number,activity_id,labor_hours,labor_rate,parts_total,subtotal,vat_rate,total,status,note,created_by,accounting_integration_id,source_quote_id,due_date,payment_terms,bill_to_name,bill_to_street,bill_to_postal_code,bill_to_city) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'Kladde',$10,$11,$12,$13,COALESCE($14::date,CURRENT_DATE+14),$15,$16,$17,$18,$19) RETURNING *",
        [
          id,
          number,
          activity.id,
          Number(b.labor_hours || activity.labor_hours || 0),
          Number(b.labor_rate || 895),
          lines
            .filter((l) => l.line_type === "Reservedel")
            .reduce((n, l) => n + Number(l.quantity) * Number(l.unit_price), 0),
          subtotal,
          vatRate,
          total,
          b.note || null,
          req.user!.id,
          active.rows[0]?.id || null,
          b.quote_id || null,
          b.due_date || new Date(Date.now() + company().payment_terms_days * 86400000).toISOString().slice(0, 10),
          b.payment_terms || `${company().payment_terms_days} dage netto`,
          activity.bill_name,
          activity.bill_street,
          activity.bill_postal,
          activity.bill_city,
        ],
      );
      for (const line of lines)
        await client.query(
          "INSERT INTO invoice_lines(invoice_id,line_type,description,quantity,unit_price,vat_rate) VALUES($1,$2,$3,$4,$5,$6)",
          [
            id,
            line.line_type,
            line.description,
            line.quantity,
            line.unit_price,
            line.vat_rate,
          ],
        );
      await client.query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
        [
          activity.id,
          `Fakturagrundlag oprettet · ${number}`,
          `${lines.length} linjer · ${total.toFixed(2)} DKK`,
          JSON.stringify({ invoice_id: id }),
          req.user!.id,
        ],
      );
      await client.query("COMMIT");
      res.status(201).json(invoice.rows[0]);
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);
app.patch(
  "/api/invoices/:id",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const found = await query("SELECT * FROM invoices WHERE id=$1", [
      Number(req.params.id),
    ]);
    if (!found.rowCount)
      return res.status(404).json({ error: "Fakturaen findes ikke" });
    const old = found.rows[0],
      status = req.body.status,
      transitions: Record<string, string[]> = {
        Kladde: ["Kladde", "Klar til kontrol"],
        "Klar til kontrol": ["Kladde", "Kontrolleret"],
        Kontrolleret: ["Kladde", "Faktureret"],
        Faktureret: ["Faktureret"],
        Krediteret: ["Krediteret"],
      };
    if (old.accounting_status === "Planlagt til e-conomic")
      return res.status(409).json({ error: "Annuller nedtællingen og genåbn fakturaen før status ændres" });
    if (!(transitions[old.status] || []).includes(status))
      return res
        .status(400)
        .json({
          error: `Fakturaen kan ikke ændres fra ${old.status} til ${status}`,
        });
    const r = await query(
      "UPDATE invoices SET status=$1,controlled_by=CASE WHEN $1 IN ('Kontrolleret','Faktureret') THEN $2 WHEN $1='Kladde' THEN NULL ELSE controlled_by END,invoiced_at=CASE WHEN $1='Faktureret' THEN now() ELSE invoiced_at END,updated_at=now() WHERE id=$3 RETURNING *",
      [status, req.user!.id, Number(req.params.id)],
    );
    await query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
      [
        old.activity_id,
        `Faktura ${old.invoice_number} · ${status}`,
        req.body.note || null,
        JSON.stringify({ invoice_id: old.id, from: old.status, to: status }),
        req.user!.id,
      ],
    );
    res.json(r.rows[0]);
  },
);
// Overfører en kontrolleret faktura eller kreditnota til e-conomic som fakturakladde (REST: POST /invoices/drafts).
// e-conomic har ingen særskilt kreditnota: en kreditnota er en faktura med negative linjer (negativt antal).
async function exportInvoiceToEconomic(invoiceId: number, actorId?: number | null) {
  const invoice = (
    await query(
          `SELECT i.*,a.customer_id,a.customer_name_snapshot,a.company_name,a.customer_vat_number,a.customer_ean_number,
           a.customer_email,a.customer_phone,a.contact_name,a.street,a.postal_code,a.city,a.serial_number,a.task,
           c.name customer_name,c.vat_number,c.contact_name customer_contact_name,c.email,c.phone,c.street customer_street,c.postal_code customer_postal_code,
           c.city customer_city,c.country,c.economic_customer_number,
           p.invoice_number parent_invoice_number,p.external_invoice_id parent_external_invoice_id,p.accounting_status parent_accounting_status,
           COALESCE((SELECT json_agg(l ORDER BY l.id) FROM invoice_lines l WHERE l.invoice_id=i.id),'[]'::json) lines
           FROM invoices i JOIN activities a ON a.id=i.activity_id LEFT JOIN customers c ON c.id=a.customer_id
           LEFT JOIN invoices p ON p.id=i.parent_invoice_id WHERE i.id=$1`,
          [invoiceId],
        )
  ).rows[0];
  if (!invoice) throw new Error("Fakturaen findes ikke");
  const isCredit = invoice.invoice_type === "Kreditnota";
  if (!["Faktura", "Kreditnota"].includes(invoice.invoice_type)) throw new Error("Ukendt fakturatype");
  if (invoice.status !== "Kontrolleret") throw new Error("Fakturagrundlaget er genåbnet eller ikke længere kontrolleret");
  if (invoice.external_invoice_id) throw new Error(`Fakturaen er allerede overført til e-conomic som ${invoice.external_invoice_id}`);
  const lines = (invoice.lines || []).filter((l: any) => Number(l.quantity) !== 0);
  if (!lines.length) throw new Error("Fakturaen har ingen linjer");
  if (isCredit ? lines.some((l: any) => Number(l.quantity) * Number(l.unit_price) > 0) : lines.some((l: any) => Number(l.quantity) * Number(l.unit_price) < 0))
    throw new Error(isCredit ? "En kreditnota må kun have negative linjer" : "En faktura må ikke have negative linjer – brug en kreditnota");
  const integration = await activeEconomicIntegration();
  if (invoice.accounting_integration_id && Number(invoice.accounting_integration_id) !== Number(integration.id))
    throw new Error("Aktiv e-conomic-forbindelse er ændret i nedtællingsperioden");
  const sendBy = economicSendBy(integration.send_by);
  const customer = await ensureEconomicCustomer(integration, invoice);
  if (!customer?.customerNumber) throw new Error("e-conomic returnerede intet kundenummer");
  const recipientEan = String(invoice.customer_ean_number || "").replace(/\D/g, "");
  if (sendBy === "EAN" && !/^\d{13}$/.test(recipientEan))
    throw new Error("EAN-afsendelse kræver et gyldigt EAN-nummer på 13 cifre på sagen");
  const contact = sendBy === "EAN"
    ? await ensureEconomicContact(integration, Number(customer.customerNumber), invoice)
    : null;
  const productNumber = (lineType: string) =>
    String(lineType === "Fragt"
      ? integration.freight_product_number
      : ["Reservedel", "Vare", "Del"].includes(lineType)
        ? integration.parts_product_number
        : integration.service_product_number).slice(0, 25);
  const reference = isCredit
    ? `CSM sag #${invoice.activity_id} · ${invoice.invoice_number} krediterer ${invoice.parent_invoice_number || "faktura"}${invoice.parent_accounting_status === "Bogført i e-conomic" && invoice.parent_external_invoice_id ? ` (e-conomic nr. ${invoice.parent_external_invoice_id})` : ""}`
    : `CSM sag #${invoice.activity_id} · ${invoice.invoice_number}`;
  const body = {
    date: economicToday(),
    currency: "DKK",
    customer: { customerNumber: Number(customer.customerNumber) },
    paymentTerms: { paymentTermsNumber: Number(integration.payment_terms_number) },
    layout: { layoutNumber: Number(integration.layout_number) },
    recipient: {
      name: String(invoice.bill_to_name || invoice.company_name || invoice.customer_name || customer.name || "Kunde").slice(0, 250),
      address: economicText(invoice.bill_to_street || invoice.street || invoice.customer_street, 250),
      zip: economicText(invoice.bill_to_postal_code || invoice.postal_code || invoice.customer_postal_code, 50),
      city: economicText(invoice.bill_to_city || invoice.city || invoice.customer_city, 250),
      country: economicText(invoice.country || "Danmark", 50),
      vatZone: { vatZoneNumber: Number(integration.vat_zone_number || 1) },
      ean: recipientEan && /^\d{13}$/.test(recipientEan) ? recipientEan : undefined,
      nemHandelType: sendBy === "EAN" ? "ean" : undefined,
      attention: contact?.customerContactNumber
        ? { customerContactNumber: Number(contact.customerContactNumber) }
        : undefined,
    },
    references: {
      other: reference.slice(0, 250),
      customerContact: contact?.customerContactNumber
        ? { customerContactNumber: Number(contact.customerContactNumber) }
        : undefined,
    },
    notes: {
      heading: `${isCredit ? "Kreditnota" : "Reparation"} · sag #${invoice.activity_id}`.slice(0, 250),
      textLine1: economicText(isCredit ? `${invoice.note || `Kreditering af ${invoice.parent_invoice_number || "faktura"}`}${invoice.serial_number ? ` · ${invoice.serial_number}` : ""}` : invoice.serial_number || invoice.task, 1000),
    },
    lines: lines.map((line: any, index: number) => ({
      lineNumber: index + 1,
      sortKey: index + 1,
      product: { productNumber: productNumber(line.line_type) },
      description: String(line.description || line.line_type).slice(0, 2500),
      // Kreditnota: negativt antal og positiv stykpris – sådan bogfører e-conomic en kreditnota.
      quantity: economicMoney(line.quantity),
      unitNetPrice: economicMoney(Math.abs(Number(line.unit_price))) * (Number(line.unit_price) < 0 ? -1 : 1),
      discountPercentage: 0,
    })),
  };
  // Samme indhold → samme nøgle, så et genforsøg efter netværksfejl ikke laver en dobbelt kladde.
  const idemBase = `csm-${isCredit ? "credit" : "invoice"}-${invoice.id}-draft-${crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 16)}`;
  const createDraft = async (key: string) => {
    const meta: { fromCache?: boolean } = {};
    const created = await economicRequest(integration, "/invoices/drafts", { method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(body) }, meta);
    return { created, fromCache: !!meta.fromCache };
  };
  let { created: draft, fromCache } = await createDraft(idemBase);
  if (fromCache && draft?.draftInvoiceNumber) {
    // e-conomic genbruger svaret i en time. Er kladden slettet i mellemtiden, laves en ny.
    try {
      await economicRequest(integration, `/invoices/drafts/${Number(draft.draftInvoiceNumber)}`);
    } catch (error: any) {
      if (!(error instanceof EconomicApiError && error.status === 404)) throw error;
      ({ created: draft } = await createDraft(`${idemBase}-${Date.now()}`));
    }
  }
  if (!draft?.draftInvoiceNumber) throw new Error("e-conomic returnerede intet kladdenummer");
  // Momsen beregnes i e-conomic ud fra varenes varegruppe og momszonen. Passer totalen ikke med CSM, slettes kladden igen.
  const expected = economicMoney(invoice.total), actual = economicMoney(draft.grossAmount);
  if (draft.grossAmount != null && Math.abs(expected - actual) > 0.05 + 0.01 * lines.length) {
    try { await economicRequest(integration, `/invoices/drafts/${Number(draft.draftInvoiceNumber)}`, { method: "DELETE" }); } catch {}
    throw new Error(`Totalen i e-conomic (${actual.toFixed(2)} kr.) passer ikke med CSM (${expected.toFixed(2)} kr.). Kontrollér momsen på varenumrene/varegrupperne og momszonen i e-conomic. Kladden er slettet igen.`);
  }
  const updated = await query(
    "UPDATE invoices SET accounting_integration_id=$1,accounting_status='Kladde i e-conomic',external_invoice_id=$2,economic_transfer_scheduled_at=NULL,economic_transfer_error=NULL,updated_at=now() WHERE id=$3 RETURNING *",
    [integration.id, String(draft.draftInvoiceNumber), invoice.id],
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
    [invoice.activity_id, `${isCredit ? "Kreditnotakladde" : "Fakturakladde"} oprettet i e-conomic · ${draft.draftInvoiceNumber}`, invoice.invoice_number, JSON.stringify({ invoice_id: invoice.id, economic_draft_number: draft.draftInvoiceNumber }), actorId || null],
  );
  return updated.rows[0];
}
app.post(
  "/api/invoices/:id/export-economic",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    try {
      const invoice = (await query("SELECT * FROM invoices WHERE id=$1", [Number(req.params.id)])).rows[0];
      if (!invoice) return res.status(404).json({ error: "Fakturaen findes ikke" });
      if (invoice.status !== "Kontrolleret") return res.status(400).json({ error: "Fakturagrundlaget skal være kontrolleret før overførsel" });
      if (invoice.external_invoice_id) return res.status(409).json({ error: `Fakturaen er allerede overført til e-conomic som ${invoice.external_invoice_id}` });
      if (invoice.accounting_status === "Planlagt til e-conomic" && invoice.economic_transfer_scheduled_at)
        return res.status(409).json({ error: "Fakturaen er allerede i nedtælling til e-conomic" });
      const integration = await activeEconomicIntegration();
      const scheduled = await query(
        "UPDATE invoices SET accounting_integration_id=$1,accounting_status='Planlagt til e-conomic',economic_transfer_scheduled_at=now()+$2*interval '1 minute',economic_transfer_error=NULL,updated_at=now() WHERE id=$3 RETURNING *",
        [integration.id, economicTransferDelayMinutes, invoice.id],
      );
      await query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
        [invoice.activity_id, "e-conomic-overførsel planlagt", `Overføres automatisk efter ${economicTransferDelayMinutes} minutter, med mulighed for annullering og rettelser`, JSON.stringify({ invoice_id: invoice.id, scheduled_at: scheduled.rows[0].economic_transfer_scheduled_at }), req.user!.id],
      );
      res.json(scheduled.rows[0]);
    } catch (error: any) {
      res.status(400).json({ error: `Kunne ikke planlægge overførsel til e-conomic: ${error.message}` });
    }
  },
);
app.post(
  "/api/invoices/:id/cancel-economic-transfer",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const invoice = (await query("SELECT * FROM invoices WHERE id=$1", [Number(req.params.id)])).rows[0];
    if (!invoice) return res.status(404).json({ error: "Fakturaen findes ikke" });
    if (invoice.accounting_status !== "Planlagt til e-conomic" || !invoice.economic_transfer_scheduled_at)
      return res.status(409).json({ error: "Nedtællingen kan ikke længere annulleres" });
    const reopened = await query(
      "UPDATE invoices SET status='Kladde',accounting_status='Ikke eksporteret',accounting_integration_id=NULL,economic_transfer_scheduled_at=NULL,economic_transfer_error=NULL,controlled_by=NULL,updated_at=now() WHERE id=$1 AND accounting_status='Planlagt til e-conomic' RETURNING *",
      [invoice.id],
    );
    if (!reopened.rowCount) return res.status(409).json({ error: "Overførslen er allerede begyndt" });
    await query(
      "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
      [invoice.activity_id, "e-conomic-overførsel annulleret", "Fakturagrundlaget er genåbnet og kan rettes", JSON.stringify({ invoice_id: invoice.id }), req.user!.id],
    );
    res.json(reopened.rows[0]);
  },
);
app.put(
  "/api/invoices/:id/lines",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const lines = Array.isArray(req.body.lines) ? req.body.lines : [];
    if (!lines.length) return res.status(400).json({ error: "Fakturaen skal have mindst én linje" });
    const normalized = lines.map((line: any) => ({
      line_type: String(line.line_type || "Andet").trim().slice(0, 50),
      description: String(line.description || "").trim().slice(0, 2500),
      quantity: Number(line.quantity),
      unit_price: Number(line.unit_price),
      vat_rate: Number(line.vat_rate),
    }));
    if (normalized.some((line: any) => !line.description || !Number.isFinite(line.quantity) || line.quantity === 0 || !Number.isFinite(line.unit_price) || line.unit_price < 0 || !Number.isFinite(line.vat_rate) || line.vat_rate < 0 || line.vat_rate > 100))
      return res.status(400).json({ error: "Kontrollér beskrivelse, antal, pris og moms på alle linjer" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const invoice = (await client.query("SELECT * FROM invoices WHERE id=$1 FOR UPDATE", [Number(req.params.id)])).rows[0];
      if (!invoice) throw new Error("Fakturaen findes ikke");
      if (invoice.status !== "Kladde" || invoice.external_invoice_id || invoice.economic_transfer_scheduled_at)
        throw new Error("Kun en genåbnet kladde uden aktiv nedtælling kan rettes");
      if (invoice.invoice_type === "Kreditnota" ? normalized.some((l: any) => l.quantity > 0) : normalized.some((l: any) => l.quantity < 0))
        throw new Error(invoice.invoice_type === "Kreditnota" ? "En kreditnota skal have negativt antal på alle linjer" : "Antal skal være større end 0");
      await client.query("DELETE FROM invoice_lines WHERE invoice_id=$1", [invoice.id]);
      for (const line of normalized)
        await client.query(
          "INSERT INTO invoice_lines(invoice_id,line_type,description,quantity,unit_price,vat_rate) VALUES($1,$2,$3,$4,$5,$6)",
          [invoice.id, line.line_type, line.description, line.quantity, line.unit_price, line.vat_rate],
        );
      const subtotal = normalized.reduce((sum: number, line: any) => sum + line.quantity * line.unit_price, 0);
      const total = normalized.reduce((sum: number, line: any) => sum + line.quantity * line.unit_price * (1 + line.vat_rate / 100), 0);
      const partsTotal = normalized.filter((line: any) => ["Reservedel", "Vare", "Del"].includes(line.line_type)).reduce((sum: number, line: any) => sum + line.quantity * line.unit_price, 0);
      const laborHours = normalized.filter((line: any) => line.line_type === "Arbejde").reduce((sum: number, line: any) => sum + line.quantity, 0);
      const averageVat = subtotal ? ((total - subtotal) / subtotal) * 100 : 0;
      const updated = await client.query(
        "UPDATE invoices SET labor_hours=$1,parts_total=$2,subtotal=$3,vat_rate=$4,total=$5,bill_to_name=COALESCE(NULLIF($6,''),bill_to_name),bill_to_street=$7,bill_to_postal_code=$8,bill_to_city=$9,accounting_status='Ikke eksporteret',economic_transfer_error=NULL,updated_at=now() WHERE id=$10 RETURNING *",
        [laborHours, partsTotal, subtotal, averageVat, total, String(req.body.bill_to_name || "").trim(), cleanValue(req.body.bill_to_street), cleanValue(req.body.bill_to_postal_code), cleanValue(req.body.bill_to_city), invoice.id],
      );
      await client.query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
        [invoice.activity_id, `Fakturagrundlag rettet · ${invoice.invoice_number}`, `${normalized.length} linjer · ${total.toFixed(2)} DKK`, JSON.stringify({ invoice_id: invoice.id }), req.user!.id],
      );
      await client.query("COMMIT");
      res.json(updated.rows[0]);
    } catch (error: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: error.message });
    } finally {
      client.release();
    }
  },
);
app.post(
  "/api/invoices/:id/book-economic",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    try {
      const invoice = (await query("SELECT * FROM invoices WHERE id=$1", [Number(req.params.id)])).rows[0];
      if (!invoice) return res.status(404).json({ error: "Fakturaen findes ikke" });
      if (invoice.status !== "Kontrolleret" || invoice.accounting_status !== "Kladde i e-conomic" || !invoice.external_invoice_id)
        return res.status(400).json({ error: "Fakturaen skal være en kontrolleret e-conomic-kladde før bogføring" });
      const integration = await activeEconomicIntegration();
      if (Number(invoice.accounting_integration_id) !== Number(integration.id))
        return res.status(400).json({ error: "Aktiv e-conomic-forbindelse er ændret siden kladden blev oprettet" });
      const draftNumber = Number(invoice.external_invoice_id);
      const booked = await economicRequest(integration, "/invoices/booked", {
        method: "POST",
        headers: { "Idempotency-Key": `csm-invoice-${invoice.id}-book` },
        body: JSON.stringify({
          draftInvoice: {
            draftInvoiceNumber: draftNumber,
            self: `${economicBaseUrl(integration.base_url)}/invoices/drafts/${draftNumber}`,
          },
          sendBy: economicSendBy(integration.send_by),
        }),
      });
      if (!booked?.bookedInvoiceNumber) throw new Error("e-conomic returnerede intet fakturanummer");
      const bookedNumber = booked.bookedInvoiceNumber;
      const updated = await query(
        "UPDATE invoices SET status='Faktureret',accounting_status='Bogført i e-conomic',external_invoice_id=$1,controlled_by=COALESCE(controlled_by,$2),invoiced_at=now(),updated_at=now() WHERE id=$3 RETURNING *",
        [String(bookedNumber), req.user!.id, invoice.id],
      );
      await query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
        [invoice.activity_id, `${invoice.invoice_type === "Kreditnota" ? "Kreditnota" : "Faktura"} bogført i e-conomic · ${bookedNumber}`, economicSendBy(integration.send_by) === "none" ? "Bogført uden automatisk afsendelse" : `Bogført og sendt via ${integration.send_by}`, JSON.stringify({ invoice_id: invoice.id, economic_invoice_number: bookedNumber, send_by: integration.send_by }), req.user!.id],
      );
      res.json(updated.rows[0]);
    } catch (error: any) {
      res.status(400).json({ error: `Kunne ikke bogføre i e-conomic: ${error.message}` });
    }
  },
);
app.post(
  "/api/invoices/:id/credit",
  requireAuth,
  requirePermission("finance.manage"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const original = (
        await client.query("SELECT * FROM invoices WHERE id=$1 FOR UPDATE", [
          Number(req.params.id),
        ])
      ).rows[0];
      if (
        !original ||
        original.invoice_type !== "Faktura" ||
        original.status !== "Faktureret"
      )
        throw new Error("Kun en faktureret faktura kan krediteres");
      if (
        (
          await client.query(
            "SELECT id FROM invoices WHERE parent_invoice_id=$1",
            [original.id],
          )
        ).rowCount
      )
        throw new Error("Fakturaen er allerede krediteret");
      const seq = await client.query(
          "SELECT nextval('invoices_id_seq')::int id",
        ),
        id = seq.rows[0].id,
        number = `K-${new Date().getFullYear()}-${String(id).padStart(5, "0")}`;
      // Er den oprindelige faktura bogført i e-conomic, skal kreditnotaen også derind:
      // den oprettes som kontrolleret og sendes til e-conomic på samme måde som en faktura (kladde → bogfør).
      const viaEconomic = original.accounting_status === "Bogført i e-conomic";
      const credit = await client.query(
        `INSERT INTO invoices(id,invoice_number,activity_id,labor_hours,labor_rate,parts_total,subtotal,vat_rate,total,status,note,created_by,accounting_integration_id,invoice_type,parent_invoice_id,due_date,payment_terms,bill_to_name,bill_to_street,bill_to_postal_code,bill_to_city,invoiced_at,controlled_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,${viaEconomic ? "'Kontrolleret'" : "'Faktureret'"},$10,$11,$12,'Kreditnota',$13,CURRENT_DATE,$14,$15,$16,$17,$18,${viaEconomic ? "NULL" : "now()"},$11) RETURNING *`,
        [
          id,
          number,
          original.activity_id,
          -Number(original.labor_hours),
          original.labor_rate,
          -Number(original.parts_total),
          -Number(original.subtotal),
          original.vat_rate,
          -Number(original.total),
          req.body.note || `Kreditering af ${original.invoice_number}`,
          req.user!.id,
          original.accounting_integration_id,
          original.id,
          original.payment_terms,
          original.bill_to_name,
          original.bill_to_street,
          original.bill_to_postal_code,
          original.bill_to_city,
        ],
      );
      await client.query(
        "INSERT INTO invoice_lines(invoice_id,line_type,description,quantity,unit_price,vat_rate) SELECT $1,line_type,description,-quantity,unit_price,vat_rate FROM invoice_lines WHERE invoice_id=$2",
        [id, original.id],
      );
      await client.query(
        "UPDATE invoices SET status='Krediteret',updated_at=now() WHERE id=$1",
        [original.id],
      );
      await client.query(
        "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
        [
          original.activity_id,
          `Kreditnota oprettet · ${number}`,
          (req.body.note || `Krediterer ${original.invoice_number}`) + (viaEconomic ? " · send kreditnotaen til e-conomic fra fakturalisten" : ""),
          JSON.stringify({ invoice_id: id, parent_invoice_id: original.id }),
          req.user!.id,
        ],
      );
      await client.query("COMMIT");
      res.status(201).json(credit.rows[0]);
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);

app.get("/api/master-data", requireAuth, async (req, res) => {
  const category = String(req.query.category || "");
  const r = await query(
    "SELECT * FROM master_data WHERE ($1='' OR category=$1) ORDER BY category,sort_order,name",
    [category],
  );
  res.json(r.rows);
});
app.post(
  "/api/master-data",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    const b = req.body,
      name = String(b.name || "").trim(),
      category = String(b.category || "").trim();
    if (!category || !name)
      return res.status(400).json({ error: "Kategori og navn er påkrævet" });
    const base =
      String(b.code || name)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_|_$/g, "")
        .slice(0, 32) || "VALG";
    let code = base,
      n = 1;
    while (
      (
        await query(
          "SELECT id FROM master_data WHERE category=$1 AND code=$2",
          [category, code],
        )
      ).rowCount
    )
      code = `${base.slice(0, 27)}_${++n}`;
    const r = await query(
      "INSERT INTO master_data(category,code,name,config,sort_order,valid_from) VALUES($1,$2,$3,$4,$5,COALESCE($6::date,CURRENT_DATE)) RETURNING *",
      [
        category,
        code,
        name,
        b.config || {},
        Number(b.sort_order || 0),
        b.valid_from || null,
      ],
    );
    res.status(201).json(r.rows[0]);
  },
);
app.patch(
  "/api/master-data/:id",
  requireAuth,
  requirePermission("settings.manage"),
  async (req, res) => {
    const b = req.body;
    const r = await query(
      "UPDATE master_data SET name=COALESCE(NULLIF($1,''),name),config=COALESCE($2,config),sort_order=COALESCE($3,sort_order),active=COALESCE($4,active),valid_from=CASE WHEN $4::boolean IS TRUE AND active=false THEN COALESCE($5::date,CURRENT_DATE) ELSE COALESCE($5::date,valid_from) END,valid_to=CASE WHEN $4::boolean IS FALSE THEN COALESCE($6::date,CURRENT_DATE) WHEN $4::boolean IS TRUE THEN NULL ELSE valid_to END,updated_at=now() WHERE id=$7 RETURNING *",
      [
        b.name || null,
        b.config || null,
        b.sort_order ?? null,
        b.active ?? null,
        b.valid_from || null,
        b.valid_to || null,
        Number(req.params.id),
      ],
    );
    res.json(r.rows[0]);
  },
);

app.get("/api/repair-matrix/status", requireAuth, requirePermission("settings.manage"), async (_req, res) => {
  const [counts, brands, latest] = await Promise.all([
    query(`SELECT
      (SELECT count(*) FROM repair_matrix_models WHERE active)::int model_count,
      (SELECT count(*) FROM repair_matrix_items WHERE active)::int repair_count,
      (SELECT count(*) FROM repair_matrix_items WHERE active AND repair_template_id IS NOT NULL)::int generated_template_count`),
    query("SELECT brand,count(*)::int model_count FROM repair_matrix_models WHERE active GROUP BY brand ORDER BY brand"),
    query("SELECT * FROM repair_matrix_sync_runs ORDER BY started_at DESC LIMIT 1"),
  ]);
  res.json({ ...counts.rows[0], brands: brands.rows, latest: latest.rows[0] || null, running: matrixSyncRunning() });
});
app.post("/api/repair-matrix/sync", requireAuth, requirePermission("settings.manage"), async (_req, res) => {
  if (matrixSyncRunning()) return res.status(202).json({ running: true, message: "Prismatrixen opdateres allerede" });
  void startRepairMatrixSync().catch((error) => console.error("Prismatrixsynkronisering fejlede:", error));
  res.status(202).json({ running: true, message: "Opdateringen er startet" });
});

app.get("/api/repair-templates", requireAuth, async (_req, res) => {
  const r = await query(
    "SELECT t.*,COALESCE((SELECT json_agg(l ORDER BY l.outcome_section,l.sort_order,l.id) FROM repair_template_lines l WHERE l.repair_template_id=t.id),'[]'::json) lines FROM repair_templates t ORDER BY active DESC,name",
  );
  res.json(r.rows);
});
app.post(
  "/api/repair-templates",
  requireAuth,
  requirePermission("templates.manage"),
  async (req, res) => {
    const b = req.body;
    if (!b.name?.trim() || !b.description?.trim())
      return res
        .status(400)
        .json({ error: "Navn og reparationsbeskrivelse er påkrævet" });
    const client=await pool.connect();
    try{await client.query("BEGIN");
      const r=await client.query("INSERT INTO repair_templates(name,vendor,product_pattern,description,default_hours,hourly_rate,fixed_price,accepted_repair_text,rejected_repair_text) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",[b.name,b.vendor||null,b.product_pattern||null,b.description,Number(b.default_hours||0),Number(b.hourly_rate||895),b.fixed_price||null,String(b.accepted_repair_text||"").trim()||null,String(b.rejected_repair_text||"").trim()||null]);
      for(const [i,line] of (b.lines||[]).entries()) if(line.description?.trim()) await client.query("INSERT INTO repair_template_lines(repair_template_id,outcome_section,line_type,part_catalog_id,description,quantity,unit_price,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[r.rows[0].id,line.outcome_section==="rejected"?"rejected":"accepted",line.line_type||"Ydelse",line.part_catalog_id||null,line.description,Number(line.quantity||1),Number(line.unit_price||0),i]);
      await client.query("COMMIT");res.status(201).json(r.rows[0]);
    }catch(e:any){await client.query("ROLLBACK");res.status(400).json({error:e.message});}finally{client.release();}
  },
);
app.patch(
  "/api/repair-templates/:id",
  requireAuth,
  requirePermission("templates.manage"),
  async (req, res) => {
    const b = req.body;
    const client=await pool.connect();
    try{await client.query("BEGIN");
      const r=await client.query("UPDATE repair_templates SET name=COALESCE($1,name),vendor=COALESCE($2,vendor),product_pattern=COALESCE($3,product_pattern),description=COALESCE($4,description),default_hours=COALESCE($5,default_hours),hourly_rate=COALESCE($6,hourly_rate),fixed_price=COALESCE($7,fixed_price),active=COALESCE($8,active),accepted_repair_text=COALESCE($9,accepted_repair_text),rejected_repair_text=COALESCE($10,rejected_repair_text),updated_at=now() WHERE id=$11 RETURNING *",[b.name||null,b.vendor??null,b.product_pattern??null,b.description||null,b.default_hours??null,b.hourly_rate??null,b.fixed_price??null,b.active??null,b.accepted_repair_text??null,b.rejected_repair_text??null,Number(req.params.id)]);
      if(Array.isArray(b.lines)){await client.query("DELETE FROM repair_template_lines WHERE repair_template_id=$1",[Number(req.params.id)]);for(const [i,line] of b.lines.entries())if(line.description?.trim())await client.query("INSERT INTO repair_template_lines(repair_template_id,outcome_section,line_type,part_catalog_id,description,quantity,unit_price,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[Number(req.params.id),line.outcome_section==="rejected"?"rejected":"accepted",line.line_type||"Ydelse",line.part_catalog_id||null,line.description,Number(line.quantity||1),Number(line.unit_price||0),i]);}
      await client.query("COMMIT");res.json(r.rows[0]);
    }catch(e:any){await client.query("ROLLBACK");res.status(400).json({error:e.message});}finally{client.release();}
  },
);
app.get("/api/activities/:id/time", requireAuth, async (req, res) => {
  const r = await query(
    "SELECT t.*,u.name user_name FROM activity_time_entries t JOIN users u ON u.id=t.user_id WHERE activity_id=$1 ORDER BY work_date DESC,created_at DESC",
    [Number(req.params.id)],
  );
  res.json(r.rows);
});
app.post("/api/activities/:id/time", requireAuth, async (req, res) => {
  const minutes = Number(req.body.minutes);
  if (!Number.isInteger(minutes) || minutes < 1)
    return res
      .status(400)
      .json({ error: "Tidsforbrug skal være hele positive minutter" });
  const r = await query(
    "INSERT INTO activity_time_entries(activity_id,user_id,minutes,description,work_date) VALUES($1,$2,$3,$4,COALESCE($5::date,CURRENT_DATE)) RETURNING *",
    [
      Number(req.params.id),
      req.user!.id,
      minutes,
      req.body.description || null,
      req.body.work_date || null,
    ],
  );
  await query(
    "UPDATE activities SET labor_hours=(SELECT COALESCE(sum(minutes),0)/60.0 FROM activity_time_entries WHERE activity_id=$1),calculated_price=(SELECT COALESCE(sum(minutes),0)/60.0*$2 FROM activity_time_entries WHERE activity_id=$1),updated_at=now() WHERE id=$1",
    [Number(req.params.id), Number(req.body.hourly_rate || 895)],
  );
  res.status(201).json(r.rows[0]);
});

app.get("/api/stores", requireAuth, async (_req, res) => {
  const r = await query(
    "SELECT s.*,count(w.id)::int warehouse_count FROM stores s LEFT JOIN warehouses w ON w.store_id=s.id GROUP BY s.id ORDER BY s.active DESC,s.name",
  );
  res.json(r.rows);
});
app.post(
  "/api/stores",
  requireAuth,
  requirePermission("inventory.manage"),
  async (req, res) => {
    const b = req.body;
    if (!b.code?.trim() || !b.name?.trim())
      return res.status(400).json({ error: "Butikskode og navn er påkrævet" });
    const r = await query(
      "INSERT INTO stores(code,name,address,postal_code,city) VALUES($1,$2,$3,$4,$5) RETURNING *",
      [
        b.code.trim().toUpperCase(),
        b.name.trim(),
        b.address || null,
        b.postal_code || null,
        b.city || null,
      ],
    );
    res.status(201).json(r.rows[0]);
  },
);
app.get("/api/warehouse-context", requireAuth, async (req, res) => {
  res.json({
    store_id: req.user!.store_id || null,
    default_warehouse_id: req.user!.default_warehouse_id || null,
    warehouse_locked: req.user!.warehouse_locked,
    admin: req.user!.role === "admin",
  });
});
app.get("/api/warehouses", requireAuth, async (req, res) => {
  const r = await query(
    "SELECT w.*,s.name store_name,u.name assigned_user_name,count(ws.part_catalog_id)::int sku_count,COALESCE(sum(ws.quantity),0)::int quantity,COALESCE(sum(ws.quantity*p.cost_price),0)::numeric stock_value FROM warehouses w LEFT JOIN stores s ON s.id=w.store_id LEFT JOIN users u ON u.id=w.assigned_user_id LEFT JOIN warehouse_stock ws ON ws.warehouse_id=w.id LEFT JOIN part_catalog p ON p.id=ws.part_catalog_id GROUP BY w.id,s.name,u.name ORDER BY w.active DESC,s.name,w.name",
  );
  res.json(
    r.rows.map((w) => {
      const item = {
        ...w,
        can_operate: canOperateWarehouse(req.user, w.id),
        is_own: Number(req.user!.default_warehouse_id) === Number(w.id),
      };
      if (!hasPermission(req.user, "finance.view")) delete item.stock_value;
      return item;
    }),
  );
});
app.post(
  "/api/warehouses",
  requireAuth,
  requirePermission("inventory.manage"),
  async (req, res) => {
    const b = req.body;
    if (!b.code?.trim() || !b.name?.trim())
      return res.status(400).json({ error: "Kode og navn er påkrævet" });
    const r = await query(
      "INSERT INTO warehouses(code,name,warehouse_type,address,store_id,assigned_user_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
      [
        b.code.trim().toUpperCase(),
        b.name.trim(),
        b.warehouse_type || "Lager",
        b.address || null,
        b.store_id || null,
        b.assigned_user_id || null,
      ],
    );
    res.status(201).json(r.rows[0]);
  },
);
app.get("/api/inventory", requireAuth, async (req, res) => {
  const warehouse = Number(req.query.warehouse_id || 0),
    search = `%${String(req.query.search || "").trim()}%`;
  const r = await query(
    "SELECT ws.*,w.code warehouse_code,w.name warehouse_name,w.warehouse_type,p.part_number,p.description,p.manufacturer,p.cost_price,p.sales_price,(ws.quantity-ws.reserved_quantity)::int available FROM warehouse_stock ws JOIN warehouses w ON w.id=ws.warehouse_id JOIN part_catalog p ON p.id=ws.part_catalog_id WHERE ($1=0 OR w.id=$1) AND ($2='%%' OR p.part_number ILIKE $2 OR p.description ILIKE $2) ORDER BY w.name,p.description",
    [warehouse, search],
  );
  res.json(
    hasPermission(req.user, "finance.view")
      ? r.rows
      : r.rows.map(({ cost_price, ...item }) => item),
  );
});
app.get("/api/inventory/forecast", requireAuth, async (req, res) => {
  let warehouseId = Number(req.query.warehouse_id || 0);
  if (req.user!.warehouse_locked)
    warehouseId = Number(req.user!.default_warehouse_id || 0);
  if (!warehouseId) return res.status(400).json({ error: "Vælg et lager" });
  const leadDays = Math.min(90, Math.max(1, Number(req.query.lead_days || 14))),
    safetyDays = Math.min(90, Math.max(0, Number(req.query.safety_days || 14)));
  const result =
    await query(`SELECT ws.warehouse_id,ws.part_catalog_id,ws.quantity,ws.reserved_quantity,ws.reorder_level,p.part_number,p.description,p.manufacturer,w.name warehouse_name,s.name store_name,
    COALESCE((SELECT sum(t.quantity) FROM inventory_transactions t WHERE t.part_catalog_id=ws.part_catalog_id AND t.from_warehouse_id=ws.warehouse_id AND t.transaction_type IN ('salg','fjernelse') AND t.created_at>=now()-interval '30 days'),0)::numeric demand_30,
    COALESCE((SELECT sum(t.quantity) FROM inventory_transactions t WHERE t.part_catalog_id=ws.part_catalog_id AND t.from_warehouse_id=ws.warehouse_id AND t.transaction_type IN ('salg','fjernelse') AND t.created_at>=now()-interval '60 days' AND t.created_at<now()-interval '30 days'),0)::numeric demand_prior_30,
    COALESCE((SELECT sum(t.quantity) FROM inventory_transactions t WHERE t.part_catalog_id=ws.part_catalog_id AND t.from_warehouse_id=ws.warehouse_id AND t.transaction_type IN ('salg','fjernelse') AND t.created_at>=now()-interval '90 days'),0)::numeric demand_90,
    COALESCE((SELECT sum(pt.quantity) FROM parts pt WHERE pt.part_catalog_id=ws.part_catalog_id AND pt.warehouse_id=ws.warehouse_id AND pt.supplied_at>=now()-interval '30 days' AND pt.status IN ('Udleveret','DOA','WPIB')),0)::numeric service_use_30,
    COALESCE((SELECT sum(sr.quantity) FROM stock_requests sr WHERE sr.part_catalog_id=ws.part_catalog_id AND sr.to_warehouse_id=ws.warehouse_id AND sr.status='Afventer'),0)::numeric incoming
    FROM warehouse_stock ws JOIN part_catalog p ON p.id=ws.part_catalog_id AND p.active JOIN warehouses w ON w.id=ws.warehouse_id LEFT JOIN stores s ON s.id=w.store_id WHERE w.active ORDER BY p.description,w.name`);
  const all = result.rows.map((r: any) => {
    const available = Math.max(
        0,
        Number(r.quantity) - Number(r.reserved_quantity),
      ),
      recent = Number(r.demand_30) + Number(r.service_use_30),
      prior = Number(r.demand_prior_30),
      d90 = Number(r.demand_90) + Number(r.service_use_30),
      daily = Math.max(
        (recent / 30) * 0.65 + (prior / 30) * 0.35,
        (d90 / 90) * 0.5,
      ),
      expected30 = Math.ceil(daily * 30),
      target = Math.max(
        Number(r.reorder_level || 0),
        Math.ceil(daily * (leadDays + safetyDays)),
      ),
      incoming = Number(r.incoming || 0),
      suggested = Math.max(0, target - available - incoming),
      trend = prior > 0 ? recent / prior : recent > 0 ? 2 : 1;
    let action = "Balanceret",
      priority = "Lav";
    if (available === 0 && recent > 0) {
      action = "Mangler nu";
      priority = "Kritisk";
    } else if (suggested > 0) {
      action = "Bestil snart";
      priority = available <= Number(r.reorder_level || 0) ? "Høj" : "Mellem";
    } else if (
      available >= 3 &&
      available > Math.max(target * 2, Math.ceil(daily * 90))
    ) {
      action = "Overbeholdning";
      priority = "Mellem";
    }
    return {
      ...r,
      available,
      recent_demand: recent,
      expected_30_days: expected30,
      target_stock: target,
      suggested_order: suggested,
      trend: Number(trend.toFixed(2)),
      action,
      priority,
      lead_days: leadDays,
      safety_days: safetyDays,
    };
  });
  const selected = all.filter(
    (x: any) => Number(x.warehouse_id) === warehouseId,
  );
  for (const item of selected) {
    if (item.action === "Mangler nu" || item.action === "Bestil snart") {
      const donor = all
        .filter(
          (x: any) =>
            Number(x.part_catalog_id) === Number(item.part_catalog_id) &&
            Number(x.warehouse_id) !== warehouseId &&
            x.available > x.target_stock,
        )
        .sort(
          (a: any, b: any) =>
            b.available - b.target_stock - (a.available - a.target_stock),
        )[0];
      if (donor) {
        const transfer = Math.min(
          item.suggested_order || Math.max(1, item.target_stock),
          donor.available - donor.target_stock,
        );
        item.transfer_suggestion = {
          warehouse_id: donor.warehouse_id,
          warehouse_name: donor.warehouse_name,
          store_name: donor.store_name,
          quantity: transfer,
        };
      }
    }
    item.explanation =
      item.action === "Mangler nu"
        ? `Ingen tilgængelige. Forventet behov de næste 30 dage: ${item.expected_30_days}.`
        : item.action === "Bestil snart"
          ? `Tilgængelig ${item.available}, målbeholdning ${item.target_stock} og ${item.incoming} på vej.`
          : item.action === "Overbeholdning"
            ? `Tilgængelig ${item.available}, mens forventet 30-dages behov er ${item.expected_30_days}.`
            : `Beholdningen dækker det beregnede behov med sikkerhedslager.`;
  }
  const rank: any = { Kritisk: 0, Høj: 1, Mellem: 2, Lav: 3 };
  selected.sort(
    (a: any, b: any) =>
      rank[a.priority] - rank[b.priority] ||
      b.suggested_order - a.suggested_order ||
      a.description.localeCompare(b.description),
  );
  res.json({
    warehouse_id: warehouseId,
    generated_at: new Date().toISOString(),
    method:
      "Vægtet 30/60/90-dages efterspørgsel med leveringstid og sikkerhedslager",
    summary: {
      items: selected.length,
      missing: selected.filter((x: any) => x.action === "Mangler nu").length,
      order: selected.filter((x: any) => x.action === "Bestil snart").length,
      overstock: selected.filter((x: any) => x.action === "Overbeholdning")
        .length,
      suggested_units: selected.reduce(
        (n: number, x: any) => n + x.suggested_order,
        0,
      ),
    },
    items: selected,
  });
});
app.get("/api/inventory/transactions", requireAuth, async (req, res) => {
  let warehouse = Number(req.query.warehouse_id || 0);
  if (req.user!.warehouse_locked) {
    if (warehouse && warehouse !== Number(req.user!.default_warehouse_id))
      return res.json([]);
    warehouse = Number(req.user!.default_warehouse_id || 0);
  }
  const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 500);
  const r = await query(
    "SELECT t.*,p.part_number,p.description,fw.name from_warehouse_name,tw.name to_warehouse_name,u.name created_by_name FROM inventory_transactions t JOIN part_catalog p ON p.id=t.part_catalog_id LEFT JOIN warehouses fw ON fw.id=t.from_warehouse_id LEFT JOIN warehouses tw ON tw.id=t.to_warehouse_id LEFT JOIN users u ON u.id=t.created_by WHERE ($1=0 OR t.from_warehouse_id=$1 OR t.to_warehouse_id=$1) ORDER BY t.created_at DESC,t.id DESC LIMIT $2",
    [warehouse, limit],
  );
  res.json(r.rows);
});
app.post(
  "/api/inventory/transaction",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const b = req.body,
      qty = Number(b.quantity),
      type = String(b.transaction_type || "");
    if (!Number.isInteger(qty) || qty < 1)
      return res
        .status(400)
        .json({ error: "Antal skal være et positivt helt tal" });
    if (
      ![
        "modtagelse",
        "tilføjelse",
        "afskrivning",
        "fjernelse",
        "overførsel",
        "salg",
      ].includes(type)
    )
      return res.status(400).json({ error: "Ukendt lagerbevægelse" });
    const from = Number(b.from_warehouse_id || 0) || null,
      to = Number(b.to_warehouse_id || 0) || null;
    if (type === "overførsel" && (!from || !to || from === to))
      return res.status(400).json({ error: "Vælg to forskellige lagre" });
    if (["afskrivning", "fjernelse", "salg"].includes(type) && !from)
      return res.status(400).json({ error: "Afgivende lager mangler" });
    if (["modtagelse", "tilføjelse"].includes(type) && !to)
      return res.status(400).json({ error: "Modtagende lager mangler" });
    if (type === "salg" && !String(b.reference || "").trim())
      return res
        .status(400)
        .json({
          error: "Kvitterings-, kunde- eller salgsreference er påkrævet",
        });
    if (from && !canOperateWarehouse(req.user, from))
      return res
        .status(403)
        .json({
          error:
            "Du kan kun trække varer fra dit eget lager. Opret i stedet en intern lageranmodning.",
        });
    if (to && type !== "overførsel" && !canOperateWarehouse(req.user, to))
      return res
        .status(403)
        .json({ error: "Du kan kun regulere dit eget lager" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const catalog = await client.query(
        "SELECT tracking_mode FROM part_catalog WHERE id=$1",
        [Number(b.part_catalog_id)],
      );
      if (!catalog.rowCount) throw new Error("Varen findes ikke");
      if (catalog.rows[0].tracking_mode !== "Ingen")
        throw new Error(
          "Sporbare varer reguleres via leverandørmodtagelse, sagsudlevering eller en lageroptælling, så IMEI/serienummerhistorikken bevares",
        );
      if (from) {
        const stock = await client.query(
          "SELECT quantity FROM warehouse_stock WHERE warehouse_id=$1 AND part_catalog_id=$2 FOR UPDATE",
          [from, Number(b.part_catalog_id)],
        );
        if (!stock.rowCount || Number(stock.rows[0].quantity) < qty)
          throw new Error("Der er ikke nok på det afgivende lager");
        await client.query(
          "UPDATE warehouse_stock SET quantity=quantity-$1,updated_at=now() WHERE warehouse_id=$2 AND part_catalog_id=$3",
          [qty, from, Number(b.part_catalog_id)],
        );
      }
      if (to)
        await client.query(
          "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity) VALUES($1,$2,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=warehouse_stock.quantity+$3,updated_at=now()",
          [to, Number(b.part_catalog_id), qty],
        );
      const tx = await client.query(
        "INSERT INTO inventory_transactions(part_catalog_id,from_warehouse_id,to_warehouse_id,activity_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
        [
          Number(b.part_catalog_id),
          from,
          to,
          b.activity_id || null,
          type,
          qty,
          b.reason_code || null,
          b.reference || null,
          b.note || null,
          req.user!.id,
        ],
      );
      await client.query(
        "UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",
        [Number(b.part_catalog_id)],
      );
      await client.query("COMMIT");
      res.status(201).json(tx.rows[0]);
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);

app.get("/api/suppliers", requireAuth, async (_req, res) => {
  const r = await query(
    "SELECT s.*,count(DISTINCT p.id)::int part_count,count(DISTINCT po.id)::int order_count FROM suppliers s LEFT JOIN part_catalog p ON p.preferred_supplier_id=s.id LEFT JOIN purchase_orders po ON po.supplier_id=s.id GROUP BY s.id ORDER BY s.active DESC,s.name",
  );
  res.json(r.rows);
});
app.post(
  "/api/suppliers",
  requireAuth,
  requirePermission("inventory.manage"),
  async (req, res) => {
    const b = req.body;
    if (!b.name?.trim())
      return res.status(400).json({ error: "Leverandørnavn er påkrævet" });
    const code = String(b.code || b.name)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9ÆØÅ]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 30);
    const r = await query(
      "INSERT INTO suppliers(code,name,contact_name,email,phone,order_url) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
      [
        code,
        b.name.trim(),
        b.contact_name || null,
        b.email || null,
        b.phone || null,
        b.order_url || null,
      ],
    );
    res.status(201).json(r.rows[0]);
  },
);
app.patch(
  "/api/suppliers/:id",
  requireAuth,
  requirePermission("inventory.manage"),
  async (req, res) => {
    const allowed = [
        "code",
        "name",
        "contact_name",
        "email",
        "phone",
        "order_url",
        "active",
      ],
      entries = Object.entries(req.body).filter(([k]) => allowed.includes(k));
    if (!entries.length)
      return res.status(400).json({ error: "Ingen gyldige felter" });
    const values = entries.map(([, v]) => v),
      set = entries.map(([k], i) => `${k}=$${i + 1}`).join(",");
    const r = await query(
      `UPDATE suppliers SET ${set},updated_at=now() WHERE id=$${values.length + 1} RETURNING *`,
      [...values, Number(req.params.id)],
    );
    res.json(r.rows[0]);
  },
);

app.get("/api/purchase-orders", requireAuth, async (req, res) => {
  let warehouse = Number(req.query.warehouse_id || 0);
  if (req.user!.warehouse_locked)
    warehouse = Number(req.user!.default_warehouse_id || 0);
  const r = await query(
    `SELECT po.*,s.name supplier_name,w.name warehouse_name,st.name store_name,u.name created_by_name,COALESCE(json_agg(json_build_object('id',l.id,'part_catalog_id',l.part_catalog_id,'part_number',p.part_number,'description',p.description,'tracking_mode',p.tracking_mode,'quantity',l.quantity,'received_quantity',l.received_quantity,'unit_cost',l.unit_cost,'activity_id',l.activity_id) ORDER BY l.id) FILTER(WHERE l.id IS NOT NULL),'[]') lines FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id JOIN warehouses w ON w.id=po.warehouse_id LEFT JOIN stores st ON st.id=w.store_id LEFT JOIN users u ON u.id=po.created_by LEFT JOIN purchase_order_lines l ON l.purchase_order_id=po.id LEFT JOIN part_catalog p ON p.id=l.part_catalog_id WHERE ($1=0 OR po.warehouse_id=$1) GROUP BY po.id,s.name,w.name,st.name,u.name ORDER BY CASE WHEN po.status IN ('Bestilt','Afsendt','Delvist modtaget') THEN 0 ELSE 1 END,po.created_at DESC`,
    [warehouse],
  );
  res.json(r.rows);
});
app.post(
  "/api/purchase-orders",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const b = req.body,
      warehouse = Number(b.warehouse_id),
      lines = (b.lines || []).filter(
        (x: any) => Number(x.part_catalog_id) && Number(x.quantity) > 0,
      );
    if (!warehouse || !canOperateWarehouse(req.user, warehouse))
      return res
        .status(403)
        .json({ error: "Du kan kun bestille til et lager, du må arbejde på" });
    if (!Number(b.supplier_id) || !lines.length)
      return res
        .status(400)
        .json({ error: "Vælg leverandør og mindst én varelinje" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const seq = await client.query(
          "SELECT nextval('purchase_orders_id_seq')::int id",
        ),
        id = seq.rows[0].id,
        number = `IB-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`;
      const po = (
        await client.query(
          "INSERT INTO purchase_orders(id,purchase_order_number,supplier_id,warehouse_id,activity_id,supplier_order_number,carrier,tracking_number,tracking_url,status,ordered_at,expected_at,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'Bestilt',now(),$10,$11,$12) RETURNING *",
          [
            id,
            number,
            Number(b.supplier_id),
            warehouse,
            b.activity_id || null,
            b.supplier_order_number || null,
            b.carrier || null,
            b.tracking_number || null,
            b.tracking_url || null,
            b.expected_at || null,
            b.note || null,
            req.user!.id,
          ],
        )
      ).rows[0];
      for (const line of lines)
        await client.query(
          "INSERT INTO purchase_order_lines(purchase_order_id,part_catalog_id,activity_id,quantity,unit_cost) VALUES($1,$2,$3,$4,$5)",
          [
            id,
            Number(line.part_catalog_id),
            line.activity_id || b.activity_id || null,
            Number(line.quantity),
            Number(line.unit_cost || 0),
          ],
        );
      if (b.activity_id)
        await client.query(
          "UPDATE parts SET supplier_order_number=$1,expected_at=$2,supplier_reference=$3,updated_at=now() WHERE activity_id=$4 AND status='Bestilt' AND part_catalog_id=ANY($5::int[])",
          [
            b.supplier_order_number || number,
            b.expected_at || null,
            b.tracking_number || null,
            Number(b.activity_id),
            lines.map((x: any) => Number(x.part_catalog_id)),
          ],
        );
      await client.query("COMMIT");
      res.status(201).json(po);
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);
app.patch(
  "/api/purchase-orders/:id",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const current = await query("SELECT * FROM purchase_orders WHERE id=$1", [
      Number(req.params.id),
    ]);
    if (!current.rowCount)
      return res.status(404).json({ error: "Indkøbsordren findes ikke" });
    if (!canOperateWarehouse(req.user, Number(current.rows[0].warehouse_id)))
      return res.status(403).json({ error: "Du kan ikke ændre denne ordre" });
    const allowed = [
        "supplier_order_number",
        "carrier",
        "tracking_number",
        "tracking_url",
        "expected_at",
        "note",
        "status",
      ],
      entries = Object.entries(req.body).filter(([k]) => allowed.includes(k));
    if (!entries.length)
      return res.status(400).json({ error: "Ingen gyldige felter" });
    const values = entries.map(([, v]) => v),
      set = entries.map(([k], i) => `${k}=$${i + 1}`).join(",");
    const r = await query(
      `UPDATE purchase_orders SET ${set},updated_at=now() WHERE id=$${values.length + 1} RETURNING *`,
      [...values, Number(req.params.id)],
    );
    res.json(r.rows[0]);
  },
);
app.post(
  "/api/purchase-orders/:id/receive",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const lines = (req.body.lines || []) as any[],
      client = await pool.connect();
    try {
      await client.query("BEGIN");
      const found = await client.query(
        "SELECT * FROM purchase_orders WHERE id=$1 FOR UPDATE",
        [Number(req.params.id)],
      );
      if (!found.rowCount) throw new Error("Indkøbsordren findes ikke");
      const po = found.rows[0];
      if (!canOperateWarehouse(req.user, Number(po.warehouse_id)))
        throw new Error("Du kan kun modtage på dit eget lager");
      if (["Modtaget", "Annulleret"].includes(po.status))
        throw new Error("Ordren kan ikke varemodtages");
      for (const input of lines) {
        const qty = Number(input.quantity || 0);
        if (!Number.isInteger(qty) || qty < 1) continue;
        const lr = await client.query(
          "SELECT l.*,p.tracking_mode,p.part_number FROM purchase_order_lines l JOIN part_catalog p ON p.id=l.part_catalog_id WHERE l.id=$1 AND l.purchase_order_id=$2 FOR UPDATE",
          [Number(input.line_id), po.id],
        );
        if (!lr.rowCount) throw new Error("Ordrelinjen findes ikke");
        const line = lr.rows[0],
          remaining = Number(line.quantity) - Number(line.received_quantity);
        if (qty > remaining)
          throw new Error(
            `Der kan højst modtages ${remaining} stk. af ${line.part_number}`,
          );
        const identifiers = (input.identifiers || [])
          .map((x: any) => String(x).trim())
          .filter(Boolean);
        if (line.tracking_mode !== "Ingen" && identifiers.length !== qty)
          throw new Error(
            `${line.part_number} kræver ${qty} unikke ${line.tracking_mode === "IMEI" ? "IMEI-numre" : "serienumre"}`,
          );
        if (
          line.tracking_mode === "IMEI" &&
          identifiers.some((x: string) => !/^\d{15}$/.test(x))
        )
          throw new Error("IMEI skal være præcis 15 cifre");
        for (const identifier of identifiers)
          await client.query(
            "INSERT INTO tracked_stock_units(part_catalog_id,warehouse_id,identifier,tracking_type,status,purchase_order_line_id) VALUES($1,$2,$3,$4,'På lager',$5)",
            [
              line.part_catalog_id,
              po.warehouse_id,
              identifier,
              line.tracking_mode,
              line.id,
            ],
          );
        await client.query(
          "UPDATE purchase_order_lines SET received_quantity=received_quantity+$1 WHERE id=$2",
          [qty, line.id],
        );
        await client.query(
          "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity) VALUES($1,$2,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=warehouse_stock.quantity+$3,updated_at=now()",
          [po.warehouse_id, line.part_catalog_id, qty],
        );
        await client.query(
          "INSERT INTO inventory_transactions(part_catalog_id,to_warehouse_id,activity_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,$3,'modtagelse',$4,'Leverandørordre',$5,$6,$7)",
          [
            line.part_catalog_id,
            po.warehouse_id,
            line.activity_id || po.activity_id,
            qty,
            po.purchase_order_number,
            req.body.note || null,
            req.user!.id,
          ],
        );
        await client.query(
          "UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",
          [line.part_catalog_id],
        );
        if (line.activity_id || po.activity_id)
          await client.query(
            "UPDATE parts SET status='Modtaget',received_at=now(),supplier_order_number=COALESCE($1,supplier_order_number),supplier_reference=COALESCE($2,supplier_reference),updated_at=now() WHERE activity_id=$3 AND part_catalog_id=$4 AND status='Bestilt'",
            [
              po.supplier_order_number,
              po.tracking_number,
              line.activity_id || po.activity_id,
              line.part_catalog_id,
            ],
          );
      }
      const totals = await client.query(
          "SELECT COALESCE(sum(quantity),0)::int total,COALESCE(sum(received_quantity),0)::int received FROM purchase_order_lines WHERE purchase_order_id=$1",
          [po.id],
        ),
        done = totals.rows[0].total === totals.rows[0].received;
      await client.query(
        "UPDATE purchase_orders SET status=$1,received_at=CASE WHEN $2 THEN now() ELSE received_at END,updated_at=now() WHERE id=$3",
        [done ? "Modtaget" : "Delvist modtaget", done, po.id],
      );
      await client.query("COMMIT");
      res.json({ ok: true, status: done ? "Modtaget" : "Delvist modtaget" });
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);

app.get("/api/tracked-stock", requireAuth, async (req, res) => {
  let warehouse = Number(req.query.warehouse_id || 0);
  if (req.user!.warehouse_locked)
    warehouse = Number(req.user!.default_warehouse_id || 0);
  const search = `%${String(req.query.search || "").trim()}%`;
  const r = await query(
    "SELECT t.*,p.part_number,p.description,w.name warehouse_name,po.purchase_order_number,po.supplier_order_number FROM tracked_stock_units t JOIN part_catalog p ON p.id=t.part_catalog_id JOIN warehouses w ON w.id=t.warehouse_id LEFT JOIN purchase_order_lines l ON l.id=t.purchase_order_line_id LEFT JOIN purchase_orders po ON po.id=l.purchase_order_id WHERE ($1=0 OR t.warehouse_id=$1) AND ($2='%%' OR t.identifier ILIKE $2 OR p.part_number ILIKE $2 OR p.description ILIKE $2) ORDER BY t.updated_at DESC LIMIT 500",
    [warehouse, search],
  );
  res.json(r.rows);
});

app.get("/api/stock-counts", requireAuth, async (req, res) => {
  let warehouse = Number(req.query.warehouse_id || 0);
  if (req.user!.warehouse_locked)
    warehouse = Number(req.user!.default_warehouse_id || 0);
  const r = await query(
    "SELECT c.*,w.name warehouse_name,u.name started_by_name,cu.name completed_by_name,count(l.*)::int line_count,count(l.*) FILTER(WHERE l.counted_quantity IS NOT NULL)::int counted_count,COALESCE(sum(l.variance) FILTER(WHERE l.counted_quantity IS NOT NULL),0)::int net_variance FROM stock_counts c JOIN warehouses w ON w.id=c.warehouse_id JOIN users u ON u.id=c.started_by LEFT JOIN users cu ON cu.id=c.completed_by LEFT JOIN stock_count_lines l ON l.stock_count_id=c.id WHERE ($1=0 OR c.warehouse_id=$1) GROUP BY c.id,w.name,u.name,cu.name ORDER BY c.started_at DESC",
    [warehouse],
  );
  res.json(r.rows);
});
app.get("/api/stock-counts/:id", requireAuth, async (req, res) => {
  const c = await query(
    "SELECT c.*,w.name warehouse_name FROM stock_counts c JOIN warehouses w ON w.id=c.warehouse_id WHERE c.id=$1",
    [Number(req.params.id)],
  );
  if (!c.rowCount)
    return res.status(404).json({ error: "Optællingen findes ikke" });
  if (
    req.user!.warehouse_locked &&
    Number(c.rows[0].warehouse_id) !== Number(req.user!.default_warehouse_id)
  )
    return res.status(403).json({ error: "Ingen adgang til denne optælling" });
  const lines = await query(
    "SELECT l.*,p.part_number,p.description,p.tracking_mode FROM stock_count_lines l JOIN part_catalog p ON p.id=l.part_catalog_id WHERE l.stock_count_id=$1 ORDER BY p.description",
    [Number(req.params.id)],
  );
  res.json({ ...c.rows[0], lines: lines.rows });
});
app.post(
  "/api/stock-counts",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const warehouse = Number(req.body.warehouse_id);
    if (!warehouse || !canOperateWarehouse(req.user, warehouse))
      return res
        .status(403)
        .json({ error: "Du kan kun optælle et lager, du må arbejde på" });
    const open = await query(
      "SELECT id FROM stock_counts WHERE warehouse_id=$1 AND status='Kladde'",
      [warehouse],
    );
    if (open.rowCount)
      return res
        .status(409)
        .json({
          error: "Der findes allerede en åben optælling på lageret",
          id: open.rows[0].id,
        });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const seq = await client.query(
          "SELECT nextval('stock_counts_id_seq')::int id",
        ),
        id = seq.rows[0].id,
        number = `OPT-${new Date().getFullYear()}-${String(id).padStart(5, "0")}`;
      const c = (
        await client.query(
          "INSERT INTO stock_counts(id,count_number,warehouse_id,note,started_by) VALUES($1,$2,$3,$4,$5) RETURNING *",
          [id, number, warehouse, req.body.note || null, req.user!.id],
        )
      ).rows[0];
      await client.query(
        "INSERT INTO stock_count_lines(stock_count_id,part_catalog_id,system_quantity) SELECT $1,p.id,COALESCE(ws.quantity,0) FROM part_catalog p LEFT JOIN warehouse_stock ws ON ws.part_catalog_id=p.id AND ws.warehouse_id=$2 WHERE p.active AND p.part_type<>'Ydelse'",
        [id, warehouse],
      );
      await client.query("COMMIT");
      res.status(201).json(c);
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);
app.patch(
  "/api/stock-counts/:id/lines/:partId",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const counted = Number(req.body.counted_quantity);
    if (!Number.isInteger(counted) || counted < 0)
      return res
        .status(400)
        .json({
          error: "Optalt antal skal være nul eller et positivt helt tal",
        });
    const c = await query(
      "SELECT * FROM stock_counts WHERE id=$1 AND status='Kladde'",
      [Number(req.params.id)],
    );
    if (!c.rowCount)
      return res.status(400).json({ error: "Optællingen er ikke åben" });
    if (!canOperateWarehouse(req.user, Number(c.rows[0].warehouse_id)))
      return res.status(403).json({ error: "Ingen adgang til optællingen" });
    const r = await query(
      "UPDATE stock_count_lines SET counted_quantity=$1,variance=$1-system_quantity,note=$2 WHERE stock_count_id=$3 AND part_catalog_id=$4 RETURNING *",
      [
        counted,
        req.body.note || null,
        Number(req.params.id),
        Number(req.params.partId),
      ],
    );
    res.json(r.rows[0]);
  },
);
app.delete(
  "/api/stock-counts/:id",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        "SELECT id,count_number,warehouse_id,status FROM stock_counts WHERE id=$1 FOR UPDATE",
        [Number(req.params.id)],
      );
      if (!result.rowCount) throw new Error("Optællingen findes ikke");
      const count = result.rows[0];
      if (count.status !== "Kladde")
        throw new Error("Kun en optælling i kladde kan annulleres");
      if (!canOperateWarehouse(req.user, Number(count.warehouse_id)))
        throw new Error("Ingen adgang til optællingen");
      await client.query("DELETE FROM stock_counts WHERE id=$1", [count.id]);
      await client.query("COMMIT");
      res.json({ ok: true, count_number: count.count_number });
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);
app.post(
  "/api/stock-counts/:id/complete",
  requireAuth,
  requirePermission("inventory.adjust"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const cr = await client.query(
        "SELECT * FROM stock_counts WHERE id=$1 AND status='Kladde' FOR UPDATE",
        [Number(req.params.id)],
      );
      if (!cr.rowCount) throw new Error("Optællingen er ikke åben");
      const c = cr.rows[0];
      if (!canOperateWarehouse(req.user, Number(c.warehouse_id)))
        throw new Error("Ingen adgang til optællingen");
      const missing = await client.query(
        "SELECT count(*)::int count FROM stock_count_lines WHERE stock_count_id=$1 AND counted_quantity IS NULL",
        [c.id],
      );
      if (missing.rows[0].count)
        throw new Error(
          `${missing.rows[0].count} varelinjer mangler at blive optalt`,
        );
      const lines = await client.query(
        "SELECT * FROM stock_count_lines WHERE stock_count_id=$1 AND variance<>0",
        [c.id],
      );
      for (const l of lines.rows) {
        await client.query(
          "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity) VALUES($1,$2,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=$3,updated_at=now()",
          [c.warehouse_id, l.part_catalog_id, l.counted_quantity],
        );
        await client.query(
          "INSERT INTO inventory_transactions(part_catalog_id,from_warehouse_id,to_warehouse_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,$3,'optælling',$4,$5,$6,$7,$8)",
          [
            l.part_catalog_id,
            l.variance < 0 ? c.warehouse_id : null,
            l.variance > 0 ? c.warehouse_id : null,
            Math.abs(Number(l.variance)),
            l.variance < 0 ? "Svind/mangel" : "Overskud",
            c.count_number,
            l.note ||
              `System ${l.system_quantity}, optalt ${l.counted_quantity}`,
            req.user!.id,
          ],
        );
        await client.query(
          "UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",
          [l.part_catalog_id],
        );
      }
      await client.query(
        "UPDATE stock_counts SET status='Afsluttet',completed_by=$1,completed_at=now() WHERE id=$2",
        [req.user!.id, c.id],
      );
      await client.query("COMMIT");
      res.json({ ok: true, adjusted: lines.rowCount });
    } catch (e: any) {
      await client.query("ROLLBACK");
      res.status(400).json({ error: e.message });
    } finally {
      client.release();
    }
  },
);
app.get("/api/stock-requests", requireAuth, async (req, res) => {
  const r = await query(
    "SELECT sr.*,p.part_number,p.description,fw.name from_warehouse_name,tw.name to_warehouse_name,fs.name from_store_name,ts.name to_store_name,ru.name requested_by_name,du.name decided_by_name FROM stock_requests sr JOIN part_catalog p ON p.id=sr.part_catalog_id JOIN warehouses fw ON fw.id=sr.from_warehouse_id JOIN warehouses tw ON tw.id=sr.to_warehouse_id LEFT JOIN stores fs ON fs.id=fw.store_id LEFT JOIN stores ts ON ts.id=tw.store_id JOIN users ru ON ru.id=sr.requested_by LEFT JOIN users du ON du.id=sr.decided_by WHERE ($1 OR NOT $2 OR sr.requested_by=$3 OR sr.from_warehouse_id=$4 OR sr.to_warehouse_id=$4 OR sr.to_warehouse_id=ANY($5::int[]) OR sr.from_warehouse_id=ANY($5::int[])) ORDER BY CASE sr.status WHEN 'Afventer' THEN 0 ELSE 1 END,sr.created_at DESC",
    [
      req.user!.role === "admin",
      req.user!.warehouse_locked,
      req.user!.id,
      req.user!.default_warehouse_id || 0,
      (req.user!.vankit_ids || []).map(Number),
    ],
  );
  res.json(
    r.rows.map((x) => ({
      ...x,
      can_decide:
        x.status === "Afventer" &&
        canOperateWarehouse(req.user, x.from_warehouse_id),
      can_receive:
        x.status === "Afsendt" &&
        canOperateWarehouse(req.user, x.to_warehouse_id),
      can_cancel:
        (x.status === "Afsendt" && canOperateWarehouse(req.user, x.from_warehouse_id)) ||
        (x.status === "Afventer" && (x.requested_by === req.user!.id || canOperateWarehouse(req.user, x.from_warehouse_id))),
    })),
  );
});
app.post("/api/stock-requests", requireAuth, async (req, res) => {
  const b = req.body,
    qty = Number(b.quantity),
    from = Number(b.from_warehouse_id),
    to = req.user!.warehouse_locked && !b.direct_send
      ? Number(req.user!.default_warehouse_id)
      : Number(b.to_warehouse_id);
  if (!Number.isInteger(qty) || qty < 1)
    return res
      .status(400)
      .json({ error: "Antal skal være et positivt helt tal" });
  if (!from || !to || from === to)
    return res
      .status(400)
      .json({ error: "Vælg et andet afgivende lager og dit modtagende lager" });
  if (req.user!.warehouse_locked && !req.user!.default_warehouse_id)
    return res
      .status(400)
      .json({ error: "Du mangler et tilknyttet standardlager" });
  const stock = await query(
    "SELECT quantity-reserved_quantity available FROM warehouse_stock WHERE warehouse_id=$1 AND part_catalog_id=$2",
    [from, Number(b.part_catalog_id)],
  );
  if (!stock.rowCount || Number(stock.rows[0].available) < qty)
    return res
      .status(400)
      .json({ error: "Det valgte lager har ikke nok tilgængelige varer" });
  const direct = !!b.direct_send;
  if (direct && !canOperateWarehouse(req.user, from))
    return res.status(403).json({ error: "Du kan kun sende varer direkte fra dit eget lager" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const seq = await client.query("SELECT nextval('stock_requests_id_seq')::int id"),
      id = seq.rows[0].id,
      number = `${direct ? "OV" : "LA"}-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`;
    const r = await client.query(
      "INSERT INTO stock_requests(id,request_number,part_catalog_id,from_warehouse_id,to_warehouse_id,quantity,note,requested_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [id, number, Number(b.part_catalog_id), from, to, qty, b.note || null, req.user!.id],
    );
    if (direct) await sendStockRequest(client, r.rows[0], req.user!.id, String(b.carrier_reference || "").trim() || null);
    await client.query("COMMIT");
    res.status(201).json((await query("SELECT * FROM stock_requests WHERE id=$1", [id])).rows[0]);
  } catch (e: any) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
});
app.post("/api/stock-requests/:id/action", requireAuth, async (req, res) => {
  const action = String(req.body.action || "");
  if (!["approve", "send", "reject", "receive", "cancel"].includes(action))
    return res.status(400).json({ error: "Ukendt handling" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query("SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE", [Number(req.params.id) || 0]);
    if (!found.rowCount) throw new Error("Anmodningen findes ikke");
    const request = found.rows[0];
    if (action === "approve" || action === "send" || action === "reject") {
      if (request.status !== "Afventer") throw new Error("Anmodningen er allerede behandlet");
      if (!canOperateWarehouse(req.user, request.from_warehouse_id))
        throw new Error("Kun den afgivende butik kan behandle anmodningen");
      if (action === "reject")
        await client.query(
          "UPDATE stock_requests SET status='Afvist',decided_by=$1,decided_at=now(),receive_note=$2,updated_at=now() WHERE id=$3",
          [req.user!.id, String(req.body.note || "").trim() || null, request.id],
        );
      else await sendStockRequest(client, request, req.user!.id, String(req.body.carrier_reference || "").trim() || null);
    } else if (action === "receive") {
      if (request.status !== "Afsendt") throw new Error("Kun afsendte overførsler kan modtages");
      if (!canOperateWarehouse(req.user, request.to_warehouse_id))
        throw new Error("Kun den modtagende butik kan kvittere for modtagelsen");
      const received = req.body.quantity_received === undefined || req.body.quantity_received === "" ? Number(request.quantity) : Number(req.body.quantity_received);
      if (!Number.isInteger(received) || received < 0 || received > Number(request.quantity))
        throw new Error(`Modtaget antal skal være mellem 0 og ${request.quantity}`);
      const from = (await client.query("SELECT name FROM warehouses WHERE id=$1", [request.from_warehouse_id])).rows[0];
      if (received > 0) {
        await client.query(
          "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity) VALUES($1,$2,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=warehouse_stock.quantity+$3,updated_at=now()",
          [request.to_warehouse_id, request.part_catalog_id, received],
        );
        await client.query(
          "INSERT INTO inventory_transactions(part_catalog_id,to_warehouse_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,'overførsel',$3,$4,$5,$6,$7)",
          [request.part_catalog_id, request.to_warehouse_id, received, `Modtaget fra ${from?.name || "andet lager"}`, request.request_number, request.note, req.user!.id],
        );
      }
      const diff = Number(request.quantity) - received;
      const note = [String(req.body.note || "").trim(), diff ? `Difference: ${diff} stk. mangler ved modtagelse` : ""].filter(Boolean).join(" · ") || null;
      await client.query(
        "UPDATE stock_requests SET status='Modtaget',received_by=$1,received_at=now(),quantity_received=$2,receive_note=$3,updated_at=now() WHERE id=$4",
        [req.user!.id, received, note, request.id],
      );
      await client.query(
        "UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",
        [request.part_catalog_id],
      );
    } else {
      // cancel
      if (request.status === "Afventer") {
        if (request.requested_by !== req.user!.id && !canOperateWarehouse(req.user, request.from_warehouse_id))
          throw new Error("Kun den, der har anmodet, eller den afgivende butik kan annullere");
      } else if (request.status === "Afsendt") {
        if (!canOperateWarehouse(req.user, request.from_warehouse_id))
          throw new Error("Kun den afgivende butik kan annullere en afsendt overførsel");
        await client.query(
          "INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity) VALUES($1,$2,$3) ON CONFLICT(warehouse_id,part_catalog_id) DO UPDATE SET quantity=warehouse_stock.quantity+$3,updated_at=now()",
          [request.from_warehouse_id, request.part_catalog_id, request.quantity],
        );
        await client.query(
          "INSERT INTO inventory_transactions(part_catalog_id,to_warehouse_id,transaction_type,quantity,reason_code,reference,note,created_by) VALUES($1,$2,'overførsel',$3,'Overførsel annulleret – retur',$4,$5,$6)",
          [request.part_catalog_id, request.from_warehouse_id, request.quantity, request.request_number, request.note, req.user!.id],
        );
        await client.query(
          "UPDATE part_catalog SET stock_quantity=(SELECT COALESCE(sum(quantity),0) FROM warehouse_stock WHERE part_catalog_id=$1),updated_at=now() WHERE id=$1",
          [request.part_catalog_id],
        );
      } else throw new Error("Overførslen kan ikke annulleres");
      await client.query("UPDATE stock_requests SET status='Annulleret',updated_at=now() WHERE id=$1", [request.id]);
    }
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (e: any) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: e.message });
  } finally {
    client.release();
  }
});

async function createGlsShipmentLabel(shipmentId: number, userId?: number) {
  const [shipmentResult, integrationResult] = await Promise.all([
    query(
      `SELECT s.*,a.customer_email,a.customer_phone,a.contact_name,a.id activity_number
       FROM shipments s JOIN activities a ON a.id=s.activity_id WHERE s.id=$1`,
      [shipmentId],
    ),
    query("SELECT * FROM freight_integrations WHERE id=1"),
  ]);
  if (!shipmentResult.rowCount) throw new Error("Forsendelsen findes ikke");
  const shipment = shipmentResult.rows[0], integration = integrationResult.rows[0];
  if (!integration || integration.provider !== "GLS direkte" || !integration.enabled)
    throw new Error("GLS direkte er ikke aktiveret under Indstillinger → Fragt og labels");
  if (!integration.username || !integration.credential_encrypted || !integration.gls_customer_id || !integration.gls_contact_id)
    throw new Error("GLS-forbindelsen mangler brugernavn, adgangskode, kundenummer eller kontakt-id");
  if (!shipment.recipient_name || !shipment.address || !shipment.postal_code || !shipment.city)
    throw new Error("Modtager, adresse, postnummer og by skal udfyldes før labelen kan oprettes");
  const base = new URL(integration.base_url || "https://api.gls.dk/ws");
  const host = base.hostname.toLowerCase();
  if (base.protocol !== "https:" || !(host === "api.gls.dk" || host.endsWith(".gls.dk") || host.endsWith(".gls-group.eu") || host.endsWith(".gls-group.net")))
    throw new Error("GLS API-adressen skal være en godkendt HTTPS-adresse hos GLS");
  const endpoint = new URL(`${base.pathname.replace(/\/$/, "")}/DK/v1/CreateShipment`, base.origin);
  const shipmentDate = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const parcelCount = Math.max(1, Number(shipment.package_count || 1));
  const totalWeight = Math.max(.1, Number(shipment.weight_kg || parcelCount));
  const payload = {
    UserName: integration.username,
    Password: decryptCredential(integration.credential_encrypted),
    Customerid: integration.gls_customer_id,
    Contactid: integration.gls_contact_id,
    ShipmentDate: shipmentDate,
    Reference: shipment.shipment_number,
    System: "FixPhone CSM",
    LabelSize: null,
    LabelFormat: "PDF",
    Addresses: {
      Pickup: null,
      AlternativeShipper: null,
      Delivery: {
        Name1: shipment.recipient_name,
        Name2: null,
        Name3: null,
        Street1: shipment.address,
        CountryNum: "208",
        ZipCode: shipment.postal_code,
        City: shipment.city,
        Contact: shipment.contact_name || shipment.recipient_name,
        Email: shipment.customer_email || null,
        Phone: shipment.customer_phone || null,
        Mobile: shipment.customer_phone || null,
      },
    },
    Parcels: Array.from({ length: parcelCount }, (_, index) => ({
      Weight: Number((totalWeight / parcelCount).toFixed(3)),
      Reference: `${shipment.shipment_number}-${index + 1}`,
      Comment: `${company().company_name} sag #${shipment.activity_number}`,
      Cashservice: 0,
      AddOnLiabilityService: 0,
      WeightCategory: null,
      Height: 0,
      Width: 0,
      Length: 0,
    })),
    Services: {},
  };
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  });
  const raw = await response.text();
  let result: any;
  try { result = JSON.parse(raw); } catch { result = null; }
  if (!response.ok || !result?.PDF) {
    const reason = result?.Message || result?.message || result?.Error || raw.slice(0, 300) || `HTTP ${response.status}`;
    throw new Error(`GLS kunne ikke oprette labelen: ${reason}`);
  }
  const pdf = Buffer.from(String(result.PDF), "base64");
  if (pdf.length < 5 || pdf.subarray(0, 4).toString() !== "%PDF" || pdf.length > 15 * 1024 * 1024)
    throw new Error("GLS returnerede en ugyldig labelfil");
  const labelDirectory = path.join(uploadDir, "labels");
  fs.mkdirSync(labelDirectory, { recursive: true });
  const labelName = `gls-${shipment.id}-${crypto.randomBytes(8).toString("hex")}.pdf`;
  const labelFile = path.join(labelDirectory, labelName);
  await fs.promises.writeFile(labelFile, pdf, { flag: "wx" });
  const trackingNumber = result.Parcels?.[0]?.ParcelNumber || result.Parcels?.[0]?.UniqueNumber || null;
  const nextStatus = shipment.direction === "Indgående" ? "Afventer modtagelse" : "Klar";
  const updated = await query(
    "UPDATE shipments SET carrier='GLS',integration_provider='GLS direkte',external_shipment_id=$1,tracking_number=COALESCE($2,tracking_number),label_url=$3,label_file=$4,status=$5,updated_at=now() WHERE id=$6 RETURNING *",
    [result.ConsignmentId || null, trackingNumber, `/api/shipments/${shipment.id}/label.pdf`, labelName, nextStatus, shipment.id],
  );
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'shipment',$2,$3,$4,$5)",
    [shipment.activity_id, `GLS-label oprettet · ${shipment.shipment_number}`, trackingNumber, JSON.stringify({ shipment_id: shipment.id, consignment_id: result.ConsignmentId || null }), userId || null],
  );
  return updated.rows[0];
}

app.get("/api/activities/:id/shipments", requireAuth, async (req, res) => {
  const r = await query(
    "SELECT s.*,u.name created_by_name FROM shipments s LEFT JOIN users u ON u.id=s.created_by WHERE activity_id=$1 ORDER BY created_at DESC",
    [Number(req.params.id)],
  );
  res.json(r.rows);
});
app.post("/api/activities/:id/shipments", requireAuth, async (req, res) => {
  const b = req.body,
    seq = await query("SELECT nextval('shipments_id_seq')::int id"),
    id = seq.rows[0].id,
    number = `FS-${new Date().getFullYear()}-${String(id).padStart(6, "0")}`;
  const r = await query(
    "INSERT INTO shipments(id,shipment_number,activity_id,direction,carrier,service,tracking_number,status,recipient_name,address,postal_code,city,weight_kg,package_count,note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,'Kladde',$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *",
    [
      id,
      number,
      Number(req.params.id),
      b.direction || "Udgående",
      b.carrier || null,
      b.service || null,
      b.tracking_number || null,
      b.recipient_name || null,
      b.address || null,
      b.postal_code || null,
      b.city || null,
      b.weight_kg || null,
      Number(b.package_count || 1),
      b.note || null,
      req.user!.id,
    ],
  );
  res.status(201).json(r.rows[0]);
});
app.post("/api/shipments/:id/action", requireAuth, async (req, res) => {
  const status = String(req.body.status || ""),
    allowed = [
      "Kladde",
      "Afventer betaling",
      "Betalt",
      "Afventer modtagelse",
      "Klar",
      "Afsendt",
      "Leveret",
      "Returneret",
      "Annulleret",
    ];
  if (!allowed.includes(status))
    return res.status(400).json({ error: "Ukendt forsendelsesstatus" });
  const r = await query(
    "UPDATE shipments SET status=$1,tracking_number=COALESCE($2,tracking_number),label_paid=CASE WHEN $1='Betalt' THEN true ELSE label_paid END,shipped_at=CASE WHEN $1='Afsendt' THEN now() ELSE shipped_at END,delivered_at=CASE WHEN $1='Leveret' THEN now() ELSE delivered_at END,updated_at=now() WHERE id=$3 RETURNING *",
    [status, req.body.tracking_number || null, Number(req.params.id)],
  );
  if (!r.rowCount)
    return res.status(404).json({ error: "Forsendelsen findes ikke" });
  await query(
    "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'shipment',$2,$3,$4,$5)",
    [
      r.rows[0].activity_id,
      `Forsendelse ${r.rows[0].shipment_number} · ${status}`,
      r.rows[0].tracking_number || null,
      JSON.stringify({ shipment_id: r.rows[0].id }),
      req.user!.id,
    ],
  );
  if (status === "Annulleret") {
    await query(
      "UPDATE parts SET status='Annulleret',updated_at=now() WHERE type='freight_label' AND reference=$1",
      [`shipment-label:${r.rows[0].id}`],
    );
    await query(
      "UPDATE activities SET intake_label_price=COALESCE((SELECT sum(unit_price*quantity) FROM parts WHERE activity_id=$1 AND type='freight_label' AND status='Ydelse'),0),updated_at=now() WHERE id=$1",
      [r.rows[0].activity_id],
    );
  }
  if (status === "Betalt") {
    const integration = (await query("SELECT provider,enabled FROM freight_integrations WHERE id=1")).rows[0];
    if (integration?.provider === "GLS direkte" && integration.enabled) {
      try { return res.json(await createGlsShipmentLabel(r.rows[0].id, req.user!.id)); }
      catch (e: any) { return res.status(400).json({ error: `Betalingen er registreret, men ${e.message}` }); }
    }
  }
  res.json(r.rows[0]);
});

app.post("/api/shipments/:id/generate-label", requireAuth, async (req, res) => {
  try { res.json(await createGlsShipmentLabel(Number(req.params.id), req.user!.id)); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

app.get("/api/shipments/:id/label.pdf", requireAuth, async (req, res) => {
  const shipment = (await query("SELECT shipment_number,label_file FROM shipments WHERE id=$1", [Number(req.params.id)])).rows[0];
  if (!shipment?.label_file) return res.status(404).json({ error: "Forsendelsen har ingen label" });
  const labelDirectory = path.resolve(uploadDir, "labels"), file = path.resolve(labelDirectory, path.basename(shipment.label_file));
  if (!file.startsWith(labelDirectory + path.sep) || !fs.existsSync(file))
    return res.status(404).json({ error: "Labelfilen findes ikke" });
  res.type("application/pdf");
  res.setHeader("Content-Disposition", `inline; filename=${shipment.shipment_number}.pdf`);
  res.sendFile(file);
});

// Rettigheder pr. medarbejder: se server/profiles.ts

const aiPolicy = {
  name: "CSM Kontrolagent",
  mode: "Forklarlig kontrol · ingen ekstern AI",
  may: [
    "Læse sager, prisoverslag, fakturaer, tidsforbrug og reservedelsbeløb",
    "Sammenligne afregningstype, prisoverslag og fakturagrundlag",
    "Oprette interne advarsler med dokumentation og anbefaling",
    "Genkontrollere sager efter anmodning fra en medarbejder",
  ],
  mayNot: [
    "Ændre sager, priser, prisoverslag, fakturaer, betalinger eller lager",
    "Sende e-mail eller SMS eller kontakte kunder og partnere",
    "Godkende prisoverslag, bogføre, eksportere til økonomisystem eller lukke sager",
    "Træffe afgørelser uden en medarbejders godkendelse",
    "Sende kunde- eller sagsdata til en ekstern AI-tjeneste",
  ],
};
type AiFinding = {
  key: string;
  severity: "Kritisk" | "Høj" | "Mellem" | "Lav";
  title: string;
  explanation: string;
  recommendation: string;
  evidence: Record<string, unknown>;
};
function evaluateActivity(row: any): AiFinding[] {
  const findings: AiFinding[] = [],
    payment = String(row.payment_type || "").toLowerCase(),
    invoiceSubtotal = Number(row.invoice_subtotal || 0),
    invoiceCount = Number(row.invoice_count || 0),
    quoteTotal = Number(row.accepted_quote_total || 0),
    expected = Number(row.expected_subtotal || 0),
    partsCost = Number(row.parts_cost || 0);
  const warranty =
    payment.includes("garanti") ||
    payment.includes("reklamation") ||
    payment.includes("kulance");
  const billable = payment.includes("kundebetalt") || payment === "faktura";
  if (warranty && invoiceCount > 0 && invoiceSubtotal > 0)
    findings.push({
      key: "invoice_on_warranty",
      severity: "Kritisk",
      title: "Faktura på garanti-/kulancesag",
      explanation: `Sagen er markeret som ${row.payment_type}, men har et fakturagrundlag på ${invoiceSubtotal.toFixed(2)} kr.`,
      recommendation:
        "Kontrollér fakturamodtager og afregningstype før bogføring eller afsendelse.",
      evidence: {
        payment_type: row.payment_type,
        invoice_subtotal: invoiceSubtotal,
        invoice_count: invoiceCount,
      },
    });
  if (
    invoiceCount > 0 &&
    quoteTotal > 0 &&
    Math.abs(invoiceSubtotal - quoteTotal) > Math.max(25, quoteTotal * 0.02)
  )
    findings.push({
      key: "invoice_quote_difference",
      severity: "Høj",
      title: "Faktura afviger fra accepteret prisoverslag",
      explanation: `Accepteret prisoverslag er ${quoteTotal.toFixed(2)} kr., mens fakturaens subtotal er ${invoiceSubtotal.toFixed(2)} kr.`,
      recommendation:
        "Sammenlign fakturalinjer med det senest accepterede prisoverslag.",
      evidence: {
        accepted_quote: quoteTotal,
        invoice_subtotal: invoiceSubtotal,
        difference: invoiceSubtotal - quoteTotal,
      },
    });
  if (invoiceCount > 0 && !row.activity_verified)
    findings.push({
      key: "invoice_not_verified",
      severity: "Mellem",
      title: "Faktureret uden aktivitetskontrol",
      explanation:
        "Der findes en faktura, men aktiviteten er ikke markeret som kontrolleret.",
      recommendation:
        "Lad en medarbejder kontrollere sagsdata og markere aktiviteten som verificeret.",
      evidence: { invoice_count: invoiceCount, activity_verified: false },
    });
  if (row.closed && !String(row.repair_description || "").trim())
    findings.push({
      key: "closed_without_repair",
      severity: "Mellem",
      title: "Lukket uden reparationsbeskrivelse",
      explanation:
        "Sagen er lukket, men der mangler dokumentation af det udførte arbejde.",
      recommendation: "Tilføj en reparations- eller afslutningsbeskrivelse.",
      evidence: { closed: true, status: row.status },
    });
  if (row.closed && billable && invoiceCount === 0)
    findings.push({
      key: "billable_not_invoiced",
      severity: "Høj",
      title: "Betalingssag lukket uden faktura",
      explanation: `En afsluttet sag med afregningstypen ${row.payment_type} har ingen faktura.`,
      recommendation:
        "Kontrollér om sagen er betalt kontant/online, eller om der mangler fakturering.",
      evidence: { payment_type: row.payment_type, invoice_count: 0 },
    });
  if (
    invoiceCount > 0 &&
    Number(row.accepted_quote_count || 0) === 0 &&
    Number(row.rejected_quote_count || 0) > 0
  )
    findings.push({
      key: "invoice_after_rejected_quote",
      severity: "Høj",
      title: "Faktura trods afvist prisoverslag",
      explanation:
        "Der er faktureret på en sag med afvist prisoverslag og uden et accepteret prisoverslag.",
      recommendation:
        "Kontrollér kundens acceptgrundlag og dokumentér eventuel senere aftale.",
      evidence: {
        rejected_quotes: Number(row.rejected_quote_count),
        accepted_quotes: 0,
      },
    });
  if (
    billable &&
    invoiceCount > 0 &&
    partsCost > 0 &&
    invoiceSubtotal < partsCost
  )
    findings.push({
      key: "below_parts_cost",
      severity: "Kritisk",
      title: "Fakturabeløb er lavere end reservedelskost",
      explanation: `Fakturaens subtotal på ${invoiceSubtotal.toFixed(2)} kr. er lavere end reservedelskost på ${partsCost.toFixed(2)} kr.`,
      recommendation: "Kontrollér antal, indkøbspris, rabat og fakturalinjer.",
      evidence: { invoice_subtotal: invoiceSubtotal, parts_cost: partsCost },
    });
  if (
    billable &&
    invoiceCount > 0 &&
    expected > 100 &&
    Math.abs(invoiceSubtotal - expected) > Math.max(100, expected * 0.2)
  )
    findings.push({
      key: "price_calculation_difference",
      severity: "Mellem",
      title: "Pris afviger fra beregnet arbejde og dele",
      explanation: `Beregnet grundlag er ${expected.toFixed(2)} kr., mens fakturaens subtotal er ${invoiceSubtotal.toFixed(2)} kr.`,
      recommendation:
        "Kontrollér teknikerens tid, reservedelslinjer og eventuelle aftalte rabatter.",
      evidence: {
        expected_subtotal: expected,
        invoice_subtotal: invoiceSubtotal,
        difference: invoiceSubtotal - expected,
      },
    });
  return findings;
}
async function reviewActivities(activityId: number | null, userId: number) {
  const r = await query(
    `SELECT a.*,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,COALESCE(inv.invoice_count,0)::int invoice_count,COALESCE(inv.invoice_subtotal,0)::numeric invoice_subtotal,COALESCE(inv.invoice_total,0)::numeric invoice_total,COALESCE(q.accepted_quote_count,0)::int accepted_quote_count,COALESCE(q.accepted_quote_total,0)::numeric accepted_quote_total,COALESCE(q.rejected_quote_count,0)::int rejected_quote_count,COALESCE(parts.parts_sales,0)::numeric parts_sales,COALESCE(parts.parts_cost,0)::numeric parts_cost,(COALESCE(a.calculated_price,a.labor_hours*a.labor_rate,0)+COALESCE(parts.parts_sales,0))::numeric expected_subtotal FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN LATERAL(SELECT count(*) FILTER(WHERE invoice_type='Faktura') invoice_count,sum(CASE WHEN invoice_type='Kreditnota' THEN -subtotal ELSE subtotal END) invoice_subtotal,sum(CASE WHEN invoice_type='Kreditnota' THEN -total ELSE total END) invoice_total FROM invoices WHERE activity_id=a.id)inv ON true LEFT JOIN LATERAL(SELECT count(*) FILTER(WHERE status='Accepteret') accepted_quote_count,count(*) FILTER(WHERE status='Afvist') rejected_quote_count,(SELECT COALESCE(sum(l.quantity*l.unit_price),0) FROM quote_lines l WHERE l.quote_id=(SELECT id FROM quotes WHERE activity_id=a.id AND status='Accepteret' ORDER BY accepted_at DESC NULLS LAST,id DESC LIMIT 1)) accepted_quote_total FROM quotes WHERE activity_id=a.id)q ON true LEFT JOIN LATERAL(SELECT sum(p.quantity*p.unit_price) FILTER(WHERE p.status IN ('Reserveret','Del modtaget','Klar til montering','Forbrugt','Udleveret')) parts_sales,sum(p.quantity*pc.cost_price) FILTER(WHERE p.status IN ('Reserveret','Del modtaget','Klar til montering','Forbrugt','Udleveret')) parts_cost FROM parts p LEFT JOIN part_catalog pc ON pc.id=p.part_catalog_id WHERE p.activity_id=a.id)parts ON true WHERE ($1::int IS NULL OR a.id=$1)`,
    [activityId],
  );
  let count = 0;
  for (const row of r.rows) {
    const findings = evaluateActivity(row),
      keys = findings.map((f) => f.key);
    for (const f of findings) {
      count++;
      await query(
        "INSERT INTO ai_findings(activity_id,finding_key,severity,title,explanation,evidence,recommendation,status) VALUES($1,$2,$3,$4,$5,$6,$7,'Åben') ON CONFLICT(activity_id,finding_key) DO UPDATE SET severity=excluded.severity,title=excluded.title,explanation=excluded.explanation,evidence=excluded.evidence,recommendation=excluded.recommendation,last_seen_at=now(),status=CASE WHEN ai_findings.status IN ('Behandles','Accepteret risiko') THEN ai_findings.status ELSE 'Åben' END",
        [
          row.id,
          f.key,
          f.severity,
          f.title,
          f.explanation,
          JSON.stringify(f.evidence),
          f.recommendation,
        ],
      );
    }
    const existing = await query(
      "SELECT id,finding_key,status FROM ai_findings WHERE activity_id=$1",
      [row.id],
    );
    for (const old of existing.rows)
      if (!keys.includes(old.finding_key) && old.status !== "Løst")
        await query(
          "UPDATE ai_findings SET status='Løst',reviewed_at=now(),review_note='Løst automatisk ved genkontrol' WHERE id=$1",
          [old.id],
        );
  }
  await query(
    "INSERT INTO ai_review_runs(scope,scanned_count,finding_count,created_by) VALUES($1,$2,$3,$4)",
    [
      activityId ? `Aktivitet #${activityId}` : "Alle aktiviteter",
      r.rowCount || 0,
      count,
      userId,
    ],
  );
  return { scanned: r.rowCount || 0, findings: count };
}
app.get("/api/ai/policy", requireAuth, (_req, res) => res.json(aiPolicy));
app.get(
  "/api/ai/findings",
  requireAuth,
  requirePermission("reports.view"),
  async (req, res) => {
    const status = String(req.query.status || "Åben"),
      severity = String(req.query.severity || "");
    const findings = await query(
      "SELECT f.*,a.status activity_status,a.payment_type,a.serial_number,a.vendor,a.product,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,u.name reviewed_by_name FROM ai_findings f JOIN activities a ON a.id=f.activity_id LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=f.reviewed_by WHERE ($1='' OR f.status=$1) AND ($2='' OR f.severity=$2) ORDER BY CASE f.severity WHEN 'Kritisk' THEN 1 WHEN 'Høj' THEN 2 WHEN 'Mellem' THEN 3 ELSE 4 END,f.last_seen_at DESC",
      [status, severity],
    );
    const summary = await query(
      "SELECT count(*) FILTER(WHERE status='Åben')::int open,count(*) FILTER(WHERE status='Åben' AND severity='Kritisk')::int critical,count(*) FILTER(WHERE status='Behandles')::int handling,max(last_seen_at) last_scan FROM ai_findings",
    );
    res.json({ items: findings.rows, summary: summary.rows[0] });
  },
);
app.post(
  "/api/ai/review",
  requireAuth,
  requirePermission("reports.view"),
  async (req, res) => {
    const activityId = req.body.activity_id
      ? Number(req.body.activity_id)
      : null;
    if (activityId && !Number.isInteger(activityId))
      return res.status(400).json({ error: "Ugyldigt aktivitetsnummer" });
    res.json(await reviewActivities(activityId, req.user!.id));
  },
);
app.patch(
  "/api/ai/findings/:id",
  requireAuth,
  requirePermission("reports.view"),
  async (req, res) => {
    const status = String(req.body.status || ""),
      allowed = ["Åben", "Behandles", "Accepteret risiko", "Løst"];
    if (!allowed.includes(status))
      return res.status(400).json({ error: "Ukendt kontrolstatus" });
    const r = await query(
      "UPDATE ai_findings SET status=$1,review_note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$4 RETURNING *",
      [
        status,
        req.body.review_note || null,
        req.user!.id,
        Number(req.params.id),
      ],
    );
    if (!r.rowCount)
      return res.status(404).json({ error: "Kontrolpunktet findes ikke" });
    res.json(r.rows[0]);
  },
);

function validImei(value: string) {
  if (!/^\d{15}$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let n = Number(value[i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}
function decodeHtmlJson(value: string) {
  const pre = value.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i)?.[1] || value;
  return pre
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
app.get("/api/imei/:imei", requireAuth, async (req, res) => {
  const imei = String(req.params.imei || "").trim();
  if (!validImei(imei))
    return res
      .status(400)
      .json({
        error: "IMEI skal være 15 cifre og have et gyldigt kontrolciffer",
      });
  const cached = await query(
    "SELECT imei,brand,model,model_name,provider,checked_at FROM imei_lookups WHERE imei=$1 AND checked_at>now()-interval '30 days'",
    [imei],
  );
  if (cached.rowCount && !req.query.refresh)
    return res.json({ ...cached.rows[0], cached: true });
  const providerUrl = (
    process.env.IMEI_LOOKUP_URL ||
    "https://alpha.imeicheck.com/api/modelBrandName"
  ).replace(/\/$/, "");
  const target = `${providerUrl}?imei=${encodeURIComponent(imei)}&format=json`,
    flareUrl = process.env.FLARESOLVERR_URL || "http://192.168.0.27:32098/v1";
  try {
    const response = await fetch(flareUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        cmd: "request.get",
        url: target,
        maxTimeout: 30000,
      }),
      signal: AbortSignal.timeout(35000),
    });
    if (!response.ok)
      throw new Error(`FlareSolverr svarede ${response.status}`);
    const flare: any = await response.json();
    if (flare.status !== "ok" || Number(flare.solution?.status) !== 200)
      throw new Error(flare.message || "IMEI-tjenesten kunne ikke åbnes");
    const parsed = JSON.parse(
        decodeHtmlJson(String(flare.solution.response || "{}")),
      ),
      obj = parsed.object || {},
      brand = String(obj.brand || parsed.brand || "").trim(),
      model = String(obj.model || parsed.model || "").trim(),
      modelName = String(obj.name || parsed.name || "").trim();
    if (!brand && !model && !modelName)
      throw new Error("IMEI-tjenesten returnerede ingen modeloplysninger");
    await query(
      "INSERT INTO imei_lookups(imei,brand,model,model_name,provider,provider_response,checked_by,checked_at) VALUES($1,$2,$3,$4,'imeicheck.com',$5,$6,now()) ON CONFLICT(imei) DO UPDATE SET brand=excluded.brand,model=excluded.model,model_name=excluded.model_name,provider=excluded.provider,provider_response=excluded.provider_response,checked_by=excluded.checked_by,checked_at=now()",
      [
        imei,
        brand || null,
        model || null,
        modelName || null,
        JSON.stringify(parsed),
        req.user!.id,
      ],
    );
    res.json({
      imei,
      brand,
      model,
      model_name: modelName,
      provider: "imeicheck.com",
      cached: false,
    });
  } catch (e: any) {
    res
      .status(502)
      .json({
        error: `IMEI-opslag er midlertidigt utilgængeligt: ${e.message}`,
      });
  }
});

app.get("/api/printer-settings", requireAuth, async (req, res) =>
  res.json(await printerSettings(req.user!.id)),
);
app.put("/api/printer-settings", requireAuth, async (req, res) => {
  const b = req.body,
    width = Math.min(110, Math.max(20, Number(b.label_width_mm || 50))),
    height = Math.min(150, Math.max(15, Number(b.label_height_mm || 30))),
    copies = Math.min(10, Math.max(1, Math.floor(Number(b.label_copies || 1)))),
    receiptWidth = [58, 80].includes(Number(b.receipt_width_mm))
      ? Number(b.receipt_width_mm)
      : 80,
    paper = ["A4", "A5", "Letter"].includes(b.document_paper_size)
      ? b.document_paper_size
      : "A4",
    orientation =
      b.document_orientation === "landscape" ? "landscape" : "portrait";
  const r = await query(
    "INSERT INTO user_printer_settings(user_id,print_mode,label_printer_name,label_width_mm,label_height_mm,label_copies,receipt_printer_name,receipt_width_mm,document_printer_name,document_paper_size,document_orientation,updated_at) VALUES($1,'browser',$2,$3,$4,$5,$6,$7,$8,$9,$10,now()) ON CONFLICT(user_id) DO UPDATE SET label_printer_name=excluded.label_printer_name,label_width_mm=excluded.label_width_mm,label_height_mm=excluded.label_height_mm,label_copies=excluded.label_copies,receipt_printer_name=excluded.receipt_printer_name,receipt_width_mm=excluded.receipt_width_mm,document_printer_name=excluded.document_printer_name,document_paper_size=excluded.document_paper_size,document_orientation=excluded.document_orientation,updated_at=now() RETURNING *",
    [
      req.user!.id,
      String(b.label_printer_name || "").trim() || null,
      width,
      height,
      copies,
      String(b.receipt_printer_name || "").trim() || null,
      receiptWidth,
      String(b.document_printer_name || "").trim() || null,
      paper,
      orientation,
    ],
  );
  res.json(r.rows[0]);
});
app.get("/api/printer-settings/test/:kind", requireAuth, async (req, res) => {
  const settings = await printerSettings(req.user!.id),
    kind = String(req.params.kind),
    now = new Date().toLocaleString("da-DK");
  let pageSize = "A4 portrait",
    body = "",
    profile = settings.document_printer_name;
  if (kind === "label") {
    profile = settings.label_printer_name;
    pageSize = `${Number(settings.label_width_mm)}mm ${Number(settings.label_height_mm)}mm`;
    const barcode = await bwipjs.toBuffer({
        bcid: "code128",
        text: "TEST-1234",
        scale: 2,
        height: 8,
        includetext: false,
        padding: 0,
      }),
      image = `data:image/png;base64,${barcode.toString("base64")}`;
    body = `<section class="sheet" style="padding:2.2mm;display:flex;flex-direction:column;justify-content:space-between"><b style="font-size:4mm">${escapeHtml(company().company_name)} · TEST</b><img src="${image}" style="width:100%;height:9mm;object-fit:contain"><small style="font-size:2.5mm">Labelprinter · ${escapeHtml(now)}</small></section>`;
  } else if (kind === "receipt") {
    profile = settings.receipt_printer_name;
    pageSize = `${Number(settings.receipt_width_mm)}mm auto`;
    body = `<section class="sheet" style="padding:5mm 3mm;min-height:100mm;text-align:center"><b style="font-size:5mm">${escapeHtml(company().company_name)}</b><p>TEST AF BONPRINTER</p><hr><p style="text-align:left">Printerprofil: ${escapeHtml(settings.receipt_printer_name || "Ikke navngivet")}<br>Tidspunkt: ${escapeHtml(now)}</p><hr><b>Udskrivning fungerer</b></section>`;
  } else {
    pageSize = `${escapeHtml(settings.document_paper_size)} ${escapeHtml(settings.document_orientation)}`;
    body = `<section class="sheet" style="padding:22mm"><h1>${escapeHtml(company().company_name)} - testside</h1><p>Almindelig printer: <b>${escapeHtml(settings.document_printer_name || "Ikke navngivet")}</b></p><p>${escapeHtml(now)}</p><hr><p>Hvis hele siden vises korrekt, er dokumentprinterens profil klar.</p></section>`;
  }
  res.type("html").send(printableHtml("Printertest", pageSize, body, profile));
});

// Sagsrapporter som PDF (servicerapport, kunderapport, følgeseddel). Bruges af udskriftsmenuen og som mailvedhæftning.
async function activityReportPdf(id: number, rawType: string, user: Express.Request["user"], pricesWanted = true) {
  const type = String(rawType || "service").toLowerCase(),
    r = await query(
      "SELECT a.*,c.name customer_name,c.contact_name customer_contact,c.email customer_master_email,c.phone customer_master_phone,u.name assigned_name,s.name store_name,s.address store_address,s.postal_code store_postal_code,s.city store_city FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN users u ON u.id=a.assigned_to LEFT JOIN stores s ON s.id=COALESCE(a.store_id,u.store_id,a.intake_store_id) WHERE a.id=$1",
      [id],
    );
  if (!r.rowCount) return null;
  const a = r.rows[0];
  a.customer_email = a.customer_email || a.customer_master_email;
  a.customer_phone = a.customer_phone || a.customer_master_phone;
  const parts = (
      await query("SELECT * FROM parts WHERE activity_id=$1 ORDER BY id", [id])
    ).rows,
    shipments = (
      await query("SELECT * FROM shipments WHERE activity_id=$1 ORDER BY id", [
        id,
      ])
    ).rows;
  const titles: any = {
      service: "Servicerapport",
      customer: "Kunderapport",
      delivery: "Følgeseddel",
    },
    title = titles[type] || titles.service;
  if (type === "service") {
    const barcode = await bwipjs.toBuffer({
      bcid: "code128",
      text: String(id),
      scale: 3,
      height: 10,
      includetext: false,
      padding: 0,
    });
    const includePrices =
        hasPermission(user, "finance.view") && pricesWanted,
      serviceBuffer = await buildServiceReport(
        a,
        parts,
        barcode,
        includePrices,
      );
    return { buffer: serviceBuffer, filename: `servicerapport-${id}${includePrices ? "" : "-uden-priser"}.pdf` };
  }
  const buffer = await pdfBuffer((doc) => {
    pdfTitle(
      doc,
      title,
      `Aktivitet #${a.id} · ${new Date().toLocaleDateString("da-DK")}`,
    );
    pdfRow(doc, "Kunde", a.customer_name_snapshot || a.customer_name);
    pdfRow(doc, "Kontakt", a.contact_name || a.customer_contact);
    pdfRow(doc, "Produkt", [a.vendor, a.product].filter(Boolean).join(" "));
    pdfRow(doc, "Serie / IMEI", a.serial_number);
    pdfRow(doc, "Opgave", a.task);
    if (type !== "delivery") {
      pdfRow(
        doc,
        "Skader",
        [a.visible_damage, a.other_damage].filter(Boolean).join(" · "),
      );
      pdfRow(doc, "Tilbehør", a.accessories);
      pdfRow(doc, "Reparation", a.repair_description);
      pdfRow(
        doc,
        "Tidsforbrug",
        `${Number(a.labor_hours || 0).toFixed(2)} timer`,
      );
      pdfRow(
        doc,
        "Status",
        `${a.status}${a.substatus ? ` · ${a.substatus}` : ""}`,
      );
    }
    if (type === "delivery") {
      pdfRow(doc, "Leveres til", a.delivery_customer_name || a.customer_name);
      pdfRow(
        doc,
        "Adresse",
        [
          a.delivery_street || a.delivery_address,
          a.delivery_postal_code,
          a.delivery_city,
        ]
          .filter(Boolean)
          .join(", "),
      );
      pdfRow(doc, "Fragt", a.self_pickup ? "Selvafhentning" : a.carrier);
      pdfRow(
        doc,
        "Tracking",
        shipments[0]?.tracking_number || a.carrier_reference,
      );
    }
    doc
      .moveDown()
      .fillColor("#102a43")
      .fontSize(12)
      .text("Reservedele")
      .moveDown(0.4);
    if (parts.length)
      for (const p of parts)
        doc
          .fontSize(9)
          .fillColor("#23354b")
          .text(
            `${p.quantity} × ${p.part_number} · ${p.description} · ${p.status}`,
          );
    else
      doc
        .fontSize(9)
        .fillColor("#718095")
        .text("Ingen reservedele registreret");
    doc
      .moveDown(2)
      .fontSize(9)
      .fillColor("#718095")
      .text(
        "Dato / underskrift: ______________________________________________",
      );
  });
  return { buffer, filename: `${String(title).toLowerCase().replace(/ø/g, "oe")}-${id}.pdf` };
}
app.get("/api/activities/:id/report.pdf", requireAuth, async (req, res) => {
  const id = validId(req.params.id);
  const out = id ? await activityReportPdf(id, String(req.query.type || "service"), req.user, String(req.query.prices || "1") !== "0") : null;
  if (!out) return res.status(404).json({ error: "Aktiviteten findes ikke" });
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename=${out.filename}`);
  res.end(out.buffer);
});
// Prisoverslag som PDF. Bruges internt, fra partnerportalen og fra kundens svarlink.
// partnerAccountId / onlyShared begrænser til prisoverslag, der er sendt til kunden.
async function quotePdf(quoteId: number, opts: { partnerAccountId?: number; onlyShared?: boolean } = {}) {
    const q = (
      await query(
        "SELECT q.*,a.serial_number,a.product,a.customer_name_snapshot,a.company_name,c.name customer_name FROM quotes q JOIN activities a ON a.id=q.activity_id LEFT JOIN customers c ON c.id=a.customer_id WHERE q.id=$1 AND ($2::int IS NULL OR a.partner_account_id=$2) AND (NOT $3::boolean OR q.status IN ('Sendt','Accepteret','Afvist'))",
        [quoteId, opts.partnerAccountId ?? null, !!(opts.onlyShared || opts.partnerAccountId)],
      )
    ).rows[0];
    if (!q) return null;
    const lines = (
        await query("SELECT * FROM quote_lines WHERE quote_id=$1 ORDER BY id", [
          q.id,
        ])
      ).rows,
      sectionTotal = (section:string) => lines.filter((l:any)=>l.outcome_section===section).reduce((n:number,l:any)=>n+Number(l.quantity)*Number(l.unit_price),0);
    const buffer = await pdfBuffer((doc) => {
      const navy = "#07304f", lime = "#7fd000", ink = "#18354d", muted = "#65798b", line = "#dce5eb";
      const dkk = (value:number) => new Intl.NumberFormat("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value) + " kr.";
      const pageWidth = doc.page.width, contentWidth = pageWidth - 96;

      doc.rect(0, 0, pageWidth, 128).fill(navy);
      doc.rect(0, 122, pageWidth, 6).fill(lime);
      doc.roundedRect(48, 31, 46, 46, 12).fill(lime);
      const initials = company().company_name.split(/\s+/).map((w: string) => w[0] || "").join("").slice(0, 2).toUpperCase() || "FP";
      doc.font("Helvetica-Bold").fillColor(navy).fontSize(17).text(initials, 58, 44, { width: 27, align: "center" });
      doc.fillColor("#ffffff").fontSize(21).text(company().company_name, 108, 31);
      doc.font("Helvetica").fillColor("#b9cbd9").fontSize(8).text("REPARATION · SERVICE · RÅDGIVNING", 108, 58, { characterSpacing: 1.2 });
      doc.font("Helvetica-Bold").fillColor("#ffffff").fontSize(25).text("Prisoverslag", 48, 88);
      doc.font("Helvetica").fillColor("#d8e4ec").fontSize(9).text(`#${q.id}  ·  Sag #${q.activity_id}`, 397, 96, { width: 150, align: "right" });

      doc.roundedRect(48, 151, contentWidth, 102, 12).fill("#f4f8fa").strokeColor(line).stroke();
      const details = [
        ["KUNDE", q.company_name || q.customer_name_snapshot || q.customer_name || "-"],
        ["PRODUKT", q.product || "-"],
        ["SERIE / IMEI", q.serial_number || "-"],
        ["GYLDIGT TIL", q.valid_until ? new Date(q.valid_until).toLocaleDateString("da-DK") : "Ikke angivet"],
      ];
      details.forEach(([label,value],index) => {
        const col = index % 2, row = Math.floor(index / 2), x = 65 + col * 250, y = 169 + row * 39;
        doc.font("Helvetica-Bold").fillColor(muted).fontSize(7).text(String(label), x, y, { characterSpacing: .7 });
        doc.font("Helvetica").fillColor(ink).fontSize(10.5).text(String(value), x, y + 12, { width: 215, ellipsis: true });
      });

      let y = 273;
      if (String(q.text || "").trim()) {
        const intro = String(q.text).trim(), introHeight = Math.max(58, doc.heightOfString(intro, { width: 455, lineGap: 2 }) + 28);
        doc.roundedRect(48, y, contentWidth, introHeight, 10).fill("#eef5f8");
        doc.rect(48, y, 5, introHeight).fill(lime);
        doc.font("Helvetica").fillColor(ink).fontSize(10).text(intro, 67, y + 14, { width: 455, lineGap: 2 });
        y += introHeight + 16;
      }

      const drawSection = (section:"accepted"|"rejected") => {
        const chosen = lines.filter((l:any) => l.outcome_section === section), total = sectionTotal(section), vat = total * Number(q.vat_rate) / 100;
        const isAccepted = section === "accepted", accent = isAccepted ? "#168263" : "#c45252", tint = isAccepted ? "#edf8f3" : "#fff3f1";
        const title = isAccepted ? "Ved accept" : "Ved afvisning";
        const help = isAccepted ? "Arbejdet og delene nedenfor udføres ved kundens godkendelse." : "Disse linjer gælder, hvis kunden ikke ønsker reparationen udført.";
        const rowHeights = (chosen.length ? chosen : [{description:"Ingen linjer",line_type:""}]).map((l:any) => Math.max(27, doc.heightOfString(String(l.description || ""), { width: 210, lineGap: 1 }) + 13));
        const height = 72 + rowHeights.reduce((sum:number,h:number)=>sum+h,0) + 62;
        if (y + height > 750) { doc.addPage(); y = 48; }
        doc.roundedRect(48, y, contentWidth, height, 12).fill("#ffffff").strokeColor(line).stroke();
        doc.roundedRect(48, y, contentWidth, 54, 12).fill(tint);
        doc.rect(48, y + 42, contentWidth, 12).fill(tint);
        doc.roundedRect(63, y + 14, 25, 25, 7).fill(accent);
        doc.font("Helvetica-Bold").fillColor("#ffffff").fontSize(14).text(isAccepted ? "+" : "-", 69, y + 18, { width: 13, align: "center" });
        doc.fillColor(accent).fontSize(12).text(title.toUpperCase(), 99, y + 12);
        doc.font("Helvetica").fillColor(muted).fontSize(8).text(help, 99, y + 29, { width: 420 });
        let rowY = y + 54;
        doc.rect(49, rowY, contentWidth - 2, 22).fill("#f8fafb");
        doc.font("Helvetica-Bold").fillColor(muted).fontSize(6.7).text("TYPE", 62, rowY + 8).text("BESKRIVELSE", 128, rowY + 8).text("ANTAL", 350, rowY + 8, { width: 35, align: "right" }).text("PRIS", 390, rowY + 8, { width: 65, align: "right" }).text("I ALT", 460, rowY + 8, { width: 74, align: "right" });
        rowY += 22;
        const displayLines = chosen.length ? chosen : [{description:"Ingen linjer",line_type:"",quantity:0,unit_price:0}];
        displayLines.forEach((l:any,index:number) => {
          const h = rowHeights[index];
          if (index) doc.moveTo(62, rowY).lineTo(534, rowY).strokeColor("#edf1f4").stroke();
          doc.font("Helvetica-Bold").fillColor(accent).fontSize(7.5).text(String(l.line_type || "-"), 62, rowY + 9, { width: 58 });
          doc.font("Helvetica").fillColor(ink).fontSize(8.5).text(String(l.description || ""), 128, rowY + 8, { width: 210, lineGap: 1 });
          if (chosen.length) {
            doc.text(String(Number(l.quantity)), 350, rowY + 8, { width: 35, align: "right" });
            doc.text(dkk(Number(l.unit_price)), 390, rowY + 8, { width: 65, align: "right" });
            doc.font("Helvetica-Bold").text(dkk(Number(l.quantity) * Number(l.unit_price)), 460, rowY + 8, { width: 74, align: "right" });
          }
          rowY += h;
        });
        doc.moveTo(62, rowY).lineTo(534, rowY).strokeColor(line).stroke();
        doc.font("Helvetica").fillColor(muted).fontSize(8).text("Ekskl. moms", 350, rowY + 10, { width: 105, align: "right" });
        doc.fillColor(ink).text(dkk(total), 466, rowY + 10, { width: 68, align: "right" });
        doc.fillColor(muted).text(`Moms (${Number(q.vat_rate)}%)`, 350, rowY + 25, { width: 105, align: "right" });
        doc.fillColor(ink).text(dkk(vat), 466, rowY + 25, { width: 68, align: "right" });
        doc.font("Helvetica-Bold").fillColor(accent).fontSize(11).text("I alt inkl. moms", 350, rowY + 42, { width: 105, align: "right" }).text(dkk(total + vat), 455, rowY + 42, { width: 79, align: "right" });
        y += height + 14;
      };
      drawSection("accepted");
      drawSection("rejected");

      if (y < 720) {
        const answered = q.status === "Accepteret" || q.status === "Afvist";
        const when = q.responded_at ? " " + new Date(q.responded_at).toLocaleDateString("da-DK") : "";
        doc.roundedRect(48, y, contentWidth, Math.min(68, 748 - y), 10).fill(answered ? (q.status === "Accepteret" ? "#168263" : "#c45252") : navy);
        doc.font("Helvetica-Bold").fillColor("#ffffff").fontSize(10).text(answered ? `Prisoverslaget er ${String(q.status).toLowerCase()}${when}` : "Dit svar registreres på sagen", 66, y + 14);
        doc.font("Helvetica").fillColor(answered ? "#ffffff" : "#c9d9e4").fontSize(8.5).text(answered ? (q.status === "Afvist" && q.rejection_reason ? "Begrundelse: " + q.rejection_reason : "Svaret er registreret på sagen, og prisoverslaget er låst.") : "Svar via linket i den fremsendte e-mail, eller kontakt butikken. Prisoverslaget låses, når dit svar er registreret.", 66, y + 31, { width: 450, lineGap: 2 });
      }
      const pages = doc.bufferedPageRange();
      for (let page = pages.start; page < pages.start + pages.count; page++) {
        doc.switchToPage(page);
        doc.rect(0, 760, pageWidth, 82).fill("#f3f7f9");
        doc.font("Helvetica-Bold").fillColor(navy).fontSize(8).text(company().company_name, 48, 778);
        doc.font("Helvetica").fillColor(muted).fontSize(7.5).text(`Prisoverslag #${q.id}  ·  Side ${page - pages.start + 1} af ${pages.count}`, 330, 778, { width: 217, align: "right" });
      }
    });
    return { quote: q, buffer };
}
function sendQuotePdf(res: any, out: { quote: any; buffer: Buffer } | null, disposition = "inline") {
  if (!out) return res.status(404).json({ error: "Prisoverslaget findes ikke" });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `${disposition}; filename=prisoverslag-${out.quote.id}.pdf`);
  res.end(out.buffer);
}
app.get("/api/quotes/:id/pdf", requireAuth, requirePermission("finance.view"), async (req, res) => {
  const id = validId(req.params.id);
  sendQuotePdf(res, id ? await quotePdf(id) : null);
});
app.get("/api/partner/quotes/:id/pdf", requirePartner, async (req: any, res) => {
  const id = validId(req.params.id);
  sendQuotePdf(res, id ? await quotePdf(id, { partnerAccountId: req.partner.id }) : null, "attachment");
});
app.get("/api/public/quotes/:token/pdf", quoteReadRateLimit, async (req, res) => {
  const hash = crypto.createHash("sha256").update(String(req.params.token)).digest("hex");
  const r = await query("SELECT id FROM quotes WHERE response_token_hash=$1", [hash]);
  sendQuotePdf(res, r.rowCount ? await quotePdf(r.rows[0].id, { onlyShared: true }) : null, "attachment");
});
async function invoicePdf(invoiceId: number, partnerAccountId: number | null = null) {
  const i = (
    await query(
      "SELECT i.*,a.serial_number FROM invoices i JOIN activities a ON a.id=i.activity_id WHERE i.id=$1 AND ($2::int IS NULL OR (a.partner_account_id=$2 AND i.status IN ('Faktureret','Krediteret')))",
      [invoiceId, partnerAccountId],
    )
  ).rows[0];
  if (!i) return null;
  const lines = (
    await query("SELECT * FROM invoice_lines WHERE invoice_id=$1 ORDER BY id", [i.id])
  ).rows;
  const dkk = (v: any) => new Intl.NumberFormat("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v || 0)) + " kr.";
  const buffer = await pdfBuffer((doc) => {
    pdfTitle(
      doc,
      i.invoice_type || "Faktura",
      `${i.invoice_number} · aktivitet #${i.activity_id}${i.invoiced_at ? " · fakturadato " + new Date(i.invoiced_at).toLocaleDateString("da-DK") : ""}`,
    );
    pdfRow(doc, "Faktureres til", i.bill_to_name);
    pdfRow(doc, "Adresse", [i.bill_to_street, [i.bill_to_postal_code, i.bill_to_city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—");
    if (i.serial_number) pdfRow(doc, "Serie / IMEI", i.serial_number);
    pdfRow(doc, "Betalingsbetingelser", i.payment_terms);
    pdfRow(doc, "Forfald", i.due_date ? new Date(i.due_date).toLocaleDateString("da-DK") : "—");
    doc.moveDown();
    // Linjer i kolonner
    const cols = [48, 330, 390, 470], widths = [278, 56, 76, 77];
    const head = () => {
      const y = doc.y;
      doc.rect(48, y, 499, 18).fill("#eaf1f8");
      ["Beskrivelse", "Antal", "Stykpris", "Beløb"].forEach((t, n) =>
        doc.font("Helvetica-Bold").fillColor("#34506d").fontSize(7.5).text(t.toUpperCase(), cols[n] + 4, y + 5, { width: widths[n] - 8, align: n ? "right" : "left" }));
      doc.y = y + 22;
    };
    head();
    const vatGroups = new Map<number, number>();
    for (const l of lines) {
      const amount = Number(l.quantity) * Number(l.unit_price);
      vatGroups.set(Number(l.vat_rate), (vatGroups.get(Number(l.vat_rate)) || 0) + amount);
      const text = `${l.line_type} · ${l.description}`;
      const h = Math.max(14, doc.heightOfString(text, { width: widths[0] - 8 }) + 4);
      if (doc.y + h > 740) { doc.addPage(); head(); }
      const y = doc.y;
      doc.font("Helvetica").fillColor("#26384d").fontSize(8.5).text(text, cols[0] + 4, y, { width: widths[0] - 8 });
      doc.text(String(Number(l.quantity)), cols[1] + 4, y, { width: widths[1] - 8, align: "right" });
      doc.text(dkk(l.unit_price), cols[2] + 4, y, { width: widths[2] - 8, align: "right" });
      doc.text(dkk(amount), cols[3] + 4, y, { width: widths[3] - 8, align: "right" });
      doc.strokeColor("#e3e8ee").moveTo(48, y + h).lineTo(547, y + h).stroke();
      doc.y = y + h + 4;
    }
    if (doc.y > 680) doc.addPage();
    const sumRow = (label: string, value: string, bold = false) => {
      const y = doc.y;
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fillColor("#102a43").fontSize(bold ? 11 : 9).text(label, 330, y, { width: 136, align: "right" });
      doc.text(value, 470, y, { width: 73, align: "right" });
      doc.y = y + (bold ? 16 : 13);
    };
    doc.moveDown(0.5);
    sumRow("Subtotal ekskl. moms", dkk(i.subtotal));
    for (const [rate, base] of vatGroups) if (rate) sumRow(`Moms ${rate}% af ${dkk(base)}`, dkk((base * rate) / 100));
    sumRow("Total inkl. moms", dkk(i.total), true);
    if (i.note) { doc.moveDown().font("Helvetica").fontSize(8.5).fillColor("#26384d").text(i.note, 48, doc.y, { width: 499 }); }
    // Betalingsoplysninger og fodtekst fra firmaoplysninger
    const bank = companyBankLine(), footer = company().invoice_footer;
    if (bank || footer) {
      doc.moveDown(1.5);
      if (bank && i.invoice_type !== "Kreditnota")
        doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#102a43").text("Betaling", 48, doc.y).font("Helvetica").fillColor("#26384d")
          .text(`${bank}${i.due_date ? " · senest " + new Date(i.due_date).toLocaleDateString("da-DK") : ""} · angiv ${i.invoice_number}`, { width: 499 });
      if (footer) doc.moveDown(0.6).font("Helvetica").fontSize(7.5).fillColor("#607086").text(footer, 48, doc.y, { width: 499 });
    }
  });
  return { invoice: i, buffer };
}
app.get(
  "/api/invoices/:id/pdf",
  requireAuth,
  requirePermission("finance.view"),
  async (req, res) => {
    const invoiceId = Number(req.params.id);
    const out = Number.isInteger(invoiceId) && invoiceId > 0 ? await invoicePdf(invoiceId) : null;
    if (!out) return res.status(404).json({ error: "Fakturaen findes ikke" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=${out.invoice.invoice_number}.pdf`);
    res.end(out.buffer);
  },
);
app.get("/api/activities/:id/label.png", requireAuth, async (req, res) => {
  const a = (
    await query("SELECT id,serial_number,product FROM activities WHERE id=$1", [
      Number(req.params.id),
    ])
  ).rows[0];
  if (!a) return res.status(404).end();
  const png = await bwipjs.toBuffer({
    bcid: "code128",
    text: String(a.id),
    scale: 3,
    height: 12,
    includetext: true,
    textxalign: "center",
  });
  res.setHeader("Content-Type", "image/png");
  res.setHeader(
    "Content-Disposition",
    `inline; filename=label-aktivitet-${a.id}.png`,
  );
  res.end(png);
});
// Tilbehørslabels (gammelt CSM: tilbehørslabel): én label pr. stykke tilbehør, så opladere, covers m.m. kan mærkes med sagsnummeret.
function splitAccessories(text: any) {
  return String(text || "")
    .split(/\r?\n|[,;]/)
    .map((x) => x.replace(/^[-•*\s]+/, "").trim())
    .filter((x) => x && !/^(intet|ingen|nej|-)$/i.test(x))
    .slice(0, 30);
}
app.get("/api/activities/:id/accessory-labels.print", requireAuth, async (req, res) => {
  const a = (
    await query(
      "SELECT a.id,a.accessories,a.vendor,a.product,COALESCE(NULLIF(a.customer_name_snapshot,''),NULLIF(c.name,''),'Ukendt kunde') customer_name FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE a.id=$1",
      [validId(req.params.id)],
    )
  ).rows[0];
  if (!a) return res.status(404).send("Aktiviteten findes ikke");
  const items = splitAccessories(a.accessories);
  if (!items.length)
    return res.type("html").send(`<!doctype html><meta charset="utf-8"><title>Tilbehørslabels</title><body style="font-family:system-ui;padding:40px;color:#26384d"><h2>Intet tilbehør registreret</h2><p>Skriv tilbehøret i feltet "Medfølgende tilbehør" på sagens Produkt-fane – én ting pr. linje eller adskilt med komma.</p></body>`);
  const settings = await printerSettings(req.user!.id),
    width = Number(settings.label_width_mm),
    height = Number(settings.label_height_mm),
    png = await bwipjs.toBuffer({ bcid: "code128", text: String(a.id), scale: 3, height: 9, includetext: false, padding: 0 }),
    image = `data:image/png;base64,${png.toString("base64")}`,
    sheets = items
      .map(
        (item, index) =>
          `<section class="sheet" style="width:${width}mm;height:${height}mm;padding:2mm;display:grid;grid-template-rows:auto 1fr auto auto;gap:1mm"><header style="display:flex;align-items:baseline;justify-content:space-between;gap:2mm"><span style="font-size:2.4mm;letter-spacing:.2mm;text-transform:uppercase">Tilbehør ${index + 1}/${items.length}</span><strong style="font-size:4.5mm;white-space:nowrap">#${a.id}</strong></header><b style="font-size:3.9mm;line-height:1.15;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${escapeHtml(item)}</b><img src="${image}" style="width:100%;height:7mm;object-fit:contain"><footer style="font-size:2.3mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(a.customer_name)}</footer></section>`,
      )
      .join("");
  res.type("html").send(printableHtml(`Tilbehørslabels aktivitet ${a.id}`, `${width}mm ${height}mm`, sheets, settings.label_printer_name));
});
app.get("/api/activities/:id/label.print", requireAuth, async (req, res) => {
  const a = (
    await query(
      "SELECT a.id,a.serial_number,a.vendor,a.product,a.contact_name,COALESCE(NULLIF(a.customer_name_snapshot,''),NULLIF(c.name,''),'Ukendt kunde') customer_name FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE a.id=$1",
      [Number(req.params.id)],
    )
  ).rows[0];
  if (!a) return res.status(404).send("Aktiviteten findes ikke");
  const settings = await printerSettings(req.user!.id),
    width = Number(settings.label_width_mm),
    height = Number(settings.label_height_mm),
    copies = Number(settings.label_copies),
    png = await bwipjs.toBuffer({
      bcid: "code128",
      text: String(a.id),
      scale: 3,
      height: 9,
      includetext: false,
      padding: 0,
    }),
    image = `data:image/png;base64,${png.toString("base64")}`,
    product =
      [a.vendor, a.product].filter(Boolean).join(" ") || "Produkt ikke angivet",
    contact = a.contact_name && a.contact_name !== a.customer_name ? `Kontakt: ${a.contact_name}` : "",
    sheet = `<section class="sheet" style="width:${width}mm;height:${height}mm;padding:2mm;display:grid;grid-template-rows:auto auto 1fr auto;gap:1mm"><header style="display:flex;align-items:baseline;justify-content:space-between;gap:2mm"><b style="font-size:3.8mm;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(a.customer_name)}</b><strong style="font-size:4.5mm;white-space:nowrap">#${a.id}</strong></header><div style="font-size:2.7mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(product)}</div><img src="${image}" style="width:100%;height:8mm;object-fit:contain;align-self:center"><footer style="font-size:2.35mm;display:flex;justify-content:space-between;gap:2mm"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(contact)}</span><b style="white-space:nowrap">${escapeHtml(a.serial_number || "Intet serienr.")}</b></footer></section>`;
  res
    .type("html")
    .send(
      printableHtml(
        `Label aktivitet ${a.id}`,
        `${width}mm ${height}mm`,
        Array.from({ length: copies }, () => sheet).join(""),
        settings.label_printer_name,
      ),
    );
});

const reportDefinitions: Record<
  string,
  {
    title: string;
    subtitle: string;
    columns: string[];
    widths: number[];
    load: (from: string, to: string, scope?: string) => Promise<any[][]>;
  }
> = {
  activities: {
    title: "Aktivitetsliste",
    subtitle: "Arbejdskø med åbne aktiviteter oprettet i perioden",
    columns: ["Akt.", "Kunde", "Produkt", "Status", "Kø"],
    widths: [45, 125, 145, 105, 80],
    load: async (from, to, scope = "") => {
      const r = await query(
        `SELECT a.id,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,concat_ws(' ',a.vendor,a.product) product,a.status,a.queue FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE NOT a.closed AND a.created_at>=$1::date AND a.created_at<$2::date+interval '1 day'${scope} ORDER BY a.priority DESC,a.updated_at DESC`,
        [from, to],
      );
      return r.rows.map((x) => [
        `#${x.id}`,
        x.customer_name,
        x.product || "—",
        x.status,
        x.queue,
      ]);
    },
  },
  "serial-history": {
    title: "Serienummerhistorik",
    subtitle: "Besøg og tidligere sager pr. serie- eller IMEI-nummer",
    columns: ["Serie / IMEI", "Besøg", "Seneste sag", "Kunde", "Produkt"],
    widths: [120, 45, 75, 120, 140],
    load: async (from, to, scope = "") => {
      const r = await query(
        `SELECT a.serial_number,count(*)::int visits,max(a.id)::int latest_id,(array_agg(COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') ORDER BY a.updated_at DESC))[1] customer_name,(array_agg(concat_ws(' ',a.vendor,a.product) ORDER BY a.updated_at DESC))[1] product FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE NULLIF(a.serial_number,'') IS NOT NULL AND a.created_at>=$1::date AND a.created_at<$2::date+interval '1 day'${scope} GROUP BY a.serial_number ORDER BY max(a.updated_at) DESC`,
        [from, to],
      );
      return r.rows.map((x) => [
        x.serial_number,
        x.visits,
        `#${x.latest_id}`,
        x.customer_name,
        x.product || "—",
      ]);
    },
  },
  "parts-history": {
    title: "Reservedelshistorik",
    subtitle: "Bestilling, levering, retur, DOA og WPIB",
    columns: ["Dato", "Akt.", "Varenr.", "Beskrivelse", "Status", "Antal"],
    widths: [65, 42, 90, 140, 105, 45],
    load: async (from, to, scope = "") => {
      const r = await query(
        `SELECT p.created_at,p.activity_id,p.part_number,p.description,p.status,p.quantity FROM parts p JOIN activities a ON a.id=p.activity_id WHERE p.created_at>=$1::date AND p.created_at<$2::date+interval '1 day'${scope} ORDER BY p.updated_at DESC,p.id DESC`,
        [from, to],
      );
      return r.rows.map((x) => [
        new Date(x.created_at).toLocaleDateString("da-DK"),
        `#${x.activity_id}`,
        x.part_number,
        x.description,
        x.status,
        x.quantity,
      ]);
    },
  },
  confirmations: {
    title: "Bekræftelsesrapport",
    subtitle: "Oprettede sager og kundekvitteringer",
    columns: ["Oprettet", "Akt.", "Kunde", "Produkt", "Serie / IMEI", "Status"],
    widths: [65, 42, 115, 120, 105, 60],
    load: async (from, to, scope = "") => {
      const r = await query(
        `SELECT a.created_at,a.id,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,concat_ws(' ',a.vendor,a.product) product,a.serial_number,a.status FROM activities a LEFT JOIN customers c ON c.id=a.customer_id WHERE a.created_at>=$1::date AND a.created_at<$2::date+interval '1 day'${scope} ORDER BY a.created_at DESC LIMIT 500`,
        [from, to],
      );
      return r.rows.map((x) => [
        new Date(x.created_at).toLocaleDateString("da-DK"),
        `#${x.id}`,
        x.customer_name,
        x.product || "—",
        x.serial_number || "—",
        x.status,
      ]);
    },
  },
  billing: {
    title: "Faktureringsgrundlag",
    subtitle: "Afsluttede aktiviteter og deres fakturastatus",
    columns: ["Akt.", "Kunde", "Afregning", "Lukket", "Faktura", "Beløb"],
    widths: [45, 125, 105, 65, 90, 70],
    load: async (from, to, scope = "") => {
      const r = await query(
        `SELECT a.id,COALESCE(NULLIF(a.customer_name_snapshot,''),c.name,'Ingen kunde') customer_name,a.payment_type,a.closed_at,COALESCE(i.invoice_number,'Ikke oprettet') invoice_number,COALESCE(i.total,0)::numeric total FROM activities a LEFT JOIN customers c ON c.id=a.customer_id LEFT JOIN LATERAL (SELECT invoice_number,total FROM invoices WHERE activity_id=a.id ORDER BY id DESC LIMIT 1)i ON true WHERE a.closed AND a.closed_at>=$1::date AND a.closed_at<$2::date+interval '1 day'${scope} ORDER BY a.closed_at DESC NULLS LAST`,
        [from, to],
      );
      return r.rows.map((x) => [
        `#${x.id}`,
        x.customer_name,
        x.payment_type,
        x.closed_at ? new Date(x.closed_at).toLocaleDateString("da-DK") : "—",
        x.invoice_number,
        `${Number(x.total).toFixed(2)} kr.`,
      ]);
    },
  },
  "supplier-returns": {
    title: "Returdele uden kreditnota",
    subtitle: "Leverandørreturer afsendt i perioden, som mangler (fuld) kreditnota",
    columns: ["Retur", "Leverandør", "Afsendt", "Dage", "RMA", "Værdi", "Krediteret"],
    widths: [80, 110, 58, 36, 75, 70, 70],
    load: async (from, to, scope = "") => {
      const r = await query(
        "SELECT r.return_number,s.name supplier_name,r.shipped_at,floor(extract(epoch from(now()-r.shipped_at))/86400)::int days,r.rma_number,COALESCE((SELECT sum(l.quantity*l.unit_cost) FROM supplier_return_lines l WHERE l.supplier_return_id=r.id),0)::numeric value,COALESCE(r.credited_amount,0)::numeric credited FROM supplier_returns r JOIN suppliers s ON s.id=r.supplier_id WHERE r.status IN ('Afsendt','Delvist krediteret') AND r.shipped_at>=$1::date AND r.shipped_at<$2::date+interval '1 day' ORDER BY r.shipped_at",
        [from, to],
      );
      return r.rows.map((x) => [
        x.return_number,
        x.supplier_name,
        new Date(x.shipped_at).toLocaleDateString("da-DK"),
        x.days,
        x.rma_number || "—",
        `${Number(x.value).toFixed(2)} kr.`,
        `${Number(x.credited).toFixed(2)} kr.`,
      ]);
    },
  },
  flow: {
    title: "Flow og kapacitet",
    subtitle: "Fordeling på kø, status og gennemsnitlig sagsalder",
    columns: ["Kø", "Status", "Aktive", "Gns. alder", "Ældste"],
    widths: [120, 145, 55, 90, 90],
    load: async (from, to, scope = "") => {
      const r = await query(
        `SELECT queue,status,count(*)::int active,avg(extract(epoch from(now()-created_at))/86400)::numeric avg_days,max(extract(epoch from(now()-created_at))/86400)::numeric oldest_days FROM activities a WHERE NOT closed AND created_at>=$1::date AND created_at<$2::date+interval '1 day'${scope} GROUP BY queue,status ORDER BY queue,status`,
        [from, to],
      );
      return r.rows.map((x) => [
        x.queue,
        x.status,
        x.active,
        `${Number(x.avg_days || 0).toFixed(1)} dage`,
        `${Number(x.oldest_days || 0).toFixed(1)} dage`,
      ]);
    },
  },
};
app.get("/api/reports/:type.pdf", requireAuth, async (req, res) => {
  if (
    String(req.params.type) === "billing" &&
    !hasPermission(req.user, "finance.reports")
  )
    return res
      .status(403)
      .json({ error: "Du mangler adgang til økonomirapporter" });
  const definition = reportDefinitions[String(req.params.type || "")];
  if (!definition)
    return res.status(404).json({ error: "Rapporttypen findes ikke" });
  const today = new Date(),
    defaultFrom = new Date(today);
  defaultFrom.setDate(defaultFrom.getDate() - 29);
  const iso = (d: Date) => d.toISOString().slice(0, 10),
    from = String(req.query.from || iso(defaultFrom)),
    to = String(req.query.to || iso(today));
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
    from > to
  )
    return res.status(400).json({ error: "Vælg et gyldigt datointerval" });
  const rows = await definition.load(from, to, andStoreScope(req.user)),
    period = `${new Date(from + "T00:00:00").toLocaleDateString("da-DK")} – ${new Date(to + "T00:00:00").toLocaleDateString("da-DK")}`;
  const buffer = await pdfBuffer((doc) => {
    pdfTitle(
      doc,
      definition.title,
      `${definition.subtitle} · Periode ${period} · Udtrukket ${new Date().toLocaleString("da-DK")}`,
    );
    const left = 48,
      rowWidth = definition.widths.reduce((a, b) => a + b, 0);
    const header = () => {
      if (doc.y > 720) doc.addPage();
      const y = doc.y;
      doc.rect(left, y, rowWidth, 20).fill("#eaf1f8");
      let x = left;
      definition.columns.forEach((name, i) => {
        doc
          .fillColor("#34506d")
          .fontSize(7)
          .text(name.toUpperCase(), x + 4, y + 6, {
            width: definition.widths[i] - 8,
          });
        x += definition.widths[i];
      });
      doc.y = y + 24;
    };
    header();
    if (!rows.length)
      doc
        .fillColor("#718095")
        .fontSize(9)
        .text("Ingen data i den valgte periode.", left, doc.y + 6);
    for (const row of rows) {
      const heights = row.map((value, i) =>
          doc.heightOfString(String(value ?? "—"), {
            width: definition.widths[i] - 8,
          }),
        ),
        height = Math.max(18, ...heights.map((x) => x + 8));
      if (doc.y + height > 760) {
        doc.addPage();
        header();
      }
      const y = doc.y;
      let x = left;
      row.forEach((value, i) => {
        doc
          .fillColor("#26384d")
          .fontSize(7.5)
          .text(String(value ?? "—"), x + 4, y + 5, {
            width: definition.widths[i] - 8,
          });
        x += definition.widths[i];
      });
      doc
        .strokeColor("#e3e8ee")
        .moveTo(left, y + height)
        .lineTo(left + rowWidth, y + height)
        .stroke();
      doc.y = y + height;
    }
    doc
      .moveDown()
      .fillColor("#718095")
      .fontSize(8)
      .text(`${rows.length} linje(r) · ${period}`, { align: "right" });
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename=${req.params.type}-${from}-${to}.pdf`,
  );
  res.end(buffer);
});

app.get("/api/users", requireAuth, async (req, res) => {
  if (req.user!.role !== "admin")
    return res.status(403).json({ error: "Kun administratorer har adgang" });
  const r = await query(
    "SELECT u.id,u.username,u.email,u.name,u.role,u.active,u.employment_start_date,u.employment_end_date,u.store_id,u.default_warehouse_id,u.warehouse_locked,u.store_scoped,u.profile_id,pp.name profile_name,s.name store_name,w.name warehouse_name FROM users u LEFT JOIN stores s ON s.id=u.store_id LEFT JOIN warehouses w ON w.id=u.default_warehouse_id LEFT JOIN permission_profiles pp ON pp.id=u.profile_id ORDER BY u.active DESC,u.name",
  );
  res.json(r.rows);
});
async function validateWarehouseAssignment(
  storeId: number | null,
  warehouseId: number | null,
  locked: boolean,
) {
  if (locked && !warehouseId)
    throw new Error("En lagerlåst medarbejder skal have et standardlager");
  if (!warehouseId) return;
  const warehouse = await query(
    "SELECT store_id FROM warehouses WHERE id=$1 AND active",
    [warehouseId],
  );
  if (!warehouse.rowCount)
    throw new Error(
      "Det valgte standardlager findes ikke eller er deaktiveret",
    );
  if (storeId && Number(warehouse.rows[0].store_id) !== storeId)
    throw new Error("Standardlageret hører ikke til den valgte butik");
}
app.post("/api/users", requireAuth, async (req, res) => {
  if (req.user!.role !== "admin")
    return res.status(403).json({ error: "Kun administratorer har adgang" });
  const b = req.body;
  if (!b.username || !b.email || !b.name || !b.password)
    return res.status(400).json({ error: "Alle brugerfelter er påkrævet" });
  const storeId = Number(b.store_id) || null,
    warehouseId = Number(b.default_warehouse_id) || null,
    locked = !!b.warehouse_locked,
    scoped = !!b.store_scoped;
  if (scoped && !storeId)
    return res.status(400).json({ error: "Vælg en butik, når medarbejderen kun må se egen butiks sager" });
  try {
    await validateWarehouseAssignment(storeId, warehouseId, locked);
  } catch (e: any) {
    return res.status(400).json({ error: e.message });
  }
  const r = await query(
    "INSERT INTO users(username,email,name,password_hash,role,store_id,default_warehouse_id,warehouse_locked,employment_start_date,store_scoped,profile_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,COALESCE($9::date,CURRENT_DATE),$10,$11) RETURNING id,username,email,name,role,active,employment_start_date,employment_end_date,store_id,default_warehouse_id,warehouse_locked,store_scoped",
    [
      b.username,
      b.email,
      b.name,
      passwordHash(b.password),
      b.role || "agent",
      storeId,
      warehouseId,
      locked,
      b.employment_start_date || null,
      scoped,
      Number(b.profile_id) || null,
    ],
  );
  res.status(201).json(r.rows[0]);
});
app.patch("/api/users/:id", requireAuth, async (req, res) => {
  if (req.user!.role !== "admin")
    return res.status(403).json({ error: "Kun administratorer har adgang" });
  const b = req.body,
    current = await query("SELECT * FROM users WHERE id=$1", [
      Number(req.params.id),
    ]);
  if (!current.rowCount)
    return res.status(404).json({ error: "Brugeren findes ikke" });
  const old = current.rows[0],
    storeId = Object.hasOwn(b, "store_id")
      ? Number(b.store_id) || null
      : old.store_id,
    warehouseId = Object.hasOwn(b, "default_warehouse_id")
      ? Number(b.default_warehouse_id) || null
      : old.default_warehouse_id,
    locked = Object.hasOwn(b, "warehouse_locked")
      ? !!b.warehouse_locked
      : old.warehouse_locked,
    scoped = Object.hasOwn(b, "store_scoped")
      ? !!b.store_scoped
      : !!old.store_scoped;
  if (scoped && !storeId)
    return res.status(400).json({ error: "Vælg en butik, når medarbejderen kun må se egen butiks sager" });
  try {
    await validateWarehouseAssignment(storeId, warehouseId, locked);
  } catch (e: any) {
    return res.status(400).json({ error: e.message });
  }
  const r = await query(
    "UPDATE users SET name=COALESCE($1,name),email=COALESCE($2,email),role=COALESCE($3,role),active=COALESCE($4,active),employment_start_date=CASE WHEN $4::boolean IS TRUE AND active=false THEN COALESCE($5::date,CURRENT_DATE) ELSE COALESCE($5::date,employment_start_date) END,employment_end_date=CASE WHEN $4::boolean IS FALSE THEN COALESCE($6::date,CURRENT_DATE) WHEN $4::boolean IS TRUE THEN NULL ELSE employment_end_date END,password_hash=CASE WHEN NULLIF($7,'') IS NULL THEN password_hash ELSE $8 END,store_id=$9,default_warehouse_id=$10,warehouse_locked=$11,store_scoped=$13 WHERE id=$12 RETURNING id,username,email,name,role,active,employment_start_date,employment_end_date,store_id,default_warehouse_id,warehouse_locked,store_scoped",
    [
      b.name || null,
      b.email || null,
      b.role || null,
      b.active ?? null,
      b.employment_start_date || null,
      b.employment_end_date || null,
      b.password || null,
      b.password ? passwordHash(b.password) : null,
      storeId,
      warehouseId,
      locked,
      Number(req.params.id),
      scoped,
    ],
  );
  res.json(r.rows[0]);
});

registerExtensionRoutes(app, { pdfBuffer, pdfTitle, canOperateWarehouse });
registerBusinessRoutes(app, {
  validId,
  sendMail: (to, subject, body) => sendConfiguredMail(to, subject, body),
  publicBaseUrl: () => String(process.env.PUBLIC_BASE_URL || "").replace(/\/$/, ""),
  partsReminderDays: () => operationsSettings().parts_reminder_days,
  economicCustomerSearch,
});
registerOperationsRoutes(app, {
  rateLimit,
  validId,
  sendMail: (to, subject, body) => sendConfiguredMail(to, subject, body),
  encrypt: encryptCredential,
  publicBaseUrl: () => String(process.env.PUBLIC_BASE_URL || "").replace(/\/$/, ""),
  backupDir: process.env.BACKUP_STATUS_DIR || "/app/backups",
});
registerProfileRoutes(app);
registerWorklistRoutes(app);
registerSupplierReturnRoutes(app, { pdfBuffer, pdfTitle, canOperateWarehouse, hasPermission });
registerPosRoutes(app);
app.use(express.static(path.join(process.cwd(), "dist")));
app.use((_req, res) =>
  res.sendFile(path.join(process.cwd(), "dist", "index.html")),
);
app.use((err: any, _req: any, res: any, _next: any) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "En enkelt fil må ikke være større end 200 MB"
        : err.code === "LIMIT_FILE_COUNT"
          ? "Der kan uploades op til 20 filer ad gangen"
          : "Uploaden kunne ikke gennemføres";
    return res.status(413).json({ error: message });
  }
  if (String(err?.message || "").startsWith("Filtypen "))
    return res.status(415).json({ error: err.message });
  console.error(err);
  res
    .status(500)
    .json({
      error:
        process.env.NODE_ENV === "production"
          ? "Der opstod en serverfejl"
          : err.message,
    });
});

let economicQueueRunning = false;
async function processEconomicTransferQueue() {
  if (economicQueueRunning) return;
  economicQueueRunning = true;
  try {
    for (let processed = 0; processed < 10; processed += 1) {
      const claimed = await query(
        `WITH next_invoice AS (
           SELECT id FROM invoices
           WHERE external_invoice_id IS NULL
             AND ((accounting_status='Planlagt til e-conomic' AND economic_transfer_scheduled_at<=now())
               OR (accounting_status='Overfører til e-conomic' AND updated_at<now()-interval '10 minutes'))
           ORDER BY economic_transfer_scheduled_at NULLS FIRST,id
           FOR UPDATE SKIP LOCKED LIMIT 1
         )
         UPDATE invoices SET accounting_status='Overfører til e-conomic',updated_at=now()
         WHERE id=(SELECT id FROM next_invoice) RETURNING id,created_by`,
      );
      if (!claimed.rowCount) break;
      const queued = claimed.rows[0];
      try {
        await exportInvoiceToEconomic(Number(queued.id), queued.created_by || null);
      } catch (error: any) {
        const errorMessage = String(error.message || error).slice(0, 1000);
        if (error instanceof EconomicApiError && (error.status === 429 || error.status >= 500)) {
          // Midlertidig fejl i e-conomic (for mange kald eller nedetid): prøv igen senere i stedet for at fejle.
          const waitSeconds = Math.min(3600, Math.max(60, error.retryAfterSeconds || 300));
          await query(
            "UPDATE invoices SET accounting_status='Planlagt til e-conomic',economic_transfer_scheduled_at=now()+$1*interval '1 second',economic_transfer_error=$2,updated_at=now() WHERE id=$3 AND external_invoice_id IS NULL",
            [waitSeconds, errorMessage, queued.id],
          );
          continue;
        }
        await query(
          "UPDATE invoices SET accounting_status='Overførsel fejlede',economic_transfer_scheduled_at=NULL,economic_transfer_error=$1,updated_at=now() WHERE id=$2 AND external_invoice_id IS NULL",
          [errorMessage, queued.id],
        );
        const failedInvoice = (await query("SELECT activity_id,invoice_number FROM invoices WHERE id=$1", [queued.id])).rows[0];
        if (failedInvoice)
          await query(
            "INSERT INTO activity_events(activity_id,type,title,body,metadata,created_by) VALUES($1,'invoice',$2,$3,$4,$5)",
            [failedInvoice.activity_id, "e-conomic-overførsel fejlede", errorMessage, JSON.stringify({ invoice_id: queued.id }), queued.created_by || null],
          );
      }
    }
  } catch (error) {
    console.error("e-conomic queue failed", error);
  } finally {
    economicQueueRunning = false;
  }
}

initializeDatabase()
  .then(() => initProfiles())
  .then(() => initStoreScope())
  .then(() => initExtensions())
  .then(() => initSupplierReturns())
  .then(() => initOperations())
  .then(() => initBusiness())
  .then(() => {
    app.listen(port, () =>
      console.log(`FixPhone CSM kører på http://localhost:${port}`),
    );
    void processEconomicTransferQueue();
    startPartsReminderTimer({
      enabled: () => operationsSettings().parts_reminder_enabled,
      hour: () => operationsSettings().alert_hour,
      days: () => operationsSettings().parts_reminder_days,
      sendMail: (to, subject, body) => sendConfiguredMail(to, subject, body),
      baseUrl: String(process.env.PUBLIC_BASE_URL || "").replace(/\/$/, ""),
    });
    startStaleAlertTimer((to, subject, body) => sendConfiguredMail(to, subject, body), String(process.env.PUBLIC_BASE_URL || "").replace(/\/$/, ""));
    const economicQueueTimer = setInterval(() => void processEconomicTransferQueue(), process.env.NODE_ENV !== "production" && Number(process.env.ECONOMIC_QUEUE_INTERVAL_MS) > 0 ? Number(process.env.ECONOMIC_QUEUE_INTERVAL_MS) : 30_000);
    economicQueueTimer.unref();
  })
  .catch((error) => {
    console.error("Database startup failed", error);
    process.exit(1);
  });
