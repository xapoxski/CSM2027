// Lokal attrap af e-conomic REST API (restapi.e-conomic.com) til accepttest.
// Validerer de felter, CSM sender, efter e-conomics egne JSON-skemaer (dec. 2026):
//   customers.post, invoices.drafts.post, invoices.booked.post (sendBy: none | EAN | Email)
// Moms beregnes som i e-conomic: ud fra varens varegruppe (her: 25 %, varen MOMSFRI 0 %).
// Start: node scripts/acceptance/economic-mock.mjs [port]   (standard 9911)
import http from "node:http";

const port = Number(process.argv[2] || process.env.ECONOMIC_MOCK_PORT || 9911);
const products = { SERVICE: 25, RESERVEDEL: 25, FRAGT: 25, MOMSFRI: 0 };
const state = { customers: [], contacts: [], drafts: new Map(), booked: [], log: [], idem: new Map(), failNext: null, nextCustomer: 1000, nextDraft: 1, nextBooked: 5000 };
const maxDec = (n) => Number.isFinite(n) && Math.round(n * 100) / 100 === n;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}
function invalid(res, errors) {
  send(res, 400, { message: "Validation error", httpStatusCode: 400, errors: Object.fromEntries(errors.map((e, i) => [String(i), { message: e, developerHint: e }])) });
}
function len(errors, obj, field, max, prefix = "") {
  if (obj?.[field] != null && String(obj[field]).length > max) errors.push(`${prefix}${field} er længere end ${max}`);
}

