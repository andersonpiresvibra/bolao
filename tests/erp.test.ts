import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePoolLifecycleStage,
  canTransitionPoolStage,
  isPoolLockedForEdits,
  mapLifecycleToLegacyStatus,
  simulatePoolCreationBudget,
  buildPurchaseLedgerEntries,
  buildActivationLedgerEntries,
  buildPayoutLedgerEntries,
  verifyLedgerBalance,
  computeErpDreAndAlerts,
} from '../src/utils/erpEngine.ts';
import type {
  LotteryGame,
  PlatformSettings,
  Pool,
  QuotaPurchase,
} from '../src/types.ts';

const baseSettings: PlatformSettings = {
  defaultPlatformFeePercent: 3.5,
  asaasAppFeeFixed: 0.5,
  asaasGatewayFeeFixed: 1.99,
  directPoolActivationFee: 10.0,
  payoutDualApprovalThreshold: 2000.0,
  platformAsaasWalletId: 'wal_platform_test',
  asaasEnvironment: 'SANDBOX',
  asaasWebhookActive: true,
  supabaseSyncEnabled: true,
  supabaseProjectUrl: '',
  masterOrganizerName: 'Admin',
};

test('Phase 1 — Lifecycle State Machine enforces valid transitions and edit locks', () => {
  assert.equal(canTransitionPoolStage('AWAITING_ACTIVATION', 'OPEN'), true);
  assert.equal(canTransitionPoolStage('OPEN', 'COLLECTION_CLOSED'), true);
  assert.equal(canTransitionPoolStage('COLLECTION_CLOSED', 'BETS_REGISTERED'), true);
  assert.equal(canTransitionPoolStage('BETS_REGISTERED', 'AWAITING_DRAW'), true);
  assert.equal(canTransitionPoolStage('AWAITING_DRAW', 'DRAWN_AUDITED'), true);
  assert.equal(canTransitionPoolStage('DRAWN_AUDITED', 'SETTLED'), true);

  // Invalid backward / illegal jumps
  assert.equal(canTransitionPoolStage('SETTLED', 'OPEN'), false);
  assert.equal(canTransitionPoolStage('CANCELLED', 'OPEN'), false);
  assert.equal(canTransitionPoolStage('AWAITING_ACTIVATION', 'DRAWN_AUDITED'), false);

  // Edit locks
  assert.equal(isPoolLockedForEdits('OPEN'), false);
  assert.equal(isPoolLockedForEdits('AWAITING_DRAW'), true);
  assert.equal(isPoolLockedForEdits('DRAWN_AUDITED'), true);
  assert.equal(isPoolLockedForEdits('SETTLED'), true);

  // Legacy mapping
  assert.equal(mapLifecycleToLegacyStatus('OPEN'), 'OPEN');
  assert.equal(mapLifecycleToLegacyStatus('BETS_REGISTERED'), 'CLOSED');
  assert.equal(mapLifecycleToLegacyStatus('DRAWN_AUDITED'), 'DRAWN');
  assert.equal(mapLifecycleToLegacyStatus('SETTLED'), 'DRAWN');

  // Legacy pool resolution without explicit lifecycleStage column
  assert.equal(
    resolvePoolLifecycleStage({
      status: 'OPEN',
      paymentMode: 'DIRECT_PIX',
      activationStatus: 'PENDING',
      drawnNumbers: [],
      officialReceiptCode: '',
    }),
    'AWAITING_ACTIVATION'
  );
  assert.equal(
    resolvePoolLifecycleStage(
      {
        status: 'CLOSED',
        paymentMode: 'ASAAS_AUTO',
        activationStatus: 'PAID',
        drawnNumbers: [],
        officialReceiptCode: '',
      },
      3
    ),
    'BETS_REGISTERED'
  );
});

