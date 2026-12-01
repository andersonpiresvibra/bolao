import crypto from 'node:crypto';
import {
  getSupabaseAdmin,
  fetchFullDatabaseState,
  isPoolOrganizerOrAdmin,
  conciliatePixPurchaseSupabase,
  handleAsaasWebhookEventSupabase,
  type AuthenticatedActor,
} from './supabaseRepo.ts';
import {
  isAsaasConfigured,
  createAsaasPixTransfer,
  fetchAsaasBalance,
  fetchAsaasFinancialTransactions,
  fetchAsaasPaymentStatus,
  createAsaasSubaccount,
} from './asaasClient.ts';
import { sendPushToUser } from './pushService.ts';
import {
  buildPurchaseLedgerEntries,
  buildActivationLedgerEntries,
  buildPayoutLedgerEntries,
  computeErpDreAndAlerts,
  canTransitionPoolStage,
  resolvePoolLifecycleStage,
  mapLifecycleToLegacyStatus,
  LIFECYCLE_LABELS,
  type DraftLedgerRow,
} from '../src/utils/erpEngine.ts';
import { LOTTERY_CONFIGS } from '../src/utils/lotteryMath.ts';
import type {
  AsaasKycStatus,
  AsaasReconciliationItem,
  AsaasReconciliationResult,
  AsaasWebhookEventRecord,
  AdminAccessLogRecord,
  CommercialPlan,
  ErpOverviewResponse,
  LedgerEntryRecord,
  LotteryType,
  NotificationOutboxRecord,
  PayoutRequestRecord,
  PoolLifecycleStage,
  PromoterTier,
  UserRole,
} from '../src/types.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(String(value).trim()));
}

function isMissingSchemaError(err: any): boolean {
  const msg = String(err?.message || '');
  return (
    /relation .* does not exist/i.test(msg) ||
    /column .* does not exist/i.test(msg) ||
    /could not find the table/i.test(msg)
  );
}