const server = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, `http://localhost:${port}`);
  const path = url.pathname, method = req.method;
  const body = raw ? JSON.parse(raw) : null;
  // Kontrol-endpoints til testen
  if (path === "/__mock/log") return send(res, 200, { log: state.log, drafts: [...state.drafts.values()], booked: state.booked, customers: state.customers });
  if (path === "/__mock/fail-next") { state.failNext = body; return send(res, 200, { ok: true }); }
  if (path === "/__mock/add-customer") { const c = { ...body, customerNumber: state.nextCustomer++ }; state.customers.push(c); return send(res, 201, c); }
  if (path === "/__mock/reset") { state.failNext = null; state.drafts.clear(); state.booked = []; state.log = []; state.idem.clear(); return send(res, 200, { ok: true }); }

  if (!req.headers["x-appsecrettoken"] || !req.headers["x-agreementgranttoken"])
    return send(res, 401, { message: "Missing tokens", httpStatusCode: 401 });
  state.log.push({ method, path: path + url.search, body });
  if (state.failNext && method !== "GET") {
    const f = state.failNext; state.failNext = null;
    return send(res, f.status, { message: "Simuleret fejl", httpStatusCode: f.status }, f.retryAfter ? { "Retry-After": String(f.retryAfter) } : {});
  }
  const key = req.headers["idempotency-key"];
  if (key && method !== "GET" && state.idem.has(key)) {
    const c = state.idem.get(key);
    return send(res, c.status, c.body, { "X-ResultFromCache": "true" });
  }
  const done = (status, out) => { if (key && method !== "GET") state.idem.set(key, { status, body: out }); send(res, status, out); };

  let m;
  if (method === "GET" && path === "/self")
    return send(res, 200, { agreementNumber: 123456, company: { name: "FixPhone Test ApS", companyIdentificationNumber: "12345678" }, canSendElectronicInvoice: true, self: "x" });
  if (method === "GET" && (m = path.match(/^\/(customer-groups|payment-terms|layouts|vat-zones)\/(\d+)$/)))
    return Number(m[2]) <= 10 ? send(res, 200, { number: Number(m[2]) }) : send(res, 404, { message: "Not found", httpStatusCode: 404 });
  if (method === "GET" && (m = path.match(/^\/products\/(.+)$/)))
    return products[decodeURIComponent(m[1])] != null ? send(res, 200, { productNumber: decodeURIComponent(m[1]) }) : send(res, 404, { message: "Product not found", httpStatusCode: 404 });

  if (method === "GET" && path === "/customers") {
    const f = url.searchParams.get("filter") || "";
    const cvr = f.match(/^corporateIdentificationNumber\$eq:(.+)$/)?.[1];
    const no = f.match(/^customerNumber\$eq:(\d+)$/)?.[1];
    const like = f.match(/^name\$like:(.+)$/)?.[1];
    // e-conomic: * er joker, $ escaper specialtegn; søgningen er ikke versalfølsom
    const pattern = like ? new RegExp("^" + like.replace(/\$(.)/g, "\u0000$1").split("*").map((x) => x.replace(/\u0000(.)/g, "$1").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$", "i") : null;
    return send(res, 200, { collection: state.customers.filter((c) => (cvr && c.corporateIdentificationNumber === cvr) || (no && c.customerNumber === Number(no)) || (pattern && pattern.test(c.name))) });
  }
  if (method === "GET" && (m = path.match(/^\/customers\/(\d+)$/))) {
    const c = state.customers.find((x) => x.customerNumber === Number(m[1]));
    return c ? send(res, 200, c) : send(res, 404, { message: "Customer not found", httpStatusCode: 404 });
  }
  if (method === "POST" && path === "/customers") {
    const e = [];
    for (const f of ["name", "currency", "customerGroup", "vatZone", "paymentTerms"]) if (body?.[f] == null) e.push(`${f} mangler`);
    len(e, body, "name", 255); len(e, body, "address", 510); len(e, body, "zip", 30); len(e, body, "city", 50); len(e, body, "country", 50);
    len(e, body, "corporateIdentificationNumber", 40); len(e, body, "ean", 13); len(e, body, "email", 255); len(e, body, "mobilePhone", 50);
    if (e.length) return invalid(res, e);
    const c = { ...body, customerNumber: state.nextCustomer++ };
    state.customers.push(c);
    return done(201, c);
  }
  if ((m = path.match(/^\/customers\/(\d+)\/contacts$/))) {
    if (method === "GET") return send(res, 200, { collection: state.contacts.filter((c) => c.customerNumber === Number(m[1])) });
    const c = { ...body, customerNumber: Number(m[1]), customerContactNumber: state.contacts.length + 1 };
    state.contacts.push(c);
    return done(201, c);
  }
  if (method === "POST" && path === "/invoices/drafts") {
    const e = [];
    for (const f of ["date", "currency", "layout", "paymentTerms", "customer", "recipient"]) if (body?.[f] == null) e.push(`${f} mangler`);
    if (body?.date && !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) e.push("date skal være YYYY-MM-DD");
    if (!body?.recipient?.name) e.push("recipient.name mangler");
    if (!body?.recipient?.vatZone?.vatZoneNumber) e.push("recipient.vatZone mangler");
    const r = body?.recipient || {};
    len(e, r, "name", 250, "recipient."); len(e, r, "address", 250, "recipient."); len(e, r, "zip", 50, "recipient."); len(e, r, "city", 250, "recipient.");
    len(e, r, "country", 50, "recipient."); len(e, r, "ean", 13, "recipient.");
    if (r.nemHandelType != null && !["ean", "corporateIdentificationNumber", "pNumber", "peppol"].includes(r.nemHandelType)) e.push("recipient.nemHandelType ugyldig");
    len(e, body?.references, "other", 250, "references."); len(e, body?.notes, "heading", 250, "notes."); len(e, body?.notes, "textLine1", 1000, "notes.");
    if (!state.customers.find((c) => c.customerNumber === body?.customer?.customerNumber)) e.push("customer findes ikke");
    let net = 0, vat = 0;
    for (const l of body?.lines || []) {
      const pn = l.product?.productNumber;
      if (pn == null || String(pn).length > 25) e.push("product.productNumber mangler/for lang");
      else if (products[pn] == null) e.push(`Varen ${pn} findes ikke`);
      if (!maxDec(l.quantity)) e.push("quantity højst 2 decimaler");
      if (!maxDec(l.unitNetPrice)) e.push("unitNetPrice højst 2 decimaler");
      len(e, l, "description", 2500, "line.");
      const amount = Math.round(l.quantity * l.unitNetPrice * (1 - (l.discountPercentage || 0) / 100) * 100) / 100;
      net += amount; vat += amount * (products[pn] || 0) / 100;
    }
    if (e.length) return invalid(res, e);
    const d = { ...body, draftInvoiceNumber: state.nextDraft++, netAmount: Math.round(net * 100) / 100, vatAmount: Math.round(vat * 100) / 100, grossAmount: Math.round((net + vat) * 100) / 100 };
    state.drafts.set(d.draftInvoiceNumber, d);
    return done(201, d);
  }
  if ((m = path.match(/^\/invoices\/drafts\/(\d+)$/))) {
    const d = state.drafts.get(Number(m[1]));
    if (!d) return send(res, 404, { message: "Draft invoice not found", httpStatusCode: 404 });
    if (method === "DELETE") { state.drafts.delete(d.draftInvoiceNumber); return send(res, 204); }
    return send(res, 200, d);
  }
  if (method === "POST" && path === "/invoices/booked") {
    const e = [];
    if (body?.sendBy != null && !["none", "EAN", "Email"].includes(body.sendBy)) e.push(`sendBy '${body.sendBy}' er ikke tilladt (none, EAN, Email)`);
    const d = state.drafts.get(body?.draftInvoice?.draftInvoiceNumber);
    if (!d) e.push("Kladden findes ikke");
    if (body?.sendBy === "EAN" && !d?.recipient?.ean) e.push("EAN-afsendelse kræver recipient.ean");
    if (e.length) return invalid(res, e);
    state.drafts.delete(d.draftInvoiceNumber);
    const b = { ...d, bookedInvoiceNumber: state.nextBooked++, sendBy: body.sendBy || "none" };
    delete b.draftInvoiceNumber;
    state.booked.push(b);
    return done(201, b);
  }
  send(res, 404, { message: `Ukendt endpoint ${method} ${path}`, httpStatusCode: 404 });
});
server.listen(port, "127.0.0.1", () => console.log(`e-conomic-attrap kører på http://127.0.0.1:${port}`));
