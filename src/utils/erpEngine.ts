import type {
  Pool,
  PoolLifecycleStage,
  QuotaPurchase,
  LotteryGame,
  LotteryType,
  PlatformSettings,
  LedgerEntryRecord,
  AsaasWebhookEventRecord,
  PayoutRequestRecord,
  ErpDreSummary,
  ErpOperationalAlert,
} from '../types.ts';
import { LOTTERY_CONFIGS } from './lotteryMath.ts';

export const LIFECYCLE_STAGE_ORDER: PoolLifecycleStage[] = [
  'DRAFT',
  'AWAITING_ACTIVATION',
  'OPEN',
  'COLLECTION_CLOSED',
  'BETS_REGISTERED',
  'AWAITING_DRAW',
  'DRAWN_AUDITED',
  'SETTLED',
];

export const LIFECYCLE_LABELS: Record<PoolLifecycleStage, string> = {
  DRAFT: 'Rascunho',
  AWAITING_ACTIVATION: 'Aguardando Ativação',
  OPEN: 'Captação Aberta',
  COLLECTION_CLOSED: 'Captação Encerrada',
  BETS_REGISTERED: 'Volantes Registrados',
  AWAITING_DRAW: 'Travado p/ Sorteio',
  DRAWN_AUDITED: 'Apurado & Rateado',
  SETTLED: 'Liquidado e Encerrado',
  CANCELLED: 'Cancelado',
};

const ALLOWED_TRANSITIONS: Record<PoolLifecycleStage, PoolLifecycleStage[]> = {
  DRAFT: ['AWAITING_ACTIVATION', 'OPEN', 'CANCELLED'],
  AWAITING_ACTIVATION: ['OPEN', 'CANCELLED'],
  OPEN: ['COLLECTION_CLOSED', 'BETS_REGISTERED', 'CANCELLED'],
  COLLECTION_CLOSED: ['BETS_REGISTERED', 'OPEN', 'CANCELLED'],
  BETS_REGISTERED: ['AWAITING_DRAW', 'DRAWN_AUDITED'],
  AWAITING_DRAW: ['DRAWN_AUDITED'],
  DRAWN_AUDITED: ['SETTLED'],
  SETTLED: [],
  CANCELLED: [],
};

export function resolvePoolLifecycleStage(
  pool: Pick<
    Pool,
    | 'lifecycleStage'
    | 'status'
    | 'paymentMode'
    | 'activationStatus'
    | 'drawnNumbers'
    | 'officialReceiptCode'
    | 'organizerPayoutStatus'
  >,
  gamesCount = 0
): PoolLifecycleStage {
  if (pool.lifecycleStage) return pool.lifecycleStage;
  if (pool.status === 'DRAWN' || (pool.drawnNumbers && pool.drawnNumbers.length > 0)) {
    return 'DRAWN_AUDITED';
  }
  if (pool.paymentMode === 'DIRECT_PIX' && pool.activationStatus === 'PENDING') {
    return 'AWAITING_ACTIVATION';
  }
  if (pool.status === 'CLOSED') {
    return gamesCount > 0 ? 'BETS_REGISTERED' : 'COLLECTION_CLOSED';
  }
  return 'OPEN';
}

export function getAllowedNextStages(current: PoolLifecycleStage): PoolLifecycleStage[] {
  return ALLOWED_TRANSITIONS[current] || [];
}

export function canTransitionPoolStage(
  current: PoolLifecycleStage,
  next: PoolLifecycleStage
): boolean {
  if (current === next) return true;
  return getAllowedNextStages(current).includes(next);
}

export function isPoolLockedForEdits(stage: PoolLifecycleStage): boolean {
  return (
    stage === 'AWAITING_DRAW' ||
    stage === 'DRAWN_AUDITED' ||
    stage === 'SETTLED' ||
    stage === 'CANCELLED'
  );
}

export function mapLifecycleToLegacyStatus(
  stage: PoolLifecycleStage
): 'OPEN' | 'CLOSED' | 'DRAWN' {
  if (stage === 'DRAWN_AUDITED' || stage === 'SETTLED') return 'DRAWN';
  if (
    stage === 'COLLECTION_CLOSED' ||
    stage === 'BETS_REGISTERED' ||
    stage === 'AWAITING_DRAW' ||
    stage === 'CANCELLED'
  ) {
    return 'CLOSED';
  }
  return 'OPEN';
}

