export type LotteryType =
  | 'MEGA_SENA'
  | 'LOTOFACIL'
  | 'QUINA'
  | 'LOTOMANIA'
  | 'TIMEMANIA'
  | 'DUPLA_SENA'
  | 'DIA_DE_SORTE'
  | 'SUPER_SETE'
  | 'MAIS_MILIONARIA'
  | 'LOTECA';

export type CollectionMode = 'FIXED_QUOTA' | 'MAX_TARGET';

export type PoolPaymentMode = 'ASAAS_AUTO' | 'DIRECT_PIX';

export type PoolActivationStatus = 'PENDING' | 'PAID' | 'WAIVED';

export type OrganizerPayoutStatus = 'PENDING' | 'TRANSFERRED';

export type PoolStatus = 'OPEN' | 'CLOSED' | 'DRAWN';

export type PoolLifecycleStage =
  | 'DRAFT'
  | 'AWAITING_ACTIVATION'
  | 'OPEN'
  | 'COLLECTION_CLOSED'
  | 'BETS_REGISTERED'
  | 'AWAITING_DRAW'
  | 'DRAWN_AUDITED'
  | 'SETTLED'
  | 'CANCELLED';

export type PromoterTier = 'TIER_1_NEW' | 'TIER_2_VERIFIED' | 'TIER_3_ENTERPRISE';

export type CommercialPlan =
  | 'STANDARD'
  | 'PROMOTER_PRO_MONTHLY'
  | 'CREDIT_PACK'
  | 'VIP_WAIVED';

export type AsaasKycStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export type PaymentStatus = 'PENDING' | 'CONFIRMED' | 'OVERDUE' | 'REFUNDED';

export type UserRole = 'COLLABORATOR' | 'MANAGER' | 'SUPER_ADMIN';

export type EffectiveGameStatus = 'ELABORADO' | 'A_FAZER' | 'FEITO';

export interface EffectiveGame {
  id: string;
  label: string;
  lotteryType: LotteryType;
  contestMode?: 'REGULAR' | 'SPECIAL';
  numbers: number[];
  cost: number;
  status: EffectiveGameStatus;
  contestNumber: string;
  createdAt: string;
}

export interface FavoriteGame {
  id: string;
  label: string;
  lotteryType: LotteryType;
  numbers: number[];
  createdAt: string;
}

export interface SystemUser {
  id: string;
  name: string;
  username?: string;
  whatsapp: string;
  cpf: string;
  email: string;
  password?: string;
  companyName: string;
  companyId?: string;
  jobTitle: string;
  pixKey: string;
  avatarInitials: string;
  monthlySpendingLimit?: number;
  favoriteLotteries?: LotteryType[];
  favoriteNumbers?: Partial<Record<LotteryType, number[]>>;
  favoriteGames?: FavoriteGame[];
  effectiveGames?: EffectiveGame[];
  role?: UserRole;
  createdAt: string;
}

export interface Company {
  id: string;
  tenantSlug?: string;
  name: string;
  cnpj: string;
  segment: string;
  logoInitials: string;
  logoColor: string;
  logoUrl?: string;
  managerId?: string;
  managerName: string;
  managerRole?: string;
  managerPixKey?: string;
  managerCpf: string;
  managerEmail: string;
  managerWhatsapp: string;
  asaasWalletId: string;
  cityState: string;
  promoterTier?: PromoterTier;
  commercialPlan?: CommercialPlan;
  poolCreditsRemaining?: number;
  customAppFeeFixed?: number | null;
  customActivationFee?: number | null;
  asaasKycStatus?: AsaasKycStatus;
  asaasAccountId?: string;
  createdAt: string;
}

