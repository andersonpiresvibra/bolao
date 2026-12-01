import { useEffect, useRef, useState } from 'react';
import {
  DatabaseState,
  UserRole,
  QuotaPurchase,
  SystemUser,
  LotteryType,
  LotteryGame,
  EffectiveGame,
  Company,
  Pool,
  PoolLifecycleStage,
} from './types';
import { ParticipantLoginForm } from './components/ParticipantLoginForm';
import { MobileHeader } from './components/MobileHeader';
import { CompaniesTab } from './components/CompaniesTab';
import { PoolParticipantsTab } from './components/PoolParticipantsTab';
import { PoolActionTab } from './components/PoolActionTab';
import { GamesAuditTab } from './components/GamesAuditTab';
import { PoolPrintTab } from './components/PoolPrintTab';
import { PoolStatsTab } from './components/PoolStatsTab';
import { AdminDashboardTab } from './components/AdminDashboardTab';
import { UserAreaTab, ModalTopic } from './components/UserAreaTab';
import { DigitalCouponModal } from './components/DigitalCouponModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  Ticket,
  Clover,
  BarChart2,
  ArrowLeft,
  Home,
  Users,
} from 'lucide-react';

type ActiveTab =
  | 'COMPANIES'
  | 'PARTICIPANTS'
  | 'POOL'
  | 'GAMES'
  | 'PRINT'
  | 'STATS'
  | 'ADMIN';

const PENDING_INVITE_KEY = 'bolao_pending_invite_company';

const EMPTY_DATABASE_STATE: DatabaseState = {
  users: [],
  companies: [],
  pools: [],
  participants: [],
  purchases: [],
  games: [],
  suggestions: [],
  auditLogs: [],
  settings: {
    defaultPlatformFeePercent: 3.5,
    asaasAppFeeFixed: 0.5,
    asaasGatewayFeeFixed: 1.99,
    directPoolActivationFee: 10.0,
    payoutDualApprovalThreshold: 2000.0,
    platformAsaasWalletId: '',
    asaasEnvironment: 'SANDBOX',
    asaasWebhookActive: false,
    supabaseSyncEnabled: true,
    supabaseProjectUrl: '',
    masterOrganizerName: 'Administrador',
  },
};