export interface PoolCreationSimulationInput {
  lotteryType: LotteryType;
  plannedGamesCount: number;
  dozensPerGame: number;
  plannedQuotasCount: number;
  quotaValue: number;
  appFeeFixed: number;
  gatewayFeeFixed: number;
  directActivationFee: number;
}

export interface PoolCreationSimulationResult {
  singleGameCost: number;
  totalGamesCost: number;
  suggestedQuotaValue: number;
  projectedPoolBudget: number;
  surplusOrDeficit: number;
  directPixOrganizerCost: number;
  directPixBuyerFee: number;
  directPixTotalEcosystemCost: number;
  asaasAutoOrganizerCost: number;
  asaasAutoBuyerFee: number;
  asaasAutoTotalEcosystemCost: number;
  cheaperOptionForGroup: 'DIRECT_PIX' | 'ASAAS_AUTO';
  savingsWithCheaperOption: number;
}

export function simulatePoolCreationBudget(
  input: PoolCreationSimulationInput
): PoolCreationSimulationResult {
  const cfg = LOTTERY_CONFIGS[input.lotteryType] || LOTTERY_CONFIGS.MEGA_SENA;
  const safeGamesCount = Math.max(1, Math.min(200, Math.round(input.plannedGamesCount || 1)));
  const safeDozens = Math.max(
    cfg.minNumbers,
    Math.min(cfg.maxNumbers, Math.round(input.dozensPerGame || cfg.minNumbers))
  );
  const safeQuotas = Math.max(1, Math.min(5000, Math.round(input.plannedQuotasCount || 10)));
  const singleGameCost = Number(
    (cfg.priceTable[safeDozens]?.price ?? cfg.baseSimpleBetPrice).toFixed(2)
  );
  const totalGamesCost = Number((singleGameCost * safeGamesCount).toFixed(2));
  const suggestedQuotaValue = Number(Math.ceil((totalGamesCost / safeQuotas) * 100) / 100);
  const effectiveQuota = Math.max(1, Number(input.quotaValue || suggestedQuotaValue));
  const projectedPoolBudget = Number((effectiveQuota * safeQuotas).toFixed(2));
  const surplusOrDeficit = Number((projectedPoolBudget - totalGamesCost).toFixed(2));

  const directPixOrganizerCost = Number(Math.max(0, input.directActivationFee).toFixed(2));
  const directPixBuyerFee = 0;
  const directPixTotalEcosystemCost = directPixOrganizerCost;

  const asaasAutoOrganizerCost = 0;
  const asaasAutoBuyerFee = Number(
    (Math.max(0, input.appFeeFixed) + Math.max(0, input.gatewayFeeFixed)).toFixed(2)
  );
  const asaasAutoTotalEcosystemCost = Number((asaasAutoBuyerFee * safeQuotas).toFixed(2));

  const cheaperOptionForGroup =
    directPixTotalEcosystemCost <= asaasAutoTotalEcosystemCost ? 'DIRECT_PIX' : 'ASAAS_AUTO';
  const savingsWithCheaperOption = Number(
    Math.abs(asaasAutoTotalEcosystemCost - directPixTotalEcosystemCost).toFixed(2)
  );

  return {
    singleGameCost,
    totalGamesCost,
    suggestedQuotaValue,
    projectedPoolBudget,
    surplusOrDeficit,
    directPixOrganizerCost,
    directPixBuyerFee,
    directPixTotalEcosystemCost,
    asaasAutoOrganizerCost,
    asaasAutoBuyerFee,
    asaasAutoTotalEcosystemCost,
    cheaperOptionForGroup,
    savingsWithCheaperOption,
  };
}

export interface DraftLedgerRow {
  referenceKey: string;
  accountCode: string;
  accountType: 'ASSET' | 'LIABILITY' | 'REVENUE' | 'EXPENSE';
  direction: 'DEBIT' | 'CREDIT';
  amount: number;
  poolId?: string;
  companyId?: string;
  purchaseId?: string;
  description: string;
}

