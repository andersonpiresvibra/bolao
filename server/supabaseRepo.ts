import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  LOTTERY_CONFIGS,
  getOfficialLotteryBetPrice,
  type LotteryStatsResponse,
} from '../src/utils/lotteryMath.ts';
import {
  isAsaasConfigured,
  getAsaasEnvironment,
  ensureAsaasCustomer,
  createAsaasPixPayment,
  createAsaasPixTransfer,
} from './asaasClient.ts';
import { sendPushToUser } from './pushService.ts';
import { getEnv } from './runtimeEnv.ts';
import {
  recordPurchaseLedgerSafe,
  recordActivationLedgerSafe,
  recordPayoutLedgerSafe,
  enqueueNotificationOutboxSafe,
  logAdminActionSafe,
} from './erpService.ts';
import { resolvePoolLifecycleStage } from '../src/utils/erpEngine.ts';
import type {
  AsaasKycStatus,
  AuditLog,
  CommercialPlan,
  Company,
  DatabaseState,
  EffectiveGame,
  FavoriteGame,
  LotteryGame,
  LotteryType,
  Participant,
  PlatformSettings,
  PlayerSuggestion,
  Pool,
  PoolLifecycleStage,
  PoolPaymentMode,
  PromoterTier,
  QuotaPurchase,
  SystemUser,
} from '../src/types.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value?: string | null): value is string {
  return Boolean(value && UUID_REGEX.test(String(value).trim()));
}

function getSupabaseEnv() {
  const url = getEnv('SUPABASE_URL') || getEnv('VITE_SUPABASE_URL');
  const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = getEnv('VITE_SUPABASE_ANON_KEY') || getEnv('SUPABASE_ANON_KEY');
  return { url, serviceRoleKey, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, serviceRoleKey } = getSupabaseEnv();
  return Boolean(url && serviceRoleKey);
}

let cachedAdminClient: { cacheKey: string; client: SupabaseClient } | null = null;
let cachedAuthClient: { cacheKey: string; client: SupabaseClient } | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  const { url, serviceRoleKey } = getSupabaseEnv();
  if (!url || !serviceRoleKey) {
    throw new Error('SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY não configurados.');
  }
  const cacheKey = `${url}|${serviceRoleKey.slice(-12)}`;
  if (cachedAdminClient && cachedAdminClient.cacheKey === cacheKey) {
    return cachedAdminClient.client;
  }
  const client = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: (...args) => globalThis.fetch(...args),
    },
  });
  cachedAdminClient = { cacheKey, client };
  return client;
}

function getSupabaseAuthClient(): SupabaseClient {
  const { url, anonKey, serviceRoleKey } = getSupabaseEnv();
  const keyToUse = anonKey || serviceRoleKey;
  if (!url || !keyToUse) {
    throw new Error('SUPABASE_URL e chave de autenticação não configurados.');
  }
  const cacheKey = `${url}|${keyToUse.slice(-12)}`;
  if (cachedAuthClient && cachedAuthClient.cacheKey === cacheKey) {
    return cachedAuthClient.client;
  }
  const client = createClient(url, keyToUse, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: (...args) => globalThis.fetch(...args),
    },
  });
  cachedAuthClient = { cacheKey, client };
  return client;
}

const userWriteLocks = new Map<string, Promise<unknown>>();

async function withUserWriteLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = userWriteLocks.get(userId) || Promise.resolve();
  let releaseCurrent!: () => void;
  const currentGate = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  const tail = prev.then(() => currentGate, () => currentGate);
  userWriteLocks.set(userId, tail);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    releaseCurrent();
    if (userWriteLocks.get(userId) === tail) {
      userWriteLocks.delete(userId);
    }
  }
}

export interface AuthenticatedActor {
  id: string;
  email: string;
  name: string;
  role: 'COLLABORATOR' | 'MANAGER' | 'SUPER_ADMIN';
}

export async function verifyAuthTokenSupabase(
  accessToken?: string | null
): Promise<AuthenticatedActor | null> {
  const token = String(accessToken || '').trim();
  if (!token) return null;

  const sb = getSupabaseAdmin();
  const { data: userData, error } = await sb.auth.getUser(token);
  if (error || !userData?.user?.id) {
    return null;
  }

  const { data: profile } = await sb
    .from('profiles')
    .select('id, email, name, role')
    .eq('id', userData.user.id)
    .maybeSingle();

  const role =
    profile?.role === 'SUPER_ADMIN' || profile?.role === 'MANAGER'
      ? profile.role
      : 'COLLABORATOR';

  return {
    id: userData.user.id,
    email: String(profile?.email || userData.user.email || '').trim().toLowerCase(),
    name: String(profile?.name || 'Usuário').trim(),
    role,
  };
}

export async function refreshSessionSupabase(refreshToken: string) {
  const cleanRefresh = String(refreshToken || '').trim();
  if (!cleanRefresh) {
    return {
      status: 401 as const,
      error: 'Token de atualização ausente. Faça login novamente.',
    };
  }

  const authClient = getSupabaseAuthClient();
  const { data, error } = await authClient.auth.refreshSession({
    refresh_token: cleanRefresh,
  });

  if (error || !data?.session?.access_token || !data?.user?.id) {
    return {
      status: 401 as const,
      error: 'Sessão expirada. Faça login novamente para continuar.',
    };
  }

  const sb = getSupabaseAdmin();
  const { data: profile } = await sb
    .from('profiles')
    .select('id, email, name, role')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!profile) {
    return {
      status: 401 as const,
      error: 'Perfil não encontrado. Faça login novamente.',
    };
  }

  const actor: AuthenticatedActor = {
    id: profile.id,
    email: String(profile.email || data.user.email || '').trim().toLowerCase(),
    name: String(profile.name || 'Usuário').trim(),
    role:
      profile.role === 'SUPER_ADMIN' || profile.role === 'MANAGER'
        ? profile.role
        : 'COLLABORATOR',
  };

  const state = await fetchFullDatabaseState(actor);
  const user = (state.users || []).find((u) => u.id === profile.id);

  return {
    status: 200 as const,
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token || cleanRefresh,
    expiresAt: data.session.expires_at ?? null,
    user: user!,
    state,
  };
}

export async function isPoolOrganizerOrAdmin(
  poolId: string,
  actor: AuthenticatedActor
): Promise<boolean> {
  if (actor.role === 'SUPER_ADMIN') return true;
  if (!isUuid(poolId)) return false;

  const sb = getSupabaseAdmin();
  const { data: pool } = await sb
    .from('pools')
    .select('creator_user_id, company_id')
    .eq('id', poolId)
    .maybeSingle();
  if (!pool) return false;
  if (pool.creator_user_id === actor.id) return true;

  if (pool.company_id) {
    const { data: comp } = await sb
      .from('companies')
      .select('owner_user_id')
      .eq('id', pool.company_id)
      .maybeSingle();
    if (comp?.owner_user_id === actor.id) return true;
  }
  return false;
}

function maskCpfDisplay(cpf?: string | null): string {
  const digits = sanitizeDigits(cpf);
  if (digits.length < 11) return '';
  return `${digits.slice(0, 3)}.***.***-${digits.slice(9, 11)}`;
}

function createHash(payload: string): string {
  return (
    'SHA256:' +
    crypto
      .createHash('sha256')
      .update(payload + Date.now().toString())
      .digest('hex')
      .slice(0, 38)
  );
}