test('Phase 1 — Pool Creation Simulator computes exact Caixa costs and Direct vs Auto breakeven', () => {
  // 20 quotas: Auto = 20 * 2.49 = 49.80 vs Direct = 10.00 -> Direct saves 39.80
  const simLargeGroup = simulatePoolCreationBudget({
    lotteryType: 'MEGA_SENA',
    plannedGamesCount: 10,
    dozensPerGame: 6,
    plannedQuotasCount: 20,
    quotaValue: 0,
    appFeeFixed: 0.5,
    gatewayFeeFixed: 1.99,
    directActivationFee: 10.0,
  });

  assert.ok(simLargeGroup.singleGameCost > 0);
  assert.equal(simLargeGroup.totalGamesCost, Number((simLargeGroup.singleGameCost * 10).toFixed(2)));
  assert.equal(simLargeGroup.asaasAutoBuyerFee, 2.49);
  assert.equal(simLargeGroup.asaasAutoTotalEcosystemCost, 49.8);
  assert.equal(simLargeGroup.directPixTotalEcosystemCost, 10);
  assert.equal(simLargeGroup.cheaperOptionForGroup, 'DIRECT_PIX');
  assert.equal(simLargeGroup.savingsWithCheaperOption, 39.8);

  // 3 quotas: Auto = 3 * 2.49 = 7.47 vs Direct = 10.00 -> Auto saves 2.53
  const simSmallGroup = simulatePoolCreationBudget({
    lotteryType: 'LOTOFACIL',
    plannedGamesCount: 5,
    dozensPerGame: 15,
    plannedQuotasCount: 3,
    quotaValue: 10,
    appFeeFixed: 0.5,
    gatewayFeeFixed: 1.99,
    directActivationFee: 10.0,
  });

  assert.equal(simSmallGroup.asaasAutoTotalEcosystemCost, 7.47);
  assert.equal(simSmallGroup.cheaperOptionForGroup, 'ASAAS_AUTO');
  assert.equal(simSmallGroup.savingsWithCheaperOption, 2.53);
});

test('Phase 2 — Double-Entry Ledger preserves sum(Debits) == sum(Credits) across full financial flow', () => {
  const autoPurchaseEntries = buildPurchaseLedgerEntries({
    purchaseId: 'pur-1',
    poolId: 'pool-auto-1234',
    companyId: 'comp-1',
    totalAmount: 102.49,
    netPoolAmount: 100.0,
    appFeeAmount: 0.5,
    gatewayFeeAmount: 1.99,
    isDirectPix: false,
  });

  const directPurchaseEntries = buildPurchaseLedgerEntries({
    purchaseId: 'pur-2',
    poolId: 'pool-direct-5678',
    companyId: 'comp-2',
    totalAmount: 50.0,
    netPoolAmount: 50.0,
    appFeeAmount: 0,
    gatewayFeeAmount: 0,
    isDirectPix: true,
  });

  const activationEntries = buildActivationLedgerEntries({
    poolId: 'pool-direct-5678',
    companyId: 'comp-2',
    poolTitle: 'Bolão Direto Teste',
    activationFeeAmount: 10.0,
  });

  const payoutEntries = buildPayoutLedgerEntries({
    poolId: 'pool-auto-1234',
    companyId: 'comp-1',
    transferId: 'trf_asaas_001',
    payoutAmount: 100.0,
    pixKey: '11999999999',
  });

  const allEntries = [
    ...autoPurchaseEntries,
    ...directPurchaseEntries,
    ...activationEntries,
    ...payoutEntries,
  ];

  const check = verifyLedgerBalance(allEntries);
  assert.equal(check.balanced, true);
  assert.equal(check.diff, 0);
  assert.equal(check.totalDebits, 262.49);
  assert.equal(check.totalCredits, 262.49);
});