export default function App() {
  const [dbState, setDbState] = useState<DatabaseState>(EMPTY_DATABASE_STATE);
  const [currentUser, setCurrentUser] = useState<SystemUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [invitedCompanyId, setInvitedCompanyId] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('bolao');
      if (fromUrl) {
        sessionStorage.setItem(PENDING_INVITE_KEY, fromUrl);
        return fromUrl;
      }
      return sessionStorage.getItem(PENDING_INVITE_KEY);
    } catch {
      return null;
    }
  });
  const [directOpenCompanyId, setDirectOpenCompanyId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('COMPANIES');
  const [userModalTopic, setUserModalTopic] = useState<ModalTopic>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [userRole, setUserRole] = useState<UserRole>('COLLABORATOR');
  const [selectedCouponPurchase, setSelectedCouponPurchase] =
    useState<QuotaPurchase | null>(null);
  const [personalPrintPayload, setPersonalPrintPayload] = useState<{
    lotteryType: LotteryType;
    games: LotteryGame[];
    title: string;
  } | null>(null);
  const [promoterCreatePreset, setPromoterCreatePreset] = useState<{
    lotteryType: LotteryType;
    contestMode: 'REGULAR' | 'SPECIAL';
  } | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const authTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const tokenExpiresAtRef = useRef<number | null>(null);
  const currentUserRef = useRef<SystemUser | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const userMutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const showToast = (msg: string, isError = false) => {
    setStatusMessage({ text: msg, isError });
    setTimeout(() => {
      setStatusMessage((prev) => (prev?.text === msg ? null : prev));
    }, isError ? 6500 : 3800);
  };

  const applySessionTokens = (data: {
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number | null;
  }) => {
    if (typeof data.accessToken === 'string' && data.accessToken) {
      authTokenRef.current = data.accessToken;
      setAuthToken(data.accessToken);
    }
    if (typeof data.refreshToken === 'string' && data.refreshToken) {
      refreshTokenRef.current = data.refreshToken;
    }
    if (typeof data.expiresAt === 'number') {
      tokenExpiresAtRef.current = data.expiresAt;
    }
  };

  const refreshAuthSession = async (): Promise<string | null> => {
    if (!refreshTokenRef.current) return null;
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const promise = (async () => {
      try {
        const resp = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: refreshTokenRef.current }),
        });
        if (!resp.ok) return null;
        const data = await resp.json().catch(() => ({}));
        if (typeof data.accessToken === 'string' && data.accessToken) {
          applySessionTokens(data);
          if (data.user) {
            currentUserRef.current = data.user;
            setCurrentUser(data.user);
          }
          if (data.state) {
            setDbState(data.state);
          }
          return data.accessToken as string;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = promise;
    return promise;
  };

  const authFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    // Proactively refresh Supabase JWT if within 60 seconds of expiry
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      refreshTokenRef.current &&
      tokenExpiresAtRef.current &&
      tokenExpiresAtRef.current - nowSec <= 60
    ) {
      await refreshAuthSession();
    }

    const buildHeaders = (token: string | null) => {
      const headers = new Headers(init?.headers || {});
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return headers;
    };

    let resp = await fetch(input, { ...init, headers: buildHeaders(authTokenRef.current) });

    // Transparently recover from expired 1-hour JWT token and retry the exact request once
    if (resp.status === 401 && refreshTokenRef.current) {
      const newToken = await refreshAuthSession();
      if (newToken) {
        resp = await fetch(input, { ...init, headers: buildHeaders(newToken) });
      }
    }

    return resp;
  };

  useEffect(() => {
    const initialFetch = authTokenRef.current ? authFetch('/api/state') : fetch('/api/state');
    initialFetch
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.companies)) {
          setDbState(data);
          if (data.companies.length > 0) {
            setSelectedCompanyId((prev) => prev || data.companies[0].id);
          }
        }
      })
      .catch((err) => {
        console.error('Erro ao sincronizar estado com o Supabase:', err);
      });
  }, []);

  // Route directly to the invited bolão when logged in and an invite link is present
  useEffect(() => {
    if (!currentUser || !invitedCompanyId) return;
    const matchedCompany = dbState.companies.find((c) => c.id === invitedCompanyId);
    if (matchedCompany) {
      setSelectedCompanyId(matchedCompany.id);
      setDirectOpenCompanyId(matchedCompany.id);
      setActiveTab('POOL');
      setInvitedCompanyId(null);
      try {
        sessionStorage.removeItem(PENDING_INVITE_KEY);
      } catch {
        // ignore
      }
      showToast(`Você entrou diretamente no bolão "${matchedCompany.name}" pelo link de convite!`);
    }
  }, [currentUser, invitedCompanyId, dbState.companies]);

  const handleLoginPasswordApi = async (payload: {
    identifier: string;
    password: string;
  }): Promise<SystemUser> => {
    const resp = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || 'Falha ao entrar.');
    }
    applySessionTokens(data);
    if (data.state) {
      setDbState(data.state);
    }
    return data.user as SystemUser;
  };

  const handleRegisterLoginApi = async (payload: {
    name: string;
    username?: string;
    whatsapp: string;
    cpf: string;
    email: string;
    password: string;
    companyName: string;
    companyId?: string;
    jobTitle: string;
    pixKey: string;
  }): Promise<SystemUser> => {
    const resp = await fetch('/api/auth/register-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || 'Erro ao realizar cadastro.');
    }
    applySessionTokens(data);
    if (data.state) {
      setDbState(data.state);
    }
    return data.user as SystemUser;
  };

  const handleRecoverPasswordApi = async (payload: {
    email: string;
    cpf: string;
    whatsapp: string;
    newPassword: string;
  }): Promise<{ ok: boolean; message: string }> => {
    const resp = await fetch('/api/auth/recover-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || 'Erro ao recuperar senha.');
    }
    return { ok: true, message: data.message };
  };

  const handleLoginSuccess = (user: SystemUser) => {
    setCurrentUser(user);
    if (invitedCompanyId) {
      setSelectedCompanyId(invitedCompanyId);
      setDirectOpenCompanyId(invitedCompanyId);
      setActiveTab('POOL');
      setInvitedCompanyId(null);
      try {
        sessionStorage.removeItem(PENDING_INVITE_KEY);
      } catch {
        // ignore
      }
      const invComp = dbState.companies.find((c) => c.id === invitedCompanyId);
      showToast(
        `Bem-vindo(a), ${user.name}! Direcionado ao bolão "${invComp?.name || 'Convidado'}".`
      );
      return;
    }
    if (user.companyId) {
      setSelectedCompanyId(user.companyId);
    }
    showToast(`Bem-vindo(a), ${user.name}! Ambiente do seu Grupo de Bolão carregado.`);
  };

  const handleLogout = () => {
    currentUserRef.current = null;
    authTokenRef.current = null;
    refreshTokenRef.current = null;
    tokenExpiresAtRef.current = null;
    setCurrentUser(null);
    setAuthToken(null);
    setUserRole('COLLABORATOR');
    setActiveTab('COMPANIES');
    setUserModalTopic(null);
    fetch('/api/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.companies)) {
          setDbState(data);
        }
      })
      .catch(() => {});
  };

  if (!currentUser) {
    return (
      <ParticipantLoginForm
        companies={dbState.companies}
        existingUsers={dbState.users || []}
        invitedCompanyId={invitedCompanyId}
        onLoginSuccess={handleLoginSuccess}
        onLoginPasswordApi={handleLoginPasswordApi}
        onRegisterLoginApi={handleRegisterLoginApi}
        onRecoverPasswordApi={handleRecoverPasswordApi}
      />
    );
  }

  const selectedCompany =
    dbState.companies.find((c) => c.id === selectedCompanyId) ||
    dbState.companies[0];

  const selectedPool = selectedCompany
    ? dbState.pools.find((p) => p.companyId === selectedCompany.id) || dbState.pools[0]
    : dbState.pools[0];

  const isInsideBolaoSection =
    activeTab === 'PARTICIPANTS' ||
    activeTab === 'POOL' ||
    activeTab === 'GAMES' ||
    activeTab === 'PRINT' ||
    activeTab === 'STATS';

  const handleSelectCompany = (companyId: string) => {
    setSelectedCompanyId(companyId);
    setActiveTab('POOL');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateCompany = async (
    payload: any
  ): Promise<{ ok: boolean; error?: string; pool?: Pool }> => {
    const resp = await authFetch('/api/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: data.error || 'Erro ao criar Grupo de Bolão.' };
    }
    setDbState(data.state);
    setSelectedCompanyId(data.company.id);
    if (data.pool?.paymentMode === 'DIRECT_PIX' && data.pool?.activationStatus === 'PENDING') {
      setActiveTab('POOL');
      showToast(`Bolão "${data.company.name}" criado! Pague o Pix de ativação para liberar o modo Direto.`);
    } else {
      setActiveTab('COMPANIES');
      showToast(`Grupo de Bolão "${data.company.name}" criado com sucesso!`);
    }
    return { ok: true, pool: data.pool };
  };

  const handleTriggerOrganizerPayout = async (poolId: string) => {
    const resp = await authFetch(`/api/pools/${poolId}/payout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.status === 202 && data.pendingApproval) {
      if (data.state) setDbState(data.state);
      showToast(
        data.message ||
          'Repasse enviado para aprovação de alçada do Financeiro no ERP Admin.'
      );
      return;
    }
    if (!resp.ok) {
      const errMsg = data.error || 'Não foi possível disparar o repasse Pix.';
      showToast(errMsg);
      throw new Error(errMsg);
    }
    if (data.state) setDbState(data.state);
    showToast(`Repasse único enviado via Pix (ID: ${data.transferId})!`);
  };

  const handleConfirmPoolActivation = async (poolId: string) => {
    const resp = await authFetch(`/api/pools/${poolId}/confirm-activation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = data.error || 'Não foi possível confirmar a ativação.';
      showToast(errMsg);
      throw new Error(errMsg);
    }
    if (data.state) setDbState(data.state);
    showToast('Ativação do bolão confirmada! Taxa ZERO liberada nas cotas.');
  };

  const handleTransitionPoolLifecycle = async (
    poolId: string,
    targetStage: PoolLifecycleStage
  ) => {
    const resp = await authFetch(`/api/erp/pools/${poolId}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStage }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = data.error || 'Não foi possível alterar o estágio do bolão.';
      showToast(errMsg);
      throw new Error(errMsg);
    }
    if (data.state) setDbState(data.state);
    showToast('Estágio do bolão atualizado com sucesso!');
  };

  const handleUploadPoolReceipt = async (poolId: string, receiptDataUrl: string) => {
    const resp = await authFetch(`/api/erp/pools/${poolId}/receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ receiptDataUrl }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = data.error || 'Não foi possível salvar o comprovante da lotérica.';
      showToast(errMsg);
      throw new Error(errMsg);
    }
    if (data.state) setDbState(data.state);
    showToast('Comprovante oficial da lotérica anexado e verificado!');
  };

  const handleCreatePixPurchase = async (payload: any): Promise<QuotaPurchase> => {
    const resp = await authFetch('/api/payments/pix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = data.error || 'Erro ao gerar cobrança Pix.';
      showToast(errMsg);
      throw new Error(errMsg);
    }
    if (data.state) {
      setDbState(data.state);
    }
    showToast(
      data.purchase?.paymentStatus === 'CONFIRMED'
        ? 'Pix conciliado com Split automático! Cupom digital gerado.'
        : 'Cobrança Pix gerada com Split configurado.'
    );
    return data.purchase;
  };

  const handleConciliatePixNow = async (purchaseId: string): Promise<QuotaPurchase> => {
    const resp = await authFetch('/api/webhooks/asaas-conciliate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purchaseId }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const errMsg = data.error || 'Não foi possível conciliar o pagamento.';
      showToast(errMsg);
      throw new Error(errMsg);
    }
    if (data.state) {
      setDbState(data.state);
    }
    showToast('Pagamento Pix conciliado! Repasse enviado ao titular e taxa retida.');
    return data.purchase;
  };

  const handleRegisterParticipant = async (payload: any) => {
    const resp = await authFetch('/api/participants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok) {
      setDbState(data.state);
      showToast(`Participante "${data.participant.name}" cadastrado no Grupo de Bolão!`);
    } else if (data.error) {
      showToast(data.error);
    }
  };

  const handleUpdatePoolConfig = async (poolId: string, payload: any) => {
    const resp = await authFetch(`/api/pools/${poolId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok) {
      setDbState(data.state);
      showToast('Regras do Grupo de Bolão atualizadas!');
    } else if (data.error) {
      showToast(data.error);
    }
  };

  const handleAddGames = async (gamesList: any[]): Promise<boolean> => {
    if (!selectedCompany || !selectedPool) {
      showToast('Selecione um bolão antes de registrar volantes.', true);
      return false;
    }
    try {
      const resp = await authFetch('/api/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poolId: selectedPool.id,
          companyId: selectedCompany.id,
          lotteryType: selectedPool.lotteryType,
          games: gamesList,
          authorId: currentUser.id,
          authorName: currentUser.name,
          authorAvatar: currentUser.avatarInitials,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        if (data.state) setDbState(data.state);
        showToast(`${gamesList.length} volante(s) aprovado(s) e travado(s) com sucesso!`);
        return true;
      }
      showToast(data.error || 'Erro ao salvar volantes no banco de dados.', true);
      return false;
    } catch {
      showToast('Falha de conexão ao salvar volantes no banco de dados.', true);
      return false;
    }
  };

  const handleCreateSuggestion = async (payload: {
    numbers: number[];
    rationale: string;
  }): Promise<boolean> => {
    if (!selectedCompany || !selectedPool) {
      showToast('Selecione um bolão antes de enviar um jogo.', true);
      return false;
    }
    try {
      const resp = await authFetch('/api/suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId: selectedCompany.id,
          poolId: selectedPool.id,
          lotteryType: selectedPool.lotteryType,
          userId: currentUser.id,
          userName: currentUser.name,
          userAvatar: currentUser.avatarInitials,
          userJobTitle: currentUser.jobTitle,
          numbers: payload.numbers,
          rationale: payload.rationale,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        if (data.state) setDbState(data.state);
        showToast(
          `Jogo de ${payload.numbers.length} dezenas divulgado em Volantes!`
        );
        return true;
      }
      showToast(data.error || 'Erro ao salvar palpite no banco de dados.', true);
      return false;
    } catch {
      showToast('Falha de conexão ao salvar palpite no banco de dados.', true);
      return false;
    }
  };

  const handleSuggestionAction = async (
    suggestionId: string,
    action: 'VOTE' | 'APPROVE_GAME' | 'EDIT_NUMBERS',
    cost?: number,
    equivalentSimpleBets?: number,
    numbers?: number[],
    rationale?: string
  ): Promise<boolean> => {
    try {
      const resp = await authFetch(`/api/suggestions/${suggestionId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          cost,
          equivalentSimpleBets,
          numbers,
          rationale,
          actorId: currentUser.id,
          actorName: currentUser.name,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.state) setDbState(data.state);
        if (action === 'VOTE') {
          showToast(
            data.alreadyVoted
              ? 'Você já curtiu este jogo!'
              : 'Curtida registrada no jogo do participante!'
          );
        } else if (action === 'EDIT_NUMBERS') {
          showToast('Dezenas do seu jogo atualizadas com sucesso!');
        } else {
          showToast('Jogo aprovado como volante oficial! Dezenas travadas.');
        }
        return true;
      }
      const errData = await resp.json().catch(() => ({}));
      showToast(errData.error || 'Erro ao atualizar jogo no bolão.', true);
      return false;
    } catch {
      showToast('Falha de conexão ao atualizar jogo no bolão.', true);
      return false;
    }
  };

  const handleUpdateDrawnNumbers = async (
    poolId: string,
    drawnNumbers: number[],
    prizeTotalAmount: number
  ) => {
    await handleUpdatePoolConfig(poolId, { drawnNumbers, prizeTotalAmount });
    showToast('Simulação do sorteio atualizada nas Estatísticas!');
  };

  const handleUpdateSettings = async (payload: any) => {
    const resp = await authFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok) {
      setDbState(data.state);
      showToast(
        `Taxa administrativa global (${data.settings.defaultPlatformFeePercent}%) salva no Split Asaas!`
      );
    } else if (data.error) {
      showToast(data.error, true);
    }
  };

  const enqueueUserMutation = <T,>(task: () => Promise<T>): Promise<T> => {
    const next = userMutationQueueRef.current.then(task, task);
    userMutationQueueRef.current = next.catch(() => {});
    return next;
  };

  const handleAddEffectiveGames = async (gamesToAdd: EffectiveGame[]): Promise<boolean> => {
    return enqueueUserMutation(async () => {
      const activeUser = currentUserRef.current;
      if (!activeUser || gamesToAdd.length === 0) return false;
      try {
        const resp = await authFetch(`/api/users/${activeUser.id}/effective-games`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ games: gamesToAdd }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.user) {
          currentUserRef.current = data.user;
          setCurrentUser(data.user);
          if (data.state) {
            setDbState(data.state);
          }
          return true;
        }
        showToast(
          data.error || 'Erro ao salvar jogo(s) no banco de dados. Tente novamente.',
          true
        );
        return false;
      } catch {
        showToast(
          'Falha de conexão: os jogos NÃO foram salvos no banco de dados. Tente novamente.',
          true
        );
        return false;
      }
    });
  };

  const handleUpdateEffectiveGame = async (
    gameId: string,
    patch: Partial<EffectiveGame>
  ): Promise<boolean> => {
    return enqueueUserMutation(async () => {
      const activeUser = currentUserRef.current;
      if (!activeUser) return false;
      try {
        const resp = await authFetch(
          `/api/users/${activeUser.id}/effective-games/${encodeURIComponent(gameId)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
          }
        );
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.user) {
          currentUserRef.current = data.user;
          setCurrentUser(data.user);
          if (data.state) {
            setDbState(data.state);
          }
          return true;
        }
        showToast(
          data.error || 'Erro ao atualizar jogo no banco de dados.',
          true
        );
        return false;
      } catch {
        showToast('Falha de conexão ao atualizar jogo no banco de dados.', true);
        return false;
      }
    });
  };

  const handleDeleteEffectiveGame = async (gameId: string): Promise<boolean> => {
    return enqueueUserMutation(async () => {
      const activeUser = currentUserRef.current;
      if (!activeUser) return false;
      try {
        const resp = await authFetch(
          `/api/users/${activeUser.id}/effective-games/${encodeURIComponent(gameId)}`,
          {
            method: 'DELETE',
          }
        );
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.user) {
          currentUserRef.current = data.user;
          setCurrentUser(data.user);
          if (data.state) {
            setDbState(data.state);
          }
          return true;
        }
        showToast(
          data.error || 'Erro ao excluir jogo do banco de dados.',
          true
        );
        return false;
      } catch {
        showToast('Falha de conexão ao excluir jogo do banco de dados.', true);
        return false;
      }
    });
  };

  const handleUpdateUser = async (updatedFields: Partial<SystemUser>): Promise<boolean> => {
    return enqueueUserMutation(async () => {
      const activeUser = currentUserRef.current;
      if (!activeUser) return false;

      try {
        const resp = await authFetch(`/api/users/${activeUser.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedFields),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.user) {
          currentUserRef.current = data.user;
          setCurrentUser(data.user);
          if (data.state) {
            setDbState(data.state);
          }
          showToast('Alterações salvas com sucesso no banco de dados!');
          return true;
        }
        showToast(data.error || 'Erro ao salvar alterações no banco de dados.', true);
        return false;
      } catch {
        showToast('Falha de conexão ao salvar alterações no banco de dados.', true);
        return false;
      }
    });
  };

  return (
    <div
      style={{ backgroundColor: 'var(--brand-outer-bg)' }}
      className="min-h-screen w-full flex justify-center transition-colors"
    >
      {/* Responsive Shell: 430px Mobile App or 1120px Desktop Backoffice ERP when in ADMIN */}
      <div
        style={{ backgroundColor: 'var(--brand-canvas)' }}
        className={`w-full ${
          activeTab === 'ADMIN' && userRole === 'SUPER_ADMIN'
            ? 'max-w-[1120px]'
            : 'max-w-[430px]'
        } min-h-screen flex flex-col relative pb-16 shadow-lg transition-all`}
      >
        <MobileHeader
          currentUser={currentUser}
          userRole={userRole}
          authToken={authToken}
          onLogout={handleLogout}
          onNotify={showToast}
          onOpenUserSection={(topic) => {
            setActiveTab('COMPANIES');
            setUserModalTopic(topic);
          }}
          onChangeRole={(role) => {
            setUserRole(role);
            setUserModalTopic(null);
            if (role === 'SUPER_ADMIN') {
              setActiveTab('ADMIN');
              showToast('Configuração de Split da plataforma.');
            } else {
              setActiveTab('COMPANIES');
            }
          }}
        />

        <OfflineIndicator />

        {statusMessage && (
          <div
            className={`mx-4 mt-2 px-3.5 py-2.5 rounded-[4px] text-xs font-semibold flex items-center justify-between shadow-xs border ${
              statusMessage.isError
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                : 'bg-[#EBF4FC] border-[#CBE2F6] text-[#005CA9]'
            }`}
          >
            <span>{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className={`text-[11px] font-bold underline ml-2 ${
                statusMessage.isError ? 'text-[#B91C1C]' : 'text-[#005CA9]'
              }`}
            >
              OK
            </button>
          </div>
        )}

        <main className="flex-1">
          {/* 0. IMPRESSÃO PESSOAL DE JOGOS VIRTUAIS (FORA DO BOLÃO) */}
          {personalPrintPayload ? (
            <PoolPrintTab
              company={
                {
                  id: 'personal_comp',
                  name: currentUser.name,
                  cnpj: '00.000.000/0001-00',
                  segment: 'Jogos Pessoais',
                  logoInitials: currentUser.avatarInitials || 'US',
                  logoColor: '#005CA9',
                  managerName: currentUser.name,
                  managerPixKey: currentUser.pixKey || currentUser.cpf,
                  managerCpf: currentUser.cpf,
                  managerEmail: currentUser.email,
                  managerWhatsapp: currentUser.whatsapp,
                  asaasWalletId: 'wal_personal',
                  cityState: 'Brasil',
                  createdAt: new Date().toISOString(),
                } as Company
              }
              pool={
                {
                  id: 'personal_pool',
                  companyId: 'personal_comp',
                  title: personalPrintPayload.title,
                  lotteryType: personalPrintPayload.lotteryType,
                  contestNumber: 'Atual',
                  collectionMode: 'FIXED_QUOTA',
                  quotaValue: 0,
                  maxTargetAmount: 0,
                  maxQuotas: 1,
                  platformFeePercent: 0,
                  startDate: new Date().toISOString().slice(0, 10),
                  endDate: new Date().toISOString().slice(0, 10),
                  status: 'OPEN',
                  officialReceiptCode: 'VIRTUAL',
                  drawnNumbers: [],
                  prizeTotalAmount: 0,
                  createdAt: new Date().toISOString(),
                } as Pool
              }
              games={personalPrintPayload.games}
              onOpenGamesTab={() => {
                setPersonalPrintPayload(null);
                setUserModalTopic('PALPITES');
              }}
            />
          ) : isInsideBolaoSection ? (
            /* 1. SEÇÃO EXCLUSIVA DO BOLÃO */
            <>
              {activeTab === 'PARTICIPANTS' && selectedCompany && selectedPool && (
                <PoolParticipantsTab
                  currentUser={currentUser}
                  company={selectedCompany}
                  pool={selectedPool}
                  participants={dbState.participants}
                  purchases={dbState.purchases}
                  userRole={userRole}
                  onConciliatePixNow={handleConciliatePixNow}
                  onRegisterParticipant={handleRegisterParticipant}
                  onOpenCoupon={(purchase) => setSelectedCouponPurchase(purchase)}
                />
              )}

              {activeTab === 'POOL' && selectedCompany && selectedPool && (
                <PoolActionTab
                  currentUser={currentUser}
                  company={selectedCompany}
                  pool={selectedPool}
                  participants={dbState.participants}
                  purchases={dbState.purchases}
                  games={dbState.games}
                  settings={dbState.settings}
                  userRole={userRole}
                  onCreatePixPurchase={handleCreatePixPurchase}
                  onConciliatePixNow={handleConciliatePixNow}
                  onRegisterParticipant={handleRegisterParticipant}
                  onUpdatePoolConfig={handleUpdatePoolConfig}
                  onTriggerPayout={handleTriggerOrganizerPayout}
                  onConfirmActivation={handleConfirmPoolActivation}
                  onTransitionLifecycle={handleTransitionPoolLifecycle}
                  onOpenCoupon={(purchase) => setSelectedCouponPurchase(purchase)}
                />
              )}

              {activeTab === 'GAMES' && selectedCompany && selectedPool && (
                <GamesAuditTab
                  currentUser={currentUser}
                  companies={dbState.companies}
                  company={selectedCompany}
                  pool={selectedPool}
                  games={dbState.games}
                  suggestions={dbState.suggestions || []}
                  purchases={dbState.purchases}
                  auditLogs={dbState.auditLogs}
                  userRole={userRole}
                  onSelectCompanyTenant={(compId) => setSelectedCompanyId(compId)}
                  onAddGames={handleAddGames}
                  onCreateSuggestion={handleCreateSuggestion}
                  onSuggestionAction={handleSuggestionAction}
                  onUpdateDrawnNumbers={handleUpdateDrawnNumbers}
                  onUploadReceipt={handleUploadPoolReceipt}
                  onTransitionLifecycle={handleTransitionPoolLifecycle}
                  onOpenStatsTab={() => setActiveTab('STATS')}
                  onOpenPrintTab={() => {
                    setActiveTab('PRINT');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              )}

              {activeTab === 'PRINT' && selectedCompany && selectedPool && (
                <PoolPrintTab
                  company={selectedCompany}
                  pool={selectedPool}
                  games={dbState.games}
                  onOpenGamesTab={() => setActiveTab('GAMES')}
                />
              )}

              {activeTab === 'STATS' && selectedCompany && selectedPool && (
                <PoolStatsTab
                  company={selectedCompany}
                  pool={selectedPool}
                  participants={dbState.participants}
                  games={dbState.games}
                  suggestions={dbState.suggestions || []}
                  purchases={dbState.purchases}
                  onUpdateDrawnNumbers={handleUpdateDrawnNumbers}
                />
              )}
            </>
          ) : userRole === 'COLLABORATOR' || userModalTopic === 'PERFIL' ? (
            /* 2. LADO USUÁRIO */
            <UserAreaTab
              currentUser={currentUser}
              companies={dbState.companies}
              pools={dbState.pools}
              participants={dbState.participants}
              purchases={dbState.purchases}
              games={dbState.games}
              suggestions={dbState.suggestions || []}
              selectedCompanyId={selectedCompany?.id || ''}
              directOpenCompanyId={directOpenCompanyId}
              onClearDirectOpenCompany={() => setDirectOpenCompanyId(null)}
              onSelectCompany={handleSelectCompany}
              onUpdateUser={handleUpdateUser}
              onAddEffectiveGames={handleAddEffectiveGames}
              onUpdateEffectiveGame={handleUpdateEffectiveGame}
              onDeleteEffectiveGame={handleDeleteEffectiveGame}
              onCreateSuggestion={handleCreateSuggestion}
              onOpenCoupon={(purchase) => setSelectedCouponPurchase(purchase)}
              activeModalTopic={userModalTopic}
              onChangeModalTopic={setUserModalTopic}
              onNotify={showToast}
              onOpenPromoter={(preset) => {
                if (preset) {
                  setPromoterCreatePreset(preset);
                }
                setUserModalTopic(null);
                setUserRole('MANAGER');
                setActiveTab('COMPANIES');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenPersonalPrint={(payload) => {
                setPersonalPrintPayload(payload);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : activeTab === 'ADMIN' ? (
            /* 3. BACKOFFICE MASTER ERP */
            <AdminDashboardTab
              currentUser={currentUser}
              authToken={authToken}
              users={dbState.users || []}
              companies={dbState.companies}
              pools={dbState.pools}
              participants={dbState.participants}
              purchases={dbState.purchases}
              games={dbState.games}
              auditLogs={dbState.auditLogs}
              settings={dbState.settings}
              onUpdateSettings={handleUpdateSettings}
              onConciliatePixNow={handleConciliatePixNow}
              onConfirmActivation={handleConfirmPoolActivation}
              onTriggerPayout={handleTriggerOrganizerPayout}
              onTransitionLifecycle={handleTransitionPoolLifecycle}
              onSelectCompanyPool={handleSelectCompany}
              onOpenCoupon={(purchase) => setSelectedCouponPurchase(purchase)}
              onSyncState={(nextState) => setDbState(nextState)}
              onNotify={showToast}
            />
          ) : (
            /* 4. PAINEL PROMOTOR (Criação e Gestão de Bolões) */
            <CompaniesTab
              currentUser={currentUser}
              companies={dbState.companies}
              pools={dbState.pools}
              purchases={dbState.purchases}
              settings={dbState.settings}
              selectedCompanyId={selectedCompany?.id || ''}
              onSelectCompany={handleSelectCompany}
              onCreateCompany={handleCreateCompany}
              onUpdatePoolConfig={handleUpdatePoolConfig}
              initialCreatePreset={promoterCreatePreset}
              onClearCreatePreset={() => setPromoterCreatePreset(null)}
              onPromoteToOrganizer={async () => {
                await handleUpdateUser({ jobTitle: 'Promotor' });
                setUserRole('MANAGER');
                showToast('Perfil Promotor ativado com sucesso!');
              }}
            />
          )}
        </main>

        {selectedCouponPurchase && (
          <DigitalCouponModal
            purchase={selectedCouponPurchase}
            company={
              dbState.companies.find((c) => c.id === selectedCouponPurchase.companyId) ||
              selectedCompany
            }
            pool={
              dbState.pools.find((p) => p.id === selectedCouponPurchase.poolId) ||
              selectedPool
            }
            games={dbState.games.filter(
              (g) => g.poolId === selectedCouponPurchase.poolId
            )}
            onClose={() => setSelectedCouponPurchase(null)}
          />
        )}

        {/* Fixed Mobile Footer */}
        <footer
          className={`print:hidden fixed bottom-0 w-full ${
            activeTab === 'ADMIN' && userRole === 'SUPER_ADMIN'
              ? 'max-w-[1120px]'
              : 'max-w-[430px]'
          } z-30 caixa-footer-shadow grid ${
            isInsideBolaoSection ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {isInsideBolaoSection ? (
            /* MENU EXCLUSIVO DO BOLÃO: Voltar | Participantes | Pagamentos | Jogos | Estatísticas */
            <>
              <button
                type="button"
                onClick={() => {
                  setUserRole('COLLABORATOR');
                  setUserModalTopic('GRUPOS');
                  setActiveTab('COMPANIES');
                }}
                style={{ color: 'var(--brand-primary)' }}
                className="h-15 rounded-none flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer font-bold"
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-[10px] leading-none whitespace-nowrap">
                  Voltar
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserModalTopic(null);
                  setActiveTab('PARTICIPANTS');
                }}
                style={
                  activeTab === 'PARTICIPANTS'
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  activeTab === 'PARTICIPANTS'
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Users className="w-5 h-5" />
                <span className="text-[10px] leading-none whitespace-nowrap">
                  Participantes
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserModalTopic(null);
                  setActiveTab('POOL');
                }}
                style={
                  activeTab === 'POOL'
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  activeTab === 'POOL'
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Ticket className="w-5 h-5" />
                <span className="text-[9.5px] leading-tight text-center whitespace-normal">
                  Comprar<br/>Cotas
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserModalTopic(null);
                  setActiveTab('GAMES');
                }}
                style={
                  activeTab === 'GAMES' || activeTab === 'PRINT'
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  activeTab === 'GAMES' || activeTab === 'PRINT'
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Ticket className="w-5 h-5" />
                <span className="text-[9.5px] leading-tight text-center whitespace-normal">
                  Jogos Do<br/>bolão
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserModalTopic(null);
                  setActiveTab('STATS');
                }}
                style={
                  activeTab === 'STATS'
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  activeTab === 'STATS'
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <BarChart2 className="w-5 h-5" />
                <span className="text-[10px] leading-none whitespace-nowrap">
                  Estatísticas
                </span>
              </button>
            </>
          ) : (
            /* MENU DO LADO USUÁRIO (4 COLUNAS): Início | Loterias | Meus Jogos | Bolões */
            <>
              <button
                type="button"
                onClick={() => {
                  setPersonalPrintPayload(null);
                  setUserRole('COLLABORATOR');
                  setUserModalTopic(null);
                  setActiveTab('COMPANIES');
                }}
                style={
                  !personalPrintPayload &&
                  userRole === 'COLLABORATOR' &&
                  (userModalTopic === null || userModalTopic === 'INICIO')
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  !personalPrintPayload &&
                  userRole === 'COLLABORATOR' &&
                  (userModalTopic === null || userModalTopic === 'INICIO')
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Home className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">Início</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPersonalPrintPayload(null);
                  setUserRole('COLLABORATOR');
                  setUserModalTopic('PALPITES');
                  setActiveTab('COMPANIES');
                }}
                style={
                  !personalPrintPayload &&
                  userRole === 'COLLABORATOR' &&
                  userModalTopic === 'PALPITES'
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  !personalPrintPayload &&
                  userRole === 'COLLABORATOR' &&
                  userModalTopic === 'PALPITES'
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Clover className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">Loterias</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPersonalPrintPayload(null);
                  setUserRole('COLLABORATOR');
                  setUserModalTopic('MEUS_JOGOS');
                  setActiveTab('COMPANIES');
                }}
                style={
                  personalPrintPayload ||
                  (userRole === 'COLLABORATOR' && userModalTopic === 'MEUS_JOGOS')
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  personalPrintPayload ||
                  (userRole === 'COLLABORATOR' && userModalTopic === 'MEUS_JOGOS')
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Ticket className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">Meus Jogos</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPersonalPrintPayload(null);
                  setUserRole('COLLABORATOR');
                  setUserModalTopic('GRUPOS');
                  setActiveTab('COMPANIES');
                }}
                style={
                  !personalPrintPayload &&
                  (userModalTopic === 'GRUPOS' || userRole !== 'COLLABORATOR')
                    ? { color: 'var(--brand-primary)' }
                    : undefined
                }
                className={`h-15 rounded-none flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  !personalPrintPayload &&
                  (userModalTopic === 'GRUPOS' || userRole !== 'COLLABORATOR')
                    ? 'font-bold'
                    : 'text-[#64748B] hover:text-[#0F172A] font-medium'
                }`}
              >
                <Users className="w-5 h-5" />
                <span className="text-[11px] leading-none whitespace-nowrap">Bolões</span>
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