function computeInitials(name: string, fallback = 'US'): string {
  const words = String(name || '')
    .replace(/[^a-zA-ZÀ-ÿ\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  }
  const clean = String(name || '').replace(/[^a-zA-ZÀ-ÿ]/g, '');
  return clean.length >= 2 ? clean.slice(0, 2).toUpperCase() : fallback;
}

function sanitizeDigits(val?: string | null): string {
  return String(val || '').replace(/\D/g, '');
}

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export async function uploadLogoIfDataUrl(params: {
  logoUrl?: string;
  ownerUserId: string;
  poolId?: string | null;
}): Promise<{ publicUrl?: string; storagePath?: string }> {
  const raw = String(params.logoUrl || '').trim();
  if (!raw) return {};

  // Already a normal URL (never store raw base64 in the database)
  if (!raw.startsWith('data:')) {
    if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
      return { publicUrl: raw };
    }
    throw new Error('URL de logotipo inválida. Use apenas endereço HTTP/HTTPS ou imagem PNG/JPG/WEBP.');
  }

  // Strictly allow raster formats only (block SVG to prevent script execution)
  const match = raw.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error('Formato de logotipo inválido. Use apenas PNG, JPG ou WEBP.');
  }

  const mimeType = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_MIMES[mimeType];
  const base64Data = match[2].replace(/\s/g, '');
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error('O logotipo deve ter entre 1 byte e 5 MB.');
  }

  const sb = getSupabaseAdmin();
  const safePoolPart = params.poolId && isUuid(params.poolId) ? params.poolId : 'logo';
  const storagePath = `${params.ownerUserId}/${safePoolPart}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await sb.storage
    .from('pool-logos')
    .upload(storagePath, buffer, {
      contentType: mimeType,
      upsert: true,
    });

  if (uploadErr) {
    throw new Error(`Falha ao enviar logotipo para o Storage: ${uploadErr.message}`);
  }

  const { data: pub } = sb.storage.from('pool-logos').getPublicUrl(storagePath);
  const publicUrl = pub.publicUrl;

  await sb.from('pool_logo_assets').insert({
    owner_user_id: params.ownerUserId,
    pool_id: params.poolId && isUuid(params.poolId) ? params.poolId : null,
    asset_kind: 'LOGO',
    storage_bucket: 'pool-logos',
    storage_path: storagePath,
    public_url: publicUrl,
    mime_type: mimeType,
    file_size_bytes: buffer.length,
    is_active: true,
  });

  return { publicUrl, storagePath };
}

export async function fetchFullDatabaseState(
  viewer?: AuthenticatedActor | null
): Promise<DatabaseState> {
  const sb = getSupabaseAdmin();

  // Unauthenticated callers only receive public non-PII preview data (for invite links & login screen)
  if (!viewer) {
    const [settingsRes, companiesRes, poolsRes, brandingRes] = await Promise.all([
      sb.from('platform_settings').select('*').eq('id', true).maybeSingle(),
      sb
        .from('companies')
        .select('id, tenant_slug, name, segment, logo_initials, logo_color, logo_url, city_state, created_at')
        .order('created_at', { ascending: false }),
      sb
        .from('pools')
        .select('id, company_id, title, lottery_type, contest_mode, contest_number, collection_mode, quota_value, max_target_amount, max_quotas, platform_fee_percent, start_date, end_date, status, drawn_numbers, prize_total_amount, created_at')
        .order('created_at', { ascending: false }),
      sb.from('pool_branding_layouts').select('pool_id, logo_url'),
    ]);

    const firstErr = [
      settingsRes.error,
      companiesRes.error,
      poolsRes.error,
      brandingRes.error,
    ].find(Boolean);
    if (firstErr) {
      throw new Error(`Erro ao ler estado público do Supabase: ${firstErr.message}`);
    }

    const sRow = settingsRes.data;
    const settings: PlatformSettings = {
      defaultPlatformFeePercent: Number(sRow?.default_platform_fee_percent ?? 3.5),
      asaasAppFeeFixed: Number(sRow?.asaas_app_fee_fixed ?? 0.5),
      asaasGatewayFeeFixed: Number(sRow?.asaas_gateway_fee_fixed ?? 1.99),
      directPoolActivationFee: Number(sRow?.direct_pool_activation_fee ?? 10.0),
      payoutDualApprovalThreshold: Number(sRow?.payout_dual_approval_threshold ?? 2000.0),
      platformAsaasWalletId: '',
      asaasEnvironment: isAsaasConfigured()
        ? getAsaasEnvironment()
        : (sRow?.asaas_environment as 'SANDBOX' | 'PRODUCTION') || 'SANDBOX',
      asaasWebhookActive: Boolean(
        sRow?.asaas_webhook_active || getEnv('ASAAS_WEBHOOK_TOKEN')
      ),
      masterOrganizerName: sRow?.master_organizer_name || 'Administrador',
      supabaseSyncEnabled: true,
      supabaseProjectUrl: '',
    };

    const brandingByPoolId = new Map<string, any>();
    for (const b of brandingRes.data || []) {
      brandingByPoolId.set(b.pool_id, b);
    }

    const companies: Company[] = (companiesRes.data || []).map((c: any) => ({
      id: c.id,
      tenantSlug: c.tenant_slug,
      name: c.name,
      cnpj: '',
      segment: c.segment || '',
      logoInitials: c.logo_initials || 'BL',
      logoColor: c.logo_color || '#005CA9',
      logoUrl: c.logo_url || undefined,
      managerName: '',
      managerCpf: '',
      managerEmail: '',
      managerWhatsapp: '',
      asaasWalletId: '',
      cityState: c.city_state || '',
      createdAt: c.created_at,
    }));

    const pools: Pool[] = (poolsRes.data || []).map((p: any) => {
      const branding = brandingByPoolId.get(p.id);
      if (branding?.logo_url && p.company_id) {
        const comp = companies.find((c) => c.id === p.company_id);
        if (comp && !comp.logoUrl) {
          comp.logoUrl = branding.logo_url;
        }
      }
      return {
        id: p.id,
        companyId: p.company_id || '',
        title: p.title,
        lotteryType: p.lottery_type as LotteryType,
        contestMode: (p.contest_mode as 'REGULAR' | 'SPECIAL') || 'REGULAR',
        contestNumber: p.contest_number,
        collectionMode: p.collection_mode as Pool['collectionMode'],
        quotaValue: Number(p.quota_value),
        maxTargetAmount: Number(p.max_target_amount || 0),
        maxQuotas: Number(p.max_quotas || 9999),
        platformFeePercent: Number(p.platform_fee_percent ?? settings.defaultPlatformFeePercent),
        startDate: p.start_date,
        endDate: p.end_date,
        status: p.status as Pool['status'],
        officialReceiptCode: '',
        drawnNumbers: (p.drawn_numbers || []).map(Number),
        prizeTotalAmount: Number(p.prize_total_amount || 0),
        createdAt: p.created_at,
      };
    });

    return {
      settings,
      users: [],
      companies,
      pools,
      participants: [],
      purchases: [],
      games: [],
      suggestions: [],
      auditLogs: [],
    };
  }

  const [
    settingsRes,
    profilesRes,
    favNumsRes,
    favGamesRes,
    effGamesRes,
    companiesRes,
    poolsRes,
    brandingRes,
    participantsRes,
    purchasesRes,
    gamesRes,
    suggestionsRes,
    auditRes,
  ] = await Promise.all([
    sb.from('platform_settings').select('*').eq('id', true).maybeSingle(),
    sb.from('profiles').select('*').order('created_at', { ascending: false }),
    sb.from('user_favorite_numbers').select('*').eq('user_id', viewer.id),
    sb.from('user_favorite_games').select('*').eq('user_id', viewer.id).order('created_at', { ascending: false }),
    sb.from('user_effective_games').select('*').eq('user_id', viewer.id).order('created_at', { ascending: false }),
    sb.from('companies').select('*').order('created_at', { ascending: false }),
    sb.from('pools').select('*').order('created_at', { ascending: false }),
    sb.from('pool_branding_layouts').select('*'),
    sb.from('pool_participants').select('*').order('created_at', { ascending: false }),
    sb.from('quota_purchases').select('*').order('created_at', { ascending: false }),
    sb.from('pool_games').select('*').order('registered_at', { ascending: false }),
    sb.from('pool_suggestions').select('*').order('created_at', { ascending: false }),
    sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
  ]);

  const firstErr = [
    settingsRes.error,
    profilesRes.error,
    favNumsRes.error,
    favGamesRes.error,
    effGamesRes.error,
    companiesRes.error,
    poolsRes.error,
    brandingRes.error,
    participantsRes.error,
    purchasesRes.error,
    gamesRes.error,
    suggestionsRes.error,
    auditRes.error,
  ].find(Boolean);

  if (firstErr) {
    throw new Error(`Erro ao ler estado do Supabase: ${firstErr.message}`);
  }

  const isSuperAdmin = viewer.role === 'SUPER_ADMIN';

  const sRow = settingsRes.data;
  const settings: PlatformSettings = {
    defaultPlatformFeePercent: Number(sRow?.default_platform_fee_percent ?? 3.5),
    asaasAppFeeFixed: Number(sRow?.asaas_app_fee_fixed ?? 0.5),
    asaasGatewayFeeFixed: Number(sRow?.asaas_gateway_fee_fixed ?? 1.99),
    directPoolActivationFee: Number(sRow?.direct_pool_activation_fee ?? 10.0),
    payoutDualApprovalThreshold: Number(sRow?.payout_dual_approval_threshold ?? 2000.0),
    platformAsaasWalletId: isSuperAdmin
      ? getEnv('ASAAS_PLATFORM_WALLET_ID') || sRow?.platform_asaas_wallet_id || ''
      : '',
    asaasEnvironment: isAsaasConfigured()
      ? getAsaasEnvironment()
      : (sRow?.asaas_environment as 'SANDBOX' | 'PRODUCTION') || 'SANDBOX',
    asaasWebhookActive: Boolean(
      sRow?.asaas_webhook_active || getEnv('ASAAS_WEBHOOK_TOKEN')
    ),
    masterOrganizerName: sRow?.master_organizer_name || 'Administrador',
    supabaseSyncEnabled: true,
    supabaseProjectUrl: isSuperAdmin ? getSupabaseEnv().url : '',
  };

  const brandingByPoolId = new Map<string, any>();
  for (const b of brandingRes.data || []) {
    brandingByPoolId.set(b.pool_id, b);
  }

  const favNumsByUser = new Map<string, Partial<Record<LotteryType, number[]>>>();
  for (const row of favNumsRes.data || []) {
    const map = favNumsByUser.get(row.user_id) || {};
    map[row.lottery_type as LotteryType] = (row.numbers || []).map(Number);
    favNumsByUser.set(row.user_id, map);
  }

  const favGamesByUser = new Map<string, FavoriteGame[]>();
  for (const row of favGamesRes.data || []) {
    const list = favGamesByUser.get(row.user_id) || [];
    list.push({
      id: row.id,
      label: row.label,
      lotteryType: row.lottery_type as LotteryType,
      numbers: (row.numbers || []).map(Number),
      createdAt: row.created_at,
    });
    favGamesByUser.set(row.user_id, list);
  }

  const effGamesByUser = new Map<string, EffectiveGame[]>();
  for (const row of effGamesRes.data || []) {
    const list = effGamesByUser.get(row.user_id) || [];
    const lt = row.lottery_type as LotteryType;
    const nums = (row.numbers || []).map(Number);
    const status = row.status as EffectiveGame['status'];
    const canonicalCost = getOfficialLotteryBetPrice(lt, nums.length);
    const effectiveCost =
      status === 'FEITO'
        ? Number(row.cost || canonicalCost || 0)
        : canonicalCost > 0
          ? canonicalCost
          : Number(row.cost || 0);
    list.push({
      id: row.id,
      label: row.label,
      lotteryType: lt,
      contestMode: row.contest_mode as 'REGULAR' | 'SPECIAL',
      contestNumber: row.contest_number,
      numbers: nums,
      cost: effectiveCost,
      status,
      createdAt: row.created_at,
    });
    effGamesByUser.set(row.user_id, list);
  }

  const ownedCompanyIds = new Set<string>();
  const companies: Company[] = (companiesRes.data || []).map((c: any) => {
    const isOwner = c.owner_user_id === viewer.id;
    if (isOwner) ownedCompanyIds.add(c.id);
    const canSeeManagerPii = isOwner || isSuperAdmin;
    return {
      id: c.id,
      tenantSlug: c.tenant_slug,
      name: c.name,
      cnpj: c.cnpj || '00.000.000/0001-00',
      segment: c.segment || '',
      logoInitials: c.logo_initials || 'BL',
      logoColor: c.logo_color || '#005CA9',
      logoUrl: c.logo_url || undefined,
      managerId: c.owner_user_id || undefined,
      managerName: c.manager_name || 'Organizador',
      managerRole: c.manager_role || 'Organizador',
      managerPixKey: canSeeManagerPii ? c.manager_pix_key || '' : '',
      managerCpf: canSeeManagerPii ? c.manager_cpf || '' : maskCpfDisplay(c.manager_cpf),
      managerEmail: canSeeManagerPii ? c.manager_email || '' : '',
      managerWhatsapp: canSeeManagerPii ? c.manager_whatsapp || '' : '',
      asaasWalletId: canSeeManagerPii ? c.asaas_wallet_id || '' : '',
      asaasAccountId: canSeeManagerPii ? c.asaas_account_id || undefined : undefined,
      asaasKycStatus: (c.asaas_kyc_status as AsaasKycStatus) || 'NONE',
      promoterTier: (c.promoter_tier as PromoterTier) || 'TIER_1_NEW',
      commercialPlan: (c.commercial_plan as CommercialPlan) || 'STANDARD',
      poolCreditsRemaining: Number(c.pool_credits_remaining ?? 0),
      customAppFeeFixed:
        c.custom_app_fee_fixed !== null && c.custom_app_fee_fixed !== undefined
          ? Number(c.custom_app_fee_fixed)
          : null,
      customActivationFee:
        c.custom_activation_fee !== null && c.custom_activation_fee !== undefined
          ? Number(c.custom_activation_fee)
          : null,
      cityState: c.city_state || '',
      createdAt: c.created_at,
    };
  });

  const companyByOwnerId = new Map<string, Company>();
  for (const c of companies) {
    if (c.managerId && !companyByOwnerId.has(c.managerId)) {
      companyByOwnerId.set(c.managerId, c);
    }
  }

  // Return only the signed-in user's full profile (plus all profiles only for SUPER_ADMIN)
  const visibleProfiles = (profilesRes.data || []).filter(
    (p: any) => p.id === viewer.id || isSuperAdmin
  );

  const users: SystemUser[] = visibleProfiles.map((p: any) => {
    const ownedCompany = companyByOwnerId.get(p.id);
    return {
      id: p.id,
      name: p.name,
      username: p.username || undefined,
      whatsapp: p.whatsapp || '',
      cpf: p.cpf || '',
      email: p.email,
      companyName: p.company_name || ownedCompany?.name || '',
      companyId: ownedCompany?.id,
      jobTitle: p.job_title || 'Usuário',
      pixKey: p.pix_key || '',
      avatarInitials: p.avatar_initials || computeInitials(p.name),
      monthlySpendingLimit: Number(p.monthly_spending_limit ?? 300),
      favoriteLotteries: (p.favorite_lotteries || ['MEGA_SENA']) as LotteryType[],
      favoriteNumbers: favNumsByUser.get(p.id) || {},
      favoriteGames: favGamesByUser.get(p.id) || [],
      effectiveGames: effGamesByUser.get(p.id) || [],
      role: (p.role as SystemUser['role']) || 'COLLABORATOR',
      createdAt: p.created_at,
    };
  });

  const gamesCountByPoolId = new Map<string, number>();
  for (const g of gamesRes.data || []) {
    gamesCountByPoolId.set(g.pool_id, (gamesCountByPoolId.get(g.pool_id) || 0) + 1);
  }

  const ownedPoolIds = new Set<string>();
  const pools: Pool[] = (poolsRes.data || []).map((p: any) => {
    if (p.creator_user_id === viewer.id || (p.company_id && ownedCompanyIds.has(p.company_id))) {
      ownedPoolIds.add(p.id);
    }
    const branding = brandingByPoolId.get(p.id);
    if (branding?.logo_url && p.company_id) {
      const comp = companies.find((c) => c.id === p.company_id);
      if (comp && !comp.logoUrl) {
        comp.logoUrl = branding.logo_url;
      }
    }
    const resolvedPaymentMode: PoolPaymentMode =
      p.payment_mode === 'DIRECT_PIX' ? 'DIRECT_PIX' : 'ASAAS_AUTO';
    const resolvedActivationStatus = (p.activation_status as Pool['activationStatus']) || 'PAID';
    const resolvedPayoutStatus =
      (p.organizer_payout_status as Pool['organizerPayoutStatus']) || 'PENDING';
    const drawnArr = (p.drawn_numbers || []).map(Number);
    const computedLifecycle: PoolLifecycleStage = resolvePoolLifecycleStage(
      {
        lifecycleStage: (p.lifecycle_stage as PoolLifecycleStage) || undefined,
        status: p.status as Pool['status'],
        paymentMode: resolvedPaymentMode,
        activationStatus: resolvedActivationStatus,
        drawnNumbers: drawnArr,
        officialReceiptCode: p.official_receipt_code || '',
        organizerPayoutStatus: resolvedPayoutStatus,
      },
      gamesCountByPoolId.get(p.id) || 0
    );
    return {
      id: p.id,
      companyId: p.company_id || '',
      title: p.title,
      lotteryType: p.lottery_type as LotteryType,
      contestMode: (p.contest_mode as 'REGULAR' | 'SPECIAL') || 'REGULAR',
      contestNumber: p.contest_number,
      collectionMode: p.collection_mode as Pool['collectionMode'],
      quotaValue: Number(p.quota_value),
      maxTargetAmount: Number(p.max_target_amount || 0),
      maxQuotas: Number(p.max_quotas || 9999),
      platformFeePercent: Number(p.platform_fee_percent ?? settings.defaultPlatformFeePercent),
      paymentMode: resolvedPaymentMode,
      activationFeeAmount: Number(p.activation_fee_amount ?? 0),
      activationStatus: resolvedActivationStatus,
      activationAsaasPaymentId:
        isSuperAdmin || ownedPoolIds.has(p.id) ? p.activation_asaas_payment_id || undefined : undefined,
      activationPixPayload:
        isSuperAdmin || ownedPoolIds.has(p.id) ? p.activation_pix_payload || undefined : undefined,
      organizerPayoutStatus: resolvedPayoutStatus,
      organizerPayoutTransferId:
        isSuperAdmin || ownedPoolIds.has(p.id) ? p.organizer_payout_transfer_id || undefined : undefined,
      organizerPayoutAmount: Number(p.organizer_payout_amount ?? 0),
      organizerPayoutAt: p.organizer_payout_at || undefined,
      lifecycleStage: computedLifecycle,
      receiptImageUrl: p.receipt_image_url || undefined,
      receiptVerifiedAt: p.receipt_verified_at || undefined,
      fiduciaryAcceptedAt: p.fiduciary_accepted_at || undefined,
      snapshotAppFeeFixed:
        p.snapshot_app_fee_fixed !== null && p.snapshot_app_fee_fixed !== undefined
          ? Number(p.snapshot_app_fee_fixed)
          : undefined,
      snapshotGatewayFeeFixed:
        p.snapshot_gateway_fee_fixed !== null && p.snapshot_gateway_fee_fixed !== undefined
          ? Number(p.snapshot_gateway_fee_fixed)
          : undefined,
      snapshotActivationFee:
        p.snapshot_activation_fee !== null && p.snapshot_activation_fee !== undefined
          ? Number(p.snapshot_activation_fee)
          : undefined,
      startDate: p.start_date,
      endDate: p.end_date,
      status: p.status as Pool['status'],
      officialReceiptCode: p.official_receipt_code || '',
      drawnNumbers: drawnArr,
      prizeTotalAmount: Number(p.prize_total_amount || 0),
      createdAt: p.created_at,
    };
  });

  const viewerProfile = (profilesRes.data || []).find((p: any) => p.id === viewer.id);
  const viewerCleanCpf = sanitizeDigits(viewerProfile?.cpf);

  const participants: Participant[] = (participantsRes.data || []).map((pt: any) => {
    const isSelf =
      pt.user_id === viewer.id ||
      (viewerCleanCpf.length >= 11 && sanitizeDigits(pt.cpf) === viewerCleanCpf);
    const canSeePii = isSelf || isSuperAdmin || ownedPoolIds.has(pt.pool_id);
    return {
      id: pt.id,
      companyId: pt.company_id || '',
      poolId: pt.pool_id,
      name: pt.name,
      cpf: canSeePii ? pt.cpf : maskCpfDisplay(pt.cpf),
      email: canSeePii ? pt.email || '' : '',
      whatsapp: canSeePii ? pt.whatsapp || '' : '',
      department: pt.department || 'Participante',
      pixKey: canSeePii ? pt.pix_key || '' : '',
      registeredBy: (pt.registered_by as 'SELF' | 'MANAGER') || 'SELF',
      createdAt: pt.created_at,
    };
  });

  const purchases: QuotaPurchase[] = (purchasesRes.data || []).map((q: any) => {
    const isSelf =
      q.buyer_user_id === viewer.id ||
      (viewerCleanCpf.length >= 11 && sanitizeDigits(q.participant_cpf) === viewerCleanCpf);
    const canSeePii = isSelf || isSuperAdmin || ownedPoolIds.has(q.pool_id);
    return {
      id: q.id,
      poolId: q.pool_id,
      companyId: q.company_id || '',
      participantId: q.participant_id || '',
      participantName: q.participant_name,
      participantCpf: canSeePii ? q.participant_cpf : maskCpfDisplay(q.participant_cpf),
      participantEmail: canSeePii ? q.participant_email || '' : '',
      participantWhatsapp: canSeePii ? q.participant_whatsapp || '' : '',
      participantRole: q.participant_role || '',
      participantPixKey: canSeePii ? q.participant_pix_key || '' : '',
      quotasCount: Number(q.quotas_count),
      unitQuotaValue: Number(q.unit_quota_value),
      totalAmount: Number(q.total_amount),
      platformFeePercent: Number(q.platform_fee_percent),
      platformFeeAmount: Number(q.platform_fee_amount),
      gatewayFeeAmount: Number(q.gateway_fee_amount ?? 0),
      netPoolAmount: Number(q.net_pool_amount),
      organizerWalletId: canSeePii ? q.organizer_wallet_id || '' : '',
      asaasPaymentId: canSeePii ? q.asaas_payment_id || '' : '',
      pixQrCodePayload: isSelf || isSuperAdmin ? q.pix_qr_code_payload || '' : '',
      paymentStatus: q.payment_status as QuotaPurchase['paymentStatus'],
      couponHash: canSeePii ? q.coupon_hash : '',
      createdAt: q.created_at,
      paidAt: q.paid_at || undefined,
    };
  });

  const games: LotteryGame[] = (gamesRes.data || []).map((g: any) => ({
    id: g.id,
    poolId: g.pool_id,
    companyId: g.company_id || '',
    lotteryType: g.lottery_type as LotteryType,
    gameMode: g.game_mode as LotteryGame['gameMode'],
    numbers: (g.numbers || []).map(Number),
    dozensCount: Number(g.dozens_count),
    equivalentSimpleBets: Number(g.equivalent_simple_bets || 1),
    cost: Number(g.cost || 0),
    lotericaReceiptCode: g.loterica_receipt_code,
    receiptImageUrl: g.receipt_image_url || undefined,
    registeredAt: g.registered_at,
    authorId: g.author_user_id || undefined,
    authorName: g.author_name,
    authorAvatar: g.author_avatar || 'OR',
  }));

  const suggestions: PlayerSuggestion[] = (suggestionsRes.data || []).map((s: any) => ({
    id: s.id,
    companyId: s.company_id || '',
    poolId: s.pool_id,
    lotteryType: s.lottery_type as LotteryType,
    userId: s.author_user_id,
    userName: s.user_name,
    userAvatar: s.user_avatar || 'US',
    userJobTitle: s.user_job_title || 'Participante',
    numbers: (s.numbers || []).map(Number),
    rationale: s.rationale || '',
    votes: Number(s.votes_count || 0),
    approvedAsOfficialGame: Boolean(s.approved_as_official_game),
    createdAt: s.created_at,
    updatedAt: s.updated_at || undefined,
  }));

  const auditLogs: AuditLog[] = (auditRes.data || []).map((a: any) => ({
    id: a.id,
    timestamp: a.created_at,
    companyId: a.company_id || undefined,
    poolId: a.pool_id || undefined,
    actionType: a.action_type as AuditLog['actionType'],
    actorName: a.actor_name,
    description: a.description,
    integrityHash: a.integrity_hash,
    amount: a.amount !== null && a.amount !== undefined ? Number(a.amount) : undefined,
  }));

  return {
    settings,
    users,
    companies,
    pools,
    participants,
    purchases,
    games,
    suggestions,
    auditLogs,
  };
}

async function findProfileByIdentifier(identifier: string) {
  const sb = getSupabaseAdmin();
  const cleanInput = String(identifier || '').trim().toLowerCase();
  const cleanDigits = sanitizeDigits(cleanInput);

  const { data: profiles, error } = await sb.from('profiles').select('*');
  if (error) throw new Error(error.message);

  return (profiles || []).find((p: any) => {
    const emailMatch = String(p.email || '').trim().toLowerCase() === cleanInput;
    const usernameMatch = p.username && String(p.username).trim().toLowerCase() === cleanInput;
    const cpfMatch = cleanDigits.length >= 6 && sanitizeDigits(p.cpf) === cleanDigits;
    return emailMatch || usernameMatch || cpfMatch;
  });
}

export async function loginUserSupabase(identifier: string, password: string) {
  const profile = await findProfileByIdentifier(identifier);
  if (!profile) {
    return {
      status: 401 as const,
      error: 'Credenciais inválidas. Verifique seu login e senha ou clique em "Cadastrar".',
    };
  }

  const authClient = getSupabaseAuthClient();
  const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
    email: profile.email,
    password: String(password),
  });

  if (signInErr || !signInData.session?.access_token) {
    return {
      status: 401 as const,
      error: 'Credenciais inválidas. Verifique seu login e senha ou clique em "Recuperar Senha".',
    };
  }

  const actor: AuthenticatedActor = {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    role:
      profile.role === 'SUPER_ADMIN' || profile.role === 'MANAGER'
        ? profile.role
        : 'COLLABORATOR',
  };

  const state = await fetchFullDatabaseState(actor);
  const user = (state.users || []).find((u) => u.id === profile.id);
  return {
    status: 200 as const,
    accessToken: signInData.session.access_token,
    refreshToken: signInData.session.refresh_token || '',
    expiresAt: signInData.session.expires_at ?? null,
    user: user!,
    state,
  };
}

export async function registerOrUpdateUserSupabase(body: any) {
  const {
    name,
    username,
    whatsapp,
    cpf,
    email,
    password,
    companyName,
    companyId,
    jobTitle,
    pixKey,
  } = body;

  const sb = getSupabaseAdmin();
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanCpf = sanitizeDigits(cpf);
  const cleanUsername = username ? String(username).trim().toLowerCase() : '';
  const initials = computeInitials(name);
  const safeCompanyName = companyName ? String(companyName).trim() : '';
  const safeJobTitle = jobTitle ? String(jobTitle).trim() : 'Usuário';
  const rawPassword = String(password || '').trim();

  if (rawPassword.length < 6) {
    return {
      status: 400 as const,
      error: 'A senha deve ter pelo menos 6 caracteres.',
    };
  }

  if (cleanCpf.length > 0 && cleanCpf.length !== 11) {
    return {
      status: 400 as const,
      error: 'Informe um CPF válido com 11 dígitos ou deixe em branco.',
    };
  }

  const formattedCpfOrNull = cleanCpf.length === 11 ? String(cpf).trim() : null;

  const { data: allProfiles } = await sb.from('profiles').select('id, email, cpf, username');
  const existingProfile = (allProfiles || []).find(
    (p: any) =>
      String(p.email || '').trim().toLowerCase() === cleanEmail ||
      (cleanCpf.length === 11 && sanitizeDigits(p.cpf) === cleanCpf) ||
      (cleanUsername && p.username && String(p.username).trim().toLowerCase() === cleanUsername)
  );

  // Never allow registration to overwrite an existing user's profile or password
  if (existingProfile) {
    return {
      status: 409 as const,
      error: 'Já existe uma conta cadastrada com este E-mail, CPF ou Usuário. Faça login ou recupere sua senha.',
    };
  }

  const { data: createdAuth, error: authErr } = await sb.auth.admin.createUser({
    email: cleanEmail,
    password: rawPassword,
    email_confirm: true,
    user_metadata: {
      name: String(name).trim(),
      username: username ? String(username).trim() : undefined,
      cpf: formattedCpfOrNull || '',
      whatsapp: String(whatsapp).trim(),
      company_name: safeCompanyName,
      job_title: safeJobTitle,
      pix_key: String(pixKey).trim(),
    },
  });

  if (authErr || !createdAuth.user) {
    return {
      status: 400 as const,
      error: authErr?.message || 'Erro ao criar usuário no Supabase Auth.',
    };
  }

  const userId = createdAuth.user.id;
  await sb.from('profiles').upsert(
    {
      id: userId,
      name: String(name).trim(),
      username: username ? String(username).trim() : null,
      cpf: formattedCpfOrNull,
      email: cleanEmail,
      whatsapp: String(whatsapp).trim(),
      company_name: safeCompanyName,
      job_title: safeJobTitle,
      pix_key: String(pixKey).trim(),
      avatar_initials: initials,
    },
    { onConflict: 'id' }
  );

  // Link as participant if invited company exists
  let matchedCompanyId: string | null = null;
  if (companyId && isUuid(companyId)) {
    matchedCompanyId = companyId;
  } else if (safeCompanyName) {
    const { data: comp } = await sb
      .from('companies')
      .select('id')
      .ilike('name', safeCompanyName)
      .maybeSingle();
    if (comp?.id) matchedCompanyId = comp.id;
  }

  if (matchedCompanyId) {
    const { data: pool } = await sb
      .from('pools')
      .select('id')
      .eq('company_id', matchedCompanyId)
      .limit(1)
      .maybeSingle();

    if (pool?.id) {
      await sb.from('pool_participants').upsert(
        {
          pool_id: pool.id,
          company_id: matchedCompanyId,
          user_id: userId,
          name: String(name).trim(),
          cpf: formattedCpfOrNull || `SEM-CPF-${userId.slice(0, 8)}`,
          email: cleanEmail,
          whatsapp: String(whatsapp).trim(),
          department: safeJobTitle,
          pix_key: String(pixKey).trim(),
          registered_by: 'SELF',
        },
        { onConflict: 'pool_id,cpf' }
      );
    }
  }

  // Issue verified Supabase Auth session token
  const authClient = getSupabaseAuthClient();
  const { data: signInData } = await authClient.auth.signInWithPassword({
    email: cleanEmail,
    password: rawPassword,
  });

  const actor: AuthenticatedActor = {
    id: userId,
    email: cleanEmail,
    name: String(name).trim(),
    role: 'COLLABORATOR',
  };

  const state = await fetchFullDatabaseState(actor);
  const user = (state.users || []).find((u) => u.id === userId)!;
  return {
    status: 200 as const,
    accessToken: signInData?.session?.access_token || '',
    refreshToken: signInData?.session?.refresh_token || '',
    expiresAt: signInData?.session?.expires_at ?? null,
    user,
    state,
  };
}

export async function recoverPasswordSupabase(params: {
  email: string;
  cpf: string;
  whatsapp: string;
  newPassword: string;
}) {
  const cleanEmail = String(params.email || '').trim().toLowerCase();
  const cleanCpf = sanitizeDigits(params.cpf);
  const cleanWhatsapp = sanitizeDigits(params.whatsapp);
  const newPassword = String(params.newPassword || '').trim();

  if (!cleanEmail || cleanWhatsapp.length < 8) {
    return {
      status: 400 as const,
      error: 'Informe E-mail e WhatsApp cadastrados para validar sua identidade.',
    };
  }

  if (newPassword.length < 6) {
    return {
      status: 400 as const,
      error: 'A nova senha deve ter pelo menos 6 caracteres.',
    };
  }

  const sb = getSupabaseAdmin();
  const { data: profile, error: findErr } = await sb
    .from('profiles')
    .select('id, name, email, cpf, whatsapp')
    .ilike('email', cleanEmail)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);

  const storedCpf = sanitizeDigits(profile?.cpf);
  const storedWa = sanitizeDigits(profile?.whatsapp);
  const requiresCpfCheck = storedCpf.length === 11;
  const cpfMatches = requiresCpfCheck ? storedCpf === cleanCpf : true;
  const waMatches = Boolean(
    profile &&
      storedWa.length >= 8 &&
      storedWa.slice(-8) === cleanWhatsapp.slice(-8)
  );

  if (!profile || !cpfMatches || !waMatches) {
    return {
      status: 403 as const,
      error: requiresCpfCheck
        ? 'Os dados de verificação (E-mail, CPF e WhatsApp) não conferem com o cadastro.'
        : 'Os dados de verificação (E-mail e WhatsApp) não conferem com o cadastro.',
    };
  }

  const { error } = await sb.auth.admin.updateUserById(profile.id, { password: newPassword });
  if (error) throw new Error(error.message);

  return {
    status: 200 as const,
    ok: true,
    message: 'Identidade confirmada e senha redefinida com sucesso! Você já pode entrar.',
  };
}

function sanitizeEffectiveGameRow(g: any, userId: string) {
  const ltRaw = String(g?.lotteryType || 'MEGA_SENA').toUpperCase();
  const lotteryType: LotteryType =
    ltRaw in LOTTERY_CONFIGS ? (ltRaw as LotteryType) : 'MEGA_SENA';
  const cfg = LOTTERY_CONFIGS[lotteryType];

  const rawNumbers = Array.isArray(g?.numbers) ? g.numbers : [];
  const numbers: number[] = Array.from(
    new Set<number>(
      rawNumbers
        .map((n: any) => Math.trunc(Number(n)))
        .filter((n: number) => Number.isFinite(n) && n >= 0 && n <= Math.max(99, cfg.totalPoolNumbers))
    )
  ).sort((a, b) => a - b);

  if (numbers.length === 0) {
    return null;
  }

  const canonicalCost = getOfficialLotteryBetPrice(lotteryType, numbers.length);
  const cost =
    canonicalCost > 0
      ? canonicalCost
      : Number((cfg.priceTable[cfg.minNumbers]?.price ?? cfg.baseSimpleBetPrice).toFixed(2));

  const status = ['ELABORADO', 'A_FAZER', 'FEITO'].includes(g?.status)
    ? (g.status as EffectiveGame['status'])
    : 'ELABORADO';

  return {
    id: isUuid(g?.id) ? String(g.id).trim() : crypto.randomUUID(),
    user_id: userId,
    label: String(g?.label || `Jogo ${cfg.name} (${numbers.length} DZ)`).trim().slice(0, 140),
    lottery_type: lotteryType,
    contest_mode: g?.contestMode === 'SPECIAL' ? 'SPECIAL' : 'REGULAR',
    contest_number: String(g?.contestNumber || 'Atual').trim().slice(0, 40),
    numbers,
    cost,
    status,
    loterica_receipt_code: g?.lotericaReceiptCode
      ? String(g.lotericaReceiptCode).trim().slice(0, 80)
      : null,
  };
}

export async function addUserEffectiveGamesSupabase(
  userId: string,
  gamesInput: any[],
  actor: AuthenticatedActor
) {
  if (!isUuid(userId)) {
    return { status: 404 as const, error: 'Usuário não encontrado.' };
  }
  if (actor.id !== userId && actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Você só pode salvar jogos na sua própria conta.' };
  }
  if (!Array.isArray(gamesInput) || gamesInput.length === 0) {
    return { status: 400 as const, error: 'Informe ao menos um jogo válido para salvar.' };
  }
  if (gamesInput.length > 100) {
    return { status: 400 as const, error: 'Limite de 100 jogos por envio.' };
  }

  const rows = gamesInput
    .map((g) => sanitizeEffectiveGameRow(g, userId))
    .filter((r): r is NonNullable<typeof r> => r !== null);

  if (rows.length === 0) {
    return { status: 400 as const, error: 'Nenhum jogo contém dezenas válidas para salvar.' };
  }

  return withUserWriteLock(userId, async () => {
    const sb = getSupabaseAdmin();
    const { data: profile, error: profErr } = await sb
      .from('profiles')
      .select('id, favorite_lotteries')
      .eq('id', userId)
      .maybeSingle();

    if (profErr) throw new Error(profErr.message);
    if (!profile) {
      return { status: 404 as const, error: 'Perfil do usuário não encontrado no banco de dados.' };
    }

    const { data: upserted, error: upsertErr } = await sb
      .from('user_effective_games')
      .upsert(rows, { onConflict: 'id' })
      .select('*');

    if (upsertErr) {
      throw new Error(`Falha ao gravar jogos no Supabase: ${upsertErr.message}`);
    }
    if (!upserted || upserted.length !== rows.length) {
      throw new Error('Nem todos os jogos foram confirmados pelo banco de dados. Tente novamente.');
    }

    const existingFavLots: LotteryType[] = Array.isArray(profile.favorite_lotteries)
      ? (profile.favorite_lotteries as LotteryType[])
      : ['MEGA_SENA'];
    const mergedFavLots = Array.from(
      new Set<LotteryType>([...existingFavLots, ...rows.map((r) => r.lottery_type)])
    );
    if (mergedFavLots.length !== existingFavLots.length) {
      await sb
        .from('profiles')
        .update({ favorite_lotteries: mergedFavLots })
        .eq('id', userId);
    }

    const state = await fetchFullDatabaseState(actor);
    const user = (state.users || []).find((u) => u.id === userId)!;
    const savedIds = new Set(upserted.map((r: any) => r.id));
    const addedGames = (user?.effectiveGames || []).filter((g) => savedIds.has(g.id));

    return { status: 200 as const, addedGames, user, state };
  });
}

export async function updateUserEffectiveGameSupabase(
  userId: string,
  gameId: string,
  patch: any,
  actor: AuthenticatedActor
) {
  if (!isUuid(userId) || !isUuid(gameId)) {
    return { status: 404 as const, error: 'Jogo ou usuário não encontrado.' };
  }
  if (actor.id !== userId && actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Você só pode editar seus próprios jogos.' };
  }

  return withUserWriteLock(userId, async () => {
    const sb = getSupabaseAdmin();
    const { data: existing, error: findErr } = await sb
      .from('user_effective_games')
      .select('*')
      .eq('id', gameId)
      .eq('user_id', userId)
      .maybeSingle();

    if (findErr) throw new Error(findErr.message);
    if (!existing) {
      return { status: 404 as const, error: 'Jogo não encontrado no banco de dados.' };
    }

    const updatePayload: Record<string, any> = {};
    if (patch?.status !== undefined) {
      if (!['ELABORADO', 'A_FAZER', 'FEITO'].includes(patch.status)) {
        return { status: 400 as const, error: 'Status de jogo inválido.' };
      }
      updatePayload.status = patch.status;
    }
    if (patch?.label !== undefined) {
      updatePayload.label = String(patch.label).trim().slice(0, 140);
    }
    if (patch?.contestNumber !== undefined) {
      updatePayload.contest_number = String(patch.contestNumber).trim().slice(0, 40);
    }
    if (patch?.lotericaReceiptCode !== undefined) {
      updatePayload.loterica_receipt_code = patch.lotericaReceiptCode
        ? String(patch.lotericaReceiptCode).trim().slice(0, 80)
        : null;
    }
    if (Array.isArray(patch?.numbers)) {
      const cfg = LOTTERY_CONFIGS[existing.lottery_type as LotteryType] || LOTTERY_CONFIGS.MEGA_SENA;
      const cleanNums: number[] = Array.from(
        new Set<number>(
          patch.numbers
            .map((n: any) => Math.trunc(Number(n)))
            .filter((n: number) => Number.isFinite(n) && n >= 0 && n <= Math.max(99, cfg.totalPoolNumbers))
        )
      ).sort((a, b) => a - b);
      if (cleanNums.length < cfg.minNumbers || cleanNums.length > cfg.maxNumbers) {
        return {
          status: 400 as const,
          error: `Selecione entre ${cfg.minNumbers} e ${cfg.maxNumbers} dezenas para ${cfg.name}.`,
        };
      }
      updatePayload.numbers = cleanNums;
      const canonicalCost = getOfficialLotteryBetPrice(cfg.type, cleanNums.length);
      updatePayload.cost =
        canonicalCost > 0
          ? canonicalCost
          : Number((existing.cost ?? cfg.baseSimpleBetPrice).toFixed(2));
    } else if (patch?.cost !== undefined && Number.isFinite(Number(patch.cost)) && Number(patch.cost) >= 0) {
      updatePayload.cost = Number(Number(patch.cost).toFixed(2));
    }

    if (Object.keys(updatePayload).length === 0) {
      return { status: 400 as const, error: 'Nenhuma alteração informada.' };
    }

    const { error: updErr } = await sb
      .from('user_effective_games')
      .update(updatePayload)
      .eq('id', gameId)
      .eq('user_id', userId);

    if (updErr) {
      throw new Error(`Falha ao atualizar jogo no Supabase: ${updErr.message}`);
    }

    const state = await fetchFullDatabaseState(actor);
    const user = (state.users || []).find((u) => u.id === userId)!;
    const game = (user?.effectiveGames || []).find((g) => g.id === gameId);
    return { status: 200 as const, game, user, state };
  });
}

export async function deleteUserEffectiveGameSupabase(
  userId: string,
  gameId: string,
  actor: AuthenticatedActor
) {
  if (!isUuid(userId) || !isUuid(gameId)) {
    return { status: 404 as const, error: 'Jogo ou usuário não encontrado.' };
  }
  if (actor.id !== userId && actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Você só pode excluir seus próprios jogos.' };
  }

  return withUserWriteLock(userId, async () => {
    const sb = getSupabaseAdmin();
    const { error: delErr } = await sb
      .from('user_effective_games')
      .delete()
      .eq('id', gameId)
      .eq('user_id', userId);

    if (delErr) {
      throw new Error(`Falha ao excluir jogo no Supabase: ${delErr.message}`);
    }

    const state = await fetchFullDatabaseState(actor);
    const user = (state.users || []).find((u) => u.id === userId)!;
    return { status: 200 as const, ok: true, user, state };
  });
}

export async function updateUserSupabase(
  userId: string,
  body: any,
  actor: AuthenticatedActor
) {
  if (!isUuid(userId)) {
    return { status: 404 as const, error: 'Usuário não encontrado.' };
  }
  if (actor.id !== userId && actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Você só pode editar seu próprio perfil.' };
  }

  return withUserWriteLock(userId, async () => {
    const sb = getSupabaseAdmin();
    const { data: current, error: findErr } = await sb
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (findErr) throw new Error(findErr.message);
    if (!current) {
      return { status: 404 as const, error: 'Usuário não encontrado.' };
    }

    const updatedName = body.name ? String(body.name).trim() : current.name;
    const initials = computeInitials(updatedName, current.avatar_initials || 'US');

    const profilePatch: Record<string, any> = {
      name: updatedName,
      avatar_initials: initials,
    };
    if (body.username !== undefined) profilePatch.username = body.username || null;
    if (body.whatsapp !== undefined) profilePatch.whatsapp = String(body.whatsapp || '').trim();
    if (body.cpf !== undefined) profilePatch.cpf = String(body.cpf || '').trim() || null;
    if (body.email !== undefined) profilePatch.email = String(body.email || '').trim().toLowerCase();
    if (body.companyName !== undefined) profilePatch.company_name = String(body.companyName || '').trim();
    if (body.jobTitle !== undefined) profilePatch.job_title = String(body.jobTitle || 'Usuário').trim();
    if (body.pixKey !== undefined) profilePatch.pix_key = String(body.pixKey || '').trim();
    if (body.monthlySpendingLimit !== undefined) {
      profilePatch.monthly_spending_limit = Math.max(0, Number(body.monthlySpendingLimit) || 0);
    }
    if (Array.isArray(body.favoriteLotteries)) {
      profilePatch.favorite_lotteries = body.favoriteLotteries;
    }

    const { error: updErr } = await sb.from('profiles').update(profilePatch).eq('id', userId);
    if (updErr) throw new Error(updErr.message);

    // Sync favoriteNumbers (supports both canonical favoriteNumbers and legacy favoriteNumbersByLottery)
    const favNumsPayload = body.favoriteNumbers ?? body.favoriteNumbersByLottery;
    if (favNumsPayload && typeof favNumsPayload === 'object') {
      const entries = Object.entries(favNumsPayload);
      for (const [lotType, nums] of entries) {
        if (lotType in LOTTERY_CONFIGS && Array.isArray(nums)) {
          const { error: fnErr } = await sb.from('user_favorite_numbers').upsert(
            {
              user_id: userId,
              lottery_type: lotType,
              numbers: nums.map(Number),
            },
            { onConflict: 'user_id,lottery_type' }
          );
          if (fnErr) throw new Error(`Falha ao salvar dezenas favoritas: ${fnErr.message}`);
        }
      }
    }

    // Sync favoriteGames (NON-DESTRUCTIVE: upsert first, then delete only removed IDs)
    if (Array.isArray(body.favoriteGames)) {
      const { data: existingFavs, error: existingFavErr } = await sb
        .from('user_favorite_games')
        .select('id')
        .eq('user_id', userId);
      if (existingFavErr) throw new Error(existingFavErr.message);

      const rows = body.favoriteGames
        .filter((g: any) => Array.isArray(g?.numbers) && g.numbers.length > 0)
        .map((g: any) => ({
          id: isUuid(g.id) ? String(g.id).trim() : crypto.randomUUID(),
          user_id: userId,
          label: String(g.label || 'Jogo Favorito').trim().slice(0, 140),
          lottery_type: g.lotteryType in LOTTERY_CONFIGS ? g.lotteryType : 'MEGA_SENA',
          numbers: g.numbers.map(Number),
        }));

      if (rows.length > 0) {
        const { error: fgErr } = await sb
          .from('user_favorite_games')
          .upsert(rows, { onConflict: 'id' });
        if (fgErr) throw new Error(`Falha ao salvar jogos favoritos: ${fgErr.message}`);
      }

      const keepIds = new Set(rows.map((r: { id: string }) => r.id));
      const idsToDelete = (existingFavs || [])
        .map((r: any) => r.id)
        .filter((id: string) => !keepIds.has(id));
      if (idsToDelete.length > 0) {
        const { error: delFavErr } = await sb
          .from('user_favorite_games')
          .delete()
          .eq('user_id', userId)
          .in('id', idsToDelete);
        if (delFavErr) throw new Error(delFavErr.message);
      }
    }

    // Sync effectiveGames (NON-DESTRUCTIVE: upsert first, then delete only removed IDs)
    if (Array.isArray(body.effectiveGames)) {
      const { data: existingEffs, error: existingEffErr } = await sb
        .from('user_effective_games')
        .select('id')
        .eq('user_id', userId);
      if (existingEffErr) throw new Error(existingEffErr.message);

      const rows = body.effectiveGames
        .map((g: any) => sanitizeEffectiveGameRow(g, userId))
        .filter((r: any): r is NonNullable<typeof r> => r !== null);

      if (rows.length > 0) {
        const { error: egErr } = await sb
          .from('user_effective_games')
          .upsert(rows, { onConflict: 'id' });
        if (egErr) throw new Error(`Falha ao salvar Meus Jogos no Supabase: ${egErr.message}`);
      }

      const keepIds = new Set(rows.map((r: { id: string }) => r.id));
      const idsToDelete = (existingEffs || [])
        .map((r: any) => r.id)
        .filter((id: string) => !keepIds.has(id));
      if (idsToDelete.length > 0) {
        const { error: delEffErr } = await sb
          .from('user_effective_games')
          .delete()
          .eq('user_id', userId)
          .in('id', idsToDelete);
        if (delEffErr) throw new Error(delEffErr.message);
      }
    }

    // Sync participant details for this user
    await sb
      .from('pool_participants')
      .update({
        name: updatedName,
        email: profilePatch.email ?? current.email,
        whatsapp: profilePatch.whatsapp ?? current.whatsapp,
        department: profilePatch.job_title ?? current.job_title,
        pix_key: profilePatch.pix_key ?? current.pix_key,
      })
      .eq('user_id', userId);

    const state = await fetchFullDatabaseState(actor);
    const user = (state.users || []).find((u) => u.id === userId)!;
    return { status: 200 as const, user, state };
  });
}

export async function createCompanyAndPoolSupabase(
  body: any,
  actor: AuthenticatedActor
) {
  const {
    name,
    cnpj,
    segment,
    logoColor,
    logoUrl,
    managerName,
    managerRole,
    managerPixKey,
    managerCpf,
    managerEmail,
    managerWhatsapp,
    asaasWalletId,
    cityState,
    poolTitle,
    lotteryType,
    contestMode,
    contestNumber,
    quotaValue,
    maxTargetAmount,
    endDate,
  } = body;

  const sb = getSupabaseAdmin();

  // Strictly bind creator to the verified authenticated user (no random fallback)
  const { data: creatorProfile } = await sb
    .from('profiles')
    .select('*')
    .eq('id', actor.id)
    .maybeSingle();

  if (!creatorProfile) {
    return {
      status: 401 as const,
      error: 'Perfil autenticado não localizado. Faça login novamente.',
    };
  }

  const resolvedName = String(name || poolTitle || 'Novo Bolão').trim();
  const initials = computeInitials(resolvedName, 'BL');
  const tenantSlug = `${resolvedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'bolao'}-${Date.now().toString(36).slice(-5)}`;
  const wallet =
    asaasWalletId && String(asaasWalletId).trim()
      ? String(asaasWalletId).trim()
      : `wal_asaas_${initials.toLowerCase()}_${Math.floor(100000 + Math.random() * 900000)}`;

  const resolvedManagerName = String(
    managerName || creatorProfile.name || 'Organizador'
  ).trim();
  const resolvedPixKey = String(managerPixKey || creatorProfile.pix_key || '').trim();
  const resolvedManagerCpfRaw = String(managerCpf || creatorProfile.cpf || '').trim();
  const resolvedManagerCpfDigits = sanitizeDigits(resolvedManagerCpfRaw);

  if (resolvedManagerCpfDigits.length !== 11) {
    return {
      status: 400 as const,
      error: 'Informe um CPF válido (11 dígitos) do organizador para criar o bolão e habilitar cobranças no Asaas.',
    };
  }

  // Persist organizer CPF / Pix Key onto profile if not yet saved
  const profileUpdates: Record<string, string> = {};
  if (sanitizeDigits(creatorProfile.cpf).length !== 11) {
    profileUpdates.cpf = resolvedManagerCpfRaw;
  }
  if (!String(creatorProfile.pix_key || '').trim() && resolvedPixKey) {
    profileUpdates.pix_key = resolvedPixKey;
  }
  if (Object.keys(profileUpdates).length > 0) {
    await sb.from('profiles').update(profileUpdates).eq('id', creatorProfile.id);
  }

  // Upload logo DataURL to Supabase Storage bucket `pool-logos` (zero base64 in DB, raster only)
  let uploadedLogo: { publicUrl?: string; storagePath?: string } = {};
  try {
    uploadedLogo = await uploadLogoIfDataUrl({
      logoUrl,
      ownerUserId: creatorProfile.id,
    });
  } catch (err: any) {
    return { status: 400 as const, error: err?.message || 'Formato de logotipo inválido.' };
  }

  const { data: compRow, error: compErr } = await sb
    .from('companies')
    .insert({
      tenant_slug: tenantSlug,
      owner_user_id: creatorProfile.id,
      name: resolvedName,
      cnpj: String(cnpj || '00.000.000/0001-00').trim(),
      segment: segment !== undefined ? String(segment).trim() : '',
      logo_initials: initials,
      logo_color: logoColor || '#005CA9',
      logo_url: uploadedLogo.publicUrl || null,
      manager_name: resolvedManagerName,
      manager_role: String(managerRole || creatorProfile.job_title || 'Coordenador').trim(),
      manager_pix_key: resolvedPixKey,
      manager_cpf: resolvedManagerCpfRaw,
      manager_email: String(managerEmail || creatorProfile.email || '').trim(),
      manager_whatsapp: String(managerWhatsapp || creatorProfile.whatsapp || '').trim(),
      asaas_wallet_id: wallet,
      city_state: String(cityState || 'São Paulo - SP').trim(),
    })
    .select('*')
    .single();

  if (compErr || !compRow) {
    throw new Error(compErr?.message || 'Erro ao criar grupo do bolão.');
  }

  const { data: settingsRow } = await sb
    .from('platform_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle();

  const resolvedPaymentMode: PoolPaymentMode =
    body.paymentMode === 'DIRECT_PIX' ? 'DIRECT_PIX' : 'ASAAS_AUTO';

  // Check if organizer already has an active VIP/Pro commercial plan or prepaid pool credits
  let existingProPlan: CommercialPlan = 'STANDARD';
  let creditSourceCompanyId: string | null = null;
  let customActivationFeeOverride: number | null = null;
  let customAppFeeOverride: number | null = null;
  try {
    const { data: ownerCompanies } = await sb
      .from('companies')
      .select('id, commercial_plan, pool_credits_remaining, custom_activation_fee, custom_app_fee_fixed')
      .eq('owner_user_id', creatorProfile.id);
    for (const oc of ownerCompanies || []) {
      if (oc.id === compRow.id) continue;
      if (oc.commercial_plan === 'VIP_WAIVED' || oc.commercial_plan === 'PROMOTER_PRO_MONTHLY') {
        existingProPlan = oc.commercial_plan as CommercialPlan;
      }
      if (Number(oc.pool_credits_remaining || 0) > 0 && !creditSourceCompanyId) {
        creditSourceCompanyId = oc.id;
      }
      if (oc.custom_activation_fee !== null && oc.custom_activation_fee !== undefined) {
        customActivationFeeOverride = Number(oc.custom_activation_fee);
      }
      if (oc.custom_app_fee_fixed !== null && oc.custom_app_fee_fixed !== undefined) {
        customAppFeeOverride = Number(oc.custom_app_fee_fixed);
      }
    }
  } catch {
    // Columns may not exist before ERP v2 SQL migration
  }

  const baseActivationFee =
    customActivationFeeOverride !== null
      ? Math.max(0, customActivationFeeOverride)
      : Math.max(0, Number(settingsRow?.direct_pool_activation_fee ?? 10.0));

  const isActivationWaived =
    resolvedPaymentMode === 'DIRECT_PIX' &&
    (existingProPlan === 'VIP_WAIVED' ||
      existingProPlan === 'PROMOTER_PRO_MONTHLY' ||
      Boolean(creditSourceCompanyId));

  const activationFeeAmount =
    resolvedPaymentMode === 'DIRECT_PIX'
      ? isActivationWaived
        ? 0
        : baseActivationFee
      : 0;
  let activationStatus: 'PENDING' | 'PAID' | 'WAIVED' =
    resolvedPaymentMode === 'DIRECT_PIX'
      ? isActivationWaived
        ? 'WAIVED'
        : activationFeeAmount > 0
          ? 'PENDING'
          : 'PAID'
      : 'PAID';
  let activationAsaasPaymentId: string | null = null;
  let activationPixPayload: string | null = null;

  if (isActivationWaived && creditSourceCompanyId && existingProPlan === 'STANDARD') {
    try {
      const { data: srcComp } = await sb
        .from('companies')
        .select('pool_credits_remaining')
        .eq('id', creditSourceCompanyId)
        .maybeSingle();
      const rem = Math.max(0, Number(srcComp?.pool_credits_remaining || 0) - 1);
      await sb
        .from('companies')
        .update({ pool_credits_remaining: rem })
        .eq('id', creditSourceCompanyId);
    } catch {
      // Non-fatal
    }
  }

  if (resolvedPaymentMode === 'DIRECT_PIX' && activationFeeAmount > 0) {
    activationAsaasPaymentId = `pay_asaas_act_${Math.floor(100000000 + Math.random() * 900000000)}`;
    activationPixPayload = `00020126580014BR.GOV.BCB.PIX0136asaas-ativacao-${initials.toLowerCase()}-${activationAsaasPaymentId}520400005303986540${String(activationFeeAmount.toFixed(2)).length}${activationFeeAmount.toFixed(2)}5802BR5920BOLAO ATIVACAO 30D6009SAO PAULO62070503***6304${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    if (isAsaasConfigured()) {
      try {
        const customerId = await ensureAsaasCustomer({
          name: resolvedManagerName,
          cpfCnpj: resolvedManagerCpfRaw,
          email: String(managerEmail || creatorProfile.email || '').trim() || undefined,
          mobilePhone: String(managerWhatsapp || creatorProfile.whatsapp || '').trim() || undefined,
        });
        if (customerId) {
          const liveAct = await createAsaasPixPayment({
            customerId,
            value: activationFeeAmount,
            dueDate: new Date().toISOString().slice(0, 10),
            description: `Taxa única de ativação (30 dias) — ${resolvedName}`,
            externalReference: `pool_activation_${compRow.id}`,
            netPoolAmount: 0,
            feePercent: 100,
          });
          if (liveAct?.paymentId) {
            activationAsaasPaymentId = liveAct.paymentId;
            if (liveAct.pixQrCodePayload) {
              activationPixPayload = liveAct.pixQrCodePayload;
            }
          }
        }
      } catch {
        // Keep graceful local activation Pix payload if Asaas Sandbox rejects test CPF
      }
    }
  }

  const parsedQuota = Math.max(1, Number(quotaValue) || 100);
  const rawMaxTarget = maxTargetAmount !== undefined ? Number(maxTargetAmount) : 0;
  const parsedMaxTarget = Number.isFinite(rawMaxTarget) && rawMaxTarget > 0 ? rawMaxTarget : 0;
  const resolvedCollectionMode = parsedMaxTarget > 0 ? 'MAX_TARGET' : 'FIXED_QUOTA';
  const maxQuotas =
    parsedMaxTarget > 0 ? Math.max(1, Math.floor(parsedMaxTarget / parsedQuota)) : 9999;

  const resolvedLottery: LotteryType =
    lotteryType && lotteryType in LOTTERY_CONFIGS ? (lotteryType as LotteryType) : 'MEGA_SENA';
  const resolvedContestMode = contestMode === 'SPECIAL' ? 'SPECIAL' : 'REGULAR';
  const initialLifecycleStage: PoolLifecycleStage =
    resolvedPaymentMode === 'DIRECT_PIX' && activationStatus === 'PENDING'
      ? 'AWAITING_ACTIVATION'
      : 'OPEN';
  const snapshotAppFee =
    customAppFeeOverride !== null
      ? Math.max(0, customAppFeeOverride)
      : Math.max(0, Number(settingsRow?.asaas_app_fee_fixed ?? 0.5));
  const snapshotGatewayFee = Math.max(0, Number(settingsRow?.asaas_gateway_fee_fixed ?? 1.99));

  const basePoolInsert = {
    company_id: compRow.id,
    creator_user_id: creatorProfile.id,
    category: 'PRIVATE_USER',
    visibility: 'PUBLIC',
    title: String(poolTitle || `Bolão — ${resolvedName}`).trim(),
    lottery_type: resolvedLottery,
    contest_mode: resolvedContestMode,
    contest_number: String(contestNumber || '2950').trim(),
    collection_mode: resolvedCollectionMode,
    quota_value: parsedQuota,
    max_target_amount: parsedMaxTarget,
    max_quotas: maxQuotas,
    platform_fee_percent: Number(settingsRow?.default_platform_fee_percent ?? 3.5),
    start_date: new Date().toISOString(),
    end_date: endDate || '2026-12-31T16:00:00-03:00',
    status: 'OPEN',
    official_receipt_code: `CX-2026-${initials}-${Math.floor(10000 + Math.random() * 90000)}`,
    drawn_numbers: [],
    prize_total_amount: 0,
  };

  const dualPaymentInsert = {
    ...basePoolInsert,
    payment_mode: resolvedPaymentMode,
    activation_fee_amount: activationFeeAmount,
    activation_status: activationStatus,
    activation_asaas_payment_id: activationAsaasPaymentId,
    activation_pix_payload: activationPixPayload,
    organizer_payout_status: 'PENDING',
  };

  let { data: poolRow, error: poolErr } = await sb
    .from('pools')
    .insert({
      ...dualPaymentInsert,
      lifecycle_stage: initialLifecycleStage,
      fiduciary_accepted_at: body.fiduciaryAccepted ? new Date().toISOString() : null,
      snapshot_app_fee_fixed: snapshotAppFee,
      snapshot_gateway_fee_fixed: snapshotGatewayFee,
      snapshot_activation_fee: activationFeeAmount,
    })
    .select('*')
    .single();

  if (poolErr && /column .* does not exist/i.test(poolErr.message || '')) {
    const dualFallback = await sb.from('pools').insert(dualPaymentInsert).select('*').single();
    poolRow = dualFallback.data;
    poolErr = dualFallback.error;
    if (poolErr && /column .* does not exist/i.test(poolErr.message || '')) {
      const baseFallback = await sb.from('pools').insert(basePoolInsert).select('*').single();
      poolRow = baseFallback.data;
      poolErr = baseFallback.error;
    }
  }

  if (poolErr || !poolRow) {
    throw new Error(poolErr?.message || 'Erro ao criar bolão.');
  }

  // Create dedicated private_pool record (trigger auto-adds creator as OWNER in private_pool_members)
  await sb.from('private_pools').insert({
    pool_id: poolRow.id,
    owner_user_id: creatorProfile.id,
    organizer_pix_key: resolvedPixKey,
    organizer_asaas_wallet_id: wallet,
  });

  // Update auto-created pool_branding_layouts with chosen logo and primary color
  await sb
    .from('pool_branding_layouts')
    .update({
      logo_url: uploadedLogo.publicUrl || null,
      logo_storage_path: uploadedLogo.storagePath || null,
      logo_initials: initials,
      primary_color: logoColor || '#005CA9',
    })
    .eq('pool_id', poolRow.id);

  // Link uploaded asset to pool_id if present
  if (uploadedLogo.storagePath) {
    await sb
      .from('pool_logo_assets')
      .update({ pool_id: poolRow.id })
      .eq('storage_path', uploadedLogo.storagePath);
  }

  await sb.from('audit_logs').insert({
    company_id: compRow.id,
    pool_id: poolRow.id,
    actor_user_id: creatorProfile.id,
    action_type: 'PRIVATE_POOL_CREATED',
    actor_name: `${resolvedManagerName} (${compRow.manager_role})`,
    description: `Bolão "${poolRow.title}" criado por ${resolvedManagerName}.`,
    integrity_hash: createHash(compRow.id + poolRow.id),
  });

  const state = await fetchFullDatabaseState(actor);
  const company = state.companies.find((c) => c.id === compRow.id)!;
  const pool = state.pools.find((p) => p.id === poolRow.id)!;
  return { status: 200 as const, company, pool, state };
}

