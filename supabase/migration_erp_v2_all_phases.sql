-- =============================================================================
-- MIGRAÇÃO COMPLETA ERP MASTER (FASES 1 A 4) — BOLÃO & LOTERIAS
-- 100% Idempotente (sem DROP TABLE). Seguro para rodar em produção no Supabase.
-- =============================================================================

-- =============================================================================
-- FASE 1: MÁQUINA DE ESTADOS DO BOLÃO + COMPROVANTES BINÁRIOS + SNAPSHOT TAXAS
-- =============================================================================

ALTER TABLE public.pools
  ADD COLUMN IF NOT EXISTS lifecycle_stage TEXT NOT NULL DEFAULT 'OPEN',
  ADD COLUMN IF NOT EXISTS receipt_image_url TEXT,
  ADD COLUMN IF NOT EXISTS receipt_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fiduciary_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS snapshot_app_fee_fixed NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS snapshot_gateway_fee_fixed NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS snapshot_activation_fee NUMERIC(10,2);

ALTER TABLE public.pools
  DROP CONSTRAINT IF EXISTS pools_lifecycle_stage_check;
ALTER TABLE public.pools
  ADD CONSTRAINT pools_lifecycle_stage_check
  CHECK (lifecycle_stage IN (
    'DRAFT',
    'AWAITING_ACTIVATION',
    'OPEN',
    'COLLECTION_CLOSED',
    'BETS_REGISTERED',
    'AWAITING_DRAW',
    'DRAWN_AUDITED',
    'SETTLED',
    'CANCELLED'
  ));

ALTER TABLE public.pool_games
  ADD COLUMN IF NOT EXISTS receipt_image_url TEXT;

-- Garante parâmetros de alçada financeira nas configurações globais
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS asaas_app_fee_fixed NUMERIC(10,2) NOT NULL DEFAULT 0.50,
  ADD COLUMN IF NOT EXISTS asaas_gateway_fee_fixed NUMERIC(10,2) NOT NULL DEFAULT 1.99,
  ADD COLUMN IF NOT EXISTS direct_pool_activation_fee NUMERIC(10,2) NOT NULL DEFAULT 10.00,
  ADD COLUMN IF NOT EXISTS payout_dual_approval_threshold NUMERIC(12,2) NOT NULL DEFAULT 2000.00;

