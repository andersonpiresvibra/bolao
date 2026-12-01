-- =============================================================================
-- MIGRAÇÃO INCREMENTAL — MODO DUPLO DE COBRANÇA (PIX AUTOMÁTICO ASAAS + PIX DIRETO)
-- Seguro para rodar no SQL Editor do Supabase sobre as tabelas existentes.
-- Totalmente idempotente (usa IF NOT EXISTS / DROP CONSTRAINT IF EXISTS).
-- =============================================================================

-- 1. Parâmetros financeiros configuráveis no Super Admin (platform_settings)
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS asaas_app_fee_fixed NUMERIC(10,2) NOT NULL DEFAULT 0.50,
  ADD COLUMN IF NOT EXISTS asaas_gateway_fee_fixed NUMERIC(10,2) NOT NULL DEFAULT 1.99,
  ADD COLUMN IF NOT EXISTS direct_pool_activation_fee NUMERIC(10,2) NOT NULL DEFAULT 10.00;

-- 2. Modalidade de cobrança, ativação única e repasse consolidado na tabela pools
ALTER TABLE public.pools
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'ASAAS_AUTO',
  ADD COLUMN IF NOT EXISTS activation_fee_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS activation_status TEXT NOT NULL DEFAULT 'PAID',
  ADD COLUMN IF NOT EXISTS activation_asaas_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS activation_pix_payload TEXT,
  ADD COLUMN IF NOT EXISTS organizer_payout_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS organizer_payout_transfer_id TEXT,
  ADD COLUMN IF NOT EXISTS organizer_payout_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS organizer_payout_at TIMESTAMPTZ;

ALTER TABLE public.pools
  DROP CONSTRAINT IF EXISTS pools_payment_mode_check;
ALTER TABLE public.pools
  ADD CONSTRAINT pools_payment_mode_check
  CHECK (payment_mode IN ('ASAAS_AUTO', 'DIRECT_PIX'));

ALTER TABLE public.pools
  DROP CONSTRAINT IF EXISTS pools_activation_status_check;
ALTER TABLE public.pools
  ADD CONSTRAINT pools_activation_status_check
  CHECK (activation_status IN ('PENDING', 'PAID', 'WAIVED'));

ALTER TABLE public.pools
  DROP CONSTRAINT IF EXISTS pools_organizer_payout_status_check;
ALTER TABLE public.pools
  ADD CONSTRAINT pools_organizer_payout_status_check
  CHECK (organizer_payout_status IN ('PENDING', 'TRANSFERRED'));

CREATE INDEX IF NOT EXISTS idx_pools_activation_payment
  ON public.pools (activation_asaas_payment_id)
  WHERE activation_asaas_payment_id IS NOT NULL;

-- 3. Registro transparente da tarifa bancária do gateway nas compras de cotas
ALTER TABLE public.quota_purchases
  ADD COLUMN IF NOT EXISTS gateway_fee_amount NUMERIC(10,2) NOT NULL DEFAULT 0;