export async function updatePoolSupabase(
  poolId: string,
  body: any,
  actor: AuthenticatedActor
) {
  if (!isUuid(poolId)) {
    return { status: 404 as const, error: 'Bolão não encontrado.' };
  }

  const sb = getSupabaseAdmin();
  const { data: current, error: findErr } = await sb
    .from('pools')
    .select('*')
    .eq('id', poolId)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!current) {
    return { status: 404 as const, error: 'Bolão não encontrado.' };
  }

  const allowed = await isPoolOrganizerOrAdmin(poolId, actor);
  if (!allowed) {
    return {
      status: 403 as const,
      error: 'Somente o organizador deste bolão ou um administrador pode alterar suas regras.',
    };
  }

  const nextQuota = Math.max(1, Number(body.quotaValue ?? current.quota_value) || 100);
  const nextMaxTarget =
    body.maxTargetAmount !== undefined
      ? Math.max(0, Number(body.maxTargetAmount) || 0)
      : Number(current.max_target_amount || 0);
  const nextCollectionMode = nextMaxTarget > 0 ? 'MAX_TARGET' : 'FIXED_QUOTA';
  const nextMaxQuotas =
    nextMaxTarget > 0 ? Math.max(1, Math.floor(nextMaxTarget / nextQuota)) : 9999;

  const { data: confirmedPurchases } = await sb
    .from('quota_purchases')
    .select('total_amount')
    .eq('pool_id', poolId)
    .eq('payment_status', 'CONFIRMED');

  const confirmedSum = (confirmedPurchases || []).reduce(
    (acc: number, row: any) => acc + Number(row.total_amount || 0),
    0
  );

  const nextEndDate = body.endDate || current.end_date;
  const isPastDeadline = new Date(nextEndDate).getTime() <= Date.now();
  const isTargetReached = nextMaxTarget > 0 && confirmedSum >= nextMaxTarget;

  const nextStatus =
    current.status === 'DRAWN'
      ? current.status
      : isTargetReached || isPastDeadline
      ? 'CLOSED'
      : 'OPEN';

  const patch: Record<string, any> = {
    collection_mode: nextCollectionMode,
    quota_value: nextQuota,
    max_target_amount: nextMaxTarget,
    max_quotas: nextMaxQuotas,
    end_date: nextEndDate,
    status: nextStatus,
  };
  if (body.title !== undefined) patch.title = String(body.title).trim();
  if (body.lotteryType !== undefined && body.lotteryType in LOTTERY_CONFIGS) {
    patch.lottery_type = body.lotteryType;
  }
  if (body.contestMode === 'SPECIAL' || body.contestMode === 'REGULAR') {
    patch.contest_mode = body.contestMode;
  }
  if (body.contestNumber !== undefined) patch.contest_number = String(body.contestNumber).trim();
  if (Array.isArray(body.drawnNumbers)) patch.drawn_numbers = body.drawnNumbers.map(Number);
  if (body.prizeTotalAmount !== undefined) {
    patch.prize_total_amount = Math.max(0, Number(body.prizeTotalAmount) || 0);
  }

  const { error: updErr } = await sb.from('pools').update(patch).eq('id', poolId);
  if (updErr) throw new Error(updErr.message);

  await sb.from('audit_logs').insert({
    company_id: current.company_id,
    pool_id: poolId,
    actor_user_id: actor.id,
    action_type: 'RESULT_AUDITED',
    actor_name: actor.name || 'Gestor do Bolão',
    description: `Parâmetros/Concurso do bolão "${patch.title || current.title}" atualizados. Cota: R$ ${nextQuota.toFixed(2)}.`,
    integrity_hash: createHash(poolId + JSON.stringify(body)),
  });

  const state = await fetchFullDatabaseState(actor);
  const pool = state.pools.find((p) => p.id === poolId)!;
  return { status: 200 as const, pool, state };
}