function createIntegrityHash(input: string): string {
  return crypto
    .createHash('sha256')
    .update(input + '|' + Date.now())
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

export async function logAdminActionSafe(params: {
  actorUserId?: string;
  actorName: string;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const sb = getSupabaseAdmin();
    await sb.from('admin_access_logs').insert({
      actor_user_id: isUuid(params.actorUserId) ? params.actorUserId : null,
      actor_name: params.actorName,
      action: params.action,
      entity_type: params.entityType || null,
      entity_id: params.entityId || null,
      metadata: params.metadata || {},
    });
  } catch {
    // Graceful before SQL migration
  }
}

export async function insertLedgerEntriesSafe(rows: DraftLedgerRow[]): Promise<boolean> {
  if (!rows.length) return true;
  try {
    const sb = getSupabaseAdmin();
    const entryGroupId = crypto.randomUUID();
    const dbRows = rows.map((r) => ({
      reference_key: r.referenceKey,
      entry_group_id: entryGroupId,
      account_code: r.accountCode,
      account_type: r.accountType,
      direction: r.direction,
      amount: Number(r.amount.toFixed(2)),
      pool_id: isUuid(r.poolId) ? r.poolId : null,
      company_id: isUuid(r.companyId) ? r.companyId : null,
      purchase_id: isUuid(r.purchaseId) ? r.purchaseId : null,
      description: r.description,
    }));
    const { error } = await sb
      .from('ledger_entries')
      .upsert(dbRows, { onConflict: 'reference_key,account_code,direction', ignoreDuplicates: true });
    return !error;
  } catch {
    return false;
  }
}

export async function recordPurchaseLedgerSafe(params: {
  purchaseId: string;
  poolId: string;
  companyId?: string;
  totalAmount: number;
  netPoolAmount: number;
  appFeeAmount: number;
  gatewayFeeAmount: number;
  isDirectPix: boolean;
}): Promise<void> {
  const entries = buildPurchaseLedgerEntries(params);
  await insertLedgerEntriesSafe(entries);
}

export async function recordActivationLedgerSafe(params: {
  poolId: string;
  companyId?: string;
  poolTitle: string;
  activationFeeAmount: number;
}): Promise<void> {
  const entries = buildActivationLedgerEntries(params);
  await insertLedgerEntriesSafe(entries);
}

export async function recordPayoutLedgerSafe(params: {
  poolId: string;
  companyId?: string;
  transferId: string;
  payoutAmount: number;
  pixKey: string;
}): Promise<void> {
  const entries = buildPayoutLedgerEntries(params);
  await insertLedgerEntriesSafe(entries);
}

export async function enqueueNotificationOutboxSafe(params: {
  eventType: string;
  targetUserId?: string;
  targetPoolId?: string;
  title: string;
  body: string;
  url?: string;
  channel?: 'WEB_PUSH' | 'WHATSAPP' | 'SYSTEM';
  sendImmediately?: boolean;
  payload?: Record<string, unknown>;
}): Promise<void> {
  const channel = params.channel || 'WEB_PUSH';
  let deliveredNow = false;
  let lastError: string | null = null;

  if (params.sendImmediately && channel === 'WEB_PUSH' && isUuid(params.targetUserId)) {
    try {
      const pushRes = await sendPushToUser(params.targetUserId, {
        title: params.title,
        body: params.body,
        url: params.url || '/',
        tag: `${params.eventType}-${params.targetPoolId || Date.now()}`,
      });
      deliveredNow = pushRes.sent > 0;
    } catch (err: any) {
      lastError = err?.message || 'Push send error';
    }
  }

  try {
    const sb = getSupabaseAdmin();
    await sb.from('notification_outbox').insert({
      event_type: params.eventType,
      target_user_id: isUuid(params.targetUserId) ? params.targetUserId : null,
      target_pool_id: isUuid(params.targetPoolId) ? params.targetPoolId : null,
      title: params.title,
      body: params.body,
      url: params.url || '/',
      channel,
      status: deliveredNow ? 'SENT' : 'PENDING',
      attempts: deliveredNow ? 1 : 0,
      last_error: lastError,
      payload: params.payload || {},
      sent_at: deliveredNow ? new Date().toISOString() : null,
    });
  } catch {
    // Graceful before SQL migration
  }
}

export async function recordAndProcessAsaasWebhookSupabase(body: any) {
  const eventName = typeof body?.event === 'string' ? body.event : 'UNKNOWN';
  const payment = body?.payment && typeof body.payment === 'object' ? body.payment : undefined;
  const asaasPaymentId = String(payment?.id || '').trim() || undefined;
  const rawEventId =
    typeof body?.id === 'string' && body.id.trim()
      ? body.id.trim()
      : `${eventName}:${asaasPaymentId || 'none'}:${payment?.status || ''}`;

  const sb = getSupabaseAdmin();
  let storedEventRowId: string | null = null;

  // Idempotency check in asaas_webhook_events (graceful if table not yet migrated)
  try {
    const { data: existing } = await sb
      .from('asaas_webhook_events')
      .select('id, status')
      .eq('event_id', rawEventId)
      .maybeSingle();

    if (existing && existing.status === 'PROCESSED') {
      return { handled: true, duplicate: true, status: 'already_processed_idempotent' };
    }

    if (existing) {
      storedEventRowId = existing.id;
    } else {
      const { data: inserted } = await sb
        .from('asaas_webhook_events')
        .insert({
          event_id: rawEventId,
          event_name: eventName,
          asaas_payment_id: asaasPaymentId || null,
          status: 'RECEIVED',
          payload: body && typeof body === 'object' ? body : {},
        })
        .select('id')
        .maybeSingle();
      storedEventRowId = inserted?.id || null;
    }
  } catch {
    // Table not migrated yet — proceed directly with handler
  }

  try {
    const outcome = await handleAsaasWebhookEventSupabase(eventName, payment);
    if (storedEventRowId) {
      await sb
        .from('asaas_webhook_events')
        .update({
          status: outcome.handled ? 'PROCESSED' : 'IGNORED',
          error_message: outcome.handled ? null : String((outcome as any).reason || 'ignored'),
          processed_at: new Date().toISOString(),
        })
        .eq('id', storedEventRowId);
    }
    return outcome;
  } catch (err: any) {
    if (storedEventRowId) {
      await sb
        .from('asaas_webhook_events')
        .update({
          status: 'FAILED',
          error_message: String(err?.message || 'Erro interno no webhook').slice(0, 500),
          processed_at: new Date().toISOString(),
        })
        .eq('id', storedEventRowId);
    }
    throw err;
  }
}

export async function reprocessAsaasWebhookEventSupabase(
  eventRowId: string,
  actor: AuthenticatedActor
) {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Apenas SUPER_ADMIN pode reprocessar webhooks.' };
  }
  if (!isUuid(eventRowId)) {
    return { status: 400 as const, error: 'ID de evento webhook inválido.' };
  }
  const sb = getSupabaseAdmin();
  const { data: ev, error } = await sb
    .from('asaas_webhook_events')
    .select('*')
    .eq('id', eventRowId)
    .maybeSingle();

  if (error) {
    if (isMissingSchemaError(error)) {
      return { status: 400 as const, error: 'Execute a migração ERP v2 no Supabase para usar o cofre de webhooks.' };
    }
    throw new Error(error.message);
  }
  if (!ev) return { status: 404 as const, error: 'Evento webhook não encontrado.' };

  const payload = ev.payload || {};
  const outcome = await handleAsaasWebhookEventSupabase(
    String(ev.event_name || payload.event || ''),
    payload.payment
  );

  await sb
    .from('asaas_webhook_events')
    .update({
      status: outcome.handled ? 'PROCESSED' : 'IGNORED',
      error_message: outcome.handled ? null : String((outcome as any).reason || 'ignored'),
      processed_at: new Date().toISOString(),
    })
    .eq('id', eventRowId);

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'WEBHOOK_REPROCESSED',
    entityType: 'asaas_webhook_events',
    entityId: eventRowId,
    metadata: { eventName: ev.event_name, outcome },
  });

  const state = await fetchFullDatabaseState(actor);
  const overview = await fetchErpOverviewSupabase(actor);
  return { status: 200 as const, outcome, state, overview };
}

