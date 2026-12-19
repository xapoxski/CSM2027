CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, username TEXT UNIQUE, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'agent', active BOOLEAN NOT NULL DEFAULT true,
  employment_start_date DATE NOT NULL DEFAULT CURRENT_DATE, employment_end_date DATE,
  store_id INTEGER, default_warehouse_id INTEGER, warehouse_locked BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS user_printer_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  print_mode TEXT NOT NULL DEFAULT 'browser',
  label_printer_name TEXT, label_width_mm NUMERIC(6,2) NOT NULL DEFAULT 50, label_height_mm NUMERIC(6,2) NOT NULL DEFAULT 30,
  label_copies INTEGER NOT NULL DEFAULT 1,
  receipt_printer_name TEXT, receipt_width_mm INTEGER NOT NULL DEFAULT 80,
  document_printer_name TEXT, document_paper_size TEXT NOT NULL DEFAULT 'A4', document_orientation TEXT NOT NULL DEFAULT 'portrait',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY, customer_number TEXT UNIQUE, name TEXT NOT NULL, customer_type TEXT NOT NULL DEFAULT 'Erhverv', vat_number TEXT, contact_name TEXT, email TEXT, phone TEXT,
  street TEXT, postal_code TEXT, city TEXT, country TEXT NOT NULL DEFAULT 'Danmark', notes TEXT,
  active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS partner_accounts (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, contact_name TEXT, phone TEXT, active BOOLEAN NOT NULL DEFAULT true,
  created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS partner_sessions (
  token_hash TEXT PRIMARY KEY, partner_account_id INTEGER NOT NULL REFERENCES partner_accounts(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS activities (
  id SERIAL PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), intake_source TEXT NOT NULL DEFAULT 'Andet',
  serial_number TEXT, customer_reference TEXT, vendor TEXT, product TEXT, task TEXT NOT NULL,
  payment_type TEXT NOT NULL DEFAULT 'Garanti/Reklamation', payment_method TEXT, queue TEXT NOT NULL DEFAULT 'Indskrivning',
  status TEXT NOT NULL DEFAULT 'Ny', priority TEXT NOT NULL DEFAULT 'Normal', assigned_to INTEGER REFERENCES users(id), store_id INTEGER,
  policy_no TEXT, delivery_contact TEXT, delivery_address TEXT, warranty_until DATE,
  team TEXT NOT NULL DEFAULT 'Service', status_note TEXT, substatus TEXT, close_code TEXT, eta_comment TEXT,
  partner_account_id INTEGER REFERENCES partner_accounts(id), partner_name TEXT, partner_reference TEXT, partner_received_at DATE,
  damage_number TEXT, claim_handler_name TEXT, claim_handler_phone TEXT, claim_handler_email TEXT,
  customer_case_type TEXT, purchase_date DATE, device_age_months INTEGER, depreciation_percent NUMERIC(5,2), settlement_choice TEXT,
  customer_name_snapshot TEXT, company_name TEXT, customer_vat_number TEXT, customer_ean_number TEXT,
  contact_name TEXT, customer_email TEXT, customer_phone TEXT, street TEXT, postal_code TEXT, city TEXT,
  customer_street2 TEXT, customer_fax TEXT, sp_contact_name TEXT, sp_contact_phone TEXT,
  preferred_contact_time TEXT, appointment_at TIMESTAMPTZ, eta_at TIMESTAMPTZ, customer_note TEXT,
  configuration TEXT, install_date DATE, visible_damage TEXT, other_damage TEXT, accessories TEXT,
  new_price NUMERIC(12,2), used_price NUMERIC(12,2), acquisition_price NUMERIC(12,2), max_indemnity_price NUMERIC(12,2), fmi_status TEXT,
  vendor_reference TEXT, vendor_email TEXT, service_type TEXT, service_description TEXT, error_code TEXT,
  warranty_type TEXT, goodwill BOOLEAN NOT NULL DEFAULT false, vip BOOLEAN NOT NULL DEFAULT false, vip_note TEXT,
  repair_description TEXT, labor_hours NUMERIC(10,2), labor_rate NUMERIC(12,2) NOT NULL DEFAULT 895, calculated_price NUMERIC(12,2), offer_price NUMERIC(12,2), rejection_fee NUMERIC(12,2),
  self_pickup BOOLEAN NOT NULL DEFAULT false, carrier TEXT, carrier_reference TEXT,
  delivery_customer_name TEXT, delivery_street TEXT, delivery_postal_code TEXT, delivery_city TEXT, delivery_note TEXT,
  invoice_customer_name TEXT, invoice_street TEXT, invoice_postal_code TEXT, invoice_city TEXT, invoice_contact_name TEXT,
  invoice_note TEXT, debtor_number TEXT, flat_rate_price NUMERIC(12,2), bonus_price NUMERIC(12,2), vendor_invoice_reference TEXT,
  intake_delivery_method TEXT NOT NULL DEFAULT 'Indleveres i butik', intake_store_id INTEGER,
  intake_label_requested BOOLEAN NOT NULL DEFAULT false, intake_label_price NUMERIC(12,2),
  public_reference TEXT UNIQUE, activity_verified BOOLEAN NOT NULL DEFAULT false, activity_invoiced BOOLEAN NOT NULL DEFAULT false,
  notifications_enabled BOOLEAN NOT NULL DEFAULT true, email_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  sms_notifications_enabled BOOLEAN NOT NULL DEFAULT false,
  closed BOOLEAN NOT NULL DEFAULT false, created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS activity_events (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  type TEXT NOT NULL, title TEXT NOT NULL, body TEXT, metadata JSONB NOT NULL DEFAULT '{}',
  created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS parts (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  part_number TEXT NOT NULL, description TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1,
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0, type TEXT NOT NULL DEFAULT 'order', status TEXT NOT NULL DEFAULT 'Bestilt',
  reference TEXT, note TEXT, part_catalog_id INTEGER, order_number TEXT, supplier_reference TEXT, return_number TEXT,
  parent_part_id INTEGER REFERENCES parts(id), ordered_at TIMESTAMPTZ, supplied_at TIMESTAMPTZ, returned_at TIMESTAMPTZ,
  warehouse_id INTEGER, supplier_order_number TEXT, expected_at DATE, received_at TIMESTAMPTZ,
  source_type TEXT NOT NULL DEFAULT 'Ikke valgt', source_warehouse_id INTEGER, supplier_id INTEGER,
  tracking_number TEXT, tracking_url TEXT, reserved_at TIMESTAMPTZ, dispatched_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ, label_printed_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_parts_freight_label_reference ON parts(reference) WHERE type='freight_label';
CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, contact_name TEXT, email TEXT, phone TEXT,
  order_url TEXT, active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS part_catalog (
  id SERIAL PRIMARY KEY, part_number TEXT UNIQUE NOT NULL, description TEXT NOT NULL,
  manufacturer TEXT, part_type TEXT NOT NULL DEFAULT 'Reservedel', warehouse TEXT NOT NULL DEFAULT 'Hovedlager',
  location TEXT, cost_price NUMERIC(12,2) NOT NULL DEFAULT 0, sales_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock_quantity INTEGER NOT NULL DEFAULT 0, reorder_level INTEGER NOT NULL DEFAULT 0,
  preferred_supplier_id INTEGER REFERENCES suppliers(id), supplier_part_number TEXT, tracking_mode TEXT NOT NULL DEFAULT 'Ingen',
  active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE part_catalog ADD COLUMN IF NOT EXISTS ean TEXT;
CREATE TABLE IF NOT EXISTS stock_movements (
  id SERIAL PRIMARY KEY, part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id),
  activity_id INTEGER REFERENCES activities(id), movement_type TEXT NOT NULL,
  quantity INTEGER NOT NULL, note TEXT, created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS quotes (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  title TEXT NOT NULL, text TEXT, repair_days INTEGER, status TEXT NOT NULL DEFAULT 'Kladde',
  recipient TEXT, valid_until DATE, vat_rate NUMERIC(5,2) NOT NULL DEFAULT 25, rejection_reason TEXT,
  revision_mode TEXT NOT NULL DEFAULT 'Nyt', parent_quote_id INTEGER REFERENCES quotes(id),
  repair_template_id INTEGER,
  accepted_repair_text TEXT, rejected_repair_text TEXT,
  active_for_billing BOOLEAN NOT NULL DEFAULT true, locked_at TIMESTAMPTZ,
  response_token_hash TEXT, response_token_expires_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ, responded_at TIMESTAMPTZ, accepted_at TIMESTAMPTZ, rejected_at TIMESTAMPTZ,
  response_method TEXT, response_note TEXT, responded_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS quote_lines (
  id SERIAL PRIMARY KEY, quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  line_type TEXT NOT NULL DEFAULT 'Andet', part_catalog_id INTEGER REFERENCES part_catalog(id),
  description TEXT NOT NULL, quantity NUMERIC(10,2) NOT NULL DEFAULT 1, unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  outcome_section TEXT NOT NULL DEFAULT 'accepted'
);
CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime_type TEXT, size_bytes INTEGER NOT NULL,
  created_by INTEGER REFERENCES users(id), source TEXT NOT NULL DEFAULT 'Medarbejder', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS case_photo_upload_tokens (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE, active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ NOT NULL, created_by INTEGER REFERENCES users(id),
  last_upload_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_case_photo_tokens_activity ON case_photo_upload_tokens(activity_id,active,expires_at);
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  channel TEXT NOT NULL, recipient TEXT NOT NULL, subject TEXT, body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Kladde', created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS communication_templates (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'E-mail',
  subject TEXT, body TEXT NOT NULL, trigger_events TEXT NOT NULL,
  source_types TEXT NOT NULL DEFAULT 'Alle', active BOOLEAN NOT NULL DEFAULT true,
  created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS communication_deliveries (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  template_id INTEGER NOT NULL REFERENCES communication_templates(id), trigger_event TEXT NOT NULL,
  channel TEXT NOT NULL, recipient TEXT, subject TEXT, body TEXT NOT NULL, status TEXT NOT NULL,
  error_message TEXT, sent_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(activity_id,template_id,trigger_event)
);
CREATE TABLE IF NOT EXISTS accounting_integrations (
  id SERIAL PRIMARY KEY, provider TEXT NOT NULL, display_name TEXT NOT NULL, base_url TEXT, tenant_id TEXT,
  credential_encrypted TEXT, agreement_grant_encrypted TEXT,
  customer_group_number INTEGER, payment_terms_number INTEGER, layout_number INTEGER, vat_zone_number INTEGER NOT NULL DEFAULT 1,
  service_product_number TEXT, parts_product_number TEXT, freight_product_number TEXT,
  send_by TEXT NOT NULL DEFAULT 'none', enabled BOOLEAN NOT NULL DEFAULT false, status TEXT NOT NULL DEFAULT 'Konfigureret',
  last_tested_at TIMESTAMPTZ, created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payment_integrations (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1), provider TEXT NOT NULL DEFAULT 'Stripe',
  mode TEXT NOT NULL DEFAULT 'test', publishable_key TEXT, secret_key_encrypted TEXT,
  webhook_secret_encrypted TEXT, currency TEXT NOT NULL DEFAULT 'dkk', enabled BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'Ikke konfigureret', account_name TEXT, last_tested_at TIMESTAMPTZ,
  updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS quote_payments (
  id BIGSERIAL PRIMARY KEY, quote_id INTEGER NOT NULL REFERENCES quotes(id), activity_id INTEGER NOT NULL REFERENCES activities(id),
  provider TEXT NOT NULL DEFAULT 'Stripe', amount_total INTEGER NOT NULL CHECK(amount_total>0), currency TEXT NOT NULL DEFAULT 'dkk',
  status TEXT NOT NULL DEFAULT 'Afventer', checkout_session_id TEXT UNIQUE, payment_intent_id TEXT,
  checkout_url TEXT, expires_at TIMESTAMPTZ, paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_quote_payments_quote ON quote_payments(quote_id,created_at DESC);
CREATE TABLE IF NOT EXISTS email_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1), smtp_host TEXT, smtp_port INTEGER NOT NULL DEFAULT 587,
  encryption TEXT NOT NULL DEFAULT 'starttls', username TEXT, password_encrypted TEXT,
  from_name TEXT, from_email TEXT, reply_to TEXT, enabled BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'Ikke konfigureret', last_tested_at TIMESTAMPTZ,
  updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY, invoice_number TEXT UNIQUE NOT NULL,
  activity_id INTEGER NOT NULL REFERENCES activities(id),
  labor_hours NUMERIC(10,2) NOT NULL DEFAULT 0, labor_rate NUMERIC(12,2) NOT NULL DEFAULT 895,
  parts_total NUMERIC(12,2) NOT NULL DEFAULT 0, subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  vat_rate NUMERIC(5,2) NOT NULL DEFAULT 25, total NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Kladde', note TEXT, created_by INTEGER REFERENCES users(id),
  controlled_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accounting_integration_id INTEGER REFERENCES accounting_integrations(id), accounting_status TEXT NOT NULL DEFAULT 'Ikke eksporteret',
  external_invoice_id TEXT, economic_transfer_scheduled_at TIMESTAMPTZ, economic_transfer_error TEXT,
  invoice_type TEXT NOT NULL DEFAULT 'Faktura', parent_invoice_id INTEGER REFERENCES invoices(id),
  source_quote_id INTEGER REFERENCES quotes(id),
  due_date DATE, payment_terms TEXT, bill_to_name TEXT, bill_to_street TEXT, bill_to_postal_code TEXT, bill_to_city TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), invoiced_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS invoice_lines (
  id SERIAL PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  line_type TEXT NOT NULL DEFAULT 'Andet', description TEXT NOT NULL, quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(12,2) NOT NULL DEFAULT 0, vat_rate NUMERIC(5,2) NOT NULL DEFAULT 25
);
CREATE INDEX IF NOT EXISTS idx_invoices_economic_queue ON invoices(economic_transfer_scheduled_at)
  WHERE external_invoice_id IS NULL AND accounting_status IN ('Planlagt til e-conomic','Overfører til e-conomic');
ALTER TABLE customers ADD COLUMN IF NOT EXISTS economic_customer_number INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_economic_number ON customers(economic_customer_number) WHERE economic_customer_number IS NOT NULL;
CREATE TABLE IF NOT EXISTS master_data (
  id SERIAL PRIMARY KEY, category TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}', sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true, valid_from DATE NOT NULL DEFAULT CURRENT_DATE, valid_to DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(category,code)
);
CREATE TABLE IF NOT EXISTS repair_templates (
  id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, vendor TEXT, product_pattern TEXT,
  description TEXT NOT NULL, default_hours NUMERIC(10,2) NOT NULL DEFAULT 0,
  accepted_repair_text TEXT, rejected_repair_text TEXT,
  hourly_rate NUMERIC(12,2) NOT NULL DEFAULT 895, fixed_price NUMERIC(12,2), active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS repair_template_lines (
  id SERIAL PRIMARY KEY, repair_template_id INTEGER NOT NULL REFERENCES repair_templates(id) ON DELETE CASCADE,
  outcome_section TEXT NOT NULL DEFAULT 'accepted', line_type TEXT NOT NULL DEFAULT 'Ydelse',
  part_catalog_id INTEGER REFERENCES part_catalog(id), description TEXT NOT NULL,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1, unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS repair_matrix_models (
  id SERIAL PRIMARY KEY, source TEXT NOT NULL DEFAULT 'FixPhone', slug TEXT NOT NULL,
  brand TEXT NOT NULL, category TEXT NOT NULL, name TEXT NOT NULL, source_url TEXT,
  active BOOLEAN NOT NULL DEFAULT true, last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(source,slug)
);
CREATE TABLE IF NOT EXISTS repair_matrix_items (
  id SERIAL PRIMARY KEY, model_id INTEGER NOT NULL REFERENCES repair_matrix_models(id) ON DELETE CASCADE,
  name TEXT NOT NULL, price_incl_vat NUMERIC(12,2) NOT NULL, price_ex_vat NUMERIC(12,2) NOT NULL,
  vat_rate NUMERIC(5,2) NOT NULL DEFAULT 25, currency TEXT NOT NULL DEFAULT 'DKK',
  source_url TEXT, part_catalog_id INTEGER REFERENCES part_catalog(id),
  repair_template_id INTEGER REFERENCES repair_templates(id), active BOOLEAN NOT NULL DEFAULT true,
  last_seen_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(model_id,name)
);
CREATE TABLE IF NOT EXISTS repair_matrix_sync_runs (
  id BIGSERIAL PRIMARY KEY, source TEXT NOT NULL DEFAULT 'FixPhone', status TEXT NOT NULL DEFAULT 'Kører',
  model_count INTEGER NOT NULL DEFAULT 0, repair_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0, error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS activity_repair_matrix_items (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  repair_matrix_item_id INTEGER NOT NULL REFERENCES repair_matrix_items(id),
  price_incl_vat NUMERIC(12,2) NOT NULL, price_ex_vat NUMERIC(12,2) NOT NULL,
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(activity_id,repair_matrix_item_id)
);
CREATE INDEX IF NOT EXISTS idx_repair_matrix_models_public ON repair_matrix_models(active,brand,category,name);
CREATE INDEX IF NOT EXISTS idx_repair_matrix_items_public ON repair_matrix_items(model_id,active,name);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS repair_matrix_item_id INTEGER;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS selected_repair_name TEXT;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS selected_repair_price_ex_vat NUMERIC(12,2);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS selected_repair_price_incl_vat NUMERIC(12,2);
CREATE TABLE IF NOT EXISTS activity_time_entries (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id), minutes INTEGER NOT NULL CHECK(minutes>0), description TEXT,
  work_date DATE NOT NULL DEFAULT CURRENT_DATE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS stores (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, address TEXT, postal_code TEXT, city TEXT,
  active BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS warehouses (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, warehouse_type TEXT NOT NULL DEFAULT 'Lager',
  address TEXT, store_id INTEGER REFERENCES stores(id), assigned_user_id INTEGER REFERENCES users(id), active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS warehouse_stock (
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0), reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK(reserved_quantity>=0),
  reorder_level INTEGER NOT NULL DEFAULT 0, location TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(warehouse_id,part_catalog_id)
);
CREATE TABLE IF NOT EXISTS inventory_transactions (
  id SERIAL PRIMARY KEY, part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id),
  from_warehouse_id INTEGER REFERENCES warehouses(id), to_warehouse_id INTEGER REFERENCES warehouses(id),
  activity_id INTEGER REFERENCES activities(id), transaction_type TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
  reason_code TEXT, reference TEXT, note TEXT, created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchase_orders (
  id SERIAL PRIMARY KEY, purchase_order_number TEXT UNIQUE NOT NULL, supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), activity_id INTEGER REFERENCES activities(id),
  supplier_order_number TEXT, carrier TEXT, tracking_number TEXT, tracking_url TEXT,
  status TEXT NOT NULL DEFAULT 'Kladde', ordered_at TIMESTAMPTZ, expected_at DATE, received_at TIMESTAMPTZ,
  note TEXT, created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchase_order_lines (
  id SERIAL PRIMARY KEY, purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id), activity_id INTEGER REFERENCES activities(id),
  quantity INTEGER NOT NULL CHECK(quantity>0), received_quantity INTEGER NOT NULL DEFAULT 0 CHECK(received_quantity>=0),
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tracked_stock_units (
  id SERIAL PRIMARY KEY, part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id), warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  identifier TEXT NOT NULL, tracking_type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'På lager',
  purchase_order_line_id INTEGER REFERENCES purchase_order_lines(id), activity_id INTEGER REFERENCES activities(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(part_catalog_id,identifier)
);
CREATE TABLE IF NOT EXISTS stock_counts (
  id SERIAL PRIMARY KEY, count_number TEXT UNIQUE NOT NULL, warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL DEFAULT 'Kladde', note TEXT, started_by INTEGER NOT NULL REFERENCES users(id), completed_by INTEGER REFERENCES users(id),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS stock_count_lines (
  stock_count_id INTEGER NOT NULL REFERENCES stock_counts(id) ON DELETE CASCADE, part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id),
  system_quantity INTEGER NOT NULL, counted_quantity INTEGER CHECK(counted_quantity>=0), variance INTEGER, note TEXT,
  review_status TEXT NOT NULL DEFAULT 'Ikke påkrævet', review_note TEXT,
  reviewed_by INTEGER REFERENCES users(id), reviewed_at TIMESTAMPTZ,
  last_scanned_by INTEGER REFERENCES users(id), last_scanned_at TIMESTAMPTZ,
  PRIMARY KEY(stock_count_id,part_catalog_id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status,warehouse_id);
CREATE INDEX IF NOT EXISTS idx_tracked_stock_identifier ON tracked_stock_units(identifier);
CREATE INDEX IF NOT EXISTS idx_stock_counts_warehouse ON stock_counts(warehouse_id,status);
CREATE TABLE IF NOT EXISTS stock_requests (
  id SERIAL PRIMARY KEY, request_number TEXT UNIQUE NOT NULL, part_catalog_id INTEGER NOT NULL REFERENCES part_catalog(id),
  from_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), to_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  quantity INTEGER NOT NULL CHECK(quantity>0), status TEXT NOT NULL DEFAULT 'Afventer', note TEXT,
  requested_by INTEGER NOT NULL REFERENCES users(id), decided_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), decided_at TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS shipments (
  id SERIAL PRIMARY KEY, shipment_number TEXT UNIQUE NOT NULL, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  direction TEXT NOT NULL DEFAULT 'Udgående', carrier TEXT, service TEXT, tracking_number TEXT,
  status TEXT NOT NULL DEFAULT 'Kladde', recipient_name TEXT, address TEXT, postal_code TEXT, city TEXT,
  weight_kg NUMERIC(10,3), package_count INTEGER NOT NULL DEFAULT 1, shipped_at TIMESTAMPTZ, delivered_at TIMESTAMPTZ,
  integration_provider TEXT, external_shipment_id TEXT, label_url TEXT, label_price NUMERIC(12,2), label_paid BOOLEAN NOT NULL DEFAULT false,
  note TEXT, created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS freight_integrations (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK(id=1), provider TEXT NOT NULL DEFAULT 'Manuel', base_url TEXT,
  username TEXT, credential_encrypted TEXT, gls_customer_id TEXT, gls_contact_id TEXT,
  default_carrier TEXT NOT NULL DEFAULT 'GLS', default_service TEXT,
  label_price NUMERIC(12,2) NOT NULL DEFAULT 0, enabled BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'Ikke konfigureret', last_tested_at TIMESTAMPTZ,
  updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS label_file TEXT;
CREATE TABLE IF NOT EXISTS user_permissions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, permission TEXT NOT NULL, allowed BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY(user_id,permission)
);
CREATE TABLE IF NOT EXISTS import_batches (
  id SERIAL PRIMARY KEY, source TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Kladde', mapping JSONB NOT NULL DEFAULT '{}',
  totals JSONB NOT NULL DEFAULT '{}', log TEXT, created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS ai_findings (
  id SERIAL PRIMARY KEY, activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  finding_key TEXT NOT NULL, severity TEXT NOT NULL, title TEXT NOT NULL, explanation TEXT NOT NULL,
  evidence JSONB NOT NULL DEFAULT '{}', recommendation TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Åben',
  source TEXT NOT NULL DEFAULT 'Kontrolregler', first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by INTEGER REFERENCES users(id), reviewed_at TIMESTAMPTZ, review_note TEXT,
  UNIQUE(activity_id,finding_key)
);
CREATE TABLE IF NOT EXISTS ai_review_runs (
  id SERIAL PRIMARY KEY, scope TEXT NOT NULL, scanned_count INTEGER NOT NULL DEFAULT 0, finding_count INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS imei_lookups (
  imei TEXT PRIMARY KEY, brand TEXT, model TEXT, model_name TEXT, provider TEXT NOT NULL,
  provider_response JSONB NOT NULL DEFAULT '{}', checked_by INTEGER REFERENCES users(id), checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pos_registers (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, store_id INTEGER NOT NULL REFERENCES stores(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), serial_number TEXT UNIQUE NOT NULL, active BOOLEAN NOT NULL DEFAULT true,
  opened_at TIMESTAMPTZ, opened_by INTEGER REFERENCES users(id), last_z_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pos_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK(id=1), company_name TEXT NOT NULL DEFAULT 'FixPhone', vat_number TEXT,
  receipt_footer TEXT, terminal_provider TEXT NOT NULL DEFAULT 'Ingen', terminal_status TEXT NOT NULL DEFAULT 'Ikke konfigureret',
  terminal_endpoint TEXT, accounting_integration_id INTEGER REFERENCES accounting_integrations(id), saf_t_enabled BOOLEAN NOT NULL DEFAULT false,
  payment_portal_provider TEXT NOT NULL DEFAULT 'Ingen', payment_portal_status TEXT NOT NULL DEFAULT 'Ikke konfigureret',
  updated_by INTEGER REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE pos_settings ADD COLUMN IF NOT EXISTS payment_portal_provider TEXT NOT NULL DEFAULT 'Ingen';
ALTER TABLE pos_settings ADD COLUMN IF NOT EXISTS payment_portal_status TEXT NOT NULL DEFAULT 'Ikke konfigureret';
CREATE TABLE IF NOT EXISTS pos_sales (
  id BIGSERIAL PRIMARY KEY, transaction_number TEXT UNIQUE, receipt_number TEXT UNIQUE, register_id INTEGER NOT NULL REFERENCES pos_registers(id),
  store_id INTEGER NOT NULL REFERENCES stores(id), warehouse_id INTEGER NOT NULL REFERENCES warehouses(id), customer_id INTEGER REFERENCES customers(id),
  activity_id INTEGER REFERENCES activities(id), source_invoice_id INTEGER REFERENCES invoices(id),
  user_id INTEGER NOT NULL REFERENCES users(id), sale_type TEXT NOT NULL DEFAULT 'Salg', original_sale_id BIGINT REFERENCES pos_sales(id),
  status TEXT NOT NULL DEFAULT 'Gennemført', subtotal NUMERIC(14,2) NOT NULL, discount_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  vat_total NUMERIC(14,2) NOT NULL, total NUMERIC(14,2) NOT NULL, note TEXT, started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pos_sale_lines (
  id BIGSERIAL PRIMARY KEY, sale_id BIGINT NOT NULL REFERENCES pos_sales(id), part_catalog_id INTEGER REFERENCES part_catalog(id),
  description TEXT NOT NULL, quantity NUMERIC(12,3) NOT NULL, unit_price NUMERIC(14,2) NOT NULL, discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  vat_rate NUMERIC(5,2) NOT NULL DEFAULT 25, line_subtotal NUMERIC(14,2) NOT NULL, line_vat NUMERIC(14,2) NOT NULL, line_total NUMERIC(14,2) NOT NULL
);
CREATE TABLE IF NOT EXISTS pos_payments (
  id BIGSERIAL PRIMARY KEY, sale_id BIGINT NOT NULL REFERENCES pos_sales(id), payment_method TEXT NOT NULL, amount NUMERIC(14,2) NOT NULL,
  provider TEXT, provider_reference TEXT, status TEXT NOT NULL DEFAULT 'Registreret', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pos_journal (
  id BIGSERIAL PRIMARY KEY, register_id INTEGER REFERENCES pos_registers(id), store_id INTEGER REFERENCES stores(id), user_id INTEGER REFERENCES users(id),
  event_type TEXT NOT NULL, transaction_number TEXT, payload JSONB NOT NULL DEFAULT '{}', previous_hash TEXT, entry_hash TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pos_day_closings (
  id BIGSERIAL PRIMARY KEY, report_number TEXT UNIQUE, register_id INTEGER NOT NULL REFERENCES pos_registers(id), store_id INTEGER NOT NULL REFERENCES stores(id),
  report_type TEXT NOT NULL DEFAULT 'Z', period_from TIMESTAMPTZ NOT NULL, period_to TIMESTAMPTZ NOT NULL, transaction_count INTEGER NOT NULL,
  subtotal NUMERIC(14,2) NOT NULL, vat_total NUMERIC(14,2) NOT NULL, total NUMERIC(14,2) NOT NULL, payment_totals JSONB NOT NULL DEFAULT '{}',
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pos_integration_queue (
  id BIGSERIAL PRIMARY KEY, sale_id BIGINT NOT NULL REFERENCES pos_sales(id), integration_type TEXT NOT NULL,
  integration_id INTEGER, status TEXT NOT NULL DEFAULT 'Afventer', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(sale_id,integration_type)
);
CREATE INDEX IF NOT EXISTS idx_activities_status_queue ON activities(status, queue);
CREATE INDEX IF NOT EXISTS idx_activities_serial ON activities(serial_number);
CREATE INDEX IF NOT EXISTS idx_activities_created ON activities(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_vendor_payment ON activities(vendor,payment_type);
CREATE INDEX IF NOT EXISTS idx_events_activity_created ON activity_events(activity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_parts_activity ON parts(activity_id);
CREATE INDEX IF NOT EXISTS idx_part_catalog_number ON part_catalog(part_number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_part_catalog_ean ON part_catalog(ean) WHERE ean IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_stock_movements_part_created ON stock_movements(part_catalog_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_activity ON documents(activity_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounting_integrations_enabled ON accounting_integrations(enabled) WHERE enabled;
CREATE INDEX IF NOT EXISTS idx_inventory_transactions_part ON inventory_transactions(part_catalog_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_requests_status ON stock_requests(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_activity ON shipments(activity_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_findings_status ON ai_findings(status,severity,last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_pos_sales_register_completed ON pos_sales(register_id,completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_pos_journal_created ON pos_journal(created_at,id);
-- Overførsler mellem butikker: undervejs/modtaget
ALTER TABLE stock_requests ADD COLUMN IF NOT EXISTS shipped_by INTEGER REFERENCES users(id);
ALTER TABLE stock_requests ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
ALTER TABLE stock_requests ADD COLUMN IF NOT EXISTS received_by INTEGER REFERENCES users(id);
ALTER TABLE stock_requests ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ;
ALTER TABLE stock_requests ADD COLUMN IF NOT EXISTS quantity_received INTEGER;
ALTER TABLE stock_requests ADD COLUMN IF NOT EXISTS carrier_reference TEXT;
ALTER TABLE stock_requests ADD COLUMN IF NOT EXISTS receive_note TEXT;