export interface Pool {
  id: string;
  companyId: string;
  title: string;
  lotteryType: LotteryType;
  contestMode?: 'REGULAR' | 'SPECIAL';
  contestNumber: string;
  collectionMode: CollectionMode;
  quotaValue: number;
  maxTargetAmount: number;
  maxQuotas: number;
  platformFeePercent: number;
  paymentMode?: PoolPaymentMode;
  activationFeeAmount?: number;
  activationStatus?: PoolActivationStatus;
  activationAsaasPaymentId?: string;
  activationPixPayload?: string;
  organizerPayoutStatus?: OrganizerPayoutStatus;
  organizerPayoutTransferId?: string;
  organizerPayoutAmount?: number;
  organizerPayoutAt?: string;
  lifecycleStage?: PoolLifecycleStage;
  receiptImageUrl?: string;
  receiptVerifiedAt?: string;
  fiduciaryAcceptedAt?: string;
  snapshotAppFeeFixed?: number;
  snapshotGatewayFeeFixed?: number;
  snapshotActivationFee?: number;
  startDate: string;
  endDate: string;
  status: PoolStatus;
  officialReceiptCode: string;
  drawnNumbers: number[];
  prizeTotalAmount: number;
  createdAt: string;
}

export interface Participant {
  id: string;
  companyId: string;
  poolId: string;
  name: string;
  cpf: string;
  email: string;
  whatsapp: string;
  department: string;
  pixKey?: string;
  registeredBy: 'SELF' | 'MANAGER';
  createdAt: string;
}

export interface QuotaPurchase {
  id: string;
  poolId: string;
  companyId: string;
  participantId: string;
  participantName: string;
  participantCpf: string;
  participantEmail: string;
  participantWhatsapp: string;
  participantRole?: string;
  participantPixKey?: string;
  quotasCount: number;
  unitQuotaValue: number;
  totalAmount: number;
  platformFeePercent: number;
  platformFeeAmount: number;
  gatewayFeeAmount?: number;
  netPoolAmount: number;
  organizerWalletId: string;
  asaasPaymentId: string;
  pixQrCodePayload: string;
  paymentStatus: PaymentStatus;
  couponHash: string;
  createdAt: string;
  paidAt?: string;
}

export interface LotteryGame {
  id: string;
  poolId: string;
  companyId: string;
  lotteryType: LotteryType;
  gameMode: 'SIMPLES' | 'DESDOBRAMENTO';
  numbers: number[];
  dozensCount: number;
  equivalentSimpleBets: number;
  cost: number;
  lotericaReceiptCode: string;
  receiptImageUrl?: string;
  registeredAt: string;
  authorId?: string;
  authorName?: string;
  authorAvatar?: string;
}

export interface PlayerSuggestion {
  id: string;
  companyId: string;
  poolId: string;
  lotteryType: LotteryType;
  userId: string;
  userName: string;
  userAvatar?: string;
  userJobTitle: string;
  numbers: number[];
  rationale?: string;
  votes: number;
  approvedAsOfficialGame?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  companyId?: string;
  poolId?: string;
  actionType:
    | 'COMPANY_CREATED'
    | 'POOL_CREATED'
    | 'PARTICIPANT_REGISTERED'
    | 'PIX_GENERATED'
    | 'PIX_SPLIT_CONCILIATED'
    | 'GAME_REGISTERED'
    | 'SUGGESTION_CREATED'
    | 'RESULT_AUDITED'
    | 'SETTINGS_UPDATED';
  actorName: string;
  description: string;
  integrityHash: string;
  amount?: number;
}

export interface PlatformSettings {
  defaultPlatformFeePercent: number;
  asaasAppFeeFixed: number;
  asaasGatewayFeeFixed: number;
  directPoolActivationFee: number;
  payoutDualApprovalThreshold?: number;
  platformAsaasWalletId: string;
  asaasEnvironment: 'SANDBOX' | 'PRODUCTION';
  asaasWebhookActive: boolean;
  supabaseSyncEnabled: boolean;
  supabaseProjectUrl: string;
  masterOrganizerName: string;
}

export interface LedgerEntryRecord {
  id: string;
  referenceKey: string;
  entryGroupId: string;
  accountCode: string;
  accountType: 'ASSET' | 'LIABILITY' | 'REVENUE' | 'EXPENSE';
  direction: 'DEBIT' | 'CREDIT';
  amount: number;
  poolId?: string;
  companyId?: string;
  purchaseId?: string;
  description: string;
  createdAt: string;
}