export async function fetchErpOverviewSupabase(
  actor: AuthenticatedActor
): Promise<ErpOverviewResponse> {
  if (actor.role !== 'SUPER_ADMIN') {
    throw new Error('Acesso restrito ao Super Admin.');
  }
  const sb = getSupabaseAdmin();
  const state = await fetchFullDatabaseState(actor);

  const schemaReady = {
    ledger: true,
    webhooks: true,
    payoutRequests: true,
    outbox: true,
    adminLogs: true,
  };

  let ledgerEntries: LedgerEntryRecord[] = [];
  let webhookEvents: AsaasWebhookEventRecord[] = [];
  let payoutRequests: PayoutRequestRecord[] = [];
  let outbox: NotificationOutboxRecord[] = [];
  let adminLogs: AdminAccessLogRecord[] = [];

  const [ledgerRes, webhooksRes, payoutsRes, outboxRes, adminLogsRes] = await Promise.all([
    sb.from('ledger_entries').select('*').order('created_at', { ascending: false }).limit(200),
    sb.from('asaas_webhook_events').select('*').order('created_at', { ascending: false }).limit(100),
    sb.from('payout_requests').select('*').order('created_at', { ascending: false }).limit(100),
    sb.from('notification_outbox').select('*').order('created_at', { ascending: false }).limit(100),
    sb.from('admin_access_logs').select('*').order('created_at', { ascending: false }).limit(100),
  ]);

  if (ledgerRes.error) {
    if (isMissingSchemaError(ledgerRes.error)) schemaReady.ledger = false;
  } else {
    ledgerEntries = (ledgerRes.data || []).map((r: any) => ({
      id: r.id,
      referenceKey: r.reference_key,
      entryGroupId: r.entry_group_id,
      accountCode: r.account_code,
      accountType: r.account_type,
      direction: r.direction,
      amount: Number(r.amount || 0),
      poolId: r.pool_id || undefined,
      companyId: r.company_id || undefined,
      purchaseId: r.purchase_id || undefined,
      description: r.description,
      createdAt: r.created_at,
    }));
  }

  if (webhooksRes.error) {
    if (isMissingSchemaError(webhooksRes.error)) schemaReady.webhooks = false;
  } else {
    webhookEvents = (webhooksRes.data || []).map((w: any) => ({
      id: w.id,
      eventId: w.event_id,
      eventName: w.event_name,
      asaasPaymentId: w.asaas_payment_id || undefined,
      status: w.status,
      errorMessage: w.error_message || undefined,
      processedAt: w.processed_at || undefined,
      createdAt: w.created_at,
    }));
  }

  const poolMap = new Map(state.pools.map((p) => [p.id, p]));
  const compMap = new Map(state.companies.map((c) => [c.id, c]));

  if (payoutsRes.error) {
    if (isMissingSchemaError(payoutsRes.error)) schemaReady.payoutRequests = false;
  } else {
    payoutRequests = (payoutsRes.data || []).map((pr: any) => {
      const pool = poolMap.get(pr.pool_id);
      const comp = pr.company_id ? compMap.get(pr.company_id) : undefined;
      return {
        id: pr.id,
        poolId: pr.pool_id,
        companyId: pr.company_id || undefined,
        poolTitle: pool?.title,
        companyName: comp?.name,
        pixKey: pr.pix_key,
        amount: Number(pr.amount || 0),
        approvalTier: pr.approval_tier,
        status: pr.status,
        asaasTransferId: pr.asaas_transfer_id || undefined,
        rejectionReason: pr.rejection_reason || undefined,
        createdAt: pr.created_at,
        decidedAt: pr.decided_at || undefined,
      };
    });
  }

  if (outboxRes.error) {
    if (isMissingSchemaError(outboxRes.error)) schemaReady.outbox = false;
  } else {
    outbox = (outboxRes.data || []).map((n: any) => ({
      id: n.id,
      eventType: n.event_type,
      targetUserId: n.target_user_id || undefined,
      targetPoolId: n.target_pool_id || undefined,
      title: n.title,
      body: n.body,
      url: n.url || '/',
      channel: n.channel,
      status: n.status,
      attempts: Number(n.attempts || 0),
      lastError: n.last_error || undefined,
      createdAt: n.created_at,
      sentAt: n.sent_at || undefined,
    }));
  }

  if (adminLogsRes.error) {
    if (isMissingSchemaError(adminLogsRes.error)) schemaReady.adminLogs = false;
  } else {
    adminLogs = (adminLogsRes.data || []).map((l: any) => ({
      id: l.id,
      actorUserId: l.actor_user_id || undefined,
      actorName: l.actor_name,
      action: l.action,
      entityType: l.entity_type || undefined,
      entityId: l.entity_id || undefined,
      metadata: l.metadata || {},
      createdAt: l.created_at,
    }));
  }

  const { dre, alerts } = computeErpDreAndAlerts({
    pools: state.pools,
    purchases: state.purchases,
    games: state.games,
    settings: state.settings,
    ledgerEntries,
    webhookEvents,
    payoutRequests,
  });

  return {
    schemaReady,
    dre,
    alerts,
    ledgerEntries,
    webhookEvents,
    payoutRequests,
    outbox,
    adminLogs,
  };
}

