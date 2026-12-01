import crypto from 'node:crypto';
import { getEnv } from './runtimeEnv.ts';

const ALLOWED_ASAAS_HOSTS = new Set([
  'api-sandbox.asaas.com',
  'sandbox.asaas.com',
  'api.asaas.com',
  'www.asaas.com',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getValidatedAsaasBaseUrl(): string {
  const raw = getEnv('ASAAS_API_URL') || 'https://api-sandbox.asaas.com/v3';
  const normalized = raw.replace(/\/+$/, '');
  const parsed = new URL(normalized);
  if (parsed.protocol !== 'https:' || !ALLOWED_ASAAS_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('ASAAS_API_URL inválida. Utilize um domínio oficial HTTPS do Asaas.');
  }
  return normalized;
}

export function getAsaasEnvironment(): 'SANDBOX' | 'PRODUCTION' {
  try {
    const base = getValidatedAsaasBaseUrl();
    return base.toLowerCase().includes('sandbox') ? 'SANDBOX' : 'PRODUCTION';
  } catch {
    return 'SANDBOX';
  }
}

export function isAsaasConfigured(): boolean {
  return getEnv('ASAAS_API_KEY').length > 0;
}

export function verifyAsaasWebhookToken(receivedToken: string | undefined): boolean {
  const expected = getEnv('ASAAS_WEBHOOK_TOKEN');
  if (!expected || !receivedToken) return false;
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  const receivedHash = crypto.createHash('sha256').update(String(receivedToken).trim()).digest();
  return crypto.timingSafeEqual(expectedHash, receivedHash);
}

async function asaasFetch(
  endpointPath: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data: any }> {
  const apiKey = getEnv('ASAAS_API_KEY');
  if (!apiKey) {
    throw new Error('ASAAS_API_KEY não configurada no servidor.');
  }
  const baseUrl = getValidatedAsaasBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);

  try {
    const resp = await fetch(`${baseUrl}${endpointPath}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'AppBolao/1.0',
        access_token: apiKey,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const text = await resp.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text.slice(0, 200) };
    }
    return { ok: resp.ok, status: resp.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyAsaasConnection(): Promise<{
  ok: boolean;
  environment: 'SANDBOX' | 'PRODUCTION';
  apiUrlValid: boolean;
  authValid: boolean;
  walletIdMatched: boolean;
  webhookTokenConfigured: boolean;
  httpStatus?: number;
  error?: string;
}> {
  const webhookTokenConfigured = Boolean(getEnv('ASAAS_WEBHOOK_TOKEN'));
  const platformWalletId = getEnv('ASAAS_PLATFORM_WALLET_ID');

  let environment: 'SANDBOX' | 'PRODUCTION' = 'SANDBOX';
  try {
    getValidatedAsaasBaseUrl();
    environment = getAsaasEnvironment();
  } catch (err: any) {
    return {
      ok: false,
      environment,
      apiUrlValid: false,
      authValid: false,
      walletIdMatched: false,
      webhookTokenConfigured,
      error: err?.message || 'ASAAS_API_URL inválida.',
    };
  }

  if (!isAsaasConfigured()) {
    return {
      ok: false,
      environment,
      apiUrlValid: true,
      authValid: false,
      walletIdMatched: false,
      webhookTokenConfigured,
      error: 'ASAAS_API_KEY não configurada.',
    };
  }

  try {
    const walletsResp = await asaasFetch('/wallets', { method: 'GET', timeoutMs: 8000 });
    if (!walletsResp.ok) {
      const apiErr =
        walletsResp.data?.errors?.[0]?.description ||
        `HTTP ${walletsResp.status} ao autenticar no Asaas.`;
      return {
        ok: false,
        environment,
        apiUrlValid: true,
        authValid: false,
        walletIdMatched: false,
        webhookTokenConfigured,
        httpStatus: walletsResp.status,
        error: apiErr,
      };
    }

    const wallets: Array<{ id?: string }> = Array.isArray(walletsResp.data?.data)
      ? walletsResp.data.data
      : [];
    const walletIdMatched = Boolean(
      platformWalletId && wallets.some((w) => String(w.id || '').trim() === platformWalletId)
    );

    return {
      ok: true,
      environment,
      apiUrlValid: true,
      authValid: true,
      walletIdMatched,
      webhookTokenConfigured,
      httpStatus: walletsResp.status,
    };
  } catch (err: any) {
    return {
      ok: false,
      environment,
      apiUrlValid: true,
      authValid: false,
      walletIdMatched: false,
      webhookTokenConfigured,
      error: err?.message || 'Falha de rede ao consultar Asaas.',
    };
  }
}

export async function ensureAsaasCustomer(input: {
  name: string;
  cpfCnpj: string;
  email?: string;
  mobilePhone?: string;
}): Promise<string | null> {
  const digitsCpf = String(input.cpfCnpj || '').replace(/\D/g, '');
  if (digitsCpf.length !== 11 && digitsCpf.length !== 14) {
    return null;
  }

  const lookup = await asaasFetch(`/customers?cpfCnpj=${encodeURIComponent(digitsCpf)}`, {
    method: 'GET',
  });
  if (lookup.ok && Array.isArray(lookup.data?.data) && lookup.data.data.length > 0) {
    const existingId = lookup.data.data[0]?.id;
    if (existingId) return String(existingId);
  }

  const digitsPhone = String(input.mobilePhone || '').replace(/\D/g, '');
  const createResp = await asaasFetch('/customers', {
    method: 'POST',
    body: {
      name: String(input.name || 'Participante').trim(),
      cpfCnpj: digitsCpf,
      email: input.email ? String(input.email).trim() : undefined,
      mobilePhone: digitsPhone.length >= 10 ? digitsPhone : undefined,
      notificationDisabled: true,
    },
  });

  if (createResp.ok && createResp.data?.id) {
    return String(createResp.data.id);
  }
  return null;
}

export async function createAsaasPixPayment(input: {
  customerId: string;
  value: number;
  dueDate: string;
  description: string;
  externalReference: string;
  organizerWalletId?: string;
  netPoolAmount: number;
  feePercent: number;
}): Promise<{
  paymentId: string;
  pixQrCodePayload?: string;
  pixEncodedImage?: string;
  expirationDate?: string;
} | null> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const safeDueDate =
    /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) && input.dueDate >= todayIso
      ? input.dueDate
      : todayIso;

  const platformWalletId = getEnv('ASAAS_PLATFORM_WALLET_ID');
  const organizerWallet = String(input.organizerWalletId || '').trim();
  const canSplitToOrganizer =
    UUID_REGEX.test(organizerWallet) &&
    organizerWallet !== platformWalletId &&
    input.netPoolAmount > 0;

  const paymentBody: Record<string, unknown> = {
    customer: input.customerId,
    billingType: 'PIX',
    value: Number(input.value.toFixed(2)),
    dueDate: safeDueDate,
    description: input.description.slice(0, 500),
    externalReference: input.externalReference.slice(0, 100),
  };

  if (canSplitToOrganizer) {
    paymentBody.split = [
      {
        walletId: organizerWallet,
        fixedValue: Number(input.netPoolAmount.toFixed(2)),
        description: `Repasse Bolão (${Number((100 - input.feePercent).toFixed(2))}%)`,
      },
    ];
  }

  const payResp = await asaasFetch('/payments', {
    method: 'POST',
    body: paymentBody,
  });

  if (!payResp.ok || !payResp.data?.id) {
    return null;
  }

  const paymentId = String(payResp.data.id);
  const qrResp = await asaasFetch(`/payments/${encodeURIComponent(paymentId)}/pixQrCode`, {
    method: 'GET',
  });

  return {
    paymentId,
    pixQrCodePayload: qrResp.ok && qrResp.data?.payload ? String(qrResp.data.payload) : undefined,
    pixEncodedImage:
      qrResp.ok && qrResp.data?.encodedImage ? String(qrResp.data.encodedImage) : undefined,
    expirationDate:
      qrResp.ok && qrResp.data?.expirationDate ? String(qrResp.data.expirationDate) : undefined,
  };
}

export type AsaasPixKeyType = 'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'EVP';

export function normalizePixKeyForAsaas(rawKey: string): {
  pixAddressKey: string;
  pixAddressKeyType: AsaasPixKeyType;
} | null {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed) return null;

  if (trimmed.includes('@')) {
    return { pixAddressKey: trimmed.toLowerCase(), pixAddressKeyType: 'EMAIL' };
  }

  if (UUID_REGEX.test(trimmed)) {
    return { pixAddressKey: trimmed, pixAddressKeyType: 'EVP' };
  }

  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('(') || trimmed.startsWith('+')) {
    const phoneDigits = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
    if (phoneDigits.length === 10 || phoneDigits.length === 11) {
      return { pixAddressKey: phoneDigits, pixAddressKeyType: 'PHONE' };
    }
  }

  if (digits.length === 14) {
    return { pixAddressKey: digits, pixAddressKeyType: 'CNPJ' };
  }

  if (digits.length === 11) {
    // Distinguish formatted CPF (contains dots/dash) vs phone
    if (trimmed.includes('.') || trimmed.includes('-')) {
      return { pixAddressKey: digits, pixAddressKeyType: 'CPF' };
    }
    return { pixAddressKey: digits, pixAddressKeyType: 'CPF' };
  }

  return { pixAddressKey: trimmed, pixAddressKeyType: 'EVP' };
}

export async function createAsaasPixTransfer(input: {
  value: number;
  pixKey: string;
  description: string;
  externalReference: string;
}): Promise<{
  ok: boolean;
  transferId?: string;
  status?: string;
  error?: string;
}> {
  const normalized = normalizePixKeyForAsaas(input.pixKey);
  if (!normalized) {
    return { ok: false, error: 'Chave Pix do organizador inválida ou não informada.' };
  }

  const safeValue = Number(input.value.toFixed(2));
  if (!Number.isFinite(safeValue) || safeValue <= 0) {
    return { ok: false, error: 'Valor de repasse inválido.' };
  }

  const resp = await asaasFetch('/transfers', {
    method: 'POST',
    body: {
      value: safeValue,
      pixAddressKey: normalized.pixAddressKey,
      pixAddressKeyType: normalized.pixAddressKeyType,
      description: input.description.slice(0, 500),
      externalReference: input.externalReference.slice(0, 100),
    },
  });

  if (!resp.ok || !resp.data?.id) {
    const apiErr =
      resp.data?.errors?.[0]?.description ||
      `HTTP ${resp.status} ao solicitar transferência Pix no Asaas.`;
    return { ok: false, error: apiErr };
  }

  return {
    ok: true,
    transferId: String(resp.data.id),
    status: String(resp.data.status || 'PENDING'),
  };
}

export async function fetchAsaasBalance(): Promise<{
  ok: boolean;
  balance: number | null;
  error?: string;
}> {
  if (!isAsaasConfigured()) {
    return { ok: false, balance: null, error: 'Asaas não configurado.' };
  }
  const resp = await asaasFetch('/finance/balance', { method: 'GET', timeoutMs: 8000 });
  if (!resp.ok) {
    return {
      ok: false,
      balance: null,
      error: resp.data?.errors?.[0]?.description || `HTTP ${resp.status} ao consultar saldo Asaas.`,
    };
  }
  const bal = Number(resp.data?.balance);
  return { ok: true, balance: Number.isFinite(bal) ? bal : 0 };
}

export async function fetchAsaasFinancialTransactions(limit = 50): Promise<{
  ok: boolean;
  transactions: Array<{
    id: string;
    type: string;
    value: number;
    date: string;
    paymentId?: string;
    transferId?: string;
    description?: string;
  }>;
  error?: string;
}> {
  if (!isAsaasConfigured()) {
    return { ok: false, transactions: [], error: 'Asaas não configurado.' };
  }
  const safeLimit = Math.max(10, Math.min(100, Math.round(limit)));
  const resp = await asaasFetch(`/financialTransactions?limit=${safeLimit}`, {
    method: 'GET',
    timeoutMs: 10000,
  });
  if (!resp.ok) {
    return {
      ok: false,
      transactions: [],
      error:
        resp.data?.errors?.[0]?.description ||
        `HTTP ${resp.status} ao consultar extrato Asaas.`,
    };
  }
  const rawList = Array.isArray(resp.data?.data) ? resp.data.data : [];
  return {
    ok: true,
    transactions: rawList.map((t: any) => ({
      id: String(t.id || ''),
      type: String(t.type || ''),
      value: Number(t.value || 0),
      date: String(t.date || ''),
      paymentId: t.paymentId ? String(t.paymentId) : undefined,
      transferId: t.transferId ? String(t.transferId) : undefined,
      description: t.description ? String(t.description) : undefined,
    })),
  };
}

export async function fetchAsaasPaymentStatus(paymentId: string): Promise<{
  ok: boolean;
  status?: string;
  value?: number;
  error?: string;
}> {
  if (!isAsaasConfigured() || !paymentId || !paymentId.startsWith('pay_')) {
    return { ok: false, error: 'ID de pagamento Asaas inválido.' };
  }
  const resp = await asaasFetch(`/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    timeoutMs: 7000,
  });
  if (!resp.ok || !resp.data?.id) {
    return {
      ok: false,
      error: resp.data?.errors?.[0]?.description || `HTTP ${resp.status}`,
    };
  }
  return {
    ok: true,
    status: String(resp.data.status || 'UNKNOWN'),
    value: Number(resp.data.value || 0),
  };
}

export async function createAsaasSubaccount(input: {
  name: string;
  email: string;
  cpfCnpj: string;
  mobilePhone: string;
  incomeValue?: number;
}): Promise<{
  ok: boolean;
  accountId?: string;
  walletId?: string;
  error?: string;
}> {
  if (!isAsaasConfigured()) {
    return { ok: false, error: 'Asaas não configurado no servidor.' };
  }
  const cpfDigits = String(input.cpfCnpj || '').replace(/\D/g, '');
  const phoneDigits = String(input.mobilePhone || '').replace(/\D/g, '');
  if (cpfDigits.length !== 11 && cpfDigits.length !== 14) {
    return { ok: false, error: 'CPF ou CNPJ válido é obrigatório para criar subconta Asaas.' };
  }
  const resp = await asaasFetch('/accounts', {
    method: 'POST',
    body: {
      name: String(input.name || '').trim(),
      email: String(input.email || '').trim().toLowerCase(),
      cpfCnpj: cpfDigits,
      mobilePhone: phoneDigits.length >= 10 ? phoneDigits : undefined,
      incomeValue: Math.max(1000, Number(input.incomeValue || 5000)),
    },
  });
  if (!resp.ok || !resp.data?.id) {
    return {
      ok: false,
      error:
        resp.data?.errors?.[0]?.description ||
        `HTTP ${resp.status} ao solicitar subconta Asaas.`,
    };
  }
  return {
    ok: true,
    accountId: String(resp.data.id),
    walletId: resp.data.walletId ? String(resp.data.walletId) : undefined,
  };
}