export interface AsaasWebhookEventRecord {
  id: string;
  eventId: string;
  eventName: string;
  asaasPaymentId?: string;
  status: 'RECEIVED' | 'PROCESSED' | 'FAILED' | 'IGNORED';
  errorMessage?: string;
  processedAt?: string;
  createdAt: string;
}

export interface PayoutRequestRecord {
  id: string;
  poolId: string;
  companyId?: string;
  poolTitle?: string;
  companyName?: string;
  pixKey: string;
  amount: number;
  approvalTier: 'AUTO' | 'DUAL_APPROVAL';
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'TRANSFERRED' | 'REJECTED' | 'FAILED';
  asaasTransferId?: string;
  rejectionReason?: string;
  createdAt: string;
  decidedAt?: string;
}

export interface NotificationOutboxRecord {
  id: string;
  eventType: string;
  targetUserId?: string;
  targetPoolId?: string;
  title: string;
  body: string;
  url: string;
  channel: 'WEB_PUSH' | 'WHATSAPP' | 'SYSTEM';
  status: 'PENDING' | 'SENT' | 'FAILED';
  attempts: number;
  lastError?: string;
  createdAt: string;
  sentAt?: string;
}

export interface AdminAccessLogRecord {
  id: string;
  actorUserId?: string;
  actorName: string;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ErpOperationalAlert {
  id: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  category: 'VOLANTE' | 'WEBHOOK' | 'PAYOUT' | 'ACTIVATION' | 'RECONCILIATION';
  title: string;
  description: string;
  poolId?: string;
  companyId?: string;
}

export interface ErpDreSummary {
  grossQuotaVolume: number;
  appFeeRevenueFromQuotas: number;
  activationFeeRevenue: number;
  totalPlatformRevenue: number;
  estimatedGatewayCost: number;
  netPlatformMargin: number;
  custodyLiabilityOpen: number;
  custodyTransferredTotal: number;
  pendingReceivablesVolume: number;
  totalConfirmedQuotas: number;
  ledgerBalanced: boolean;
  totalLedgerDebits: number;
  totalLedgerCredits: number;
}

export interface AsaasReconciliationItem {
  referenceId: string;
  kind: 'QUOTA_PURCHASE' | 'POOL_ACTIVATION' | 'ORGANIZER_PAYOUT';
  label: string;
  localAmount: number;
  asaasAmount: number | null;
  localStatus: string;
  asaasStatus: string;
  matchStatus: 'MATCHED' | 'BREAK' | 'LOCAL_ONLY' | 'PENDING_EXPIRED';
}

export interface AsaasReconciliationResult {
  checkedAt: string;
  asaasConnected: boolean;
  asaasBalance: number | null;
  expectedAsaasCustodyPlusRevenue: number;
  matchedCount: number;
  breakCount: number;
  pendingExpiredCount: number;
  items: AsaasReconciliationItem[];
  note?: string;
}

export interface ErpOverviewResponse {
  schemaReady: {
    ledger: boolean;
    webhooks: boolean;
    payoutRequests: boolean;
    outbox: boolean;
    adminLogs: boolean;
  };
  dre: ErpDreSummary;
  alerts: ErpOperationalAlert[];
  ledgerEntries: LedgerEntryRecord[];
  webhookEvents: AsaasWebhookEventRecord[];
  payoutRequests: PayoutRequestRecord[];
  outbox: NotificationOutboxRecord[];
  adminLogs: AdminAccessLogRecord[];
}

export interface DatabaseState {
  users?: SystemUser[];
  companies: Company[];
  pools: Pool[];
  participants: Participant[];
  purchases: QuotaPurchase[];
  games: LotteryGame[];
  suggestions?: PlayerSuggestion[];
  auditLogs: AuditLog[];
  settings: PlatformSettings;
}