export async function reconcileAsaasExtractSupabase(
  actor: AuthenticatedActor
): Promise<{ status: 200; result: AsaasReconciliationResult } | { status: 403; error: string }> {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403, error: 'Apenas SUPER_ADMIN pode rodar conciliação bancária Asaas.' };
  }
  const state = await fetchFullDatabaseState(actor);
  const { dre } = computeErpDreAndAlerts({
    pools: state.pools,
    purchases: state.purchases,
    games: state.games,
    settings: state.settings,
  });

  const asaasConnected = isAsaasConfigured();
  let asaasBalance: number | null = null;
  let asaasTxList: Array<{
    id: string;
    type: string;
    value: number;
    date: string;
    paymentId?: string;
    transferId?: string;
  }> = [];
  let note: string | undefined;

  if (asaasConnected) {
    const [balRes, txRes] = await Promise.all([
      fetchAsaasBalance(),
      fetchAsaasFinancialTransactions(100),
    ]);
    if (balRes.ok) asaasBalance = balRes.balance;
    else note = balRes.error;
    if (txRes.ok) asaasTxList = txRes.transactions;
    else if (!note) note = txRes.error;
  } else {
    note = 'ASAAS_API_KEY não configurada — exibindo auditoria local de títulos.';
  }

  const txByPaymentId = new Map<string, number>();
  const txByTransferId = new Map<string, number>();
  for (const tx of asaasTxList) {
    if (tx.paymentId && tx.value > 0) {
      txByPaymentId.set(tx.paymentId, Number(((txByPaymentId.get(tx.paymentId) || 0) + tx.value).toFixed(2)));
    }
    if (tx.transferId) {
      txByTransferId.set(tx.transferId, Math.abs(tx.value));
    }
  }

  const items: AsaasReconciliationItem[] = [];
  const nowMs = Date.now();
  const poolById = new Map(state.pools.map((p) => [p.id, p]));

  // 1. Check quota purchases (ASAAS_AUTO)
  for (const q of state.purchases.slice(0, 60)) {
    const pool = poolById.get(q.poolId);
    if (pool?.paymentMode === 'DIRECT_PIX') continue;

    const isRealAsaas = q.asaasPaymentId.startsWith('pay_');
    const ageHours = (nowMs - new Date(q.createdAt).getTime()) / (1000 * 60 * 60);
    let asaasAmount: number | null = isRealAsaas ? (txByPaymentId.get(q.asaasPaymentId) ?? null) : null;
    let asaasStatus = asaasAmount !== null ? 'RECEIVED' : 'NOT_IN_EXTRACT';

    if (isRealAsaas && asaasConnected && q.paymentStatus === 'PENDING' && asaasAmount === null) {
      const liveCheck = await fetchAsaasPaymentStatus(q.asaasPaymentId);
      if (liveCheck.ok && liveCheck.status) {
        asaasStatus = liveCheck.status;
        if (liveCheck.status === 'RECEIVED' || liveCheck.status === 'CONFIRMED') {
          asaasAmount = liveCheck.value ?? q.totalAmount;
        }
      }
    }

    let matchStatus: AsaasReconciliationItem['matchStatus'] = 'LOCAL_ONLY';
    if (q.paymentStatus === 'CONFIRMED') {
      if (!isRealAsaas) {
        matchStatus = 'LOCAL_ONLY';
      } else if (asaasAmount !== null && Math.abs(asaasAmount - q.totalAmount) <= 5.0) {
        matchStatus = 'MATCHED';
      } else {
        matchStatus = asaasConnected ? 'BREAK' : 'LOCAL_ONLY';
      }
    } else if (q.paymentStatus === 'PENDING') {
      if (asaasStatus === 'RECEIVED' || asaasStatus === 'CONFIRMED') {
        matchStatus = 'BREAK'; // Paid at Asaas, still pending locally!
      } else if (ageHours >= 24) {
        matchStatus = 'PENDING_EXPIRED';
      } else {
        matchStatus = 'MATCHED';
      }
    }

    items.push({
      referenceId: q.asaasPaymentId || q.id,
      kind: 'QUOTA_PURCHASE',
      label: `${q.participantName} · ${pool?.title || 'Bolão'} (${q.quotasCount} cota${q.quotasCount > 1 ? 's' : ''})`,
      localAmount: q.totalAmount,
      asaasAmount,
      localStatus: q.paymentStatus,
      asaasStatus,
      matchStatus,
    });
  }

  // 2. Check DIRECT_PIX pool activations
  for (const p of state.pools) {
    if (p.paymentMode !== 'DIRECT_PIX' || !p.activationAsaasPaymentId) continue;
    const isRealAsaas = p.activationAsaasPaymentId.startsWith('pay_');
    const asaasAmount = isRealAsaas ? (txByPaymentId.get(p.activationAsaasPaymentId) ?? null) : null;
    const ageHours = (nowMs - new Date(p.createdAt).getTime()) / (1000 * 60 * 60);
    let matchStatus: AsaasReconciliationItem['matchStatus'] = 'LOCAL_ONLY';
    if (p.activationStatus === 'PAID') {
      matchStatus = isRealAsaas && asaasAmount !== null ? 'MATCHED' : isRealAsaas && asaasConnected ? 'BREAK' : 'LOCAL_ONLY';
    } else if (p.activationStatus === 'PENDING') {
      matchStatus = ageHours >= 24 ? 'PENDING_EXPIRED' : 'MATCHED';
    }
    items.push({
      referenceId: p.activationAsaasPaymentId,
      kind: 'POOL_ACTIVATION',
      label: `Ativação Pix Direto · ${p.title}`,
      localAmount: Number(p.activationFeeAmount || 0),
      asaasAmount,
      localStatus: p.activationStatus || 'PENDING',
      asaasStatus: asaasAmount !== null ? 'RECEIVED' : 'PENDING',
      matchStatus,
    });
  }

  // 3. Check consolidated payouts
  for (const p of state.pools) {
    if (p.organizerPayoutStatus !== 'TRANSFERRED' || !p.organizerPayoutTransferId) continue;
    const isRealTransfer = !p.organizerPayoutTransferId.startsWith('trf_local_');
    const asaasAmount = isRealTransfer ? (txByTransferId.get(p.organizerPayoutTransferId) ?? null) : null;
    items.push({
      referenceId: p.organizerPayoutTransferId,
      kind: 'ORGANIZER_PAYOUT',
      label: `Repasse Organizador · ${p.title}`,
      localAmount: Number(p.organizerPayoutAmount || 0),
      asaasAmount,
      localStatus: 'TRANSFERRED',
      asaasStatus: asaasAmount !== null ? 'DONE' : 'RECORDED',
      matchStatus: !isRealTransfer ? 'LOCAL_ONLY' : asaasAmount !== null ? 'MATCHED' : 'BREAK',
    });
  }

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'ASAAS_RECONCILIATION_RUN',
    entityType: 'asaas',
    metadata: {
      asaasConnected,
      asaasBalance,
      matchedCount: items.filter((i) => i.matchStatus === 'MATCHED').length,
      breakCount: items.filter((i) => i.matchStatus === 'BREAK').length,
    },
  });

  return {
    status: 200,
    result: {
      checkedAt: new Date().toISOString(),
      asaasConnected,
      asaasBalance,
      expectedAsaasCustodyPlusRevenue: Number(
        (dre.custodyLiabilityOpen + Math.max(0, dre.netPlatformMargin)).toFixed(2)
      ),
      matchedCount: items.filter((i) => i.matchStatus === 'MATCHED').length,
      breakCount: items.filter((i) => i.matchStatus === 'BREAK').length,
      pendingExpiredCount: items.filter((i) => i.matchStatus === 'PENDING_EXPIRED').length,
      items,
      note,
    },
  };
}