export async function registerParticipantSupabase(
  body: any,
  actor: AuthenticatedActor
) {
  const { companyId, poolId, name, cpf, email, whatsapp, department, pixKey, registeredBy } = body;
  if (!companyId || !poolId || !name || !cpf) {
    return { status: 400 as const, error: 'Nome, CPF e empresa são obrigatórios.' };
  }
  if (!isUuid(poolId)) {
    return { status: 404 as const, error: 'Bolão não encontrado.' };
  }

  const sb = getSupabaseAdmin();
  const cleanDigits = sanitizeDigits(cpf);

  const { data: existingList } = await sb
    .from('pool_participants')
    .select('*')
    .eq('pool_id', poolId);

  const existing = (existingList || []).find((p: any) =>
    cleanDigits.length >= 6
      ? sanitizeDigits(p.cpf) === cleanDigits
      : String(p.cpf).trim() === String(cpf).trim()
  );

  if (existing) {
    const state = await fetchFullDatabaseState(actor);
    const participant = state.participants.find((p) => p.id === existing.id)!;
    return { status: 200 as const, participant, state };
  }

  // Try matching an existing profile by CPF or email
  const matchedProfile =
    cleanDigits.length >= 11 ? await findProfileByIdentifier(cpf).catch(() => null) : null;

  const { data: inserted, error } = await sb
    .from('pool_participants')
    .insert({
      pool_id: poolId,
      company_id: isUuid(companyId) ? companyId : null,
      user_id: matchedProfile?.id || (registeredBy === 'SELF' ? actor.id : null),
      name: String(name).trim(),
      cpf: String(cpf).trim(),
      email: String(email || '').trim(),
      whatsapp: String(whatsapp || '').trim(),
      department: String(department || 'Geral').trim(),
      pix_key: String(pixKey || '').trim(),
      registered_by: registeredBy === 'MANAGER' ? 'MANAGER' : 'SELF',
    })
    .select('*')
    .single();

  if (error || !inserted) throw new Error(error?.message || 'Erro ao cadastrar participante.');

  await sb.from('audit_logs').insert({
    company_id: isUuid(companyId) ? companyId : null,
    pool_id: poolId,
    actor_user_id: actor.id,
    action_type: 'PARTICIPANT_REGISTERED',
    actor_name: registeredBy === 'MANAGER' ? actor.name || 'Gestor do Bolão' : inserted.name,
    description: `Participante cadastrado (${inserted.department}).`,
    integrity_hash: createHash(inserted.id),
  });

  const state = await fetchFullDatabaseState(actor);
  const participant = state.participants.find((p) => p.id === inserted.id)!;
  return { status: 200 as const, participant, state };
}

