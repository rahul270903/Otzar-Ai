-- OTZAR Ai Phase 6: Initial PostgreSQL Schema, Constraints, RLS & Immutable Audit Trigger
-- Uses PostgreSQL 13+ built-in gen_random_uuid() (compatible with managed Postgres & PGlite)

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legal_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  parent_entity_id UUID,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  legal_name TEXT NOT NULL,
  tax_id TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT 'Subsidiary',
  base_currency TEXT NOT NULL DEFAULT 'USD',
  supported_currencies JSONB NOT NULL DEFAULT '["USD"]'::jsonb,
  country TEXT NOT NULL,
  industry TEXT NOT NULL,
  address TEXT NOT NULL,
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 1,
  reporting_status TEXT NOT NULL DEFAULT 'Consolidated',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_entity_org_code UNIQUE (organization_id, code)
);
CREATE INDEX IF NOT EXISTS idx_entity_org ON legal_entities(organization_id);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  default_entity_id UUID REFERENCES legal_entities(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  last_active_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);

CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  approval_limit_cents BIGINT,
  is_custom BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_role_org_key UNIQUE (organization_id, key)
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_role_module_action UNIQUE (role_id, module, action)
);

CREATE TABLE IF NOT EXISTS user_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  entity_id UUID REFERENCES legal_entities(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ura_user ON user_role_assignments(user_id);
CREATE INDEX IF NOT EXISTS idx_ura_org_entity ON user_role_assignments(organization_id, entity_id);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  family_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_token_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rt_user ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  parent_account_id UUID,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  category TEXT NOT NULL,
  normal_balance TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  balance_cents BIGINT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  is_system_account BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_account_entity_code UNIQUE (entity_id, code)
);
CREATE INDEX IF NOT EXISTS idx_accounts_org_ent ON accounts(organization_id, entity_id);

CREATE TABLE IF NOT EXISTS financial_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open',
  closed_by_user_id UUID REFERENCES users(id),
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_period_entity_name UNIQUE (entity_id, name)
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  period_id UUID NOT NULL REFERENCES financial_periods(id),
  entry_number TEXT NOT NULL,
  date TEXT NOT NULL,
  memo TEXT NOT NULL,
  reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Draft',
  source TEXT NOT NULL DEFAULT 'Manual',
  currency TEXT NOT NULL DEFAULT 'USD',
  total_debit_cents BIGINT NOT NULL,
  total_credit_cents BIGINT NOT NULL,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by_user_id UUID REFERENCES users(id),
  approved_by_user_id UUID REFERENCES users(id),
  posted_by_user_id UUID REFERENCES users(id),
  posted_at TIMESTAMPTZ,
  reverses_entry_id UUID,
  reversed_by_entry_id UUID,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_je_entity_number UNIQUE (entity_id, entry_number),
  CONSTRAINT uq_je_entity_reference UNIQUE (entity_id, reference),
  CONSTRAINT chk_je_balanced CHECK (total_debit_cents = total_credit_cents AND total_debit_cents > 0)
);
CREATE INDEX IF NOT EXISTS idx_je_org_ent_status ON journal_entries(organization_id, entity_id, status);

CREATE TABLE IF NOT EXISTS journal_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id),
  description TEXT NOT NULL,
  debit_cents BIGINT NOT NULL DEFAULT 0,
  credit_cents BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_jl_non_negative CHECK (debit_cents >= 0 AND credit_cents >= 0)
);
CREATE INDEX IF NOT EXISTS idx_jl_entry ON journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_jl_account ON journal_lines(account_id);

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  billing_address TEXT,
  tax_id TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  credit_limit_cents BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_customer_entity_code UNIQUE (entity_id, code)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT,
  tax_id TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  default_expense_account_id UUID REFERENCES accounts(id),
  bank_account_hint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_supplier_entity_code UNIQUE (entity_id, code)
);