export async function decidePayoutRequestSupabase(
  payoutId: string,
  decision: 'APPROVE' | 'REJECT',
  rejectionReason: string | undefined,
  actor: AuthenticatedActor
) {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Apenas SUPER_ADMIN pode aprovar ou recusar repasses.' };
  }
  if (!isUuid(payoutId)) {
    return { status: 400 as const, error: 'ID de solicitação de repasse inválido.' };
  }
  const sb = getSupabaseAdmin();
  const { data: reqRow, error: findErr } = await sb
    .from('payout_requests')
    .select('*')
    .eq('id', payoutId)
    .maybeSingle();

  if (findErr) {
    if (isMissingSchemaError(findErr)) {
      return { status: 400 as const, error: 'Execute a migração ERP v2 para usar a fila de alçada de repasses.' };
    }
    throw new Error(findErr.message);
  }
  if (!reqRow) return { status: 404 as const, error: 'Solicitação de repasse não encontrada.' };
  if (reqRow.status !== 'PENDING_APPROVAL') {
    return { status: 409 as const, error: `Solicitação já decidida (${reqRow.status}).` };
  }

  const nowIso = new Date().toISOString();

  if (decision === 'REJECT') {
    await sb
      .from('payout_requests')
      .update({
        status: 'REJECTED',
        approved_by_user_id: actor.id,
        rejection_reason: String(rejectionReason || 'Recusado pelo Financeiro').slice(0, 300),
        decided_at: nowIso,
      })
      .eq('id', payoutId);

    await logAdminActionSafe({
      actorUserId: actor.id,
      actorName: actor.name,
      action: 'PAYOUT_REJECTED',
      entityType: 'payout_requests',
      entityId: payoutId,
      metadata: { poolId: reqRow.pool_id, amount: reqRow.amount, reason: rejectionReason },
    });

    const state = await fetchFullDatabaseState(actor);
    const overview = await fetchErpOverviewSupabase(actor);
    return { status: 200 as const, state, overview };
  }

  // APPROVE -> execute idempotent transfer via Asaas
  const { data: pool } = await sb.from('pools').select('*').eq('id', reqRow.pool_id).maybeSingle();
  if (!pool) return { status: 404 as const, error: 'Bolão da solicitação não encontrado.' };

  if (pool.organizer_payout_status === 'TRANSFERRED') {
    return { status: 409 as const, error: 'Este bolão já teve repasse liquidado anteriormente.' };
  }

  let transferId = `trf_local_${Math.floor(100000000 + Math.random() * 900000000)}`;
  if (isAsaasConfigured()) {
    const trf = await createAsaasPixTransfer({
      value: Number(reqRow.amount),
      pixKey: reqRow.pix_key,
      description: `Repasse aprovado Bolão: ${pool.title}`,
      externalReference: reqRow.idempotency_key,
    });
    if (!trf.ok || !trf.transferId) {
      await sb
        .from('payout_requests')
        .update({
          status: 'FAILED',
          approved_by_user_id: actor.id,
          rejection_reason: trf.error || 'Falha Asaas Transfer',
          decided_at: nowIso,
        })
        .eq('id', payoutId);
      return { status: 502 as const, error: trf.error || 'O Asaas recusou a transferência Pix.' };
    }
    transferId = trf.transferId;
  }

  await sb
    .from('payout_requests')
    .update({
      status: 'TRANSFERRED',
      approved_by_user_id: actor.id,
      asaas_transfer_id: transferId,
      decided_at: nowIso,
    })
    .eq('id', payoutId);

  await sb
    .from('pools')
    .update({
      organizer_payout_status: 'TRANSFERRED',
      organizer_payout_transfer_id: transferId,
      organizer_payout_amount: Number(reqRow.amount),
      organizer_payout_at: nowIso,
    })
    .eq('id', pool.id);

  await recordPayoutLedgerSafe({
    poolId: pool.id,
    companyId: pool.company_id || undefined,
    transferId,
    payoutAmount: Number(reqRow.amount),
    pixKey: reqRow.pix_key,
  });

  await sb.from('audit_logs').insert({
    company_id: pool.company_id,
    pool_id: pool.id,
    actor_user_id: actor.id,
    action_type: 'PIX_SPLIT_CONCILIATED',
    actor_name: `${actor.name} (Aprovação Alçada Financeira)`,
    description: `Repasse de R$ ${Number(reqRow.amount).toFixed(2)} aprovado e enviado via Pix (${transferId}) para ${reqRow.pix_key}.`,
    integrity_hash: createIntegrityHash(pool.id + transferId),
    amount: Number(reqRow.amount),
  });

  if (pool.creator_user_id) {
    await enqueueNotificationOutboxSafe({
      eventType: 'payout.transferred',
      targetUserId: pool.creator_user_id,
      targetPoolId: pool.id,
      title: 'Repasse Pix enviado!',
      body: `O financeiro aprovou e enviou R$ ${Number(reqRow.amount).toFixed(2)} para sua chave Pix (${transferId}).`,
      sendImmediately: true,
    });
  }

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'PAYOUT_APPROVED_AND_TRANSFERRED',
    entityType: 'payout_requests',
    entityId: payoutId,
    metadata: { poolId: pool.id, transferId, amount: reqRow.amount },
  });

  const state = await fetchFullDatabaseState(actor);
  const overview = await fetchErpOverviewSupabase(actor);
  return { status: 200 as const, transferId, state, overview };
}