export async function createPixPurchaseSupabase(
  body: any,
  actor: AuthenticatedActor
) {
  const {
    poolId,
    companyId,
    participantName,
    participantCpf,
    participantEmail,
    participantWhatsapp,
    participantDepartment,
    participantPixKey,
    quotasCount,
    autoConfirmNow,
  } = body;

  if (!isUuid(poolId) || !isUuid(companyId)) {
    return { status: 404 as const, error: 'Empresa ou Bolão não encontrado.' };
  }

  const sb = getSupabaseAdmin();
  const [{ data: pool }, { data: company }] = await Promise.all([
    sb.from('pools').select('*').eq('id', poolId).maybeSingle(),
    sb.from('companies').select('*').eq('id', companyId).maybeSingle(),
  ]);

  if (!pool || !company) {
    return { status: 404 as const, error: 'Empresa ou Bolão não encontrado.' };
  }

  // Only pool organizer or SUPER_ADMIN can auto-confirm a payment directly
  const canAutoConfirm = Boolean(autoConfirmNow) && (await isPoolOrganizerOrAdmin(poolId, actor));

  const { data: settingsRow } = await sb
    .from('platform_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle();

  const poolPaymentMode: PoolPaymentMode =
    pool.payment_mode === 'DIRECT_PIX' ? 'DIRECT_PIX' : 'ASAAS_AUTO';

  const count = Math.max(1, Math.min(1000, Math.floor(Number(quotasCount) || 1)));
  const unitQuotaValue = Number(pool.quota_value);
  const quotasSubtotal = Number((count * unitQuotaValue).toFixed(2));

  let feePercent = 0;
  let platformFeeAmount = 0;
  let gatewayFeeAmount = 0;
  let netPoolAmount = quotasSubtotal;
  let totalAmount = quotasSubtotal;

  if (poolPaymentMode === 'ASAAS_AUTO') {
    const appFeeFixed = Math.max(
      0,
      Number(
        pool.snapshot_app_fee_fixed ??
          company.custom_app_fee_fixed ??
          settingsRow?.asaas_app_fee_fixed ??
          0.5
      )
    );
    const gatewayFeeFixed = Math.max(
      0,
      Number(pool.snapshot_gateway_fee_fixed ?? settingsRow?.asaas_gateway_fee_fixed ?? 1.99)
    );
    platformFeeAmount = Number(appFeeFixed.toFixed(2));
    gatewayFeeAmount = Number(gatewayFeeFixed.toFixed(2));
    // 100% of quotasSubtotal goes to the pool; app fee + Asaas Pix fee are added transparently
    netPoolAmount = quotasSubtotal;
    totalAmount = Number((quotasSubtotal + platformFeeAmount + gatewayFeeAmount).toFixed(2));
    feePercent =
      totalAmount > 0 ? Number(((platformFeeAmount / totalAmount) * 100).toFixed(2)) : 0;
  }

  // Ensure participant CPF is present when ASAAS_AUTO (Asaas requires payer cpfCnpj)
  const { data: actorProfile } = await sb
    .from('profiles')
    .select('id, cpf, pix_key')
    .eq('id', actor.id)
    .maybeSingle();

  const rawProvidedCpf = String(participantCpf || actorProfile?.cpf || '').trim();
  const cleanDigits = sanitizeDigits(rawProvidedCpf);

  if (poolPaymentMode === 'ASAAS_AUTO' && cleanDigits.length !== 11) {
    return {
      status: 400 as const,
      error: 'Informe seu CPF (11 dígitos) para gerar a cobrança Pix no Asaas.',
    };
  }

  const resolvedParticipantCpf =
    cleanDigits.length === 11 ? rawProvidedCpf : `SEM-CPF-${actor.id.slice(0, 8)}`;

  if (actorProfile && cleanDigits.length === 11 && sanitizeDigits(actorProfile.cpf).length !== 11) {
    await sb.from('profiles').update({ cpf: resolvedParticipantCpf }).eq('id', actor.id);
  }

  // Ensure participant exists
  const { data: existingParts } = await sb
    .from('pool_participants')
    .select('*')
    .eq('pool_id', poolId);
  let participant = (existingParts || []).find(
    (p: any) =>
      (cleanDigits.length === 11 && sanitizeDigits(p.cpf) === cleanDigits) ||
      (p.user_id && p.user_id === actor.id)
  );

  const matchedProfile = await findProfileByIdentifier(
    cleanDigits.length === 11 ? resolvedParticipantCpf : participantEmail || ''
  ).catch(() => null);

  if (!participant) {
    const { data: newPart, error: partErr } = await sb
      .from('pool_participants')
      .insert({
        pool_id: poolId,
        company_id: companyId,
        user_id: matchedProfile?.id || actor.id,
        name: String(participantName).trim(),
        cpf: resolvedParticipantCpf,
        email: String(participantEmail || '').trim(),
        whatsapp: String(participantWhatsapp || '').trim(),
        department: String(participantDepartment || 'Participante').trim(),
        pix_key: String(participantPixKey || '').trim(),
        registered_by: 'SELF',
      })
      .select('*')
      .single();
    if (partErr || !newPart) throw new Error(partErr?.message || 'Erro ao registrar participante.');
    participant = newPart;
  } else if (cleanDigits.length === 11 && sanitizeDigits(participant.cpf).length !== 11) {
    const { data: updatedPart } = await sb
      .from('pool_participants')
      .update({ cpf: resolvedParticipantCpf })
      .eq('id', participant.id)
      .select('*')
      .maybeSingle();
    if (updatedPart) participant = updatedPart;
  }

  const asaasSplitPayload = {
    billingType: 'PIX',
    value: totalAmount,
    dueDate: String(pool.end_date).slice(0, 10),
    description: `${pool.title} - ${count} cota(s) - ${company.name}`,
    externalReference: `${pool.id}_${participant.id}_${Date.now()}`,
    split:
      poolPaymentMode === 'ASAAS_AUTO'
        ? [
            {
              walletId: company.asaas_wallet_id,
              fixedValue: netPoolAmount,
              percentualValue: Number((100 - feePercent).toFixed(2)),
              description: `Repasse Automático Bolão ${company.name}`,
            },
          ]
        : [],
  };

  let asaasPaymentId =
    poolPaymentMode === 'DIRECT_PIX'
      ? `direct_pix_${Math.floor(100000000 + Math.random() * 900000000)}`
      : `pay_asaas_pix_${Math.floor(100000000 + Math.random() * 900000000)}`;
  let pixQrCodePayload =
    poolPaymentMode === 'DIRECT_PIX'
      ? String(company.manager_pix_key || company.manager_cpf || '').trim()
      : `00020126580014BR.GOV.BCB.PIX0136asaas-split-${String(company.logo_initials || 'bl').toLowerCase()}-${asaasPaymentId}520400005303986540${String(totalAmount.toFixed(2)).length}${totalAmount.toFixed(2)}5802BR5920BOLAO LOTERIAS SPLIT6009SAO PAULO62070503***6304${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  if (poolPaymentMode === 'ASAAS_AUTO' && isAsaasConfigured()) {
    try {
      const customerId = await ensureAsaasCustomer({
        name: participant.name,
        cpfCnpj: participant.cpf,
        email: participant.email || undefined,
        mobilePhone: participant.whatsapp || undefined,
      });
      if (customerId) {
        const livePix = await createAsaasPixPayment({
          customerId,
          value: totalAmount,
          dueDate: String(pool.end_date).slice(0, 10),
          description: asaasSplitPayload.description,
          externalReference: asaasSplitPayload.externalReference,
          organizerWalletId: company.asaas_wallet_id || undefined,
          netPoolAmount,
          feePercent,
        });
        if (livePix?.paymentId) {
          asaasPaymentId = livePix.paymentId;
          if (livePix.pixQrCodePayload) {
            pixQrCodePayload = livePix.pixQrCodePayload;
          }
        }
      }
    } catch {
      // Keep graceful local payment reference if Asaas Sandbox rejects invalid test CPF
    }
  }

  const couponHash = `LCX-2026-${company.logo_initials || 'BL'}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const paymentStatus = canAutoConfirm ? 'CONFIRMED' : 'PENDING';

  const basePurchaseInsert = {
    pool_id: poolId,
    company_id: companyId,
    participant_id: participant.id,
    buyer_user_id: participant.user_id || matchedProfile?.id || actor.id,
    participant_name: participant.name,
    participant_cpf: participant.cpf,
    participant_email: participant.email || '',
    participant_whatsapp: participant.whatsapp || '',
    participant_role: participant.department || '',
    participant_pix_key: participant.pix_key || '',
    quotas_count: count,
    unit_quota_value: unitQuotaValue,
    total_amount: totalAmount,
    platform_fee_percent: feePercent,
    platform_fee_amount: platformFeeAmount,
    net_pool_amount: netPoolAmount,
    organizer_wallet_id: company.asaas_wallet_id || '',
    asaas_payment_id: asaasPaymentId,
    pix_qr_code_payload: pixQrCodePayload,
    payment_status: paymentStatus,
    coupon_hash: couponHash,
    paid_at: canAutoConfirm ? nowIso : null,
  };

  let { data: insertedPurchase, error: purErr } = await sb
    .from('quota_purchases')
    .insert({
      ...basePurchaseInsert,
      gateway_fee_amount: gatewayFeeAmount,
    })
    .select('*')
    .single();

  if (purErr && /column .* does not exist/i.test(purErr.message || '')) {
    const fallbackPur = await sb
      .from('quota_purchases')
      .insert(basePurchaseInsert)
      .select('*')
      .single();
    insertedPurchase = fallbackPur.data;
    purErr = fallbackPur.error;
  }

  if (purErr || !insertedPurchase) {
    throw new Error(purErr?.message || 'Erro ao registrar compra de cota.');
  }

  if (canAutoConfirm && Number(pool.max_target_amount || 0) > 0) {
    const { data: confirmedRows } = await sb
      .from('quota_purchases')
      .select('total_amount')
      .eq('pool_id', poolId)
      .eq('payment_status', 'CONFIRMED');
    const confirmedTotal = (confirmedRows || []).reduce(
      (acc: number, r: any) => acc + Number(r.total_amount || 0),
      0
    );
    if (confirmedTotal >= Number(pool.max_target_amount)) {
      await sb.from('pools').update({ status: 'CLOSED' }).eq('id', poolId);
    }
  }

  await sb.from('audit_logs').insert({
    company_id: companyId,
    pool_id: poolId,
    actor_user_id: actor.id,
    action_type: canAutoConfirm ? 'PIX_SPLIT_CONCILIATED' : 'PIX_GENERATED',
    actor_name: canAutoConfirm ? 'Asaas Webhook (Conciliação Automática)' : participant.name,
    description: canAutoConfirm
      ? `Pix confirmado (${count} cota(s) - R$ ${totalAmount.toFixed(2)}). Split: R$ ${netPoolAmount.toFixed(2)} repassado + R$ ${platformFeeAmount.toFixed(2)} taxa (${feePercent}%).`
      : `Cobrança Pix gerada (${asaasPaymentId}) para ${count} cota(s) — R$ ${totalAmount.toFixed(2)}.`,
    integrity_hash: createHash(insertedPurchase.id + asaasPaymentId),
    amount: totalAmount,
  });

  if (canAutoConfirm) {
    await recordPurchaseLedgerSafe({
      purchaseId: insertedPurchase.id,
      poolId,
      companyId,
      totalAmount,
      netPoolAmount,
      appFeeAmount: platformFeeAmount,
      gatewayFeeAmount,
      isDirectPix: poolPaymentMode === 'DIRECT_PIX',
    });
  }

  const state = await fetchFullDatabaseState(actor);
  const purchase = state.purchases.find((p) => p.id === insertedPurchase.id)!;
  return { status: 200 as const, purchase, asaasSplitPayload, state };
}

export async function conciliatePixPurchaseSupabase(
  purchaseId: string,
  actor?: AuthenticatedActor
) {
  if (!isUuid(purchaseId)) {
    return { status: 404 as const, error: 'Cobrança Pix não encontrada.' };
  }

  const sb = getSupabaseAdmin();
  const { data: purchase, error: findErr } = await sb
    .from('quota_purchases')
    .select('*')
    .eq('id', purchaseId)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!purchase) {
    return { status: 404 as const, error: 'Cobrança Pix não encontrada.' };
  }

  // When invoked from user-facing endpoint (not verified Asaas webhook), enforce organizer/admin
  if (actor) {
    const allowed = await isPoolOrganizerOrAdmin(purchase.pool_id, actor);
    if (!allowed) {
      return {
        status: 403 as const,
        error: 'Somente o organizador do bolão ou o webhook oficial do Asaas pode conciliar pagamentos.',
      };
    }
  }

  const nowIso = new Date().toISOString();
  const { error: updErr } = await sb
    .from('quota_purchases')
    .update({ payment_status: 'CONFIRMED', paid_at: nowIso })
    .eq('id', purchaseId);

  if (updErr) throw new Error(updErr.message);

  const { data: pool } = await sb.from('pools').select('*').eq('id', purchase.pool_id).maybeSingle();
  if (pool && Number(pool.max_target_amount || 0) > 0) {
    const { data: confirmedRows } = await sb
      .from('quota_purchases')
      .select('total_amount')
      .eq('pool_id', pool.id)
      .eq('payment_status', 'CONFIRMED');
    const confirmedTotal = (confirmedRows || []).reduce(
      (acc: number, r: any) => acc + Number(r.total_amount || 0),
      0
    );
    if (confirmedTotal >= Number(pool.max_target_amount)) {
      await sb.from('pools').update({ status: 'CLOSED' }).eq('id', pool.id);
    }
  }

  await sb.from('audit_logs').insert({
    company_id: purchase.company_id,
    pool_id: purchase.pool_id,
    actor_user_id: actor?.id || null,
    action_type: 'PIX_SPLIT_CONCILIATED',
    actor_name: actor ? `${actor.name} (Conciliação)` : 'Asaas Webhook (PAYMENT_RECEIVED)',
    description: `Conciliação bancária imediata (${purchase.asaas_payment_id}). Split liquidado: R$ ${Number(purchase.net_pool_amount).toFixed(2)} + R$ ${Number(purchase.platform_fee_amount).toFixed(2)} taxa.`,
    integrity_hash: createHash(purchase.id + nowIso),
    amount: Number(purchase.total_amount),
  });

  // Append double-entry ledger entries (idempotent on reference_key)
  await recordPurchaseLedgerSafe({
    purchaseId: purchase.id,
    poolId: purchase.pool_id,
    companyId: purchase.company_id || undefined,
    totalAmount: Number(purchase.total_amount || 0),
    netPoolAmount: Number(purchase.net_pool_amount || 0),
    appFeeAmount: Number(purchase.platform_fee_amount || 0),
    gatewayFeeAmount: Number(purchase.gateway_fee_amount ?? 0),
    isDirectPix: pool?.payment_mode === 'DIRECT_PIX',
  });

  // Notify buyer in background via transactional outbox + Web Push
  if (purchase.buyer_user_id) {
    void enqueueNotificationOutboxSafe({
      eventType: 'quota.confirmed',
      targetUserId: purchase.buyer_user_id,
      targetPoolId: purchase.pool_id,
      title: 'Pagamento Pix confirmado!',
      body: `Suas ${purchase.quotas_count} cota(s) (${pool?.title || 'Bolão'}) foram conciliadas e seu cupom digital já está disponível.`,
      url: '/',
      sendImmediately: true,
    }).catch(() => {});
  }

  if (!actor) {
    return { status: 200 as const, purchase: null, state: null };
  }

  const state = await fetchFullDatabaseState(actor);
  const updated = state.purchases.find((p) => p.id === purchaseId)!;
  return { status: 200 as const, purchase: updated, state };
}

