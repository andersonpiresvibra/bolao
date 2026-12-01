import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  AuditLog,
  AsaasReconciliationResult,
  CommercialPlan,
  Company,
  ErpOverviewResponse,
  LotteryGame,
  LotteryType,
  Participant,
  PlatformSettings,
  Pool,
  PoolLifecycleStage,
  PromoterTier,
  QuotaPurchase,
  SystemUser,
  UserRole,
} from '../types';
import { LOTTERY_CONFIGS, formatCurrencyBRL } from '../utils/lotteryMath';
import {
  LIFECYCLE_LABELS,
  computeErpDreAndAlerts,
  resolvePoolLifecycleStage,
} from '../utils/erpEngine';
import { VolantLogo } from './VolantLogo';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Coins,
  ExternalLink,
  FileText,
  Landmark,
  LayoutDashboard,
  RefreshCw,
  Scale,
  Search,
  Send,
  Shield,
  Sliders,
  Sparkles,
  Trophy,
  UserCog,
  XCircle,
} from 'lucide-react';

type ErpWorkspace =
  | 'COCKPIT'
  | 'BOLOES'
  | 'FINANCEIRO'
  | 'PROMOTORES'
  | 'SORTEIOS'
  | 'GOVERNANCA';

interface AdminDashboardTabProps {
  currentUser: SystemUser;
  authToken: string | null;
  users: SystemUser[];
  companies: Company[];
  pools: Pool[];
  participants: Participant[];
  purchases: QuotaPurchase[];
  games: LotteryGame[];
  auditLogs: AuditLog[];
  settings: PlatformSettings;
  onUpdateSettings: (payload: any) => Promise<void>;
  onConciliatePixNow: (purchaseId: string) => Promise<QuotaPurchase>;
  onConfirmActivation: (poolId: string) => Promise<void>;
  onTriggerPayout: (poolId: string) => Promise<void>;
  onTransitionLifecycle: (poolId: string, targetStage: PoolLifecycleStage) => Promise<void>;
  onSelectCompanyPool: (companyId: string) => void;
  onOpenCoupon: (purchase: QuotaPurchase) => void;
  onSyncState?: (nextState: any) => void;
  onNotify?: (msg: string) => void;
}

const PLAN_LABELS: Record<CommercialPlan, string> = {
  STANDARD: 'Padrão (Avulso)',
  PROMOTER_PRO_MONTHLY: 'Promotor PRO (Mensal)',
  CREDIT_PACK: 'Pacote de Créditos',
  VIP_WAIVED: 'VIP (Isento)',
};

const TIER_LABELS: Record<PromoterTier, string> = {
  TIER_1_NEW: 'Tier 1 · Novo (Alçada)',
  TIER_2_VERIFIED: 'Tier 2 · Verificado',
  TIER_3_ENTERPRISE: 'Tier 3 · Enterprise',
};

const ALL_LIFECYCLE_STAGES: PoolLifecycleStage[] = [
  'AWAITING_ACTIVATION',
  'OPEN',
  'COLLECTION_CLOSED',
  'BETS_REGISTERED',
  'AWAITING_DRAW',
  'DRAWN_AUDITED',
  'SETTLED',
  'CANCELLED',
];

