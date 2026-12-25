-- SHIRINIYAR — PostgreSQL Production Schema (Phase 4 Migration Ready)
-- All monetary columns use NUMERIC(18, 4) stored strictly in Rials.

CREATE TABLE IF NOT EXISTS settings (
  id VARCHAR(64) PRIMARY KEY DEFAULT 'workshop_settings',
  workshop_name VARCHAR(200) NOT NULL,
  phone VARCHAR(40),
  address TEXT,
  logo_data_url TEXT,
  currency_display VARCHAR(16) NOT NULL DEFAULT 'TOMAN' CHECK (currency_display IN ('RIAL', 'TOMAN')),
  default_pricing_method VARCHAR(16) NOT NULL DEFAULT 'MARKUP',
  default_overhead_method VARCHAR(32) NOT NULL DEFAULT 'PERCENT_OF_DIRECT_COST',
  default_overhead_value NUMERIC(18, 4) NOT NULL DEFAULT 15,
  default_material_price_method VARCHAR(32) NOT NULL DEFAULT 'WEIGHTED_AVERAGE',
  price_rounding_step VARCHAR(16) NOT NULL DEFAULT '10000',
  last_backup_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  username VARCHAR(80) UNIQUE NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'ADMIN',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  address TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS materials (
  id UUID PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(100) NOT NULL,
  primary_unit VARCHAR(16) NOT NULL,
  purchase_unit VARCHAR(16) NOT NULL,
  consumption_unit VARCHAR(16) NOT NULL,
  custom_unit_label VARCHAR(60),
  purchase_to_primary_factor NUMERIC(18, 6) NOT NULL DEFAULT 1,
  primary_to_consumption_factor NUMERIC(18, 6) NOT NULL DEFAULT 1,
  minimum_stock NUMERIC(18, 4) NOT NULL DEFAULT 0,
  current_stock NUMERIC(18, 4) NOT NULL DEFAULT 0,
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS material_purchases (
  id UUID PRIMARY KEY,
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  purchase_date DATE NOT NULL,
  supplier VARCHAR(180),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(16) NOT NULL,
  total_amount_rials NUMERIC(18, 4) NOT NULL CHECK (total_amount_rials >= 0),
  unit_price_purchase_rials NUMERIC(18, 4) NOT NULL,
  unit_price_primary_rials NUMERIC(18, 4) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  image_url TEXT,
  category VARCHAR(100) NOT NULL,
  description TEXT,
  weight_grams NUMERIC(18, 4) NOT NULL DEFAULT 0,
  yield_count INTEGER NOT NULL DEFAULT 1 CHECK (yield_count > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  suggested_price_rials NUMERIC(18, 4) NOT NULL DEFAULT 0,
  default_recipe_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recipes (
  id UUID PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  title VARCHAR(180) NOT NULL,
  notes TEXT,
  yield_count INTEGER NOT NULL DEFAULT 1 CHECK (yield_count > 0),
  baking_weight_loss_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, version)
);

CREATE TABLE IF NOT EXISTS recipe_items (
  id UUID PRIMARY KEY,
  recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(16) NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY,
  order_number VARCHAR(40) UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  order_date DATE NOT NULL,
  delivery_date DATE NOT NULL,
  notes TEXT,
  status VARCHAR(32) NOT NULL,
  discount_rials NUMERIC(18, 4) NOT NULL DEFAULT 0,
  delivery_fee_rials NUMERIC(18, 4) NOT NULL DEFAULT 0,
  commission_rials NUMERIC(18, 4) NOT NULL DEFAULT 0,
  total_amount_rials NUMERIC(18, 4) NOT NULL DEFAULT 0,
  actual_production_cost_rials NUMERIC(18, 4),
  cancellation_reason TEXT,
  cancelled_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name VARCHAR(180) NOT NULL,
  recipe_id UUID REFERENCES recipes(id),
  recipe_version INTEGER,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_selling_price_rials NUMERIC(18, 4) NOT NULL,
  line_total_rials NUMERIC(18, 4) NOT NULL
);

CREATE TABLE IF NOT EXISTS order_item_materials (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  material_name VARCHAR(180) NOT NULL,
  consumed_quantity NUMERIC(18, 4) NOT NULL,
  consumption_unit VARCHAR(16) NOT NULL,
  unit_price_rials NUMERIC(18, 4) NOT NULL,
  total_cost_rials NUMERIC(18, 4) NOT NULL,
  price_missing BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS order_costs (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  captured_at TIMESTAMPTZ NOT NULL,
  price_method_used VARCHAR(32) NOT NULL,
  overhead_method_used VARCHAR(32) NOT NULL,
  materials_cost_rials NUMERIC(18, 4) NOT NULL,
  direct_labor_cost_rials NUMERIC(18, 4) NOT NULL,
  packaging_cost_rials NUMERIC(18, 4) NOT NULL,
  overhead_cost_rials NUMERIC(18, 4) NOT NULL,
  independent_waste_cost_rials NUMERIC(18, 4) NOT NULL,
  total_production_cost_rials NUMERIC(18, 4) NOT NULL,
  selling_cost_rials NUMERIC(18, 4) NOT NULL,
  net_revenue_rials NUMERIC(18, 4) NOT NULL,
  projected_profit_rials NUMERIC(18, 4) NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  payment_date DATE NOT NULL,
  amount_rials NUMERIC(18, 4) NOT NULL CHECK (amount_rials > 0),
  type VARCHAR(24) NOT NULL CHECK (type IN ('DEPOSIT', 'PAYMENT', 'OVERPAYMENT', 'REFUND', 'VOID')),
  method VARCHAR(24) NOT NULL,
  reference_code VARCHAR(80),
  notes TEXT,
  is_voided BOOLEAN NOT NULL DEFAULT FALSE,
  void_reason TEXT,
  voided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_history (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  from_status VARCHAR(32),
  to_status VARCHAR(32) NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY,
  expense_date DATE NOT NULL,
  category VARCHAR(40) NOT NULL,
  type VARCHAR(16) NOT NULL CHECK (type IN ('FIXED', 'VARIABLE')),
  amount_rials NUMERIC(18, 4) NOT NULL CHECK (amount_rials >= 0),
  description TEXT,
  allocated_via_overhead BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cost_presets (
  id UUID PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  labor_activities JSONB NOT NULL,
  packaging_cost_per_order_rials NUMERIC(18, 4) NOT NULL DEFAULT 0,
  overhead_method VARCHAR(32) NOT NULL,
  overhead_value NUMERIC(18, 4) NOT NULL DEFAULT 0,
  default_waste_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