export function buildPurchaseLedgerEntries(params: {
  purchaseId: string;
  poolId: string;
  companyId?: string;
  totalAmount: number;
  netPoolAmount: number;
  appFeeAmount: number;
  gatewayFeeAmount: number;
  isDirectPix: boolean;
}): DraftLedgerRow[] {
  const total = Number(params.totalAmount.toFixed(2));
  const net = Number(params.netPoolAmount.toFixed(2));
  const appFee = Number(params.appFeeAmount.toFixed(2));
  const gatewayFee = Number(params.gatewayFeeAmount.toFixed(2));

  if (total <= 0) return [];

  if (params.isDirectPix) {
    // Direct Pix: informational memorandum entry keeping debits == credits without touching master Asaas asset
    return [
      {
        referenceKey: `purchase:${params.purchaseId}`,
        accountCode: `1.2_DIRECT_PIX_PROMOTOR:${params.poolId.slice(0, 8)}`,
        accountType: 'ASSET',
        direction: 'DEBIT',
        amount: net,
        poolId: params.poolId,
        companyId: params.companyId,
        purchaseId: params.purchaseId,
        description: `Cota confirmada no Pix Direto (taxa zero)`,
      },
      {
        referenceKey: `purchase:${params.purchaseId}`,
        accountCode: `2.2_CAIXA_DIRETO_BOLAO:${params.poolId.slice(0, 8)}`,
        accountType: 'LIABILITY',
        direction: 'CREDIT',
        amount: net,
        poolId: params.poolId,
        companyId: params.companyId,
        purchaseId: params.purchaseId,
        description: `Saldo registrado no bolão Pix Direto`,
      },
    ];
  }

  const rows: DraftLedgerRow[] = [
    {
      referenceKey: `purchase:${params.purchaseId}`,
      accountCode: '1.1_ATIVO_ASAAS_CONTA_MESTRE',
      accountType: 'ASSET',
      direction: 'DEBIT',
      amount: total,
      poolId: params.poolId,
      companyId: params.companyId,
      purchaseId: params.purchaseId,
      description: `Entrada Pix Asaas (cota + taxas transparentes)`,
    },
    {
      referenceKey: `purchase:${params.purchaseId}`,
      accountCode: `2.1_PASSIVO_CUSTODIA_BOLAO:${params.poolId.slice(0, 8)}`,
      accountType: 'LIABILITY',
      direction: 'CREDIT',
      amount: net,
      poolId: params.poolId,
      companyId: params.companyId,
      purchaseId: params.purchaseId,
      description: `Custódia 100% integral destinada ao bolão`,
    },
  ];

  if (appFee > 0) {
    rows.push({
      referenceKey: `purchase:${params.purchaseId}`,
      accountCode: '3.1_RECEITA_TAXA_APP_COTAS',
      accountType: 'REVENUE',
      direction: 'CREDIT',
      amount: appFee,
      poolId: params.poolId,
      companyId: params.companyId,
      purchaseId: params.purchaseId,
      description: `Receita líquida de serviço do app por pedido`,
    });
  }

  const accountedCredits = Number((net + appFee + gatewayFee).toFixed(2));
  const roundingRemainder = Number((total - accountedCredits).toFixed(2));
  const effectiveGatewayRecovery = Number((gatewayFee + roundingRemainder).toFixed(2));

  if (effectiveGatewayRecovery > 0) {
    rows.push({
      referenceKey: `purchase:${params.purchaseId}`,
      accountCode: '4.1_REPASSE_TARIFA_ASAAS_PIX',
      accountType: 'EXPENSE',
      direction: 'CREDIT',
      amount: effectiveGatewayRecovery,
      poolId: params.poolId,
      companyId: params.companyId,
      purchaseId: params.purchaseId,
      description: `Recuperação da tarifa Pix do gateway Asaas`,
    });
  }

  return rows;
}