export const AdminDashboardTab: React.FC<AdminDashboardTabProps> = ({
  currentUser,
  authToken,
  users,
  companies,
  pools,
  participants,
  purchases,
  games,
  auditLogs,
  settings,
  onUpdateSettings,
  onConciliatePixNow,
  onConfirmActivation,
  onTriggerPayout,
  onTransitionLifecycle,
  onSelectCompanyPool,
  onOpenCoupon,
  onSyncState,
  onNotify,
}) => {
  const [workspace, setWorkspace] = useState<ErpWorkspace>('COCKPIT');
  const [overview, setOverview] = useState<ErpOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [erpFeedback, setErpFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters for Bolões 360
  const [poolSearch, setPoolSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | PoolLifecycleStage>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | 'ASAAS_AUTO' | 'DIRECT_PIX'>('ALL');

  // Reconciliation & Asaas live check
  const [reconciliation, setReconciliation] = useState<AsaasReconciliationResult | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [asaasVerifyStatus, setAsaasVerifyStatus] = useState<string | null>(null);

  // Promoter editing
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [editTier, setEditTier] = useState<PromoterTier>('TIER_1_NEW');
  const [editPlan, setEditPlan] = useState<CommercialPlan>('STANDARD');
  const [editCredits, setEditCredits] = useState<string>('0');
  const [editCustomAppFee, setEditCustomAppFee] = useState<string>('');
  const [editCustomActFee, setEditCustomActFee] = useState<string>('');
  const [editWalletId, setEditWalletId] = useState<string>('');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Contest batch audit
  const [batchLottery, setBatchLottery] = useState<LotteryType>('MEGA_SENA');
  const [batchContest, setBatchContest] = useState<string>('');
  const [batchNumbersText, setBatchNumbersText] = useState<string>('');
  const [batchPrize, setBatchPrize] = useState<string>('0');
  const [auditingBatch, setAuditingBatch] = useState(false);

  // Global settings form
  const [appFeeFixed, setAppFeeFixed] = useState(String(settings.asaasAppFeeFixed ?? 0.5));
  const [gatewayFeeFixed, setGatewayFeeFixed] = useState(
    String(settings.asaasGatewayFeeFixed ?? 1.99)
  );
  const [directActivationFee, setDirectActivationFee] = useState(
    String(settings.directPoolActivationFee ?? 10.0)
  );
  const [dualThreshold, setDualThreshold] = useState(
    String(settings.payoutDualApprovalThreshold ?? 2000.0)
  );
  const [platformWallet, setPlatformWallet] = useState(settings.platformAsaasWalletId || '');
  const [asaasEnv, setAsaasEnv] = useState<'SANDBOX' | 'PRODUCTION'>(
    settings.asaasEnvironment || 'SANDBOX'
  );
  const [masterName, setMasterName] = useState(settings.masterOrganizerName || 'Administrador');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setAppFeeFixed(String(settings.asaasAppFeeFixed ?? 0.5));
    setGatewayFeeFixed(String(settings.asaasGatewayFeeFixed ?? 1.99));
    setDirectActivationFee(String(settings.directPoolActivationFee ?? 10.0));
    setDualThreshold(String(settings.payoutDualApprovalThreshold ?? 2000.0));
    setPlatformWallet(settings.platformAsaasWalletId || '');
    setAsaasEnv(settings.asaasEnvironment || 'SANDBOX');
    setMasterName(settings.masterOrganizerName || 'Administrador');
  }, [settings]);

  const erpFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers || {});
      if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const resp = await fetch(url, { ...init, headers });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || `Erro HTTP ${resp.status}`);
      }
      return data;
    },
    [authToken]
  );

  const loadErpOverview = useCallback(async () => {
    if (!authToken || currentUser.role !== 'SUPER_ADMIN') return;
    setLoadingOverview(true);
    try {
      const data = (await erpFetch('/api/erp/overview')) as ErpOverviewResponse;
      setOverview(data);
    } catch {
      // Fallback computed locally below
    } finally {
      setLoadingOverview(false);
    }
  }, [authToken, currentUser.role, erpFetch]);

  useEffect(() => {
    void loadErpOverview();
  }, [loadErpOverview]);

  const localComputed = useMemo(
    () =>
      computeErpDreAndAlerts({
        pools,
        purchases,
        games,
        settings,
        ledgerEntries: overview?.ledgerEntries || [],
        webhookEvents: overview?.webhookEvents || [],
        payoutRequests: overview?.payoutRequests || [],
      }),
    [pools, purchases, games, settings, overview]
  );

  const dre = overview?.dre || localComputed.dre;
  const alerts = overview?.alerts || localComputed.alerts;
  const schemaMissingAny =
    overview &&
    (!overview.schemaReady.ledger ||
      !overview.schemaReady.webhooks ||
      !overview.schemaReady.payoutRequests ||
      !overview.schemaReady.outbox ||
      !overview.schemaReady.adminLogs);

  const companyById = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const poolById = useMemo(() => new Map(pools.map((p) => [p.id, p])), [pools]);

  const filteredPools = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return pools.filter((p) => {
      const comp = companyById.get(p.companyId);
      const poolGamesCount = games.filter((g) => g.poolId === p.id).length;
      const stage = resolvePoolLifecycleStage(p, poolGamesCount);
      if (stageFilter !== 'ALL' && stage !== stageFilter) return false;
      if (modeFilter !== 'ALL' && (p.paymentMode || 'ASAAS_AUTO') !== modeFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.contestNumber} ${comp?.name || ''} ${comp?.managerName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pools, companyById, games, poolSearch, stageFilter, modeFilter]);

  const flash = (type: 'ok' | 'err', text: string) => {
    setErpFeedback({ type, text });
    if (onNotify) onNotify(text);
  };

  const handleRunReconciliation = async () => {
    setReconciling(true);
    setErpFeedback(null);
    try {
      const result = (await erpFetch('/api/erp/reconcile-asaas', {
        method: 'POST',
      })) as AsaasReconciliationResult;
      setReconciliation(result);
      flash(
        'ok',
        `Conciliação concluída: ${result.matchedCount} batidos, ${result.breakCount} divergências.`
      );
      void loadErpOverview();
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao conciliar Asaas.');
    } finally {
      setReconciling(false);
    }
  };

  const handleDecidePayout = async (payoutId: string, decision: 'APPROVE' | 'REJECT') => {
    setBusyActionId(payoutId);
    try {
      const data = await erpFetch(`/api/erp/payouts/${payoutId}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          rejectionReason: decision === 'REJECT' ? 'Recusado pelo Financeiro ERP' : undefined,
        }),
      });
      if (data.state && onSyncState) onSyncState(data.state);
      if (data.overview) setOverview(data.overview);
      flash(
        'ok',
        decision === 'APPROVE'
          ? `Repasse aprovado e enviado via Pix (${data.transferId || 'OK'})!`
          : 'Solicitação de repasse recusada.'
      );
    } catch (err: any) {
      flash('err', err?.message || 'Falha ao processar decisão do repasse.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleReprocessWebhook = async (eventId: string) => {
    setBusyActionId(eventId);
    try {
      const data = await erpFetch(`/api/erp/webhooks/${eventId}/reprocess`, {
        method: 'POST',
      });
      if (data.state && onSyncState) onSyncState(data.state);
      if (data.overview) setOverview(data.overview);
      flash('ok', `Webhook reprocessado (${data.outcome?.status || 'concluído'}).`);
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao reprocessar webhook.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleStartEditPromoter = (comp: Company) => {
    setEditingCompanyId(comp.id);
    setEditTier(comp.promoterTier || 'TIER_1_NEW');
    setEditPlan(comp.commercialPlan || 'STANDARD');
    setEditCredits(String(comp.poolCreditsRemaining ?? 0));
    setEditCustomAppFee(
      comp.customAppFeeFixed !== null && comp.customAppFeeFixed !== undefined
        ? String(comp.customAppFeeFixed)
        : ''
    );
    setEditCustomActFee(
      comp.customActivationFee !== null && comp.customActivationFee !== undefined
        ? String(comp.customActivationFee)
        : ''
    );
    setEditWalletId(comp.asaasWalletId || '');
  };

  const handleSavePromoterPlan = async (companyId: string) => {
    setBusyActionId(companyId);
    try {
      const data = await erpFetch(`/api/erp/promoters/${companyId}/plan`, {
        method: 'PUT',
        body: JSON.stringify({
          promoterTier: editTier,
          commercialPlan: editPlan,
          poolCreditsRemaining: Number(editCredits) || 0,
          customAppFeeFixed: editCustomAppFee.trim() === '' ? null : Number(editCustomAppFee),
          customActivationFee: editCustomActFee.trim() === '' ? null : Number(editCustomActFee),
          asaasWalletId: editWalletId.trim(),
        }),
      });
      if (data.state && onSyncState) onSyncState(data.state);
      if (data.overview) setOverview(data.overview);
      setEditingCompanyId(null);
      flash('ok', 'Plano comercial e alçada do promotor atualizados.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao salvar plano do promotor.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleProvisionSubaccount = async (companyId: string) => {
    setBusyActionId(`sub-${companyId}`);
    try {
      const data = await erpFetch(`/api/erp/promoters/${companyId}/asaas-subaccount`, {
        method: 'POST',
      });
      if (data.state && onSyncState) onSyncState(data.state);
      if (data.overview) setOverview(data.overview);
      flash('ok', `Subconta Asaas Tier 3 aberta (${data.accountId}).`);
    } catch (err: any) {
      flash('err', err?.message || 'Não foi possível provisionar subconta Asaas.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleAuditBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const nums = batchNumbersText
      .split(/[\s,;-]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (!batchContest.trim() || nums.length < LOTTERY_CONFIGS[batchLottery].minNumbers) {
      flash('err', 'Informe concurso e todas as dezenas sorteadas.');
      return;
    }
    setAuditingBatch(true);
    try {
      const data = await erpFetch('/api/erp/contests/audit-batch', {
        method: 'POST',
        body: JSON.stringify({
          lotteryType: batchLottery,
          contestNumber: batchContest.trim(),
          drawnNumbers: nums,
          prizeTotalAmount: Number(batchPrize) || 0,
        }),
      });
      if (data.state && onSyncState) onSyncState(data.state);
      if (data.overview) setOverview(data.overview);
      flash('ok', `${data.auditedCount} bolão(ões) do concurso ${batchContest} apurados em lote!`);
    } catch (err: any) {
      flash('err', err?.message || 'Erro na apuração em lote.');
    } finally {
      setAuditingBatch(false);
    }
  };

  const handleDispatchOutbox = async () => {
    setBusyActionId('dispatch-outbox');
    try {
      const data = await erpFetch('/api/erp/outbox/dispatch', { method: 'POST' });
      if (data.overview) setOverview(data.overview);
      flash('ok', `Outbox processada: ${data.sentCount} enviadas, ${data.failedCount} falharam.`);
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao disparar fila de notificações.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleChangeUserRole = async (userId: string, nextRole: UserRole) => {
    setBusyActionId(`role-${userId}`);
    try {
      const data = await erpFetch(`/api/erp/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      if (data.state && onSyncState) onSyncState(data.state);
      if (data.overview) setOverview(data.overview);
      flash('ok', 'Perfil RBAC atualizado e registrado na trilha de auditoria.');
    } catch (err: any) {
      flash('err', err?.message || 'Erro ao atualizar perfil RBAC.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await onUpdateSettings({
        asaasAppFeeFixed: Number(appFeeFixed) || 0.5,
        asaasGatewayFeeFixed: Number(gatewayFeeFixed) || 1.99,
        directPoolActivationFee: Number(directActivationFee) || 10.0,
        payoutDualApprovalThreshold: Number(dualThreshold) || 2000.0,
        platformAsaasWalletId: platformWallet.trim(),
        asaasEnvironment: asaasEnv,
        masterOrganizerName: masterName.trim() || 'Administrador',
      });
      void loadErpOverview();
    } finally {
      setSavingSettings(false);
    }
  };

  const handleVerifyAsaas = async () => {
    setAsaasVerifyStatus('Verificando...');
    try {
      const resp = await fetch('/api/asaas/verify');
      const data = await resp.json();
      setAsaasVerifyStatus(
        data.ok
          ? `Conectado (${data.environment || asaasEnv})`
          : `Falha: ${data.error || 'Chave não configurada'}`
      );
    } catch {
      setAsaasVerifyStatus('Erro de rede ao testar Asaas');
    }
  };

  const navItems: { id: ErpWorkspace; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'COCKPIT', label: 'Cockpit & DRE', icon: <LayoutDashboard className="w-3.5 h-3.5" />, badge: alerts.length || undefined },
    { id: 'BOLOES', label: 'Bolões 360°', icon: <Trophy className="w-3.5 h-3.5" />, badge: pools.length },
    {
      id: 'FINANCEIRO',
      label: 'Financeiro & Asaas',
      icon: <Landmark className="w-3.5 h-3.5" />,
      badge: overview?.payoutRequests.filter((r) => r.status === 'PENDING_APPROVAL').length || undefined,
    },
    { id: 'PROMOTORES', label: 'Promotores', icon: <Building2 className="w-3.5 h-3.5" />, badge: companies.length },
    { id: 'SORTEIOS', label: 'Sorteios & Outbox', icon: <Bell className="w-3.5 h-3.5" /> },
    { id: 'GOVERNANCA', label: 'Governança', icon: <Shield className="w-3.5 h-3.5" /> },
  ];

  const isRealSuperAdmin = currentUser.role === 'SUPER_ADMIN';

  return (
    <div className="px-4 py-4 space-y-4 text-[#0F172A]">
      {/* TOP BAR DO VOLANT ERP MASTER */}
      <div className="bg-white border border-[#DCE6E2] rounded-[14px] p-4 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <VolantLogo variant="dark" size="md" />
            <div className="border-l border-[#DCE6E2] pl-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#059669] block">
                Backoffice Master ERP · Operações &amp; Financeiro
              </span>
              <h1 className="font-display font-extrabold text-base text-[#071814]">
                Central de Controle — Volant
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono-tabular text-[#3B524B] border border-[#DCE6E2] bg-[#F4F7F6] px-2.5 py-1 rounded-[8px]">
              Asaas: <strong className="text-[#071814]">{settings.asaasEnvironment}</strong>
            </span>
            <button
              type="button"
              disabled={loadingOverview}
              onClick={() => void loadErpOverview()}
              className="h-8 px-3 rounded-[8px] bg-[#F4F7F6] hover:bg-[#E7EFEA] border border-[#DCE6E2] text-[#071814] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* Workspace Navigation Rail */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 border-t border-[#E7EFEA] pt-3">
          {navItems.map((item) => {
            const active = workspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setWorkspace(item.id)}
                className={`h-8 px-3 rounded-[8px] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#071814] text-white border-[#071814] shadow-xs'
                    : 'bg-white text-[#3B524B] border-[#DCE6E2] hover:bg-[#F4F7F6] hover:text-[#071814]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`font-mono-tabular text-[10px] px-1.5 rounded-[4px] ${
                      active ? 'bg-emerald-400/25 text-emerald-100' : 'bg-[#ECFDF5] text-[#047857]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {!isRealSuperAdmin && (
        <div className="bg-amber-50 border border-amber-300 rounded-[6px] p-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            Visualização local: seu usuário atual tem perfil <strong>{currentUser.role}</strong> no banco. Ações administrativas de escrita exigem conta <strong>SUPER_ADMIN</strong> no Supabase.
          </span>
        </div>
      )}

      {schemaMissingAny && (
        <div className="bg-[#EBF4FC] border border-[#93C5FD] rounded-[6px] p-3 text-xs text-[#005CA9] flex items-start gap-2">
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Algumas tabelas avançadas do ERP (Livro-Razão, Cofre de Webhooks, Alçada de Repasses ou Outbox) ainda não foram criadas no Supabase. Execute o arquivo{' '}
            <code className="font-mono bg-white px-1 py-0.5 rounded border border-[#CBE2F6]">
              supabase/migration_erp_v2_all_phases.sql
            </code>{' '}
            no SQL Editor do Supabase para ativá-las 100%.
          </span>
        </div>
      )}

      {erpFeedback && (
        <div
          className={`rounded-[6px] px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between border ${
            erpFeedback.type === 'ok'
              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#047857]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{erpFeedback.text}</span>
          <button
            type="button"
            onClick={() => setErpFeedback(null)}
            className="text-[11px] font-bold underline ml-2 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* WORKSPACE 1: COCKPIT & DRE                                        */}
      {/* ================================================================= */}
      {workspace === 'COCKPIT' && (
        <div className="space-y-4">
          {/* 4 KPIs Executivos */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-3.5 space-y-1">
              <span className="text-[11px] font-semibold text-[#64748B] block">
                Receita Líquida (DRE)
              </span>
              <span className="font-mono-tabular font-extrabold text-lg text-[#008B47] block">
                {formatCurrencyBRL(dre.netPlatformMargin)}
              </span>
              <span className="text-[10px] text-[#64748B] block">
                App {formatCurrencyBRL(dre.appFeeRevenueFromQuotas)} + Ativ. {formatCurrencyBRL(dre.activationFeeRevenue)}
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-3.5 space-y-1">
              <span className="text-[11px] font-semibold text-[#64748B] block">
                Custódia Terceiros (Passivo)
              </span>
              <span className="font-mono-tabular font-extrabold text-lg text-[#D97706] block">
                {formatCurrencyBRL(dre.custodyLiabilityOpen)}
              </span>
              <span className="text-[10px] text-[#64748B] block">
                Dinheiro dos bolões a repassar
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-3.5 space-y-1">
              <span className="text-[11px] font-semibold text-[#64748B] block">
                GMV Cotas Confirmadas
              </span>
              <span className="font-mono-tabular font-extrabold text-lg text-[#005CA9] block">
                {formatCurrencyBRL(dre.grossQuotaVolume)}
              </span>
              <span className="text-[10px] text-[#64748B] block">
                {dre.totalConfirmedQuotas} cotas · Pendente {formatCurrencyBRL(dre.pendingReceivablesVolume)}
              </span>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-3.5 space-y-1">
              <span className="text-[11px] font-semibold text-[#64748B] block">
                Integridade Contábil (Ledger)
              </span>
              <span
                className={`font-mono-tabular font-extrabold text-lg block ${
                  dre.ledgerBalanced ? 'text-[#008B47]' : 'text-red-700'
                }`}
              >
                {dre.ledgerBalanced ? 'Balanceado' : 'Divergente'}
              </span>
              <span className="text-[10px] text-[#64748B] font-mono-tabular block">
                D {formatCurrencyBRL(dre.totalLedgerDebits)} · C {formatCurrencyBRL(dre.totalLedgerCredits)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Semáforo Operacional */}
            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
                <h2 className="font-display font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                  <span>Semáforo Operacional ({alerts.length})</span>
                </h2>
                <span className="text-[11px] text-[#64748B]">Prioridade em tempo real</span>
              </div>

              {alerts.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#008B47] font-semibold flex flex-col items-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Operação 100% saudável — zero pendências críticas.</span>
                </div>
              ) : (
                <div className="divide-y divide-[#EDF2F7]">
                  {alerts.slice(0, 8).map((alert) => (
                    <div
                      key={alert.id}
                      className="py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              alert.severity === 'CRITICAL'
                                ? 'bg-red-600'
                                : alert.severity === 'WARNING'
                                  ? 'bg-amber-500'
                                  : 'bg-[#005CA9]'
                            }`}
                          />
                          <span className="font-bold text-[#0F172A]">{alert.title}</span>
                        </div>
                        <p className="text-[11px] text-[#475569] leading-snug">
                          {alert.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            alert.category === 'PAYOUT' ||
                            alert.category === 'WEBHOOK' ||
                            alert.category === 'RECONCILIATION'
                          ) {
                            setWorkspace('FINANCEIRO');
                          } else {
                            setWorkspace('BOLOES');
                          }
                        }}
                        className="h-7 px-2.5 rounded-[4px] bg-[#F8FAFC] hover:bg-[#EBF4FC] border border-[#CBD5E1] text-[#005CA9] text-[10px] font-bold shrink-0 cursor-pointer"
                      >
                        Resolver
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* DRE Gerencial */}
            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
                <h2 className="font-display font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-[#005CA9]" />
                  <span>DRE Plataforma vs. Custódia</span>
                </h2>
                <span className="text-[11px] text-[#64748B]">Segregação contábil</span>
              </div>

              <div className="divide-y divide-[#EDF2F7] text-xs">
                <div className="py-2 flex items-center justify-between">
                  <span className="text-[#475569]">(+) Taxas de Serviço App (Auto)</span>
                  <span className="font-mono-tabular font-bold text-[#0F172A]">
                    {formatCurrencyBRL(dre.appFeeRevenueFromQuotas)}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-[#475569]">(+) Taxas de Ativação Pix Direto (30d)</span>
                  <span className="font-mono-tabular font-bold text-[#0F172A]">
                    {formatCurrencyBRL(dre.activationFeeRevenue)}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-[#475569]">(-) Custo Gateway Bancário Asaas</span>
                  <span className="font-mono-tabular font-semibold text-red-700">
                    -{formatCurrencyBRL(dre.estimatedGatewayCost)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between bg-[#F0FDF4] px-2 rounded-[4px]">
                  <span className="font-bold text-[#047857]">(=) Resultado Líquido Plataforma</span>
                  <span className="font-mono-tabular font-extrabold text-[#047857]">
                    {formatCurrencyBRL(dre.netPlatformMargin)}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-[#475569]">Passivo Custódia em Aberto (Asaas Auto)</span>
                  <span className="font-mono-tabular font-bold text-[#D97706]">
                    {formatCurrencyBRL(dre.custodyLiabilityOpen)}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-[#475569]">Repasses Consolidados Já Liquidados</span>
                  <span className="font-mono-tabular font-bold text-[#005CA9]">
                    {formatCurrencyBRL(dre.custodyTransferredTotal)}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between">
                  <span className="text-[#475569]">
                    Volume Total / Participantes / Bolões
                  </span>
                  <span className="font-mono-tabular font-bold text-[#334155]">
                    {pools.length} bolões · {participants.length} cotistas
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* WORKSPACE 2: BOLÕES 360° (ESTEIRA DE CICLO DE VIDA)               */}
      {/* ================================================================= */}
      {workspace === 'BOLOES' && (
        <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF2F7] pb-3">
            <h2 className="font-display font-bold text-sm text-[#0F172A]">
              Esteira de Bolões 360° ({filteredPools.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={poolSearch}
                  onChange={(e) => setPoolSearch(e.target.value)}
                  placeholder="Buscar bolão ou concurso..."
                  className="h-8 pl-8 pr-2.5 text-xs border border-[#CBD5E1] rounded-[4px] bg-white w-48"
                />
              </div>
              <select
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value as any)}
                className="h-8 px-2 text-xs border border-[#CBD5E1] rounded-[4px] bg-white"
              >
                <option value="ALL">Todos Modos</option>
                <option value="ASAAS_AUTO">Pix Automático</option>
                <option value="DIRECT_PIX">Pix Direto</option>
              </select>
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value as any)}
                className="h-8 px-2 text-xs border border-[#CBD5E1] rounded-[4px] bg-white"
              >
                <option value="ALL">Todos Estágios</option>
                {ALL_LIFECYCLE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {LIFECYCLE_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredPools.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B]">
              Nenhum bolão encontrado com os filtros selecionados.
            </div>
          ) : (
            <div className="divide-y divide-[#EDF2F7]">
              {filteredPools.map((pool) => {
                const comp = companyById.get(pool.companyId);
                const poolGames = games.filter((g) => g.poolId === pool.id);
                const stage = resolvePoolLifecycleStage(pool, poolGames.length);
                const confirmedSum = purchases
                  .filter((q) => q.poolId === pool.id && q.paymentStatus === 'CONFIRMED')
                  .reduce((acc, q) => acc + q.netPoolAmount, 0);
                const gamesCost = poolGames.reduce((acc, g) => acc + g.cost, 0);

                return (
                  <div
                    key={pool.id}
                    className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#0F172A]">{pool.title}</span>
                        <span className="font-mono-tabular text-[11px] text-[#005CA9]">
                          {LOTTERY_CONFIGS[pool.lotteryType].name} · Conc. {pool.contestNumber}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] border border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]">
                          {pool.paymentMode === 'DIRECT_PIX' ? 'Pix Direto' : 'Asaas Auto'}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap text-[11px] text-[#475569] font-mono-tabular">
                        <span>Promotor: {comp?.managerName || '—'}</span>
                        <span>
                          Caixa: <strong className="text-[#008B47]">{formatCurrencyBRL(confirmedSum)}</strong>
                        </span>
                        <span>
                          Volantes ({poolGames.length}):{' '}
                          <strong className="text-[#005CA9]">{formatCurrencyBRL(gamesCost)}</strong>
                        </span>
                        <span>
                          Comprovante:{' '}
                          <strong className={pool.receiptImageUrl ? 'text-[#008B47]' : 'text-[#D97706]'}>
                            {pool.receiptImageUrl ? 'Anexado' : 'Pendente'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <select
                        value={stage}
                        onChange={(e) =>
                          void onTransitionLifecycle(pool.id, e.target.value as PoolLifecycleStage)
                        }
                        className="h-8 px-2 text-[11px] font-bold border border-[#CBD5E1] rounded-[4px] bg-[#F8FAFC] text-[#0F172A]"
                      >
                        {ALL_LIFECYCLE_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {LIFECYCLE_LABELS[st]}
                          </option>
                        ))}
                      </select>

                      {pool.paymentMode === 'DIRECT_PIX' && pool.activationStatus === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => void onConfirmActivation(pool.id)}
                          className="h-8 px-2.5 rounded-[4px] bg-[#008B47] hover:bg-[#00743B] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Ativar
                        </button>
                      )}

                      {pool.paymentMode !== 'DIRECT_PIX' &&
                        pool.organizerPayoutStatus !== 'TRANSFERRED' &&
                        confirmedSum > 0 && (
                          <button
                            type="button"
                            onClick={() => void onTriggerPayout(pool.id)}
                            className="h-8 px-2.5 rounded-[4px] bg-[#005CA9] hover:bg-[#004A87] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Repassar</span>
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={() => onSelectCompanyPool(pool.companyId)}
                        className="h-8 px-2.5 rounded-[4px] bg-[#F8FAFC] hover:bg-[#EBF4FC] border border-[#CBD5E1] text-[#005CA9] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Abrir</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* WORKSPACE 3: FINANCEIRO, RECONCILIAÇÃO ASAAS, LEDGER & WEBHOOKS   */}
      {/* ================================================================= */}
      {workspace === 'FINANCEIRO' && (
        <div className="space-y-4">
          {/* Conciliação Bancária Asaas */}
          <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF2F7] pb-2.5">
              <div>
                <h2 className="font-display font-bold text-sm text-[#0F172A]">
                  Conciliação Bancária Asaas vs. Banco Local
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  Cruza saldo real e extrato (/v3/financialTransactions) contra cobranças, ativações e repasses.
                </p>
              </div>
              <button
                type="button"
                disabled={reconciling}
                onClick={() => void handleRunReconciliation()}
                className="h-9 px-3.5 rounded-[4px] bg-[#005CA9] hover:bg-[#004A87] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reconciling ? 'animate-spin' : ''}`} />
                <span>{reconciling ? 'Auditando Asaas...' : 'Auditar Extrato Asaas Agora'}</span>
              </button>
            </div>

            {reconciliation && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block">Saldo Real Asaas</span>
                    <span className="font-mono-tabular font-bold text-sm text-[#0F172A]">
                      {reconciliation.asaasBalance !== null
                        ? formatCurrencyBRL(reconciliation.asaasBalance)
                        : 'Indisponível'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[10px] text-[#64748B] block">Esperado (Custódia + Margem)</span>
                    <span className="font-mono-tabular font-bold text-sm text-[#005CA9]">
                      {formatCurrencyBRL(reconciliation.expectedAsaasCustodyPlusRevenue)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-[#F0FDF4] border border-[#BBF7D0]">
                    <span className="text-[10px] text-[#047857] block">Títulos Batidos</span>
                    <span className="font-mono-tabular font-bold text-sm text-[#047857]">
                      {reconciliation.matchedCount}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-[4px] bg-amber-50 border border-amber-200">
                    <span className="text-[10px] text-amber-900 block">Quebras / Expirados</span>
                    <span className="font-mono-tabular font-bold text-sm text-amber-900">
                      {reconciliation.breakCount} / {reconciliation.pendingExpiredCount}
                    </span>
                  </div>
                </div>
                {reconciliation.note && (
                  <p className="text-[11px] text-[#475569]">{reconciliation.note}</p>
                )}
                {reconciliation.items.length > 0 && (
                  <div className="overflow-x-auto border border-[#E2E8F0] rounded-[4px]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                        <tr>
                          <th className="px-2.5 py-2 font-bold">Lançamento</th>
                          <th className="px-2.5 py-2 font-bold">Local</th>
                          <th className="px-2.5 py-2 font-bold">Asaas</th>
                          <th className="px-2.5 py-2 font-bold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF2F7]">
                        {reconciliation.items.slice(0, 20).map((it) => (
                          <tr key={`${it.kind}-${it.referenceId}`}>
                            <td className="px-2.5 py-2">
                              <div className="font-semibold text-[#0F172A]">{it.label}</div>
                              <div className="font-mono-tabular text-[10px] text-[#64748B]">
                                {it.referenceId}
                              </div>
                            </td>
                            <td className="px-2.5 py-2 font-mono-tabular">
                              {formatCurrencyBRL(it.localAmount)} ({it.localStatus})
                            </td>
                            <td className="px-2.5 py-2 font-mono-tabular">
                              {it.asaasAmount !== null ? formatCurrencyBRL(it.asaasAmount) : '—'} ({it.asaasStatus})
                            </td>
                            <td className="px-2.5 py-2 font-bold">
                              <span
                                className={
                                  it.matchStatus === 'MATCHED'
                                    ? 'text-[#008B47]'
                                    : it.matchStatus === 'BREAK'
                                      ? 'text-red-700'
                                      : 'text-[#64748B]'
                                }
                              >
                                {it.matchStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Fila de Alçada de Repasses (Dual-Approval) */}
          <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
              <h2 className="font-display font-bold text-sm text-[#0F172A]">
                Fila de Alçada de Repasses (Dual-Approval · &gt; {formatCurrencyBRL(settings.payoutDualApprovalThreshold ?? 2000)})
              </h2>
              <span className="text-[11px] font-mono-tabular text-[#64748B]">
                {(overview?.payoutRequests || []).length} registros
              </span>
            </div>

            {(overview?.payoutRequests || []).length === 0 ? (
              <p className="text-xs text-[#64748B] py-3">
                Nenhuma solicitação de repasse aguardando aprovação no momento.
              </p>
            ) : (
              <div className="divide-y divide-[#EDF2F7]">
                {(overview?.payoutRequests || []).map((req) => (
                  <div
                    key={req.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A]">
                        {req.poolTitle || req.poolId} ·{' '}
                        <span className="font-mono-tabular text-[#008B47]">
                          {formatCurrencyBRL(req.amount)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748B] font-mono-tabular">
                        Pix: {req.pixKey} · Status: <strong>{req.status}</strong>
                        {req.asaasTransferId ? ` · ID ${req.asaasTransferId}` : ''}
                      </div>
                    </div>
                    {req.status === 'PENDING_APPROVAL' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyActionId === req.id}
                          onClick={() => void handleDecidePayout(req.id, 'APPROVE')}
                          className="h-8 px-3 rounded-[4px] bg-[#008B47] hover:bg-[#00743B] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Aprovar &amp; Enviar</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyActionId === req.id}
                          onClick={() => void handleDecidePayout(req.id, 'REJECT')}
                          className="h-8 px-2.5 rounded-[4px] bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Recusar</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Livro-Razão (Double-Entry Ledger) */}
            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
                <h2 className="font-display font-bold text-sm text-[#0F172A]">
                  Livro-Razão (Partidas Dobradas)
                </h2>
                <span className="text-[11px] font-mono-tabular text-[#64748B]">
                  {(overview?.ledgerEntries || []).length} lançamentos
                </span>
              </div>
              {(overview?.ledgerEntries || []).length === 0 ? (
                <p className="text-xs text-[#64748B] py-3">
                  Os lançamentos contábeis imutáveis aparecem aqui automaticamente a cada Pix conciliado, ativação ou repasse.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-[#EDF2F7] text-[11px]">
                  {(overview?.ledgerEntries || []).slice(0, 40).map((entry) => (
                    <div key={entry.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono-tabular font-bold text-[#0F172A]">
                          {entry.accountCode}
                        </div>
                        <div className="text-[10px] text-[#64748B] truncate">{entry.description}</div>
                      </div>
                      <span
                        className={`font-mono-tabular font-bold shrink-0 ${
                          entry.direction === 'DEBIT' ? 'text-[#005CA9]' : 'text-[#008B47]'
                        }`}
                      >
                        {entry.direction === 'DEBIT' ? 'D ' : 'C '}
                        {formatCurrencyBRL(entry.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cofre de Webhooks Asaas */}
            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
                <h2 className="font-display font-bold text-sm text-[#0F172A]">
                  Cofre de Webhooks Asaas (Idempotência)
                </h2>
                <span className="text-[11px] font-mono-tabular text-[#64748B]">
                  {(overview?.webhookEvents || []).length} eventos
                </span>
              </div>
              {(overview?.webhookEvents || []).length === 0 ? (
                <p className="text-xs text-[#64748B] py-3">
                  Nenhum evento webhook recebido ainda. Cada evento oficial do Asaas fica salvo com chave única e botão de reprocessamento.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-[#EDF2F7] text-[11px]">
                  {(overview?.webhookEvents || []).map((ev) => (
                    <div key={ev.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono-tabular font-bold text-[#0F172A]">
                          {ev.eventName} · {ev.status}
                        </div>
                        <div className="text-[10px] text-[#64748B] truncate font-mono-tabular">
                          {ev.asaasPaymentId || ev.eventId}
                          {ev.errorMessage ? ` — ${ev.errorMessage}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyActionId === ev.id}
                        onClick={() => void handleReprocessWebhook(ev.id)}
                        className="h-7 px-2 rounded-[4px] bg-[#F8FAFC] hover:bg-[#EBF4FC] border border-[#CBD5E1] text-[#005CA9] font-bold text-[10px] shrink-0 cursor-pointer"
                      >
                        Reprocessar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Conciliação Manual de Cotas */}
          <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-2.5">
            <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
              <h2 className="font-display font-bold text-sm text-[#0F172A]">
                Lançamentos de Cotas ({purchases.length})
              </h2>
              <span className="text-[11px] text-[#64748B]">
                Pendentes: {purchases.filter((p) => p.paymentStatus === 'PENDING').length}
              </span>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#EDF2F7] text-xs">
              {purchases.slice(0, 30).map((pur) => {
                const pool = poolById.get(pur.poolId);
                return (
                  <div key={pur.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] truncate">
                        {pur.participantName} · {pool?.title || 'Bolão'}
                      </div>
                      <div className="text-[11px] text-[#64748B] font-mono-tabular">
                        {pur.quotasCount} cota(s) · Total {formatCurrencyBRL(pur.totalAmount)} · Líq.{' '}
                        {formatCurrencyBRL(pur.netPoolAmount)} · {pur.paymentStatus}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {pur.paymentStatus === 'PENDING' ? (
                        <button
                          type="button"
                          onClick={() => void onConciliatePixNow(pur.id)}
                          className="h-7 px-2.5 rounded-[4px] bg-[#008B47] hover:bg-[#00743B] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Conciliar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenCoupon(pur)}
                          className="h-7 px-2.5 rounded-[4px] bg-[#EBF4FC] text-[#005CA9] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Recibo</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* WORKSPACE 4: PROMOTORES, TIERS, PLANOS & SUBCONTAS ASAAS          */}
      {/* ================================================================= */}
      {workspace === 'PROMOTORES' && (
        <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2.5">
            <div>
              <h2 className="font-display font-bold text-sm text-[#0F172A]">
                CRM de Promotores, Planos Comerciais &amp; Subcontas Asaas ({companies.length})
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Gerencie Tier de confiança, pacotes de créditos, plano PRO/VIP e abertura de subconta Asaas Tier 3.
              </p>
            </div>
          </div>

          <div className="divide-y divide-[#EDF2F7]">
            {companies.map((comp) => {
              const compPools = pools.filter((p) => p.companyId === comp.id);
              const compGmv = purchases
                .filter((q) => q.companyId === comp.id && q.paymentStatus === 'CONFIRMED')
                .reduce((acc, q) => acc + q.netPoolAmount, 0);
              const isEditing = editingCompanyId === comp.id;

              return (
                <div key={comp.id} className="py-3 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-bold text-[#0F172A]">
                        {comp.name}{' '}
                        <span className="font-normal text-[#64748B]">
                          ({comp.managerName || 'Sem gestor'})
                        </span>
                      </div>
                      <div className="text-[11px] text-[#475569] font-mono-tabular flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>{TIER_LABELS[comp.promoterTier || 'TIER_1_NEW']}</span>
                        <span>{PLAN_LABELS[comp.commercialPlan || 'STANDARD']}</span>
                        <span>Créditos: {comp.poolCreditsRemaining ?? 0}</span>
                        <span>Bolões: {compPools.length}</span>
                        <span>GMV: {formatCurrencyBRL(compGmv)}</span>
                        {comp.asaasAccountId && (
                          <span className="text-[#008B47]">
                            Subconta: {comp.asaasAccountId} ({comp.asaasKycStatus || 'PENDING'})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? setEditingCompanyId(null) : handleStartEditPromoter(comp)
                        }
                        className="h-8 px-2.5 rounded-[4px] bg-[#F8FAFC] hover:bg-[#EBF4FC] border border-[#CBD5E1] text-[#005CA9] text-[11px] font-bold cursor-pointer"
                      >
                        {isEditing ? 'Fechar' : 'Configurar Plano'}
                      </button>
                      {comp.promoterTier === 'TIER_3_ENTERPRISE' && !comp.asaasAccountId && (
                        <button
                          type="button"
                          disabled={busyActionId === `sub-${comp.id}`}
                          onClick={() => void handleProvisionSubaccount(comp.id)}
                          className="h-8 px-2.5 rounded-[4px] bg-[#008B47] hover:bg-[#00743B] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Coins className="w-3 h-3" />
                          <span>Abrir Subconta Asaas</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="p-3 rounded-[4px] bg-[#F8FAFC] border border-[#CBD5E1] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-[#475569] mb-1">
                          Tier de Alçada / Confiança
                        </label>
                        <select
                          value={editTier}
                          onChange={(e) => setEditTier(e.target.value as PromoterTier)}
                          className="caixa-input h-8 text-xs bg-white"
                        >
                          <option value="TIER_1_NEW">Tier 1 · Novo (Alçada)</option>
                          <option value="TIER_2_VERIFIED">Tier 2 · Verificado</option>
                          <option value="TIER_3_ENTERPRISE">Tier 3 · Enterprise (Subconta)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#475569] mb-1">
                          Plano Comercial
                        </label>
                        <select
                          value={editPlan}
                          onChange={(e) => setEditPlan(e.target.value as CommercialPlan)}
                          className="caixa-input h-8 text-xs bg-white"
                        >
                          <option value="STANDARD">Padrão (Avulso)</option>
                          <option value="PROMOTER_PRO_MONTHLY">Promotor PRO (Isento Ativação)</option>
                          <option value="CREDIT_PACK">Pacote de Créditos</option>
                          <option value="VIP_WAIVED">VIP (Isento)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#475569] mb-1">
                          Créditos de Bolões Direto
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={editCredits}
                          onChange={(e) => setEditCredits(e.target.value)}
                          className="caixa-input h-8 text-xs font-mono-tabular bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#475569] mb-1">
                          Taxa App Custom (R$ · vazio = global)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={editCustomAppFee}
                          onChange={(e) => setEditCustomAppFee(e.target.value)}
                          placeholder="Global"
                          className="caixa-input h-8 text-xs font-mono-tabular bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#475569] mb-1">
                          Taxa Ativação Custom (R$ · vazio = global)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={editCustomActFee}
                          onChange={(e) => setEditCustomActFee(e.target.value)}
                          placeholder="Global"
                          className="caixa-input h-8 text-xs font-mono-tabular bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#475569] mb-1">
                          Wallet ID Asaas
                        </label>
                        <input
                          type="text"
                          value={editWalletId}
                          onChange={(e) => setEditWalletId(e.target.value)}
                          placeholder="wal_..."
                          className="caixa-input h-8 text-xs font-mono-tabular bg-white"
                        />
                      </div>
                      <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingCompanyId(null)}
                          className="h-8 px-3 rounded-[4px] bg-white border border-[#CBD5E1] text-[#334155] text-xs font-bold cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={busyActionId === comp.id}
                          onClick={() => void handleSavePromoterPlan(comp.id)}
                          className="h-8 px-3.5 rounded-[4px] bg-[#005CA9] hover:bg-[#004A87] text-white text-xs font-bold cursor-pointer"
                        >
                          {busyActionId === comp.id ? 'Salvando...' : 'Salvar Promotor'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* WORKSPACE 5: SORTEIOS EM LOTE & NOTIFICATION OUTBOX               */}
      {/* ================================================================= */}
      {workspace === 'SORTEIOS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleAuditBatch}
            className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3 text-xs"
          >
            <div className="border-b border-[#EDF2F7] pb-2">
              <h2 className="font-display font-bold text-sm text-[#0F172A]">
                Apuração de Concurso em Lote
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Aplica o resultado oficial simultaneamente em todos os bolões do mesmo concurso e dispara avisos aos promotores.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-[#334155] mb-1">Loteria</label>
                <select
                  value={batchLottery}
                  onChange={(e) => setBatchLottery(e.target.value as LotteryType)}
                  className="caixa-input"
                >
                  {(Object.keys(LOTTERY_CONFIGS) as LotteryType[]).map((lt) => (
                    <option key={lt} value={lt}>
                      {LOTTERY_CONFIGS[lt].name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#334155] mb-1">Nº do Concurso</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={batchContest}
                  onChange={(e) => setBatchContest(e.target.value.replace(/\D/g, ''))}
                  placeholder="Ex: 2950"
                  className="caixa-input font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                Dezenas Sorteadas (separadas por espaço ou vírgula)
              </label>
              <input
                type="text"
                value={batchNumbersText}
                onChange={(e) => setBatchNumbersText(e.target.value)}
                placeholder="Ex: 04 12 23 35 48 59"
                className="caixa-input font-mono-tabular"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                Prêmio Total Informado (R$ · opcional)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={batchPrize}
                onChange={(e) => setBatchPrize(e.target.value)}
                className="caixa-input font-mono-tabular"
              />
            </div>

            <button
              type="submit"
              disabled={auditingBatch}
              className="w-full h-10 rounded-[4px] bg-[#008B47] hover:bg-[#00743B] disabled:opacity-50 text-white font-display font-bold text-xs cursor-pointer"
            >
              {auditingBatch ? 'Apurando bolões...' : 'Apurar Todos os Bolões do Concurso'}
            </button>
          </form>

          <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
              <div>
                <h2 className="font-display font-bold text-sm text-[#0F172A]">
                  Fila de Notificações (Outbox)
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  {(overview?.outbox || []).length} eventos registrados
                </p>
              </div>
              <button
                type="button"
                disabled={busyActionId === 'dispatch-outbox'}
                onClick={() => void handleDispatchOutbox()}
                className="h-8 px-3 rounded-[4px] bg-[#005CA9] hover:bg-[#004A87] text-white text-[11px] font-bold cursor-pointer"
              >
                {busyActionId === 'dispatch-outbox' ? 'Disparando...' : 'Disparar Pendentes'}
              </button>
            </div>

            {(overview?.outbox || []).length === 0 ? (
              <p className="text-xs text-[#64748B] py-4">
                Nenhuma notificação na fila. Eventos de Pix, ativação, volantes e apuração entram automaticamente aqui.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-[#EDF2F7] text-[11px]">
                {(overview?.outbox || []).slice(0, 30).map((item) => (
                  <div key={item.id} className="py-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] truncate">{item.title}</div>
                      <div className="text-[10px] text-[#64748B] truncate">{item.body}</div>
                      <div className="text-[10px] font-mono-tabular text-[#94A3B8]">
                        {item.eventType} · {item.channel} · tentativas: {item.attempts}
                      </div>
                    </div>
                    <span
                      className={`font-bold text-[10px] shrink-0 ${
                        item.status === 'SENT'
                          ? 'text-[#008B47]'
                          : item.status === 'FAILED'
                            ? 'text-red-700'
                            : 'text-[#D97706]'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* WORKSPACE 6: GOVERNANÇA, TARIFAS, RBAC & AUDITORIA                */}
      {/* ================================================================= */}
      {workspace === 'GOVERNANCA' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Tarifas Globais & Alçada */}
            <form
              onSubmit={handleSaveGlobalSettings}
              className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
                <h2 className="font-display font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
                  <Sliders className="w-4 h-4 text-[#005CA9]" />
                  <span>Tarifas Globais, Alçada &amp; Asaas</span>
                </h2>
                <button
                  type="button"
                  onClick={() => void handleVerifyAsaas()}
                  className="h-7 px-2.5 rounded-[4px] bg-[#F8FAFC] hover:bg-[#EBF4FC] border border-[#CBD5E1] text-[#005CA9] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Testar Asaas</span>
                </button>
              </div>

              {asaasVerifyStatus && (
                <div className="text-[11px] font-mono-tabular px-2.5 py-1.5 rounded-[4px] bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155]">
                  Status API Asaas: <strong>{asaasVerifyStatus}</strong>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">
                    Taxa App Fixa (R$ / Pix Auto)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={appFeeFixed}
                    onChange={(e) => setAppFeeFixed(e.target.value)}
                    className="caixa-input font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">
                    Tarifa Gateway Asaas (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={gatewayFeeFixed}
                    onChange={(e) => setGatewayFeeFixed(e.target.value)}
                    className="caixa-input font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">
                    Taxa Ativação Pix Direto (30d · R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={directActivationFee}
                    onChange={(e) => setDirectActivationFee(e.target.value)}
                    className="caixa-input font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">
                    Alçada Dupla de Repasse (R$)
                  </label>
                  <input
                    type="number"
                    step="10"
                    min={0}
                    value={dualThreshold}
                    onChange={(e) => setDualThreshold(e.target.value)}
                    className="caixa-input font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">
                    Ambiente Asaas
                  </label>
                  <select
                    value={asaasEnv}
                    onChange={(e) => setAsaasEnv(e.target.value as 'SANDBOX' | 'PRODUCTION')}
                    className="caixa-input"
                  >
                    <option value="SANDBOX">SANDBOX</option>
                    <option value="PRODUCTION">PRODUCTION</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">
                    Responsável Master
                  </label>
                  <input
                    type="text"
                    value={masterName}
                    onChange={(e) => setMasterName(e.target.value)}
                    className="caixa-input"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  Wallet ID da Plataforma (Asaas)
                </label>
                <input
                  type="text"
                  value={platformWallet}
                  onChange={(e) => setPlatformWallet(e.target.value)}
                  placeholder="UUID da carteira Asaas da plataforma"
                  className="caixa-input font-mono-tabular"
                />
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="w-full h-10 rounded-[4px] bg-[#005CA9] hover:bg-[#004A87] disabled:opacity-50 text-white font-display font-bold text-xs cursor-pointer"
              >
                {savingSettings ? 'Salvando configurações...' : 'Salvar Parâmetros Globais'}
              </button>
            </form>

            {/* Gestão de Usuários & RBAC */}
            <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
                <h2 className="font-display font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
                  <UserCog className="w-4 h-4 text-[#005CA9]" />
                  <span>Usuários &amp; RBAC ({users.length})</span>
                </h2>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-[#EDF2F7]">
                {users.map((u) => (
                  <div key={u.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] truncate">{u.name}</div>
                      <div className="text-[10px] text-[#64748B] truncate">{u.email}</div>
                    </div>
                    <select
                      value={u.role}
                      disabled={busyActionId === `role-${u.id}` || u.id === currentUser.id}
                      onChange={(e) => void handleChangeUserRole(u.id, e.target.value as UserRole)}
                      className="h-7 px-2 text-[11px] font-bold border border-[#CBD5E1] rounded-[4px] bg-[#F8FAFC]"
                    >
                      <option value="COLLABORATOR">COLLABORATOR</option>
                      <option value="MANAGER">MANAGER</option>
                      <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Trilha de Auditoria */}
          <div className="bg-white border border-[#E2E8F0] rounded-[6px] p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-[#EDF2F7] pb-2">
              <h2 className="font-display font-bold text-sm text-[#0F172A]">
                Trilha de Auditoria (Admin &amp; Operacional)
              </h2>
              <span className="text-[11px] font-mono-tabular text-[#64748B]">
                {(overview?.adminLogs || []).length + auditLogs.length} registros
              </span>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-[#EDF2F7] text-[11px]">
              {(overview?.adminLogs || []).slice(0, 20).map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono-tabular font-bold text-[#005CA9] mr-1.5">
                      [{log.action}]
                    </span>
                    <span className="text-[#0F172A] font-semibold">{log.actorName}</span>
                    {log.entityType && (
                      <span className="text-[#64748B]"> · {log.entityType}</span>
                    )}
                  </div>
                  <span className="font-mono-tabular text-[10px] text-[#64748B] shrink-0">
                    {new Date(log.createdAt).toLocaleString('pt-BR')}
                  </span>
                </div>
              ))}
              {auditLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-[#0F172A]">{log.actorName}: </span>
                    <span className="text-[#475569]">{log.description}</span>
                  </div>
                  <span className="font-mono-tabular text-[10px] text-[#64748B] shrink-0">
                    {new Date(log.timestamp).toLocaleString('pt-BR')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