CREATE TABLE IF NOT EXISTS customer_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  customer_id UUID NOT NULL REFERENCES customers(id),
  revenue_account_id UUID NOT NULL REFERENCES accounts(id),
  invoice_number TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  subtotal_cents BIGINT NOT NULL,
  tax_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL,
  received_cents BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Draft',
  description TEXT NOT NULL,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  journal_entry_id UUID REFERENCES journal_entries(id),
  is_credit_note BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_cinv_entity_number UNIQUE (entity_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS supplier_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  expense_account_id UUID NOT NULL REFERENCES accounts(id),
  invoice_number TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  subtotal_cents BIGINT NOT NULL,
  tax_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL,
  paid_cents BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Draft',
  description TEXT NOT NULL,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  journal_entry_id UUID REFERENCES journal_entries(id),
  rejection_reason TEXT,
  is_credit_note BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sinv_supplier_number UNIQUE (entity_id, supplier_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  gl_account_id UUID NOT NULL REFERENCES accounts(id),
  name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number_masked TEXT NOT NULL,
  routing_or_swift TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  account_type TEXT NOT NULL DEFAULT 'Operating',
  opening_balance_cents BIGINT NOT NULL DEFAULT 0,
  ledger_balance_cents BIGINT NOT NULL DEFAULT 0,
  bank_balance_cents BIGINT NOT NULL DEFAULT 0,
  is_simulated_connection BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bank_org_ent ON bank_accounts(organization_id, entity_id);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  bank_account_id UUID NOT NULL REFERENCES bank_accounts(id),
  target_bank_account_id UUID REFERENCES bank_accounts(id),
  payment_number TEXT NOT NULL,
  direction TEXT NOT NULL,
  counterparty_type TEXT NOT NULL,
  counterparty_id TEXT NOT NULL,
  counterparty_name TEXT NOT NULL,
  amount_cents BIGINT NOT NULL,
  unallocated_cents BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  date TEXT NOT NULL,
  method TEXT NOT NULL,
  status TEXT NOT NULL,
  reference TEXT NOT NULL,
  allocations JSONB NOT NULL DEFAULT '[]'::jsonb,
  journal_entry_id UUID REFERENCES journal_entries(id),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_payment_entity_number UNIQUE (entity_id, payment_number),
  CONSTRAINT uq_payment_entity_reference UNIQUE (entity_id, reference)
);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  bank_account_id UUID NOT NULL REFERENCES bank_accounts(id),
  date TEXT NOT NULL,
  description TEXT NOT NULL,
  reference TEXT NOT NULL,
  amount_cents BIGINT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Unmatched',
  matched_entity_type TEXT,
  matched_entity_id TEXT,
  matched_entity_ids JSONB,
  category_hint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_btx_dedupe UNIQUE (bank_account_id, date, reference, amount_cents)
);
CREATE INDEX IF NOT EXISTS idx_btx_org_ent ON bank_transactions(organization_id, entity_id);

CREATE TABLE IF NOT EXISTS reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  bank_account_id UUID NOT NULL REFERENCES bank_accounts(id),
  period_id UUID NOT NULL REFERENCES financial_periods(id),
  statement_date TEXT NOT NULL,
  statement_ending_balance_cents BIGINT NOT NULL,
  ledger_ending_balance_cents BIGINT NOT NULL,
  difference_cents BIGINT NOT NULL,
  adjustment_cents BIGINT NOT NULL DEFAULT 0,
  adjustment_reason TEXT,
  matched_count INTEGER NOT NULL DEFAULT 0,
  unmatched_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Completed',
  completed_by_user_id UUID REFERENCES users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS treasury_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  inflow_multiplier_pct INTEGER NOT NULL DEFAULT 100,
  outflow_multiplier_pct INTEGER NOT NULL DEFAULT 100,
  collection_delay_days INTEGER NOT NULL DEFAULT 0,
  extra_opex_cents BIGINT NOT NULL DEFAULT 0,
  capex_cents BIGINT NOT NULL DEFAULT 0,
  extra_funding_cents BIGINT NOT NULL DEFAULT 0,
  is_preset BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS treasury_forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  horizon_days INTEGER NOT NULL,
  scenario_name TEXT NOT NULL,
  ending_cash_cents BIGINT NOT NULL,
  min_cash_cents BIGINT NOT NULL,
  liquidity_gap_cents BIGINT NOT NULL DEFAULT 0,
  points JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS treasury_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  from_bank_account_id UUID NOT NULL REFERENCES bank_accounts(id),
  to_bank_account_id UUID NOT NULL REFERENCES bank_accounts(id),
  amount_cents BIGINT NOT NULL,
  fee_cents BIGINT NOT NULL DEFAULT 0,
  fx_rate NUMERIC(14, 6),
  currency TEXT NOT NULL DEFAULT 'USD',
  transfer_date TEXT NOT NULL,
  reference TEXT NOT NULL,
  purpose TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Proposed',
  proposed_by_user_id UUID REFERENCES users(id),
  approved_by_user_id UUID REFERENCES users(id),
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  explanation TEXT NOT NULL,
  confidence INTEGER NOT NULL,
  impact_label TEXT NOT NULL,
  impact_cents BIGINT,
  supporting_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  proposed_action_label TEXT NOT NULL,
  proposed_action_type TEXT NOT NULL,
  requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'PendingReview',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  name TEXT NOT NULL,
  trigger TEXT NOT NULL,
  condition_threshold_cents BIGINT,
  condition_days INTEGER,
  action TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  execution_count INTEGER NOT NULL DEFAULT 0,
  last_executed_at TIMESTAMPTZ,
  last_result TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  target_entity_type TEXT NOT NULL,
  target_entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_cents BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  required_role_key TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Normal',
  status TEXT NOT NULL DEFAULT 'Pending',
  requested_by_user_id UUID REFERENCES users(id),
  assigned_approver_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_approvals_org_ent_status ON approval_requests(organization_id, entity_id, status);