export async function handleAsaasWebhookEventSupabase(
  eventName: string,
  payment?: { id?: string; status?: string; value?: number }
) {
  const asaasPaymentId = String(payment?.id || '').trim();
  if (!asaasPaymentId) {
    return { handled: false, reason: 'missing_payment_id' };
  }

  const sb = getSupabaseAdmin();
  const { data: purchase, error: findErr } = await sb
    .from('quota_purchases')
    .select('*')
    .eq('asaas_payment_id', asaasPaymentId)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!purchase) {
    // Also check if payment belongs to a DIRECT_PIX pool activation fee
    try {
      const { data: actPool } = await sb
        .from('pools')
        .select('*')
        .eq('activation_asaas_payment_id', asaasPaymentId)
        .maybeSingle();
      if (actPool) {
        const normalizedActEvent = String(eventName || '').toUpperCase();
        if (normalizedActEvent === 'PAYMENT_RECEIVED' || normalizedActEvent === 'PAYMENT_CONFIRMED') {
          const { error: actUpdErr } = await sb
            .from('pools')
            .update({ activation_status: 'PAID', lifecycle_stage: 'OPEN' })
            .eq('id', actPool.id);
          if (actUpdErr && /column .* does not exist/i.test(actUpdErr.message || '')) {
            await sb.from('pools').update({ activation_status: 'PAID' }).eq('id', actPool.id);
          }
          await recordActivationLedgerSafe({
            poolId: actPool.id,
            companyId: actPool.company_id || undefined,
            poolTitle: actPool.title,
            activationFeeAmount: Number(actPool.activation_fee_amount || 0),
          });
          await sb.from('audit_logs').insert({
            company_id: actPool.company_id,
            pool_id: actPool.id,
            action_type: 'PIX_SPLIT_CONCILIATED',
            actor_name: 'Asaas Webhook (Ativação Bolão)',
            description: `Taxa única de ativação (30 dias) confirmada para "${actPool.title}" (${asaasPaymentId}).`,
            integrity_hash: createHash(actPool.id + asaasPaymentId),
            amount: Number(actPool.activation_fee_amount || 0),
          });
          if (actPool.creator_user_id) {
            void enqueueNotificationOutboxSafe({
              eventType: 'pool.activated',
              targetUserId: actPool.creator_user_id,
              targetPoolId: actPool.id,
              title: 'Bolão ativado!',
              body: `Sua taxa única foi confirmada. "${actPool.title}" está liberado com taxa ZERO nas cotas!`,
              url: '/',
              sendImmediately: true,
            }).catch(() => {});
          }
          return { handled: true, status: 'pool_activated', poolId: actPool.id };
        }
      }
    } catch {
      // activation column may not exist before running SQL migration
    }
    return { handled: false, reason: 'purchase_not_found' };
  }

  const normalizedEvent = String(eventName || '').toUpperCase();

  if (normalizedEvent === 'PAYMENT_RECEIVED' || normalizedEvent === 'PAYMENT_CONFIRMED') {
    if (purchase.payment_status === 'CONFIRMED') {
      return { handled: true, status: 'already_confirmed', purchaseId: purchase.id };
    }
    await conciliatePixPurchaseSupabase(purchase.id);
    return { handled: true, status: 'confirmed', purchaseId: purchase.id };
  }

  if (normalizedEvent === 'PAYMENT_REFUNDED') {
    await sb
      .from('quota_purchases')
      .update({ payment_status: 'REFUNDED' })
      .eq('id', purchase.id);
    await sb.from('audit_logs').insert({
      company_id: purchase.company_id,
      pool_id: purchase.pool_id,
      action_type: 'PIX_SPLIT_CONCILIATED',
      actor_name: 'Asaas Webhook (PAYMENT_REFUNDED)',
      description: `Estorno registrado pelo Asaas para a cobrança ${asaasPaymentId}.`,
      integrity_hash: createHash(purchase.id + 'REFUNDED'),
      amount: Number(purchase.total_amount),
    });
    return { handled: true, status: 'refunded', purchaseId: purchase.id };
  }

  if (normalizedEvent === 'PAYMENT_OVERDUE' || normalizedEvent === 'PAYMENT_DELETED') {
    await sb
      .from('quota_purchases')
      .update({ payment_status: 'OVERDUE' })
      .eq('id', purchase.id);
    return { handled: true, status: 'overdue', purchaseId: purchase.id };
  }

  return { handled: false, reason: 'ignored_event' };
}