export function buildActivationLedgerEntries(params: {
  poolId: string;
  companyId?: string;
  poolTitle: string;
  activationFeeAmount: number;
}): DraftLedgerRow[] {
  const fee = Number(params.activationFeeAmount.toFixed(2));
  if (fee <= 0) return [];

  return [
    {
      referenceKey: `activation:${params.poolId}`,
      accountCode: '1.1_ATIVO_ASAAS_CONTA_MESTRE',
      accountType: 'ASSET',
      direction: 'DEBIT',
      amount: fee,
      poolId: params.poolId,
      companyId: params.companyId,
      description: `Recebimento licença de ativação Pix Direto (${params.poolTitle})`,
    },
    {
      referenceKey: `activation:${params.poolId}`,
      accountCode: '3.2_RECEITA_ATIVACAO_BOLAO_DIRETO',
      accountType: 'REVENUE',
      direction: 'CREDIT',
      amount: fee,
      poolId: params.poolId,
      companyId: params.companyId,
      description: `Receita SaaS ativação bolão 30 dias (${params.poolTitle})`,
    },
  ];
}

export function buildPayoutLedgerEntries(params: {
  poolId: string;
  companyId?: string;
  transferId: string;
  payoutAmount: number;
  pixKey: string;
}): DraftLedgerRow[] {
  const amount = Number(params.payoutAmount.toFixed(2));
  if (amount <= 0) return [];

  return [
    {
      referenceKey: `payout:${params.poolId}:${params.transferId}`,
      accountCode: `2.1_PASSIVO_CUSTODIA_BOLAO:${params.poolId.slice(0, 8)}`,
      accountType: 'LIABILITY',
      direction: 'DEBIT',
      amount,
      poolId: params.poolId,
      companyId: params.companyId,
      description: `Baixa de custódia via repasse Pix para ${params.pixKey}`,
    },
    {
      referenceKey: `payout:${params.poolId}:${params.transferId}`,
      accountCode: '1.1_ATIVO_ASAAS_CONTA_MESTRE',
      accountType: 'ASSET',
      direction: 'CREDIT',
      amount,
      poolId: params.poolId,
      companyId: params.companyId,
      description: `Saída Pix Asaas (${params.transferId}) para organizador`,
    },
  ];
}

export function verifyLedgerBalance(
  entries: Array<{ direction: 'DEBIT' | 'CREDIT'; amount: number }>
): { balanced: boolean; totalDebits: number; totalCredits: number; diff: number } {
  const totalDebits = Number(
    entries
      .filter((e) => e.direction === 'DEBIT')
      .reduce((acc, e) => acc + Number(e.amount || 0), 0)
      .toFixed(2)
  );
  const totalCredits = Number(
    entries
      .filter((e) => e.direction === 'CREDIT')
      .reduce((acc, e) => acc + Number(e.amount || 0), 0)
      .toFixed(2)
  );
  const diff = Number(Math.abs(totalDebits - totalCredits).toFixed(2));
  return {
    balanced: diff < 0.01,
    totalDebits,
    totalCredits,
    diff,
  };
}

