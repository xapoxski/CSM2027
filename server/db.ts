import pg from "pg";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const { Pool } = pg;
export const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://servicepartner:servicepartner@localhost:5432/servicepartner" });
export const query = (text: string, params: any[] = []) => pool.query(text, params);

export function passwordHash(password: string, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
export function passwordValid(password: string, encoded: string) {
  const [salt, expected] = encoded.split(":");
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(expected, "hex"));
}

export async function initializeDatabase() {
  const schema = await fs.readFile(path.join(process.cwd(), "server", "schema.sql"), "utf8");
  await pool.query(schema);
  await pool.query("CREATE OR REPLACE FUNCTION prevent_pos_journal_change() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'POS-journalen er uforanderlig'; END; $$ LANGUAGE plpgsql");
  await pool.query("DROP TRIGGER IF EXISTS pos_journal_immutable ON pos_journal");
  await pool.query("CREATE TRIGGER pos_journal_immutable BEFORE UPDATE OR DELETE ON pos_journal FOR EACH ROW EXECUTE FUNCTION prevent_pos_journal_change()");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT UNIQUE");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS store_id INTEGER");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS default_warehouse_id INTEGER");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS warehouse_locked BOOLEAN NOT NULL DEFAULT false");
  await pool.query(`CREATE TABLE IF NOT EXISTS payment_integrations (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1), provider TEXT NOT NULL DEFAULT 'Stripe',
    mode TEXT NOT NULL DEFAULT 'test', publishable_key TEXT, secret_key_encrypted TEXT,
    webhook_secret_encrypted TEXT, currency TEXT NOT NULL DEFAULT 'dkk', enabled BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL DEFAULT 'Ikke konfigureret', account_name TEXT, last_tested_at TIMESTAMPTZ,
    updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS quote_payments (
    id BIGSERIAL PRIMARY KEY, quote_id INTEGER NOT NULL REFERENCES quotes(id), activity_id INTEGER NOT NULL REFERENCES activities(id),
    provider TEXT NOT NULL DEFAULT 'Stripe', amount_total INTEGER NOT NULL CHECK(amount_total>0), currency TEXT NOT NULL DEFAULT 'dkk',
    status TEXT NOT NULL DEFAULT 'Afventer', checkout_session_id TEXT UNIQUE, payment_intent_id TEXT,
    checkout_url TEXT, expires_at TIMESTAMPTZ, paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_quote_payments_quote ON quote_payments(quote_id,created_at DESC)");
  const accountingColumns = [
    "agreement_grant_encrypted TEXT",
    "customer_group_number INTEGER",
    "payment_terms_number INTEGER",
    "layout_number INTEGER",
    "vat_zone_number INTEGER NOT NULL DEFAULT 1",
    "service_product_number TEXT",
    "parts_product_number TEXT",
    "freight_product_number TEXT",
    "send_by TEXT NOT NULL DEFAULT 'none'",
  ];
  for (const definition of accountingColumns) {
    const column = definition.split(" ")[0];
    await pool.query(`ALTER TABLE accounting_integrations ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length + 1)}`);
  }
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS economic_customer_number INTEGER");
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_economic_number ON customers(economic_customer_number) WHERE economic_customer_number IS NOT NULL");
  const stockCountLineColumns = [
    "review_status TEXT NOT NULL DEFAULT 'Ikke påkrævet'",
    "review_note TEXT",
    "reviewed_by INTEGER REFERENCES users(id)",
    "reviewed_at TIMESTAMPTZ",
    "last_scanned_by INTEGER REFERENCES users(id)",
    "last_scanned_at TIMESTAMPTZ",
  ];
  for (const definition of stockCountLineColumns) {
    const column = definition.split(" ")[0];
    await pool.query(`ALTER TABLE stock_count_lines ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length + 1)}`);
  }
  await pool.query("CREATE INDEX IF NOT EXISTS idx_stock_count_lines_progress ON stock_count_lines(stock_count_id,counted_quantity,variance,review_status)");
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_number TEXT UNIQUE");
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS vat_number TEXT");
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS customer_type TEXT NOT NULL DEFAULT 'Erhverv'");
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS notes TEXT");
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true");
  await pool.query("ALTER TABLE customers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()");
  const activityColumns = [
    "team TEXT NOT NULL DEFAULT 'Service'", "status_note TEXT", "substatus TEXT", "close_code TEXT", "eta_comment TEXT", "partner_account_id INTEGER REFERENCES partner_accounts(id)", "partner_name TEXT", "partner_reference TEXT", "partner_received_at DATE",
    "damage_number TEXT", "claim_handler_name TEXT", "claim_handler_phone TEXT", "claim_handler_email TEXT",
    "customer_case_type TEXT", "purchase_date DATE", "device_age_months INTEGER", "depreciation_percent NUMERIC(5,2)", "settlement_choice TEXT", "payment_method TEXT",
    "customer_name_snapshot TEXT", "company_name TEXT", "customer_vat_number TEXT", "customer_ean_number TEXT", "contact_name TEXT", "customer_email TEXT", "customer_phone TEXT", "street TEXT", "postal_code TEXT", "city TEXT",
    "customer_street2 TEXT", "customer_fax TEXT", "sp_contact_name TEXT", "sp_contact_phone TEXT",
    "preferred_contact_time TEXT", "appointment_at TIMESTAMPTZ", "eta_at TIMESTAMPTZ", "customer_note TEXT",
    "configuration TEXT", "install_date DATE", "visible_damage TEXT", "other_damage TEXT", "accessories TEXT",
    "new_price NUMERIC(12,2)", "used_price NUMERIC(12,2)", "acquisition_price NUMERIC(12,2)", "max_indemnity_price NUMERIC(12,2)", "fmi_status TEXT",
    "vendor_reference TEXT", "vendor_email TEXT", "service_type TEXT", "service_description TEXT", "error_code TEXT", "warranty_type TEXT",
    "goodwill BOOLEAN NOT NULL DEFAULT false", "vip BOOLEAN NOT NULL DEFAULT false", "vip_note TEXT",
    "repair_description TEXT", "labor_hours NUMERIC(10,2)", "labor_rate NUMERIC(12,2) NOT NULL DEFAULT 895", "calculated_price NUMERIC(12,2)", "offer_price NUMERIC(12,2)", "rejection_fee NUMERIC(12,2)",
    "self_pickup BOOLEAN NOT NULL DEFAULT false", "carrier TEXT", "carrier_reference TEXT", "delivery_customer_name TEXT", "delivery_street TEXT",
    "delivery_postal_code TEXT", "delivery_city TEXT", "delivery_note TEXT", "invoice_customer_name TEXT", "invoice_street TEXT",
    "invoice_postal_code TEXT", "invoice_city TEXT", "invoice_contact_name TEXT", "invoice_note TEXT", "debtor_number TEXT",
    "flat_rate_price NUMERIC(12,2)", "bonus_price NUMERIC(12,2)", "vendor_invoice_reference TEXT",
    "intake_delivery_method TEXT NOT NULL DEFAULT 'Indleveres i butik'", "intake_store_id INTEGER", "intake_label_requested BOOLEAN NOT NULL DEFAULT false", "intake_label_price NUMERIC(12,2)",
    "public_reference TEXT UNIQUE", "repair_matrix_item_id INTEGER REFERENCES repair_matrix_items(id)", "selected_repair_name TEXT", "selected_repair_price_ex_vat NUMERIC(12,2)", "selected_repair_price_incl_vat NUMERIC(12,2)", "activity_verified BOOLEAN NOT NULL DEFAULT false", "activity_invoiced BOOLEAN NOT NULL DEFAULT false", "notifications_enabled BOOLEAN NOT NULL DEFAULT true", "email_notifications_enabled BOOLEAN NOT NULL DEFAULT true", "sms_notifications_enabled BOOLEAN NOT NULL DEFAULT false", "closed_at TIMESTAMPTZ", "store_id INTEGER"
  ];
  for (const definition of activityColumns) {
    const column = definition.split(" ")[0];
    await pool.query(`ALTER TABLE activities ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length + 1)}`);
  }
  await pool.query("CREATE INDEX IF NOT EXISTS idx_activities_partner ON activities(partner_name)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_activities_partner_account ON activities(partner_account_id,updated_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_activities_public_reference ON activities(public_reference)");
  await pool.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='activities_repair_matrix_item_id_fkey') THEN
      ALTER TABLE activities ADD CONSTRAINT activities_repair_matrix_item_id_fkey FOREIGN KEY (repair_matrix_item_id) REFERENCES repair_matrix_items(id);
    END IF;
  END $$`);
  await pool.query(`CREATE TABLE IF NOT EXISTS communication_templates (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'E-mail', subject TEXT,
    body TEXT NOT NULL, trigger_events TEXT NOT NULL, source_types TEXT NOT NULL DEFAULT 'Alle',
    active BOOLEAN NOT NULL DEFAULT true, created_by INTEGER REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS communication_deliveries (
    id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    template_id INTEGER NOT NULL REFERENCES communication_templates(id), trigger_event TEXT NOT NULL,
    channel TEXT NOT NULL, recipient TEXT, subject TEXT, body TEXT NOT NULL, status TEXT NOT NULL,
    error_message TEXT, sent_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(activity_id,template_id,trigger_event)
  )`);
  await pool.query("ALTER TABLE documents ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'Medarbejder'");
  await pool.query(`CREATE TABLE IF NOT EXISTS case_photo_upload_tokens (
    id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE, active BOOLEAN NOT NULL DEFAULT true,
    expires_at TIMESTAMPTZ NOT NULL, created_by INTEGER REFERENCES users(id),
    last_upload_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_case_photo_tokens_activity ON case_photo_upload_tokens(activity_id,active,expires_at)");
  const templateCount=await query("SELECT count(*)::int count FROM communication_templates");
  if(templateCount.rows[0].count===0){
    const defaults=[
      ["Online indskrivning modtaget","E-mail","Vi har modtaget din indskrivning · sag {{sagsnr}}","Hej {{kunde}}\n\nTak for din online indskrivning. Vi ser frem til at modtage din {{produkt}} og servicere den.\n\nVenlig hilsen\n{{butik}}","ONLINE_CREATED","Online kunde,Partner"],
      ["Enhed modtaget i butik","E-mail","Vi har modtaget din {{produkt}} · sag {{sagsnr}}","Hej {{kunde}}\n\nTak for din indlevering. Vi har nu modtaget og indskrevet din {{produkt}}. Du får automatisk besked, når sagen er afsluttet eller kræver noget fra dig.\n\nVenlig hilsen\n{{butik}}","STORE_RECEIVED","Alle"],
      ["Reservedel bestilt","E-mail","Reservedel bestilt · sag {{sagsnr}}","Hej {{kunde}}\n\nVi har bestilt den nødvendige reservedel til din {{produkt}}. Vi giver besked, når arbejdet kan fortsætte.\n\nVenlig hilsen\n{{butik}}","PART_ORDERED","Alle"],
      ["Kontakt butikken","E-mail","Vi har brug for dit svar · sag {{sagsnr}}","Hej {{kunde}}\n\nVi har brug for at tale med dig om din {{produkt}}. Kontakt venligst {{butik}}.\n\nVenlig hilsen\n{{butik}}","CUSTOMER_CONTACT_REQUIRED","Alle"],
      ["Klar til afhentning","E-mail","Din {{produkt}} er klar · sag {{sagsnr}}","Hej {{kunde}}\n\nDin {{produkt}} er færdig og klar til afhentning hos {{butik}}.\n\nVenlig hilsen\n{{butik}}","READY_FOR_PICKUP,READY_FOR_PAYMENT","Alle"],
      ["Sag afsluttet","E-mail","Din servicesag er afsluttet · sag {{sagsnr}}","Hej {{kunde}}\n\nDin sag vedrørende {{produkt}} er afsluttet. Tak fordi du valgte FixPhone.\n\nVenlig hilsen\n{{butik}}","CLOSED","Alle"]
    ];
    for(const t of defaults) await query("INSERT INTO communication_templates(name,channel,subject,body,trigger_events,source_types,active) VALUES($1,$2,$3,$4,$5,$6,true)",t);
  }
  const shipmentColumns = ["integration_provider TEXT","external_shipment_id TEXT","label_url TEXT","label_file TEXT","label_price NUMERIC(12,2)","label_paid BOOLEAN NOT NULL DEFAULT false"];
  for (const definition of shipmentColumns) { const column=definition.split(" ")[0]; await pool.query(`ALTER TABLE shipments ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length+1)}`); }
  await pool.query("ALTER TABLE freight_integrations ADD COLUMN IF NOT EXISTS gls_customer_id TEXT");
  await pool.query("ALTER TABLE freight_integrations ADD COLUMN IF NOT EXISTS gls_contact_id TEXT");
  const invoiceColumns = [
    "accounting_integration_id INTEGER REFERENCES accounting_integrations(id)",
    "accounting_status TEXT NOT NULL DEFAULT 'Ikke eksporteret'", "external_invoice_id TEXT", "economic_transfer_scheduled_at TIMESTAMPTZ", "economic_transfer_error TEXT", "invoice_type TEXT NOT NULL DEFAULT 'Faktura'",
    "parent_invoice_id INTEGER REFERENCES invoices(id)", "source_quote_id INTEGER REFERENCES quotes(id)", "due_date DATE", "payment_terms TEXT", "bill_to_name TEXT", "bill_to_street TEXT",
    "bill_to_postal_code TEXT", "bill_to_city TEXT"
  ];
  for (const definition of invoiceColumns) {
    const column = definition.split(" ")[0];
    await pool.query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length + 1)}`);
  }
  await pool.query("CREATE INDEX IF NOT EXISTS idx_invoices_economic_queue ON invoices(economic_transfer_scheduled_at) WHERE external_invoice_id IS NULL AND accounting_status IN ('Planlagt til e-conomic','Overfører til e-conomic')");
  await pool.query("ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_activity_id_key");
  const partColumns = ["part_catalog_id INTEGER REFERENCES part_catalog(id)","order_number TEXT","supplier_reference TEXT","return_number TEXT","parent_part_id INTEGER REFERENCES parts(id)","ordered_at TIMESTAMPTZ","supplied_at TIMESTAMPTZ","returned_at TIMESTAMPTZ","warehouse_id INTEGER REFERENCES warehouses(id)","supplier_order_number TEXT","expected_at DATE","received_at TIMESTAMPTZ","created_by INTEGER REFERENCES users(id)","updated_at TIMESTAMPTZ NOT NULL DEFAULT now()"];
  for (const definition of partColumns) { const column=definition.split(" ")[0]; await pool.query(`ALTER TABLE parts ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length+1)}`); }
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS uq_parts_freight_label_reference ON parts(reference) WHERE type='freight_label'");
  const catalogColumns = ["preferred_supplier_id INTEGER REFERENCES suppliers(id)","supplier_part_number TEXT","tracking_mode TEXT NOT NULL DEFAULT 'Ingen'"];
  for (const definition of catalogColumns) { const column=definition.split(" ")[0]; await pool.query(`ALTER TABLE part_catalog ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length+1)}`); }
  await pool.query("ALTER TABLE repair_templates ADD COLUMN IF NOT EXISTS accepted_repair_text TEXT");
  await pool.query("ALTER TABLE repair_templates ADD COLUMN IF NOT EXISTS rejected_repair_text TEXT");
  const quoteColumns = ["recipient TEXT","valid_until DATE","vat_rate NUMERIC(5,2) NOT NULL DEFAULT 25","rejection_reason TEXT","revision_mode TEXT NOT NULL DEFAULT 'Nyt'","parent_quote_id INTEGER REFERENCES quotes(id)","repair_template_id INTEGER REFERENCES repair_templates(id)","accepted_repair_text TEXT","rejected_repair_text TEXT","active_for_billing BOOLEAN NOT NULL DEFAULT true","locked_at TIMESTAMPTZ","response_token_hash TEXT","response_token_expires_at TIMESTAMPTZ","sent_at TIMESTAMPTZ","responded_at TIMESTAMPTZ","accepted_at TIMESTAMPTZ","rejected_at TIMESTAMPTZ","response_method TEXT","response_note TEXT","responded_by INTEGER REFERENCES users(id)"];
  for (const definition of quoteColumns) { const column=definition.split(" ")[0]; await pool.query(`ALTER TABLE quotes ADD COLUMN IF NOT EXISTS ${column} ${definition.slice(column.length+1)}`); }
  await pool.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='quotes_repair_template_id_fkey') THEN
      ALTER TABLE quotes ADD CONSTRAINT quotes_repair_template_id_fkey FOREIGN KEY (repair_template_id) REFERENCES repair_templates(id);
    END IF;
  END $$`);
  await pool.query("ALTER TABLE quote_lines ADD COLUMN IF NOT EXISTS line_type TEXT NOT NULL DEFAULT 'Andet'");
  await pool.query("ALTER TABLE quote_lines ADD COLUMN IF NOT EXISTS part_catalog_id INTEGER REFERENCES part_catalog(id)");
  await pool.query("ALTER TABLE quote_lines ADD COLUMN IF NOT EXISTS outcome_section TEXT NOT NULL DEFAULT 'accepted'");
  await pool.query(`CREATE TABLE IF NOT EXISTS repair_template_lines (
    id SERIAL PRIMARY KEY, repair_template_id INTEGER NOT NULL REFERENCES repair_templates(id) ON DELETE CASCADE,
    outcome_section TEXT NOT NULL DEFAULT 'accepted', line_type TEXT NOT NULL DEFAULT 'Ydelse',
    part_catalog_id INTEGER REFERENCES part_catalog(id), description TEXT NOT NULL,
    quantity NUMERIC(10,2) NOT NULL DEFAULT 1, unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`);
  await query("INSERT INTO part_catalog(part_number,description,manufacturer,part_type,warehouse,location,cost_price,sales_price,stock_quantity,reorder_level) VALUES('SERVICE-RENS-LADESTIK','Rensning af ladestik','FixPhone','Ydelse','Ikke lagerført','—',0,160,0,0) ON CONFLICT(part_number) DO NOTHING");
  const exampleTemplate = await query(
    `INSERT INTO repair_templates(name,vendor,product_pattern,description,default_hours,hourly_rate,accepted_repair_text,rejected_repair_text)
     VALUES($1,'Apple','iPhone 13',$2,0.5,312,$3,$4)
     ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id`,
    [
      "Eksempel · iPhone 13 skærmskift (OLED)",
      "Udskiftning af beskadiget skærmmodul med kompatibel OLED-del samt afsluttende funktionstest.",
      "Accepteret arbejde: Skærmmodulet udskiftes med en kompatibel OLED-del. Efter udførelsen kontrolleres billede, touchfunktion og relevante sensorer, og resultatet tilpasses i reparationsnotatet.",
      "Prisoverslaget blev ikke godkendt. Den foreslåede skærmreparation udføres derfor ikke, og enheden klargøres til returnering efter gældende aftale.",
    ],
  );
  const exampleLineCount = await query("SELECT count(*)::int count FROM repair_template_lines WHERE repair_template_id=$1", [exampleTemplate.rows[0].id]);
  if (!exampleLineCount.rows[0].count) {
    await query(
      `INSERT INTO repair_template_lines(repair_template_id,outcome_section,line_type,description,quantity,unit_price,sort_order) VALUES
       ($1,'accepted','Reservedel','Kompatibelt OLED-skærmmodul til iPhone 13 · eksempel',1,480,0),
       ($1,'accepted','Arbejde','Montering og afsluttende funktionstest · eksempel',1,156,1),
       ($1,'rejected','Gebyr','Diagnose og klargøring ved afvist prisoverslag · eksempel',1,160,2)`,
      [exampleTemplate.rows[0].id],
    );
  }
  const users = await query("SELECT count(*)::int AS count FROM users");
  if (users.rows[0].count === 0) {
    const user = await query("INSERT INTO users(username,email,name,password_hash,role) VALUES($1,$2,$3,$4,$5) RETURNING id", ["demo", "admin@servicepartner.dk", "Henriette Jensen", passwordHash("servicepartner"), "admin"]);
    const uid = user.rows[0].id;
    const c1 = await query("INSERT INTO customers(name,contact_name,email,phone,street,postal_code,city) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id", ["Nordic Office A/S","Mads Nielsen","mn@nordicoffice.dk","70 20 40 60","Industrivej 12","2605","Brøndby"]);
    const c2 = await query("INSERT INTO customers(name,contact_name,email,phone,street,postal_code,city) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id", ["Københavns Kommune","Line Sørensen","lis@kk.dk","33 66 33 66","Borups Allé 177","2400","København NV"]);
    const seeded = [
      [c1.rows[0].id,"SN-XRX-88421","PO-10492","Xerox","VersaLink C405","Papirstop i bakke 2 og striber på udskrift","Garanti","Teknik Øst","Afventer reservedel","Høj"],
      [c2.rows[0].id,"APL-C02Z91","REQ-8821","Apple","MacBook Pro 14\"","Starter ikke efter væskeskade","Service","Apple","Under diagnose","Normal"],
      [c1.rows[0].id,"HP-992810","PO-10388","HP","EliteBook 840","Batteriet aflader hurtigt","Time/faktura","Indskrivning","Ny","Normal"]
    ];
    for (const a of seeded) {
      const result = await query("INSERT INTO activities(customer_id,serial_number,customer_reference,vendor,product,task,payment_type,queue,status,priority,assigned_to,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) RETURNING id", [...a, uid]);
      await query("INSERT INTO activity_events(activity_id,type,title,body,created_by) VALUES($1,'created','Aktivitet oprettet',$2,$3)", [result.rows[0].id, a[5], uid]);
    }
  }
  await query("INSERT INTO part_catalog(part_number,description,manufacturer,part_type,warehouse,location,cost_price,sales_price,stock_quantity,reorder_level) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10),($11,$12,$13,$14,$15,$16,$17,$18,$19,$20) ON CONFLICT(part_number) DO NOTHING", [
    "APL-661-13160","Top Case MacBook Pro 14\"","Apple","Reservedel","Apple-lager","B-01-04",2180,2895,2,1,
    "SP-SERVICE-01","Teknikertime","ServicePartner","Ydelse","Ydelser","—",0,895,0,0
  ]);
  await query("INSERT INTO warehouses(code,name,warehouse_type) VALUES('HOVED','Hovedlager','Lager'),('BUTIK','Butikslager','Butik') ON CONFLICT(code) DO NOTHING");
  await query("INSERT INTO stores(code,name,address) VALUES('BUTIK1','Hovedbutik','') ON CONFLICT(code) DO NOTHING");
  await query("ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS store_id INTEGER REFERENCES stores(id)");
  await query("UPDATE warehouses SET store_id=(SELECT id FROM stores WHERE code='BUTIK1') WHERE store_id IS NULL");
  await query(`INSERT INTO stores(code,name,address,postal_code,city) VALUES
    ('FIX-FRS','FixPhone Frederikssund','Jernbanegade 25','3600','Frederikssund'),
    ('FIX-LYN','FixPhone Lyngby','Lyngby Hovedgade 57D','2800','Lyngby'),
    ('FIX-KOG','FixPhone Køge','Torvet 18','4600','Køge'),
    ('FIX-ROS','FixPhone Roskilde','Algade 38','4000','Roskilde'),
    ('FIX-HIL','FixPhone Hillerød','Slotsgade 41','3400','Hillerød'),
    ('FIX-HEL','FixPhone Helsingør','Stengade 34','3000','Helsingør')
    ON CONFLICT(code) DO UPDATE SET name=excluded.name,address=excluded.address,postal_code=excluded.postal_code,city=excluded.city,active=true,updated_at=now()`);
  await query(`INSERT INTO warehouses(code,name,warehouse_type,address,store_id) VALUES
    ('FIX-FRS-L','Frederikssund butikslager','Butik','Jernbanegade 25, 3600 Frederikssund',(SELECT id FROM stores WHERE code='FIX-FRS')),
    ('FIX-LYN-L','Lyngby butikslager','Butik','Lyngby Hovedgade 57D, 2800 Lyngby',(SELECT id FROM stores WHERE code='FIX-LYN')),
    ('FIX-KOG-L','Køge butikslager','Butik','Torvet 18, 4600 Køge',(SELECT id FROM stores WHERE code='FIX-KOG')),
    ('FIX-ROS-L','Roskilde butikslager','Butik','Algade 38, 4000 Roskilde',(SELECT id FROM stores WHERE code='FIX-ROS')),
    ('FIX-HIL-L','Hillerød butikslager','Butik','Slotsgade 41, 3400 Hillerød',(SELECT id FROM stores WHERE code='FIX-HIL')),
    ('FIX-HEL-L','Helsingør butikslager','Butik','Stengade 34, 3000 Helsingør',(SELECT id FROM stores WHERE code='FIX-HEL'))
    ON CONFLICT(code) DO UPDATE SET name=excluded.name,warehouse_type=excluded.warehouse_type,address=excluded.address,store_id=excluded.store_id,active=true,updated_at=now()`);
  await query(`INSERT INTO pos_registers(code,name,store_id,warehouse_id,serial_number)
    SELECT replace(w.code,'-L','-POS'),s.name||' kasse',s.id,w.id,'CSM-'||replace(w.code,'-L','')
    FROM warehouses w JOIN stores s ON s.id=w.store_id WHERE w.code LIKE 'FIX-%-L'
    ON CONFLICT(code) DO UPDATE SET name=excluded.name,store_id=excluded.store_id,warehouse_id=excluded.warehouse_id,active=true,updated_at=now()`);
  await query("INSERT INTO pos_settings(id,company_name) VALUES(1,'FixPhone') ON CONFLICT(id) DO NOTHING");
  await query("ALTER TABLE pos_sales ADD COLUMN IF NOT EXISTS activity_id INTEGER REFERENCES activities(id)");
  await query("ALTER TABLE pos_sales ADD COLUMN IF NOT EXISTS source_invoice_id INTEGER REFERENCES invoices(id)");
  await query("ALTER TABLE pos_sale_lines ALTER COLUMN part_catalog_id DROP NOT NULL");
  await query("CREATE UNIQUE INDEX IF NOT EXISTS uq_pos_sale_activity_payment ON pos_sales(activity_id) WHERE activity_id IS NOT NULL AND sale_type='Salg' AND status='Gennemført'");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'Ikke valgt'");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS source_warehouse_id INTEGER");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS supplier_id INTEGER");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS tracking_number TEXT");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS tracking_url TEXT");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS reserved_at TIMESTAMPTZ");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS consumed_at TIMESTAMPTZ");
  await query("ALTER TABLE parts ADD COLUMN IF NOT EXISTS label_printed_at TIMESTAMPTZ");
  await query("ALTER TABLE master_data ADD COLUMN IF NOT EXISTS valid_from DATE NOT NULL DEFAULT CURRENT_DATE");
  await query("ALTER TABLE master_data ADD COLUMN IF NOT EXISTS valid_to DATE");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_start_date DATE NOT NULL DEFAULT CURRENT_DATE");
  await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS employment_end_date DATE");
  await query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb");
  await query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_specs JSONB NOT NULL DEFAULT '[]'::jsonb");
  await query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS cc TEXT");
  await query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS bcc TEXT");
  await query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ");
  await query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS error_message TEXT");
  await query("INSERT INTO warehouse_stock(warehouse_id,part_catalog_id,quantity,reorder_level,location) SELECT w.id,p.id,p.stock_quantity,p.reorder_level,p.location FROM warehouses w CROSS JOIN part_catalog p WHERE w.code='HOVED' ON CONFLICT(warehouse_id,part_catalog_id) DO NOTHING");
  await query(`INSERT INTO master_data(category,code,name,sort_order,config) VALUES
    ('service_type','CUSTOMER','Kundebetalt',10,'{}'),('service_type','WARRANTY','Garanti/reklamation',20,'{}'),('service_type','GOODWILL','Kulance',30,'{}'),('service_type','INVOICE','Faktura',40,'{}'),
    ('error_code','NOPOWER','Ingen strøm',10,'{}'),('error_code','PHYSICAL','Fysisk skade',20,'{}'),('error_code','INTERMITTENT','Periodisk fejl',30,'{}'),
    ('carrier','GLS','GLS',10,'{}'),('carrier','POSTNORD','PostNord',20,'{}'),('carrier','DAO','DAO',30,'{}'),
    ('queue','INTAKE','Indskrivning',10,'{}'),('queue','REPAIR','Reparation',20,'{}'),('queue','PARTNER','Partner',50,'{}'),
    ('status','NEW','Ny',10,'{}'),('status','DIAGNOSIS','Under diagnose',20,'{}'),('status','WAIT_PART','Afventer reservedel',30,'{}'),('status','WAIT_CUSTOMER','Afventer kunde',40,'{}'),('status','WAIT_PAYMENT','Afventer betaling',50,'{}'),('status','READY','Klar til afhentning',60,'{}'),('status','CLOSED','Afsluttet',70,'{}'),
    ('payment_type','CUSTOMER','Kundebetalt',10,'{}'),('payment_type','WARRANTY','Garanti/Reklamation',20,'{}'),('payment_type','INVOICE','Faktura',30,'{}'),('payment_type','GOODWILL','Kulance',40,'{}')
    ON CONFLICT(category,code) DO UPDATE SET name=excluded.name,sort_order=excluded.sort_order`);
  await query("UPDATE activities SET queue='Reparation',updated_at=now() WHERE queue IN ('Teknik Øst','Teknik Vest','Apple')");
  // Forsikring (AON/KF) er udfaset 21.12.2026: køerne kan ikke længere vælges. Gamle sager beholder deres oplysninger.
  await query("UPDATE master_data SET active=false,updated_at=now() WHERE category='queue' AND code IN ('AON','KF') AND active");
  const adminPassword = process.env.ADMIN_PASSWORD || "change-me-before-first-login";
  await query(
    "INSERT INTO users(username,email,name,password_hash,role) VALUES($1,$2,$3,$4,'admin') ON CONFLICT (username) DO NOTHING",
    ["admin", "admin@servicepartner.local", "Administrator", passwordHash(adminPassword)]
  );
}