export async function confirmPoolActivationSupabase(
  poolId: string,
  actor: AuthenticatedActor
) {
  if (!isUuid(poolId)) {
    return { status: 404 as const, error: 'Bolão não encontrado.' };
  }
  if (actor.role !== 'SUPER_ADMIN') {
    return {
      status: 403 as const,
      error: 'Somente o administrador (SUPER_ADMIN) ou o webhook Asaas pode confirmar a ativação.',
    };
  }
  const sb = getSupabaseAdmin();
  const { data: pool } = await sb.from('pools').select('*').eq('id', poolId).maybeSingle();
  if (!pool) return { status: 404 as const, error: 'Bolão não encontrado.' };

  let { error } = await sb
    .from('pools')
    .update({ activation_status: 'PAID', lifecycle_stage: 'OPEN' })
    .eq('id', poolId);
  if (error && /column .* does not exist/i.test(error.message || '')) {
    const fb = await sb.from('pools').update({ activation_status: 'PAID' }).eq('id', poolId);
    error = fb.error;
  }
  if (error && !/column .* does not exist/i.test(error.message || '')) {
    throw new Error(error.message);
  }

  await recordActivationLedgerSafe({
    poolId: pool.id,
    companyId: pool.company_id || undefined,
    poolTitle: pool.title,
    activationFeeAmount: Number(pool.activation_fee_amount || 0),
  });

  await sb.from('audit_logs').insert({
    company_id: pool.company_id,
    pool_id: pool.id,
    actor_user_id: actor.id,
    action_type: 'PIX_SPLIT_CONCILIATED',
    actor_name: `${actor.name} (Admin)`,
    description: `Ativação do bolão "${pool.title}" confirmada manualmente.`,
    integrity_hash: createHash(pool.id + 'ACTIVATED'),
    amount: Number(pool.activation_fee_amount || 0),
  });

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'POOL_ACTIVATION_CONFIRMED',
    entityType: 'pools',
    entityId: pool.id,
    metadata: { amount: Number(pool.activation_fee_amount || 0) },
  });

  const state = await fetchFullDatabaseState(actor);
  const updated = state.pools.find((p) => p.id === poolId)!;
  return { status: 200 as const, pool: updated, state };
}

export async function triggerOrganizerPayoutSupabase(
  poolId: string,
  actor: AuthenticatedActor
) {
  if (!isUuid(poolId)) {
    return { status: 404 as const, error: 'Bolão não encontrado.' };
  }

  const allowed = await isPoolOrganizerOrAdmin(poolId, actor);
  if (!allowed) {
    return {
      status: 403 as const,
      error: 'Somente o organizador do bolão ou o administrador pode solicitar o repasse consolidado.',
    };
  }

  const sb = getSupabaseAdmin();
  const { data: pool } = await sb.from('pools').select('*').eq('id', poolId).maybeSingle();
  if (!pool) return { status: 404 as const, error: 'Bolão não encontrado.' };

  if (pool.payment_mode === 'DIRECT_PIX') {
    return {
      status: 400 as const,
      error: 'Este bolão usa Pix Direto (os valores já vão direto para a chave do promotor).',
    };
  }

  if (pool.organizer_payout_status === 'TRANSFERRED') {
    return {
      status: 409 as const,
      error: 'O repasse consolidado deste bolão já foi liquidado anteriormente.',
    };
  }

  const { data: company } = await sb
    .from('companies')
    .select('*')
    .eq('id', pool.company_id)
    .maybeSingle();

  const organizerPixKey = String(company?.manager_pix_key || '').trim();
  if (!organizerPixKey) {
    return {
      status: 400 as const,
      error: 'O organizador não possui Chave Pix cadastrada para receber o repasse.',
    };
  }

  const { data: confirmedRows } = await sb
    .from('quota_purchases')
    .select('net_pool_amount')
    .eq('pool_id', poolId)
    .eq('payment_status', 'CONFIRMED');

  const payoutAmount = Number(
    (confirmedRows || [])
      .reduce((acc: number, row: any) => acc + Number(row.net_pool_amount || 0), 0)
      .toFixed(2)
  );

  if (payoutAmount <= 0) {
    return {
      status: 400 as const,
      error: 'Ainda não há saldo líquido confirmado neste bolão para repassar.',
    };
  }

  // Dual-approval financial governance: amounts above threshold or Tier 1 new promoters enter approval queue
  const { data: settingsRow } = await sb
    .from('platform_settings')
    .select('payout_dual_approval_threshold')
    .eq('id', true)
    .maybeSingle();
  const dualApprovalThreshold = Number(settingsRow?.payout_dual_approval_threshold ?? 2000.0);
  const requiresDualApproval =
    actor.role !== 'SUPER_ADMIN' &&
    (payoutAmount > dualApprovalThreshold || company?.promoter_tier === 'TIER_1_NEW');

  if (requiresDualApproval) {
    try {
      const idempKey = `payout_${pool.id}_${Math.round(payoutAmount * 100)}`;
      const { data: existingReq } = await sb
        .from('payout_requests')
        .select('*')
        .eq('pool_id', pool.id)
        .eq('status', 'PENDING_APPROVAL')
        .maybeSingle();

      let reqRow = existingReq;
      if (!reqRow) {
        const { data: createdReq, error: reqErr } = await sb
          .from('payout_requests')
          .insert({
            pool_id: pool.id,
            company_id: pool.company_id || null,
            requested_by_user_id: actor.id,
            pix_key: organizerPixKey,
            amount: payoutAmount,
            approval_tier: 'DUAL_ADMIN',
            status: 'PENDING_APPROVAL',
            idempotency_key: idempKey,
          })
          .select('*')
          .single();
        if (reqErr) {
          throw reqErr;
        }
        reqRow = createdReq;
      }

      await sb.from('audit_logs').insert({
        company_id: pool.company_id,
        pool_id: pool.id,
        actor_user_id: actor.id,
        action_type: 'PIX_GENERATED',
        actor_name: `${actor.name} (Solicitação Alçada)`,
        description: `Repasse de R$ ${payoutAmount.toFixed(2)} enviado para aprovação do Financeiro (Alçada > R$ ${dualApprovalThreshold.toFixed(2)} ou Tier 1).`,
        integrity_hash: createHash(pool.id + idempKey),
        amount: payoutAmount,
      });

      const state = await fetchFullDatabaseState(actor);
      const currentPool = state.pools.find((p) => p.id === poolId)!;
      return {
        status: 202 as const,
        pendingApproval: true,
        payoutRequestId: reqRow?.id,
        pool: currentPool,
        payoutAmount,
        message: `Repasse de R$ ${payoutAmount.toFixed(2)} encaminhado para aprovação de alçada do Financeiro (acima de R$ ${dualApprovalThreshold.toFixed(2)} ou primeiro bolão).`,
        state,
      };
    } catch (reqCheckErr: any) {
      // If payout_requests table is not migrated yet, fall through gracefully
      if (!/relation .* does not exist|could not find the table/i.test(String(reqCheckErr?.message || ''))) {
        throw reqCheckErr;
      }
    }
  }

  let transferId = `trf_local_${Math.floor(100000000 + Math.random() * 900000000)}`;
  let transferModeLabel = 'Registro local';

  if (isAsaasConfigured()) {
    const trf = await createAsaasPixTransfer({
      value: payoutAmount,
      pixKey: organizerPixKey,
      description: `Repasse consolidado Bolão: ${pool.title}`,
      externalReference: `pool_payout_${pool.id}`,
    });
    if (!trf.ok || !trf.transferId) {
      return {
        status: 502 as const,
        error: trf.error || 'O Asaas recusou a transferência Pix. Verifique saldo e chave Pix.',
      };
    }
    transferId = trf.transferId;
    transferModeLabel = `Asaas Transfer (${trf.status || 'PENDING'})`;
  }

  const nowIso = new Date().toISOString();
  const { error: updErr } = await sb
    .from('pools')
    .update({
      organizer_payout_status: 'TRANSFERRED',
      organizer_payout_transfer_id: transferId,
      organizer_payout_amount: payoutAmount,
      organizer_payout_at: nowIso,
    })
    .eq('id', poolId);

  if (updErr && !/column .* does not exist/i.test(updErr.message || '')) {
    throw new Error(updErr.message);
  }

  await recordPayoutLedgerSafe({
    poolId: pool.id,
    companyId: pool.company_id || undefined,
    transferId,
    payoutAmount,
    pixKey: organizerPixKey,
  });

  await sb.from('audit_logs').insert({
    company_id: pool.company_id,
    pool_id: pool.id,
    actor_user_id: actor.id,
    action_type: 'PIX_SPLIT_CONCILIATED',
    actor_name: `${actor.name} (${transferModeLabel})`,
    description: `Repasse único consolidado de R$ ${payoutAmount.toFixed(2)} enviado via Pix para ${organizerPixKey} (ID: ${transferId}).`,
    integrity_hash: createHash(pool.id + transferId),
    amount: payoutAmount,
  });

  if (pool.creator_user_id) {
    void enqueueNotificationOutboxSafe({
      eventType: 'payout.transferred',
      targetUserId: pool.creator_user_id,
      targetPoolId: pool.id,
      title: 'Repasse consolidado enviado!',
      body: `Transferimos R$ ${payoutAmount.toFixed(2)} via Pix para ${organizerPixKey} (${transferId}).`,
      url: '/',
      sendImmediately: true,
    }).catch(() => {});
  }

  const state = await fetchFullDatabaseState(actor);
  const updatedPool = state.pools.find((p) => p.id === poolId)!;
  return { status: 200 as const, pool: updatedPool, transferId, payoutAmount, state };
}

export async function registerGamesSupabase(
  body: any,
  actor: AuthenticatedActor
) {
  const { poolId, companyId, lotteryType, games, authorAvatar } = body;
  if (!poolId || !companyId || !Array.isArray(games) || games.length === 0) {
    return { status: 400 as const, error: 'Informe ao menos um volante/jogo válido.' };
  }
  if (!isUuid(poolId)) {
    return { status: 404 as const, error: 'Bolão não encontrado.' };
  }

  const allowed = await isPoolOrganizerOrAdmin(poolId, actor);
  if (!allowed) {
    return {
      status: 403 as const,
      error: 'Somente o organizador do bolão pode registrar volantes oficiais.',
    };
  }

  const sb = getSupabaseAdmin();
  const resolvedLottery: LotteryType =
    lotteryType && lotteryType in LOTTERY_CONFIGS ? (lotteryType as LotteryType) : 'MEGA_SENA';
  const minNumbers = LOTTERY_CONFIGS[resolvedLottery].minNumbers;

  const rows = games.map((g: any, idx: number) => {
    const nums: number[] = Array.isArray(g.numbers)
      ? g.numbers.map(Number).sort((a: number, b: number) => a - b)
      : [];
    const resolvedAuthorName = String(g.authorName || actor.name || 'Organizador do Bolão').trim();
    const resolvedAuthorId = isUuid(g.authorId) ? g.authorId : actor.id;

    return {
      pool_id: poolId,
      company_id: isUuid(companyId) ? companyId : null,
      lottery_type: resolvedLottery,
      game_mode: g.gameMode || (nums.length > minNumbers ? 'DESDOBRAMENTO' : 'SIMPLES'),
      numbers: nums,
      dozens_count: nums.length,
      equivalent_simple_bets: Math.max(1, Number(g.equivalentSimpleBets) || 1),
      cost: Math.max(0, Number(g.cost) || 5.0),
      loterica_receipt_code:
        g.lotericaReceiptCode ||
        `TERM-${Math.floor(100000 + Math.random() * 900000)}-CX-${idx + 1}`,
      author_user_id: resolvedAuthorId,
      author_name: resolvedAuthorName,
      author_avatar: g.authorAvatar || authorAvatar || computeInitials(resolvedAuthorName, 'OR'),
    };
  });

  const { data: insertedGames, error } = await sb.from('pool_games').insert(rows).select('*');
  if (error || !insertedGames) throw new Error(error?.message || 'Erro ao registrar volantes.');

  const totalCost = rows.reduce((acc: number, r: any) => acc + Number(r.cost || 0), 0);
  await sb.from('audit_logs').insert({
    company_id: isUuid(companyId) ? companyId : null,
    pool_id: poolId,
    actor_user_id: actor.id,
    action_type: 'GAME_REGISTERED',
    actor_name: actor.name || 'Organizador do Bolão',
    description: `${insertedGames.length} volante(s) registrado(s) no bolão (Custo Total: R$ ${totalCost.toFixed(2)}).`,
    integrity_hash: createHash(insertedGames.map((g: any) => g.id).join(',')),
    amount: totalCost,
  });

  const state = await fetchFullDatabaseState(actor);
  const createdIds = new Set(insertedGames.map((g: any) => g.id));
  const mappedGames = state.games.filter((g) => createdIds.has(g.id));
  return { status: 200 as const, games: mappedGames, state };
}