CREATE TABLE IF NOT EXISTS approval_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  approval_request_id UUID NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id),
  decision TEXT NOT NULL,
  comments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS close_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID NOT NULL REFERENCES legal_entities(id),
  period_id UUID NOT NULL REFERENCES financial_periods(id),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_to_name TEXT,
  completed_by_user_id UUID REFERENCES users(id),
  completed_at TIMESTAMPTZ,
  comments TEXT,
  attachment_ref TEXT,
  linked_route TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID REFERENCES legal_entities(id),
  actor_user_id UUID REFERENCES users(id),
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  record_type TEXT NOT NULL,
  record_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  before_state JSONB,
  after_state JSONB,
  outcome TEXT NOT NULL DEFAULT 'Success',
  prev_hash TEXT NOT NULL,
  event_hash TEXT NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_org_ent ON audit_events(organization_id, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  entity_id UUID REFERENCES legal_entities(id),
  user_id UUID REFERENCES users(id),
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'Info',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notif_org_user ON notifications(organization_id, user_id);

-- Immutable Audit Enforcement Trigger (blocks UPDATE and DELETE on audit_events)
CREATE OR REPLACE FUNCTION prevent_audit_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only and immutable; % is prohibited', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_events_immutable ON audit_events;
CREATE TRIGGER trg_audit_events_immutable
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_event_mutation();

-- PostgreSQL Row-Level Security (RLS) for Organization & Entity Isolation
-- Activated when app.current_org_id session variable is set on pooled DB connections
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_accounts_org ON accounts;
CREATE POLICY rls_accounts_org ON accounts
  USING (current_setting('app.current_org_id', true) IS NULL OR organization_id::text = current_setting('app.current_org_id', true));

DROP POLICY IF EXISTS rls_je_org ON journal_entries;
CREATE POLICY rls_je_org ON journal_entries
  USING (current_setting('app.current_org_id', true) IS NULL OR organization_id::text = current_setting('app.current_org_id', true));

DROP POLICY IF EXISTS rls_jl_org ON journal_lines;
CREATE POLICY rls_jl_org ON journal_lines
  USING (current_setting('app.current_org_id', true) IS NULL OR organization_id::text = current_setting('app.current_org_id', true));

DROP POLICY IF EXISTS rls_sinv_org ON supplier_invoices;
CREATE POLICY rls_sinv_org ON supplier_invoices
  USING (current_setting('app.current_org_id', true) IS NULL OR organization_id::text = current_setting('app.current_org_id', true));

DROP POLICY IF EXISTS rls_cinv_org ON customer_invoices;
CREATE POLICY rls_cinv_org ON customer_invoices
  USING (current_setting('app.current_org_id', true) IS NULL OR organization_id::text = current_setting('app.current_org_id', true));

DROP POLICY IF EXISTS rls_bank_org ON bank_accounts;
CREATE POLICY rls_bank_org ON bank_accounts
  USING (current_setting('app.current_org_id', true) IS NULL OR organization_id::text = current_setting('app.current_org_id', true));

DROP POLICY IF EXISTS rls_payments_org ON payments;
CREATE POLICY rls_payments_org ON payments
  USING (current_setting('app.current_org_id', true) IS NULL OR organization_id::text = current_setting('app.current_org_id', true));