export async function transitionPoolLifecycleSupabase(
  poolId: string,
  targetStage: PoolLifecycleStage,
  actor: AuthenticatedActor
) {
  if (!isUuid(poolId)) return { status: 404 as const, error: 'Bolão não encontrado.' };
  const allowed = await isPoolOrganizerOrAdmin(poolId, actor);
  if (!allowed) {
    return { status: 403 as const, error: 'Somente o organizador ou administrador pode alterar o estágio do bolão.' };
  }

  const validStages: PoolLifecycleStage[] = [
    'DRAFT',
    'AWAITING_ACTIVATION',
    'OPEN',
    'COLLECTION_CLOSED',
    'BETS_REGISTERED',
    'AWAITING_DRAW',
    'DRAWN_AUDITED',
    'SETTLED',
    'CANCELLED',
  ];
  if (!validStages.includes(targetStage)) {
    return { status: 400 as const, error: 'Estágio de ciclo de vida inválido.' };
  }

  const sb = getSupabaseAdmin();
  const { data: pool } = await sb.from('pools').select('*').eq('id', poolId).maybeSingle();
  if (!pool) return { status: 404 as const, error: 'Bolão não encontrado.' };

  const { count: gamesCount } = await sb
    .from('pool_games')
    .select('id', { count: 'exact', head: true })
    .eq('pool_id', poolId);

  const currentStage = resolvePoolLifecycleStage(
    {
      lifecycleStage: pool.lifecycle_stage || undefined,
      status: pool.status,
      paymentMode: pool.payment_mode === 'DIRECT_PIX' ? 'DIRECT_PIX' : 'ASAAS_AUTO',
      activationStatus: pool.activation_status || 'PAID',
      drawnNumbers: pool.drawn_numbers || [],
      officialReceiptCode: pool.official_receipt_code || '',
      organizerPayoutStatus: pool.organizer_payout_status || 'PENDING',
    },
    gamesCount || 0
  );

  if (actor.role !== 'SUPER_ADMIN' && !canTransitionPoolStage(currentStage, targetStage)) {
    return {
      status: 400 as const,
      error: `Transição inválida de "${LIFECYCLE_LABELS[currentStage]}" para "${LIFECYCLE_LABELS[targetStage]}".`,
    };
  }

  if (
    (targetStage === 'BETS_REGISTERED' || targetStage === 'AWAITING_DRAW') &&
    (gamesCount || 0) === 0
  ) {
    return {
      status: 400 as const,
      error: 'Registre ao menos 1 volante oficial antes de travar o bolão para o sorteio.',
    };
  }

  const legacyStatus = mapLifecycleToLegacyStatus(targetStage);
  let { error: updErr } = await sb
    .from('pools')
    .update({ lifecycle_stage: targetStage, status: legacyStatus })
    .eq('id', poolId);

  if (updErr && isMissingSchemaError(updErr)) {
    const fallback = await sb.from('pools').update({ status: legacyStatus }).eq('id', poolId);
    updErr = fallback.error;
  }
  if (updErr) throw new Error(updErr.message);

  await sb.from('audit_logs').insert({
    company_id: pool.company_id,
    pool_id: pool.id,
    actor_user_id: actor.id,
    action_type: 'RESULT_AUDITED',
    actor_name: actor.name,
    description: `Ciclo de vida alterado: ${LIFECYCLE_LABELS[currentStage]} → ${LIFECYCLE_LABELS[targetStage]}.`,
    integrity_hash: createIntegrityHash(pool.id + targetStage),
  });

  // Notify confirmed participants when bets are officially published/locked
  if (targetStage === 'BETS_REGISTERED' || targetStage === 'AWAITING_DRAW') {
    const { data: buyers } = await sb
      .from('quota_purchases')
      .select('buyer_user_id')
      .eq('pool_id', poolId)
      .eq('payment_status', 'CONFIRMED');
    const uniqueUsers = Array.from(
      new Set((buyers || []).map((b: any) => b.buyer_user_id).filter((id: any) => isUuid(id)))
    ) as string[];
    for (const uid of uniqueUsers) {
      void enqueueNotificationOutboxSafe({
        eventType: 'pool.bets_published',
        targetUserId: uid,
        targetPoolId: poolId,
        title: `Volantes oficiais publicados — ${pool.title}`,
        body: `Os jogos foram registrados e travados para o Concurso ${pool.contest_number}. Confira no app!`,
        sendImmediately: true,
      });
    }
  }

  const state = await fetchFullDatabaseState(actor);
  const updatedPool = state.pools.find((p) => p.id === poolId)!;
  return { status: 200 as const, pool: updatedPool, state };
}

export async function uploadPoolReceiptSupabase(
  poolId: string,
  dataUrl: string,
  actor: AuthenticatedActor
) {
  if (!isUuid(poolId)) return { status: 404 as const, error: 'Bolão não encontrado.' };
  const allowed = await isPoolOrganizerOrAdmin(poolId, actor);
  if (!allowed) {
    return { status: 403 as const, error: 'Somente o organizador ou administrador pode enviar o comprovante da lotérica.' };
  }

  const match = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i);
  if (!match) {
    return { status: 400 as const, error: 'Envie uma imagem válida do comprovante (PNG, JPG ou WEBP).' };
  }

  const mimeType = match[1].toLowerCase();
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    return { status: 400 as const, error: 'O comprovante deve ter no máximo 4 MB.' };
  }

  const sb = getSupabaseAdmin();
  const storagePath = `${actor.id}/receipts/${poolId}-${Date.now()}.${ext}`;
  const { error: uploadErr } = await sb.storage
    .from('pool-logos')
    .upload(storagePath, buffer, { contentType: mimeType, upsert: false });
  if (uploadErr) {
    return { status: 500 as const, error: `Falha ao salvar comprovante no Storage: ${uploadErr.message}` };
  }

  const { data: pubData } = sb.storage.from('pool-logos').getPublicUrl(storagePath);
  const publicUrl = pubData.publicUrl;

  await sb.from('pool_logo_assets').insert({
    owner_user_id: actor.id,
    pool_id: poolId,
    asset_kind: 'RECEIPT',
    storage_bucket: 'pool-logos',
    storage_path: storagePath,
    public_url: publicUrl,
    mime_type: mimeType,
    file_size_bytes: buffer.length,
    is_active: true,
  });

  const nowIso = new Date().toISOString();
  const { error: updErr } = await sb
    .from('pools')
    .update({
      receipt_image_url: publicUrl,
      receipt_verified_at: nowIso,
    })
    .eq('id', poolId);
  if (updErr && !isMissingSchemaError(updErr)) {
    throw new Error(updErr.message);
  }

  await sb.from('audit_logs').insert({
    pool_id: poolId,
    actor_user_id: actor.id,
    action_type: 'GAME_REGISTERED',
    actor_name: actor.name,
    description: `Comprovante oficial da lotérica anexado ao bolão (Storage verificado).`,
    integrity_hash: createIntegrityHash(poolId + storagePath),
  });

  const state = await fetchFullDatabaseState(actor);
  const updatedPool = state.pools.find((p) => p.id === poolId)!;
  return { status: 200 as const, receiptImageUrl: publicUrl, pool: updatedPool, state };
}