export async function createSuggestionSupabase(
  body: any,
  actor: AuthenticatedActor
) {
  const {
    companyId,
    poolId,
    lotteryType,
    userAvatar,
    userJobTitle,
    numbers,
    rationale,
  } = body;

  if (!companyId || !poolId || !Array.isArray(numbers) || numbers.length === 0) {
    return { status: 400 as const, error: 'Selecione as dezenas do seu palpite.' };
  }
  if (!isUuid(poolId)) {
    return { status: 404 as const, error: 'Bolão não encontrado.' };
  }

  const sb = getSupabaseAdmin();
  const authorUserId = actor.id;
  const resolvedName = String(actor.name || 'Participante').trim();
  const sortedNums = numbers.map(Number).sort((a: number, b: number) => a - b);
  const resolvedLottery: LotteryType =
    lotteryType && lotteryType in LOTTERY_CONFIGS ? (lotteryType as LotteryType) : 'MEGA_SENA';

  const { data: inserted, error } = await sb
    .from('pool_suggestions')
    .insert({
      pool_id: poolId,
      company_id: isUuid(companyId) ? companyId : null,
      lottery_type: resolvedLottery,
      author_user_id: authorUserId,
      user_name: resolvedName,
      user_avatar: userAvatar || computeInitials(resolvedName, 'US'),
      user_job_title: String(userJobTitle || 'Apostador').trim(),
      numbers: sortedNums,
      rationale: String(rationale || 'Jogo elaborado para o bolão.').trim(),
      votes_count: 0,
      approved_as_official_game: false,
    })
    .select('*')
    .single();

  if (error || !inserted) throw new Error(error?.message || 'Erro ao criar palpite.');

  // Initial author vote (triggers trg_suggestion_votes_sync -> votes_count = 1)
  await sb
    .from('pool_suggestion_votes')
    .upsert({ suggestion_id: inserted.id, user_id: authorUserId }, { onConflict: 'suggestion_id,user_id' });

  await sb.from('audit_logs').insert({
    company_id: isUuid(companyId) ? companyId : null,
    pool_id: poolId,
    actor_user_id: authorUserId,
    action_type: 'SUGGESTION_CREATED',
    actor_name: `${resolvedName} (${inserted.user_job_title})`,
    description: `Novo jogo indicado (${sortedNums.length} dezenas: [${sortedNums.map((n) => String(n).padStart(2, '0')).join('-')}]).`,
    integrity_hash: createHash(inserted.id),
  });

  const state = await fetchFullDatabaseState(actor);
  const suggestion = (state.suggestions || []).find((s) => s.id === inserted.id)!;
  return { status: 200 as const, suggestion, state };
}

export async function suggestionActionSupabase(
  suggestionId: string,
  body: any,
  actor: AuthenticatedActor
) {
  if (!isUuid(suggestionId)) {
    return { status: 404 as const, error: 'Jogo indicado não encontrado.' };
  }

  const { action, cost, equivalentSimpleBets, numbers, rationale } = body;
  const sb = getSupabaseAdmin();

  const { data: sug, error: findErr } = await sb
    .from('pool_suggestions')
    .select('*')
    .eq('id', suggestionId)
    .maybeSingle();

  if (findErr) throw new Error(findErr.message);
  if (!sug) {
    return { status: 404 as const, error: 'Jogo indicado não encontrado.' };
  }

  let alreadyVoted = false;

  if (action === 'VOTE') {
    const { data: existingVote } = await sb
      .from('pool_suggestion_votes')
      .select('suggestion_id')
      .eq('suggestion_id', suggestionId)
      .eq('user_id', actor.id)
      .maybeSingle();

    if (!existingVote) {
      // Postgres trigger trg_suggestion_votes_sync updates votes_count atomically
      await sb
        .from('pool_suggestion_votes')
        .insert({ suggestion_id: suggestionId, user_id: actor.id });
    } else {
      // Prevent duplicate votes from inflating votes_count
      alreadyVoted = true;
    }
  } else if (action === 'EDIT_NUMBERS') {
    if (sug.approved_as_official_game) {
      return {
        status: 400 as const,
        error: 'Este jogo já foi aprovado pelo organizador e suas dezenas não podem mais ser alteradas.',
      };
    }
    if (sug.author_user_id !== actor.id) {
      return {
        status: 403 as const,
        error: 'Somente quem elaborou este jogo pode alterar as dezenas antes da aprovação.',
      };
    }

    const patch: Record<string, any> = {};
    if (Array.isArray(numbers) && numbers.length > 0) {
      patch.numbers = numbers.map(Number).sort((a: number, b: number) => a - b);
    }
    if (rationale !== undefined) {
      patch.rationale = String(rationale).trim();
    }
    const { error: updErr } = await sb.from('pool_suggestions').update(patch).eq('id', suggestionId);
    if (updErr) throw new Error(updErr.message);
  } else if (action === 'APPROVE_GAME') {
    const allowed = await isPoolOrganizerOrAdmin(sug.pool_id, actor);
    if (!allowed) {
      return {
        status: 403 as const,
        error: 'Somente o organizador do bolão pode aprovar palpites como volantes oficiais.',
      };
    }
    if (!sug.approved_as_official_game) {
      const sugLottery = sug.lottery_type as LotteryType;
      const minNumbers = LOTTERY_CONFIGS[sugLottery]?.minNumbers ?? 6;
      const sugNums = (sug.numbers || []).map(Number);

      const { data: newGame, error: gameErr } = await sb
        .from('pool_games')
        .insert({
          pool_id: sug.pool_id,
          company_id: sug.company_id,
          lottery_type: sugLottery,
          game_mode: sugNums.length > minNumbers ? 'DESDOBRAMENTO' : 'SIMPLES',
          numbers: sugNums,
          dozens_count: sugNums.length,
          equivalent_simple_bets: Math.max(1, Number(equivalentSimpleBets) || 1),
          cost: Math.max(0, Number(cost) || 5.0),
          loterica_receipt_code: `VOLANTE-${suggestionId.slice(0, 8).toUpperCase()}-CX`,
          author_user_id: sug.author_user_id,
          author_name: sug.user_name,
          author_avatar: sug.user_avatar || 'US',
        })
        .select('*')
        .single();

      if (gameErr || !newGame) throw new Error(gameErr?.message || 'Erro ao aprovar jogo.');

      await sb
        .from('pool_suggestions')
        .update({ approved_as_official_game: true, approved_game_id: newGame.id })
        .eq('id', suggestionId);

      await sb.from('audit_logs').insert({
        company_id: sug.company_id,
        pool_id: sug.pool_id,
        actor_user_id: actor.id,
        action_type: 'GAME_REGISTERED',
        actor_name: actor.name || 'Organizador do Bolão',
        description: `Jogo elaborado por ${sug.user_name} aprovado como volante oficial (${newGame.loterica_receipt_code}). Dezenas bloqueadas.`,
        integrity_hash: createHash(newGame.id),
        amount: Number(newGame.cost),
      });
    }
  } else {
    return { status: 400 as const, error: 'Ação inválida.' };
  }

  const state = await fetchFullDatabaseState(actor);
  const suggestion = (state.suggestions || []).find((s) => s.id === suggestionId)!;
  return { status: 200 as const, alreadyVoted, suggestion, state };
}

export async function updateSettingsSupabase(
  body: any,
  actor: AuthenticatedActor
) {
  if (actor.role !== 'SUPER_ADMIN') {
    return {
      status: 403 as const,
      error: 'Somente administradores (SUPER_ADMIN) podem alterar as configurações globais.',
    };
  }

  const sb = getSupabaseAdmin();
  const { data: current } = await sb
    .from('platform_settings')
    .select('*')
    .eq('id', true)
    .maybeSingle();

  const rawFee = Number(body.defaultPlatformFeePercent ?? current?.default_platform_fee_percent ?? 3.5);
  if (!Number.isFinite(rawFee) || rawFee < 0 || rawFee > 30) {
    return {
      status: 400 as const,
      error: 'A taxa administrativa global deve estar entre 0% e 30%.',
    };
  }

  const nextFee = Number(rawFee.toFixed(2));
  const rawAppFeeFixed = Number(body.asaasAppFeeFixed ?? current?.asaas_app_fee_fixed ?? 0.5);
  const rawGatewayFeeFixed = Number(
    body.asaasGatewayFeeFixed ?? current?.asaas_gateway_fee_fixed ?? 1.99
  );
  const rawDirectActivationFee = Number(
    body.directPoolActivationFee ?? current?.direct_pool_activation_fee ?? 10.0
  );

  const nextAppFeeFixed = Number(
    Math.max(0, Math.min(100, Number.isFinite(rawAppFeeFixed) ? rawAppFeeFixed : 0.5)).toFixed(2)
  );
  const nextGatewayFeeFixed = Number(
    Math.max(
      0,
      Math.min(50, Number.isFinite(rawGatewayFeeFixed) ? rawGatewayFeeFixed : 1.99)
    ).toFixed(2)
  );
  const nextDirectActivationFee = Number(
    Math.max(
      0,
      Math.min(500, Number.isFinite(rawDirectActivationFee) ? rawDirectActivationFee : 10.0)
    ).toFixed(2)
  );

  const rawDualThreshold = Number(
    body.payoutDualApprovalThreshold ?? current?.payout_dual_approval_threshold ?? 2000.0
  );
  const nextDualThreshold = Number(
    Math.max(
      0,
      Math.min(100000, Number.isFinite(rawDualThreshold) ? rawDualThreshold : 2000.0)
    ).toFixed(2)
  );

  const basePatch = {
    default_platform_fee_percent: nextFee,
    platform_asaas_wallet_id: body.platformAsaasWalletId ?? current?.platform_asaas_wallet_id ?? '',
    asaas_environment: body.asaasEnvironment ?? current?.asaas_environment ?? 'SANDBOX',
    asaas_webhook_active:
      body.asaasWebhookActive !== undefined
        ? Boolean(body.asaasWebhookActive)
        : Boolean(current?.asaas_webhook_active),
    master_organizer_name: body.masterOrganizerName ?? current?.master_organizer_name ?? 'Administrador',
  };

  const dualPatch = {
    ...basePatch,
    asaas_app_fee_fixed: nextAppFeeFixed,
    asaas_gateway_fee_fixed: nextGatewayFeeFixed,
    direct_pool_activation_fee: nextDirectActivationFee,
  };

  let { error } = await sb
    .from('platform_settings')
    .update({
      ...dualPatch,
      payout_dual_approval_threshold: nextDualThreshold,
    })
    .eq('id', true);

  if (error && /column .* does not exist/i.test(error.message || '')) {
    const dualRes = await sb.from('platform_settings').update(dualPatch).eq('id', true);
    error = dualRes.error;
    if (error && /column .* does not exist/i.test(error.message || '')) {
      const fallbackRes = await sb.from('platform_settings').update(basePatch).eq('id', true);
      error = fallbackRes.error;
    }
  }

  if (error) throw new Error(error.message);

  if (body.applyFeeToAllPools) {
    await sb.from('pools').update({ platform_fee_percent: nextFee }).not('id', 'is', null);
  }

  await sb.from('audit_logs').insert({
    actor_user_id: actor.id,
    action_type: 'SETTINGS_UPDATED',
    actor_name: actor.name || basePatch.master_organizer_name,
    description: `Tarifas atualizadas: App Pix Fixo R$ ${nextAppFeeFixed.toFixed(2)} + Asaas R$ ${nextGatewayFeeFixed.toFixed(2)} | Taxa Bolão Direto (30d): R$ ${nextDirectActivationFee.toFixed(2)} | Alçada Repasse: R$ ${nextDualThreshold.toFixed(2)}.`,
    integrity_hash: createHash(JSON.stringify(basePatch) + nextAppFeeFixed + nextDualThreshold),
  });

  await logAdminActionSafe({
    actorUserId: actor.id,
    actorName: actor.name,
    action: 'SETTINGS_UPDATED',
    entityType: 'platform_settings',
    entityId: 'global',
    metadata: {
      nextAppFeeFixed,
      nextGatewayFeeFixed,
      nextDirectActivationFee,
      nextDualThreshold,
    },
  });

  const state = await fetchFullDatabaseState(actor);
  return { status: 200 as const, settings: state.settings, state };
}

export async function cacheLotteryResultSupabase(stats: LotteryStatsResponse): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const latest = stats.latestContest || stats.recentContests?.[0];
    if (!latest?.contestNumber) return;
    const sb = getSupabaseAdmin();
    await sb.from('lottery_results_cache').upsert(
      {
        lottery_type: stats.lotteryType,
        contest_number: String(latest.contestNumber),
        draw_date: String(latest.drawDate || ''),
        drawn_numbers: (latest.drawnNumbers || []).map(Number),
        accumulated: Boolean(latest.accumulated),
        next_contest_number: stats.nextContest?.contestNumber || null,
        next_draw_date: stats.nextContest?.drawDate || null,
        next_estimated_prize: stats.nextContest?.estimatedPrize ?? null,
        special_accumulated_prize: stats.specialAccumulatedPrize ?? null,
        source: stats.source || 'API Oficial Loterias Caixa',
        raw_payload: stats,
        fetched_at: new Date().toISOString(),
      },
      { onConflict: 'lottery_type,contest_number' }
    );
  } catch {
    // non-fatal cache write
  }
}

export async function deletePoolOwnedSupabase(
  poolId: string,
  email: string,
  password: string,
  actor: AuthenticatedActor
) {
  if (!isUuid(poolId)) return { status: 404 as const, error: 'Bolão não encontrado.' };
  if (!email || !password) {
    return { status: 401 as const, error: 'Credenciais obrigatórias para excluir bolão.' };
  }

  const authClient = getSupabaseAuthClient();
  const { data: authData, error: authErr } = await authClient.auth.signInWithPassword({
    email: String(email).trim().toLowerCase(),
    password: String(password),
  });
  if (authErr || !authData.user || authData.user.id !== actor.id) {
    return { status: 401 as const, error: 'Credenciais inválidas.' };
  }

  const sb = getSupabaseAdmin();
  const { data: pool } = await sb.from('pools').select('*').eq('id', poolId).maybeSingle();
  if (!pool) return { status: 404 as const, error: 'Bolão não encontrado.' };
  if (pool.creator_user_id !== actor.id && actor.role !== 'SUPER_ADMIN') {
    return { status: 403 as const, error: 'Somente o criador do bolão pode excluí-lo.' };
  }

  // Clean up Storage logos attached to this pool
  const { data: assets } = await sb
    .from('pool_logo_assets')
    .select('storage_path')
    .eq('pool_id', poolId);
  const paths = (assets || []).map((a: any) => a.storage_path).filter(Boolean);
  if (paths.length > 0) {
    await sb.storage.from('pool-logos').remove(paths);
  }

  await sb.from('audit_logs').delete().eq('pool_id', poolId);
  await sb.from('pools').delete().eq('id', poolId);
  if (pool.company_id) {
    await sb.from('companies').delete().eq('id', pool.company_id);
  }

  const state = await fetchFullDatabaseState(actor);
  return { status: 200 as const, ok: true, state };
}

export async function deleteOwnAccountSupabase(
  userId: string,
  password: string,
  actor: AuthenticatedActor
) {
  if (!isUuid(userId)) return { status: 404 as const, error: 'Usuário não encontrado.' };
  if (actor.id !== userId) {
    return { status: 403 as const, error: 'Você só pode excluir a sua própria conta.' };
  }
  if (!password) return { status: 401 as const, error: 'Informe sua senha para excluir a conta.' };

  const sb = getSupabaseAdmin();
  const { data: profile } = await sb.from('profiles').select('id, email').eq('id', userId).maybeSingle();
  if (!profile) return { status: 404 as const, error: 'Usuário não encontrado.' };

  const authClient = getSupabaseAuthClient();
  const { error: authErr } = await authClient.auth.signInWithPassword({
    email: profile.email,
    password: String(password),
  });
  if (authErr) return { status: 401 as const, error: 'Senha incorreta.' };

  // Clean up user storage files, pools, companies, audit logs, and auth account
  const { data: assets } = await sb
    .from('pool_logo_assets')
    .select('storage_path')
    .eq('owner_user_id', userId);
  const paths = (assets || []).map((a: any) => a.storage_path).filter(Boolean);
  if (paths.length > 0) {
    await sb.storage.from('pool-logos').remove(paths);
  }

  await sb.from('audit_logs').delete().eq('actor_user_id', userId);
  await sb.from('pools').delete().eq('creator_user_id', userId);
  await sb.from('companies').delete().eq('owner_user_id', userId);
  await sb.auth.admin.deleteUser(userId);

  const state = await fetchFullDatabaseState(null);
  return { status: 200 as const, ok: true, state };
}