-- =============================================================================
-- FASE 2: LIVRO RAZÃO (DOUBLE-ENTRY LEDGER), COFRE DE WEBHOOKS E ALÇADA PAYOUTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_key TEXT NOT NULL,
  entry_group_id UUID NOT NULL,
  account_code TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'REVENUE', 'EXPENSE')),
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  pool_id UUID REFERENCES public.pools(id) ON DELETE SET NULL,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  purchase_id UUID REFERENCES public.quota_purchases(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ledger_reference_account UNIQUE (reference_key, account_code, direction)
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_pool ON public.ledger_entries(pool_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON public.ledger_entries(account_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_group ON public.ledger_entries(entry_group_id);

CREATE TABLE IF NOT EXISTS public.asaas_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id TEXT NOT NULL UNIQUE,
  event_name TEXT NOT NULL,
  asaas_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'PROCESSED', 'FAILED', 'IGNORED')),
  error_message TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Compatibilidade com bancos que já executaram migration_asaas_and_hardening.sql
-- (onde asaas_webhook_events tinha asaas_event_id / event_type e sem created_at)
ALTER TABLE public.asaas_webhook_events
  ADD COLUMN IF NOT EXISTS event_id TEXT,
  ADD COLUMN IF NOT EXISTS event_name TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
DECLARE
  c_name TEXT;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'asaas_webhook_events' AND column_name = 'asaas_event_id'
  ) THEN
    EXECUTE 'UPDATE public.asaas_webhook_events SET event_id = COALESCE(event_id, asaas_event_id) WHERE event_id IS NULL';
    EXECUTE 'ALTER TABLE public.asaas_webhook_events ALTER COLUMN asaas_event_id DROP NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'asaas_webhook_events' AND column_name = 'event_type'
  ) THEN
    EXECUTE 'UPDATE public.asaas_webhook_events SET event_name = COALESCE(event_name, event_type) WHERE event_name IS NULL';
    EXECUTE 'ALTER TABLE public.asaas_webhook_events ALTER COLUMN event_type DROP NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'asaas_webhook_events' AND column_name = 'processed_at'
  ) THEN
    EXECUTE 'UPDATE public.asaas_webhook_events SET created_at = processed_at WHERE processed_at IS NOT NULL AND processed_at < created_at';
    EXECUTE 'ALTER TABLE public.asaas_webhook_events ALTER COLUMN processed_at DROP NOT NULL';
  END IF;

  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.asaas_webhook_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.asaas_webhook_events DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.asaas_webhook_events
  ADD CONSTRAINT asaas_webhook_events_status_check
  CHECK (status IN ('RECEIVED', 'PROCESSED', 'FAILED', 'IGNORED'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_asaas_webhook_events_event_id
  ON public.asaas_webhook_events(event_id)
  WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_asaas_webhook_events_status
  ON public.asaas_webhook_events(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_asaas_webhook_events_payment
  ON public.asaas_webhook_events(asaas_payment_id);

CREATE TABLE IF NOT EXISTS public.payout_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.pools(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  requested_by_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  pix_key TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  approval_tier TEXT NOT NULL DEFAULT 'AUTO' CHECK (approval_tier IN ('AUTO', 'DUAL_APPROVAL')),
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'TRANSFERRED', 'REJECTED', 'FAILED')),
  asaas_transfer_id TEXT,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payout_requests_pool_status ON public.payout_requests(pool_id, status);

-- =============================================================================
-- FASE 3 & 4: CRM PROMOTORES (TIERS/PLANOS/KYC), OUTBOX, AUDITORIA & STORAGE
-- =============================================================================

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS promoter_tier TEXT NOT NULL DEFAULT 'TIER_1_NEW',
  ADD COLUMN IF NOT EXISTS commercial_plan TEXT NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN IF NOT EXISTS pool_credits_remaining INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custom_app_fee_fixed NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS custom_activation_fee NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS asaas_kyc_status TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS asaas_account_id TEXT;

ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS companies_promoter_tier_check;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_promoter_tier_check
  CHECK (promoter_tier IN ('TIER_1_NEW', 'TIER_2_VERIFIED', 'TIER_3_ENTERPRISE'));

ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS companies_commercial_plan_check;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_commercial_plan_check
  CHECK (commercial_plan IN ('STANDARD', 'PROMOTER_PRO_MONTHLY', 'CREDIT_PACK', 'VIP_WAIVED'));

ALTER TABLE public.companies
  DROP CONSTRAINT IF EXISTS companies_asaas_kyc_status_check;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_asaas_kyc_status_check
  CHECK (asaas_kyc_status IN ('NONE', 'PENDING', 'APPROVED', 'REJECTED'));

-- Fila transacional de notificações (Web Push / WhatsApp — inspirada no admin.vagouapp)
CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  target_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_pool_id UUID REFERENCES public.pools(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '/',
  channel TEXT NOT NULL DEFAULT 'WEB_PUSH' CHECK (channel IN ('WEB_PUSH', 'WHATSAPP', 'SYSTEM')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notification_outbox_status ON public.notification_outbox(status, created_at DESC);

-- Trilha administrativa separada (governança RBAC)
CREATE TABLE IF NOT EXISTS public.admin_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_access_logs_created ON public.admin_access_logs(created_at DESC);

-- Fila de limpeza segura de arquivos órfãos do Storage
CREATE TABLE IF NOT EXISTS public.storage_cleanup_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_bucket TEXT NOT NULL DEFAULT 'pool-logos',
  storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DELETED', 'FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

-- =============================================================================
-- SEGURANÇA RLS PARA NOVAS TABELAS ERP (SOMENTE SUPER_ADMIN / BACKEND)
-- =============================================================================

ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asaas_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_access_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_cleanup_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ledger_entries_admin_only" ON public.ledger_entries;
CREATE POLICY "ledger_entries_admin_only" ON public.ledger_entries
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "asaas_webhook_events_admin_only" ON public.asaas_webhook_events;
CREATE POLICY "asaas_webhook_events_admin_only" ON public.asaas_webhook_events
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "payout_requests_manager_or_admin" ON public.payout_requests;
CREATE POLICY "payout_requests_manager_or_admin" ON public.payout_requests
  FOR SELECT TO authenticated USING (public.is_super_admin() OR public.is_pool_manager(pool_id));

DROP POLICY IF EXISTS "payout_requests_admin_write" ON public.payout_requests;
CREATE POLICY "payout_requests_admin_write" ON public.payout_requests
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "notification_outbox_recipient_or_admin" ON public.notification_outbox;
CREATE POLICY "notification_outbox_recipient_or_admin" ON public.notification_outbox
  FOR SELECT TO authenticated USING (target_user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "admin_access_logs_admin_only" ON public.admin_access_logs;
CREATE POLICY "admin_access_logs_admin_only" ON public.admin_access_logs
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "storage_cleanup_queue_admin_only" ON public.storage_cleanup_queue;
CREATE POLICY "storage_cleanup_queue_admin_only" ON public.storage_cleanup_queue
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