export async function updatePromoterCommercialProfileSupabase(
  companyId: string,
  body: {
    promoterTier?: PromoterTier;
    commercialPlan?: CommercialPlan;
    poolCreditsRemaining?: number;
    customAppFeeFixed?: number | null;
    customActivationFee?: number | null;
    asaasWalletId?: string;
    asaasKycStatus?: AsaasKycStatus;
  },
  actor: AuthenticatedActor
) {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Apenas SUPER_ADMIN pode gerenciar planos comerciais de promotores.' };
  }
  if (!isUuid(companyId)) return { status: 404 as const, error: 'Grupo/Promotor não encontrado.' };

  const validTiers: PromoterTier[] = ['TIER_1_NEW', 'TIER_2_VERIFIED', 'TIER_3_ENTERPRISE'];
  const validPlans: CommercialPlan[] = [
    'STANDARD',
    'PROMOTER_PRO_MONTHLY',
    'CREDIT_PACK',
    'VIP_WAIVED',
  ];
  const validKyc: AsaasKycStatus[] = ['NONE', 'PENDING', 'APPROVED', 'REJECTED'];

  const patch: Record<string, any> = {};
  if (body.promoterTier && validTiers.includes(body.promoterTier)) {
    patch.promoter_tier = body.promoterTier;
  }
  if (body.commercialPlan && validPlans.includes(body.commercialPlan)) {
    patch.commercial_plan = body.commercialPlan;
  }
  if (body.poolCreditsRemaining !== undefined) {
    const credits = Math.max(0, Math.min(999, Math.round(Number(body.poolCreditsRemaining) || 0)));
    patch.pool_credits_remaining = credits;
  }
  if (body.customAppFeeFixed !== undefined) {
    patch.custom_app_fee_fixed =
      body.customAppFeeFixed === null || body.customAppFeeFixed === ('' as any)
        ? null
        : Math.max(0, Math.min(100, Number(body.customAppFeeFixed)));
  }
  if (body.customActivationFee !== undefined) {
    patch.custom_activation_fee =
      body.customActivationFee === null || body.customActivationFee === ('' as any)
        ? null
        : Math.max(0, Math.min(500, Number(body.customActivationFee)));
  }
  if (body.asaasWalletId !== undefined) {
    patch.asaas_wallet_id = String(body.asaasWalletId || '').trim();
  }
  if (body.asaasKycStatus && validKyc.includes(body.asaasKycStatus)) {
    patch.asaas_kyc_status = body.asaasKycStatus;
  }

  const sb = getSupabaseAdmin();
  let { error } = await sb.from('companies').update(patch).eq('id', companyId);
  if (error && isMissingSchemaError(error)) {
    // Fallback: persist at least asaas_wallet_id if ERP migration hasn't run yet
    if (patch.asaas_wallet_id !== undefined) {
      await sb.from('companies').update({ asaas_wallet_id: patch.asaas_wallet_id }).eq('id', companyId);
    }
    return {
      status: 400 as const,
      error: 'Execute a migração SQL ERP v2 no Supabase para salvar Tier, Planos Comerciais e Créditos.',
    };
  }
  if (error) throw new Error(error.message);

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'PROMOTER_COMMERCIAL_UPDATED',
    entityType: 'companies',
    entityId: companyId,
    metadata: patch,
  });

  const state = await fetchFullDatabaseState(actor);
  const overview = await fetchErpOverviewSupabase(actor);
  return { status: 200 as const, state, overview };
}

export async function provisionTier3AsaasSubaccountSupabase(
  companyId: string,
  actor: AuthenticatedActor
) {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Apenas SUPER_ADMIN pode provisionar subconta Asaas Tier 3.' };
  }
  if (!isUuid(companyId)) return { status: 404 as const, error: 'Promotor não encontrado.' };

  const sb = getSupabaseAdmin();
  const { data: comp } = await sb.from('companies').select('*').eq('id', companyId).maybeSingle();
  if (!comp) return { status: 404 as const, error: 'Promotor não encontrado.' };

  if (comp.promoter_tier && comp.promoter_tier !== 'TIER_3_ENTERPRISE') {
    return {
      status: 400 as const,
      error: 'Promova este organizador para Tier 3 (Enterprise) antes de abrir subconta dedicada no Asaas.',
    };
  }

  const subRes = await createAsaasSubaccount({
    name: comp.manager_name || comp.name,
    email: comp.manager_email,
    cpfCnpj: comp.manager_cpf || comp.cnpj,
    mobilePhone: comp.manager_whatsapp,
  });

  if (!subRes.ok || !subRes.accountId) {
    return { status: 502 as const, error: subRes.error || 'Não foi possível criar subconta no Asaas.' };
  }

  await sb
    .from('companies')
    .update({
      asaas_account_id: subRes.accountId,
      asaas_wallet_id: subRes.walletId || comp.asaas_wallet_id,
      asaas_kyc_status: 'PENDING',
    })
    .eq('id', companyId);

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'ASAAS_SUBACCOUNT_PROVISIONED',
    entityType: 'companies',
    entityId: companyId,
    metadata: { accountId: subRes.accountId, walletId: subRes.walletId },
  });

  const state = await fetchFullDatabaseState(actor);
  const overview = await fetchErpOverviewSupabase(actor);
  return { status: 200 as const, accountId: subRes.accountId, walletId: subRes.walletId, state, overview };
}