test('Phase 2 & 3 — DRE strictly segregates Platform Net Revenue from Client Custody Liability & fires alerts', () => {
  const nowMs = Date.parse('2026-06-01T15:00:00Z');
  const pools: Pool[] = [
    {
      id: 'pool-auto-open',
      companyId: 'comp-1',
      title: 'Bolão Mega Auto',
      lotteryType: 'MEGA_SENA',
      contestNumber: '2950',
      collectionMode: 'FIXED_QUOTA',
      quotaValue: 100,
      maxTargetAmount: 0,
      maxQuotas: 999,
      platformFeePercent: 0.5,
      paymentMode: 'ASAAS_AUTO',
      activationFeeAmount: 0,
      activationStatus: 'PAID',
      organizerPayoutStatus: 'PENDING',
      startDate: '2026-05-20T12:00:00Z',
      endDate: '2026-06-01T17:00:00Z', // closes in 2h with 0 games -> CRITICAL alert!
      status: 'OPEN',
      officialReceiptCode: 'CX-1',
      drawnNumbers: [],
      prizeTotalAmount: 0,
      createdAt: '2026-05-20T12:00:00Z',
    },
    {
      id: 'pool-direct-paid',
      companyId: 'comp-2',
      title: 'Bolão Direto Pago',
      lotteryType: 'LOTOFACIL',
      contestNumber: '3400',
      collectionMode: 'FIXED_QUOTA',
      quotaValue: 20,
      maxTargetAmount: 0,
      maxQuotas: 999,
      platformFeePercent: 0,
      paymentMode: 'DIRECT_PIX',
      activationFeeAmount: 10,
      activationStatus: 'PAID',
      organizerPayoutStatus: 'PENDING',
      startDate: '2026-05-25T12:00:00Z',
      endDate: '2026-06-10T17:00:00Z',
      status: 'OPEN',
      officialReceiptCode: 'CX-2',
      drawnNumbers: [],
      prizeTotalAmount: 0,
      createdAt: '2026-05-25T12:00:00Z',
    },
  ];

  const purchases: QuotaPurchase[] = [
    {
      id: 'q1',
      poolId: 'pool-auto-open',
      companyId: 'comp-1',
      participantId: 'pt-1',
      participantName: 'Maria',
      participantCpf: '111.111.111-11',
      participantEmail: 'maria@test.com',
      participantWhatsapp: '11999990000',
      quotasCount: 2,
      unitQuotaValue: 100,
      totalAmount: 202.49,
      platformFeePercent: 0.25,
      platformFeeAmount: 0.5,
      gatewayFeeAmount: 1.99,
      netPoolAmount: 200.0,
      organizerWalletId: '',
      asaasPaymentId: 'pay_001',
      pixQrCodePayload: 'pix1',
      paymentStatus: 'CONFIRMED',
      couponHash: 'HASH1',
      createdAt: '2026-05-26T12:00:00Z',
      paidAt: '2026-05-26T12:01:00Z',
    },
    {
      id: 'q2',
      poolId: 'pool-direct-paid',
      companyId: 'comp-2',
      participantId: 'pt-2',
      participantName: 'João',
      participantCpf: '222.222.222-22',
      participantEmail: 'joao@test.com',
      participantWhatsapp: '11988880000',
      quotasCount: 5,
      unitQuotaValue: 20,
      totalAmount: 100.0,
      platformFeePercent: 0,
      platformFeeAmount: 0,
      gatewayFeeAmount: 0,
      netPoolAmount: 100.0,
      organizerWalletId: '',
      asaasPaymentId: 'direct_pix_002',
      pixQrCodePayload: 'pix2',
      paymentStatus: 'CONFIRMED',
      couponHash: 'HASH2',
      createdAt: '2026-05-26T12:00:00Z',
      paidAt: '2026-05-26T12:01:00Z',
    },
  ];

  const games: LotteryGame[] = [];

  const { dre, alerts } = computeErpDreAndAlerts({
    pools,
    purchases,
    games,
    settings: baseSettings,
    webhookEvents: [
      {
        id: 'wh-1',
        eventId: 'ev-fail-1',
        eventName: 'PAYMENT_RECEIVED',
        status: 'FAILED',
        errorMessage: 'Timeout temporário',
        createdAt: '2026-06-01T14:00:00Z',
      },
    ],
    payoutRequests: [
      {
        id: 'pr-1',
        poolId: 'pool-auto-open',
        pixKey: '11999990000',
        amount: 2500,
        approvalTier: 'DUAL_APPROVAL',
        status: 'PENDING_APPROVAL',
        createdAt: '2026-06-01T14:30:00Z',
      },
    ],
    nowMs,
  });

  // Client custody MUST ONLY count ASAAS_AUTO open balance (200.00), NOT Direct Pix (100.00)!
  assert.equal(dre.custodyLiabilityOpen, 200.0);
  // Platform revenue: 0.50 app fee + 10.00 activation fee - 1.99 activation gateway fee = 8.51 net margin
  assert.equal(dre.appFeeRevenueFromQuotas, 0.5);
  assert.equal(dre.activationFeeRevenue, 10.0);
  assert.equal(dre.netPlatformMargin, 8.51);
  // Ledger balanced invariant holds automatically
  assert.equal(dre.ledgerBalanced, true);

  // Semaphore alerts fired: CRITICAL no games, CRITICAL failed webhook, WARNING pending payout
  const categories = new Set(alerts.map((a) => a.category));
  assert.equal(categories.has('VOLANTE'), true);
  assert.equal(categories.has('WEBHOOK'), true);
  assert.equal(categories.has('PAYOUT'), true);
});