export function computeErpDreAndAlerts(params: {
  pools: Pool[];
  purchases: QuotaPurchase[];
  games: LotteryGame[];
  settings: PlatformSettings;
  ledgerEntries?: LedgerEntryRecord[];
  webhookEvents?: AsaasWebhookEventRecord[];
  payoutRequests?: PayoutRequestRecord[];
  nowMs?: number;
}): { dre: ErpDreSummary; alerts: ErpOperationalAlert[] } {
  const nowMs = params.nowMs ?? Date.now();
  const poolById = new Map(params.pools.map((p) => [p.id, p]));
  const gamesByPool = new Map<string, LotteryGame[]>();
  for (const g of params.games) {
    const arr = gamesByPool.get(g.poolId) || [];
    arr.push(g);
    gamesByPool.set(g.poolId, arr);
  }

  const confirmedPurchases = params.purchases.filter((p) => p.paymentStatus === 'CONFIRMED');
  const pendingPurchases = params.purchases.filter((p) => p.paymentStatus === 'PENDING');

  const grossQuotaVolume = Number(
    confirmedPurchases.reduce((acc, p) => acc + Number(p.totalAmount || 0), 0).toFixed(2)
  );
  const appFeeRevenueFromQuotas = Number(
    confirmedPurchases.reduce((acc, p) => acc + Number(p.platformFeeAmount || 0), 0).toFixed(2)
  );
  const activationFeeRevenue = Number(
    params.pools
      .filter((p) => p.paymentMode === 'DIRECT_PIX' && p.activationStatus === 'PAID')
      .reduce((acc, p) => acc + Number(p.activationFeeAmount || 0), 0)
      .toFixed(2)
  );

  // Gateway cost: each ASAAS_AUTO confirmed purchase + each paid DIRECT_PIX activation charge
  const autoConfirmedPurchases = confirmedPurchases.filter((p) => {
    const pool = poolById.get(p.poolId);
    return pool?.paymentMode !== 'DIRECT_PIX';
  });
  const gatewayUnitFallback = Number(params.settings.asaasGatewayFeeFixed ?? 1.99);
  const quotaGatewayCollected = autoConfirmedPurchases.reduce(
    (acc, p) => acc + Number(p.gatewayFeeAmount || 0),
    0
  );
  const paidDirectActivationsCount = params.pools.filter(
    (p) =>
      p.paymentMode === 'DIRECT_PIX' &&
      p.activationStatus === 'PAID' &&
      Number(p.activationFeeAmount || 0) > 0
  ).length;
  const estimatedGatewayCost = Number(
    (quotaGatewayCollected + paidDirectActivationsCount * gatewayUnitFallback).toFixed(2)
  );

  const totalPlatformRevenue = Number(
    (appFeeRevenueFromQuotas + activationFeeRevenue + quotaGatewayCollected).toFixed(2)
  );
  const netPlatformMargin = Number(
    (appFeeRevenueFromQuotas + activationFeeRevenue - paidDirectActivationsCount * gatewayUnitFallback).toFixed(2)
  );

  // Separate client custody liability (ONLY ASAAS_AUTO pools where organizer has not been paid out yet!)
  let custodyLiabilityOpen = 0;
  let custodyTransferredTotal = 0;

  for (const pool of params.pools) {
    if (pool.paymentMode === 'DIRECT_PIX') continue;
    const poolConfirmedNet = confirmedPurchases
      .filter((q) => q.poolId === pool.id)
      .reduce((acc, q) => acc + Number(q.netPoolAmount || 0), 0);
    if (pool.organizerPayoutStatus === 'TRANSFERRED') {
      custodyTransferredTotal += Number(pool.organizerPayoutAmount || poolConfirmedNet);
    } else {
      custodyLiabilityOpen += poolConfirmedNet;
    }
  }

  custodyLiabilityOpen = Number(custodyLiabilityOpen.toFixed(2));
  custodyTransferredTotal = Number(custodyTransferredTotal.toFixed(2));

  const pendingReceivablesVolume = Number(
    pendingPurchases.reduce((acc, p) => acc + Number(p.totalAmount || 0), 0).toFixed(2)
  );
  const totalConfirmedQuotas = confirmedPurchases.reduce(
    (acc, p) => acc + Number(p.quotasCount || 0),
    0
  );

  // Build synthetic ledger entries if persistent ledger table isn't populated yet so invariant check always works
  const effectiveEntries: Array<{ direction: 'DEBIT' | 'CREDIT'; amount: number }> =
    params.ledgerEntries && params.ledgerEntries.length > 0
      ? params.ledgerEntries
      : [
          ...confirmedPurchases.flatMap((q) => {
            const pool = poolById.get(q.poolId);
            return buildPurchaseLedgerEntries({
              purchaseId: q.id,
              poolId: q.poolId,
              companyId: q.companyId,
              totalAmount: q.totalAmount,
              netPoolAmount: q.netPoolAmount,
              appFeeAmount: q.platformFeeAmount,
              gatewayFeeAmount: q.gatewayFeeAmount || 0,
              isDirectPix: pool?.paymentMode === 'DIRECT_PIX',
            });
          }),
          ...params.pools
            .filter((p) => p.paymentMode === 'DIRECT_PIX' && p.activationStatus === 'PAID')
            .flatMap((p) =>
              buildActivationLedgerEntries({
                poolId: p.id,
                companyId: p.companyId,
                poolTitle: p.title,
                activationFeeAmount: p.activationFeeAmount || 0,
              })
            ),
          ...params.pools
            .filter((p) => p.organizerPayoutStatus === 'TRANSFERRED')
            .flatMap((p) =>
              buildPayoutLedgerEntries({
                poolId: p.id,
                companyId: p.companyId,
                transferId: p.organizerPayoutTransferId || p.id,
                payoutAmount: p.organizerPayoutAmount || 0,
                pixKey: 'organizador',
              })
            ),
        ];

  const ledgerCheck = verifyLedgerBalance(effectiveEntries);

  // Operational Semaphore Alerts
  const alerts: ErpOperationalAlert[] = [];

  for (const pool of params.pools) {
    const poolGames = gamesByPool.get(pool.id) || [];
    const stage = resolvePoolLifecycleStage(pool, poolGames.length);
    const endMs = new Date(pool.endDate).getTime();
    const hoursUntilEnd = Number.isFinite(endMs) ? (endMs - nowMs) / (1000 * 60 * 60) : 999;

    // Critical: Pool closing within 6h (or already closed) with confirmed money but ZERO registered games
    const confirmedNet = confirmedPurchases
      .filter((q) => q.poolId === pool.id)
      .reduce((acc, q) => acc + Number(q.netPoolAmount || 0), 0);

    if (
      confirmedNet > 0 &&
      poolGames.length === 0 &&
      hoursUntilEnd <= 6 &&
      stage !== 'DRAWN_AUDITED' &&
      stage !== 'SETTLED' &&
      stage !== 'CANCELLED'
    ) {
      alerts.push({
        id: `alert-no-games-${pool.id}`,
        severity: 'CRITICAL',
        category: 'VOLANTE',
        title: `Sem volantes registrados: ${pool.title}`,
        description: `Arrecadou R$ ${confirmedNet.toFixed(2)} e encerra em ${
          hoursUntilEnd <= 0 ? 'prazo vencido' : `${Math.max(1, Math.round(hoursUntilEnd))}h`
        } sem nenhum volante oficial travado.`,
        poolId: pool.id,
        companyId: pool.companyId,
      });
    }

    // Warning: DIRECT_PIX waiting activation > 24h
    if (pool.paymentMode === 'DIRECT_PIX' && pool.activationStatus === 'PENDING') {
      const createdMs = new Date(pool.createdAt).getTime();
      const hoursOpen = Number.isFinite(createdMs) ? (nowMs - createdMs) / (1000 * 60 * 60) : 0;
      if (hoursOpen >= 24) {
        alerts.push({
          id: `alert-act-${pool.id}`,
          severity: 'WARNING',
          category: 'ACTIVATION',
          title: `Ativação pendente há ${Math.round(hoursOpen)}h: ${pool.title}`,
          description: `Bolão Pix Direto aguardando confirmação da taxa única de ativação.`,
          poolId: pool.id,
          companyId: pool.companyId,
        });
      }
    }
  }

  // Failed webhooks alert
  const failedWebhooks = (params.webhookEvents || []).filter((w) => w.status === 'FAILED');
  if (failedWebhooks.length > 0) {
    alerts.push({
      id: 'alert-failed-webhooks',
      severity: 'CRITICAL',
      category: 'WEBHOOK',
      title: `${failedWebhooks.length} webhook(s) Asaas com falha`,
      description: 'Reprocesse os eventos na aba Financeiro > Webhooks para garantir conciliação.',
    });
  }

  // Pending dual-approval payout requests
  const pendingPayouts = (params.payoutRequests || []).filter(
    (p) => p.status === 'PENDING_APPROVAL'
  );
  if (pendingPayouts.length > 0) {
    const sumPending = pendingPayouts.reduce((acc, p) => acc + p.amount, 0);
    alerts.push({
      id: 'alert-pending-payouts',
      severity: 'WARNING',
      category: 'PAYOUT',
      title: `${pendingPayouts.length} repasse(s) aguardando alçada`,
      description: `Total de R$ ${sumPending.toFixed(2)} aguardando aprovação financeira para envio via Pix Asaas.`,
    });
  }

  return {
    dre: {
      grossQuotaVolume,
      appFeeRevenueFromQuotas,
      activationFeeRevenue,
      totalPlatformRevenue,
      estimatedGatewayCost,
      netPlatformMargin,
      custodyLiabilityOpen,
      custodyTransferredTotal,
      pendingReceivablesVolume,
      totalConfirmedQuotas,
      ledgerBalanced: ledgerCheck.balanced,
      totalLedgerDebits: ledgerCheck.totalDebits,
      totalLedgerCredits: ledgerCheck.totalCredits,
    },
    alerts,
  };
}