export async function auditContestPoolsBatchSupabase(
  params: {
    lotteryType: LotteryType;
    contestNumber: string;
    drawnNumbers: number[];
    prizeTotalAmount?: number;
  },
  actor: AuthenticatedActor
) {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Apenas SUPER_ADMIN pode executar apuração em lote.' };
  }
  if (!(params.lotteryType in LOTTERY_CONFIGS)) {
    return { status: 400 as const, error: 'Modalidade de loteria inválida.' };
  }
  const cleanContest = String(params.contestNumber || '').replace(/\D/g, '');
  const sortedNums = Array.from(
    new Set((params.drawnNumbers || []).map(Number).filter((n) => Number.isFinite(n) && n >= 0))
  ).sort((a, b) => a - b);

  if (!cleanContest || sortedNums.length < LOTTERY_CONFIGS[params.lotteryType].minNumbers) {
    return { status: 400 as const, error: 'Informe número do concurso e dezenas sorteadas válidas.' };
  }

  const sb = getSupabaseAdmin();
  const { data: matchingPools, error } = await sb
    .from('pools')
    .select('*')
    .eq('lottery_type', params.lotteryType)
    .eq('contest_number', cleanContest);

  if (error) throw new Error(error.message);
  const poolsList = matchingPools || [];

  for (const pool of poolsList) {
    const patch: Record<string, any> = {
      drawn_numbers: sortedNums,
      status: 'DRAWN',
      lifecycle_stage: 'DRAWN_AUDITED',
    };
    if (params.prizeTotalAmount !== undefined && Number.isFinite(Number(params.prizeTotalAmount))) {
      patch.prize_total_amount = Math.max(0, Number(params.prizeTotalAmount));
    }
    const { error: updErr } = await sb.from('pools').update(patch).eq('id', pool.id);
    if (updErr && isMissingSchemaError(updErr)) {
      delete patch.lifecycle_stage;
      await sb.from('pools').update(patch).eq('id', pool.id);
    }

    await sb.from('audit_logs').insert({
      company_id: pool.company_id,
      pool_id: pool.id,
      actor_user_id: actor.id,
      action_type: 'RESULT_AUDITED',
      actor_name: `${actor.name} (Apuração Lote ERP)`,
      description: `Concurso ${cleanContest} apurado em lote (${sortedNums.map((n) => String(n).padStart(2, '0')).join('-')}).`,
      integrity_hash: createIntegrityHash(pool.id + sortedNums.join(',')),
      amount: patch.prize_total_amount,
    });

    if (pool.creator_user_id) {
      await enqueueNotificationOutboxSafe({
        eventType: 'contest.audited',
        targetUserId: pool.creator_user_id,
        targetPoolId: pool.id,
        title: `Resultado apurado — ${pool.title}`,
        body: `Concurso ${cleanContest} conferido automaticamente (${sortedNums.map((n) => String(n).padStart(2, '0')).join(' ')}).`,
        sendImmediately: true,
      });
    }
  }

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'CONTEST_BATCH_AUDITED',
    entityType: 'pools',
    entityId: `${params.lotteryType}:${cleanContest}`,
    metadata: { auditedCount: poolsList.length, drawnNumbers: sortedNums },
  });

  const state = await fetchFullDatabaseState(actor);
  const overview = await fetchErpOverviewSupabase(actor);
  return { status: 200 as const, auditedCount: poolsList.length, state, overview };
}

export async function dispatchPendingOutboxSupabase(actor: AuthenticatedActor) {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Apenas SUPER_ADMIN pode disparar a fila de notificações.' };
  }
  const sb = getSupabaseAdmin();
  const { data: pendingRows, error } = await sb
    .from('notification_outbox')
    .select('*')
    .in('status', ['PENDING', 'FAILED'])
    .lt('attempts', 5)
    .order('created_at', { ascending: true })
    .limit(50);

  if (error) {
    if (isMissingSchemaError(error)) {
      return { status: 400 as const, error: 'Execute a migração ERP v2 para ativar a fila notification_outbox.' };
    }
    throw new Error(error.message);
  }

  let sentCount = 0;
  let failedCount = 0;

  for (const row of pendingRows || []) {
    const nextAttempts = Number(row.attempts || 0) + 1;
    if (row.channel === 'WEB_PUSH' && isUuid(row.target_user_id)) {
      try {
        const res = await sendPushToUser(row.target_user_id, {
          title: row.title,
          body: row.body,
          url: row.url || '/',
          tag: `outbox-${row.id}`,
        });
        if (res.sent > 0) {
          sentCount += 1;
          await sb
            .from('notification_outbox')
            .update({ status: 'SENT', attempts: nextAttempts, last_error: null, sent_at: new Date().toISOString() })
            .eq('id', row.id);
        } else {
          failedCount += 1;
          await sb
            .from('notification_outbox')
            .update({ status: 'FAILED', attempts: nextAttempts, last_error: 'Sem inscrição Push ativa' })
            .eq('id', row.id);
        }
      } catch (err: any) {
        failedCount += 1;
        await sb
          .from('notification_outbox')
          .update({ status: 'FAILED', attempts: nextAttempts, last_error: String(err?.message || 'Erro push') })
          .eq('id', row.id);
      }
    } else {
      sentCount += 1;
      await sb
        .from('notification_outbox')
        .update({ status: 'SENT', attempts: nextAttempts, sent_at: new Date().toISOString() })
        .eq('id', row.id);
    }
  }

  const overview = await fetchErpOverviewSupabase(actor);
  return { status: 200 as const, sentCount, failedCount, overview };
}

export async function updateUserRoleSupabase(
  targetUserId: string,
  nextRole: UserRole,
  actor: AuthenticatedActor
) {
  if (actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Apenas SUPER_ADMIN pode alterar perfis de acesso RBAC.' };
  }
  if (!isUuid(targetUserId)) {
    return { status: 400 as const, error: 'ID de usuário inválido.' };
  }
  const validRoles: UserRole[] = ['COLLABORATOR', 'MANAGER', 'SUPER_ADMIN'];
  if (!validRoles.includes(nextRole)) {
    return { status: 400 as const, error: 'Cargo RBAC inválido.' };
  }
  if (targetUserId === actor.id && nextRole !== 'SUPER_ADMIN') {
    return { status: 400 as const, error: 'Você não pode remover seu próprio acesso SUPER_ADMIN.' };
  }

  const sb = getSupabaseAdmin();
  const { error } = await sb.from('profiles').update({ role: nextRole }).eq('id', targetUserId);
  if (error) throw new Error(error.message);

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'USER_ROLE_CHANGED',
    entityType: 'profiles',
    entityId: targetUserId,
    metadata: { nextRole },
  });

  const state = await fetchFullDatabaseState(actor);
  const overview = await fetchErpOverviewSupabase(actor);
  return { status: 200 as const, state, overview };
}

export async function conciliateFromReconciliationSupabase(
  purchaseId: string,
  actor: AuthenticatedActor
) {
  return conciliatePixPurchaseSupabase(purchaseId, actor);
}
