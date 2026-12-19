import assert from "node:assert/strict";

const base = (process.env.CSM_BASE_URL || "").replace(/\/$/, "");
const login = process.env.CSM_LOGIN;
const password = process.env.CSM_PASSWORD;

assert(base.startsWith("https://"), "CSM_BASE_URL skal være en HTTPS-adresse");
assert(login && password, "CSM_LOGIN og CSM_PASSWORD skal være angivet");

const results = [];
const check = async (name, fn) => {
  await fn();
  results.push(name);
};

let cookie = "";

await check("HTTPS og sikkerhedsheadere", async () => {
  const response = await fetch(`${base}/api/health`, { redirect: "error" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.match(response.headers.get("strict-transport-security") || "", /max-age=/);
  assert.equal((await response.json()).status, "ok");
});

await check("offentlige portaler kan åbnes", async () => {
  for (const path of ["/indskrivning", "/partner", "/prisoverslag/ugyldig-testkode", "/foto/ugyldig-testkode"]) {
    const response = await fetch(`${base}${path}`, { redirect: "error" });
    assert.equal(response.status, 200, `${path} svarede ${response.status}`);
    assert.match(response.headers.get("content-type") || "", /text\/html/);
  }
});

await check("login og sikker sessionscookie", async () => {
  const response = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login, password }),
  });
  assert.equal(response.status, 200);
  const setCookie = response.headers.get("set-cookie") || "";
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /SameSite=Lax/i);
  cookie = setCookie.split(";", 1)[0];
  assert(cookie.includes("="));
});

const authenticatedJson = async (path) => {
  const response = await fetch(`${base}${path}`, { headers: { cookie } });
  assert.equal(response.status, 200, `${path} svarede ${response.status}`);
  assert.match(response.headers.get("content-type") || "", /application\/json/);
  return response.json();
};

await check("bruger og centrale sagsdata", async () => {
  const [me, dashboard, lookups, activities] = await Promise.all([
    authenticatedJson("/api/me"),
    authenticatedJson("/api/dashboard"),
    authenticatedJson("/api/lookups"),
    authenticatedJson("/api/activities?closed_state=open"),
  ]);
  assert(me.id && me.role);
  assert(dashboard.counts && Array.isArray(dashboard.recent));
  assert(Array.isArray(lookups.stores));
  assert(Array.isArray(activities));
});

await check("lager, optælling og reservedelsgrundlag", async () => {
  const [context, warehouses, counts, orders] = await Promise.all([
    authenticatedJson("/api/warehouse-context"),
    authenticatedJson("/api/warehouses"),
    authenticatedJson("/api/stock-counts"),
    authenticatedJson("/api/part-orders"),
  ]);
  assert("warehouse_locked" in context);
  assert(Array.isArray(warehouses));
  assert(Array.isArray(counts));
  assert(Array.isArray(orders));
});

await check("prisoverslag, beskeder og POS kan læses", async () => {
  const [templates, pos] = await Promise.all([
    authenticatedJson("/api/communication-templates"),
    authenticatedJson("/api/pos/context"),
  ]);
  assert(Array.isArray(templates));
  assert(Array.isArray(pos.registers));
});

await check("ugyldige offentlige koder afslører ingen sag", async () => {
  for (const path of ["/api/public/photo-upload/ugyldig-testkode", "/api/public/quotes/ugyldig-testkode"]) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 404, `${path} svarede ${response.status}`);
  }
});

await fetch(`${base}/api/logout`, { method: "POST", headers: { cookie } });

console.log(`Produktionskontrol bestået: ${results.length}/${results.length}`);
for (const result of results) console.log(`- ${result}`);
