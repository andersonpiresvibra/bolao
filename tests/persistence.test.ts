import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  LOTTERY_CONFIGS,
  generateCustomUserPalpites,
  getDefaultLotteryStats,
} from '../src/utils/lotteryMath.ts';

const API_BASE = process.env.VOLANT_TEST_API_BASE || 'http://localhost:3000';

async function isLiveServerAvailable(): Promise<boolean> {
  try {
    const resp = await fetch(`${API_BASE}/api/health`);
    if (!resp.ok) return false;
    const data = (await resp.json()) as any;
    return data?.status === 'ok' && data?.database === 'supabase';
  } catch {
    return false;
  }
}

test('Lotofácil generator produces 3 valid distinct 15-dozen games with exact pricing', () => {
  const stats = getDefaultLotteryStats('LOTOFACIL');
  const games = generateCustomUserPalpites({
    lotteryType: 'LOTOFACIL',
    dozensCount: 15,
    gamesCount: 3,
    useFavorites: false,
    favoriteNumbers: [],
    fixedNumbers: [],
    excludedNumbers: [],
    hotPercentage: 50,
    isPureRandom: false,
    stats,
  });

  assert.equal(games.length, 3);
  const cfg = LOTTERY_CONFIGS.LOTOFACIL;
  const expectedPrice = cfg.priceTable[15].price;

  for (const g of games) {
    assert.equal(g.lotteryType, 'LOTOFACIL');
    assert.equal(g.numbers.length, 15);
    assert.equal(new Set(g.numbers).size, 15);
    assert.ok(g.numbers.every((n) => n >= 1 && n <= 25));
    assert.equal(g.cost, expectedPrice);
  }
});

test('LIVE E2E Supabase persistence: 3 Lotofácil games (batch, concurrent clicks, lifecycle transitions, re-login, token refresh, delete)', async (t) => {
  const liveReady = await isLiveServerAvailable();
  if (!liveReady) {
    t.skip(`Servidor live com Supabase não disponível em ${API_BASE}`);
    return;
  }

  const uniqueTag = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const email = `e2e_lotofacil_${uniqueTag}@test.volant.local`;
  const password = `VolantE2E!${uniqueTag.slice(-4)}`;

  let userId = '';
  let accessToken = '';
  let refreshToken = '';

  try {
    // 1. Register temporary E2E test account
    const regResp = await fetch(`${API_BASE}/api/auth/register-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Teste E2E Lotofacil',
        username: `e2e_lf_${uniqueTag.slice(-6)}`,
        whatsapp: '11988887777',
        cpf: '',
        email,
        password,
        companyName: '',
        jobTitle: 'Apostador QA',
        pixKey: email,
      }),
    });
    const regData = (await regResp.json()) as any;
    assert.equal(regResp.status, 200, `Cadastro falhou: ${JSON.stringify(regData)}`);
    assert.ok(regData.accessToken, 'accessToken deve ser retornado no cadastro');
    assert.ok(regData.refreshToken, 'refreshToken deve ser retornado no cadastro');
    assert.ok(regData.user?.id, 'user.id deve ser retornado');

    userId = regData.user.id;
    accessToken = regData.accessToken;
    refreshToken = regData.refreshToken;

    // 2. Verify unauthenticated / invalid token is rejected with 401
    const unauthResp = await fetch(`${API_BASE}/api/users/${userId}/effective-games`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.jwt.token',
      },
      body: JSON.stringify({
        games: [
          {
            id: crypto.randomUUID(),
            lotteryType: 'LOTOFACIL',
            numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
            cost: 3.5,
            status: 'ELABORADO',
            contestNumber: '3350',
          },
        ],
      }),
    });
    assert.equal(unauthResp.status, 401, 'Token inválido deve retornar HTTP 401');

    // 3. Batch save 3 Lotofácil games (simulating "+ Salvar Todos os 3 Jogos")
    const batchGames = [0, 1, 2].map((idx) => ({
      id: crypto.randomUUID(),
      label: `Jogo Lotofácil Comum (15 DZ) #${idx + 1}`,
      lotteryType: 'LOTOFACIL' as const,
      contestMode: 'REGULAR' as const,
      contestNumber: '3350',
      numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 + idx],
      cost: 3.5,
      status: 'ELABORADO' as const,
    }));

    const batchResp = await fetch(`${API_BASE}/api/users/${userId}/effective-games`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ games: batchGames }),
    });
    const batchData = (await batchResp.json()) as any;
    assert.equal(batchResp.status, 200, `Batch save falhou: ${JSON.stringify(batchData)}`);
    assert.equal(batchData.addedGames?.length, 3);
    assert.equal(batchData.user?.effectiveGames?.length, 3);

    // 4. Fire 3 CONCURRENT rapid individual clicks via Promise.all (the exact bug that previously lost games!)
    const rapidGames = [3, 4, 5].map((idx) => ({
      id: crypto.randomUUID(),
      label: `Jogo Lotofácil Rápido #${idx + 1}`,
      lotteryType: 'LOTOFACIL' as const,
      contestMode: 'REGULAR' as const,
      contestNumber: '3350',
      numbers: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 + idx],
      cost: 3.5,
      status: 'ELABORADO' as const,
    }));

    const rapidResults = await Promise.all(
      rapidGames.map((g) =>
        fetch(`${API_BASE}/api/users/${userId}/effective-games`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ games: [g] }),
        }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }))
      )
    );

    for (const res of rapidResults) {
      assert.equal(res.status, 200, `Clique rápido falhou: ${JSON.stringify(res.body)}`);
    }

    // Verify ALL 6 games persisted in Supabase via fresh GET /api/state
    const stateResp1 = await fetch(`${API_BASE}/api/state`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    assert.equal(stateResp1.status, 200);
    const state1 = (await stateResp1.json()) as any;
    const dbUser1 = (state1.users || []).find((u: any) => u.id === userId);
    assert.equal(
      dbUser1?.effectiveGames?.length,
      6,
      `Esperado 6 jogos no Supabase após 3 batch + 3 cliques concorrentes, veio ${dbUser1?.effectiveGames?.length}`
    );

    // 5. Concurrent lifecycle status updates (ELABORADO -> A_FAZER -> FEITO) + reanalyze 16 dozens
    const [g1, g2, g3] = batchGames;
    const confirmResults = await Promise.all(
      [g1, g2, g3].map((g) =>
        fetch(`${API_BASE}/api/users/${userId}/effective-games/${g.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ status: 'FEITO' }),
        }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }))
      )
    );
    for (const res of confirmResults) {
      assert.equal(res.status, 200, `PATCH status FEITO falhou: ${JSON.stringify(res.body)}`);
    }

    // Reanalyze rapidGames[0] to 16 dozens
    const reanalyzeNums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 25];
    const reanalyzeResp = await fetch(
      `${API_BASE}/api/users/${userId}/effective-games/${rapidGames[0].id}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          numbers: reanalyzeNums,
          label: 'Jogo Lotofácil Comum (16 DZ)',
        }),
      }
    );
    const reanalyzeData = (await reanalyzeResp.json()) as any;
    assert.equal(reanalyzeResp.status, 200, `Reanálise falhou: ${JSON.stringify(reanalyzeData)}`);
    assert.equal(reanalyzeData.game?.numbers?.length, 16);

    // 6. Test Session Refresh (/api/auth/refresh) and write with refreshed token
    const refreshResp = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const refreshData = (await refreshResp.json()) as any;
    assert.equal(refreshResp.status, 200, `Refresh falhou: ${JSON.stringify(refreshData)}`);
    assert.ok(refreshData.accessToken, 'Novo accessToken deve ser emitido');
    accessToken = refreshData.accessToken;
    refreshToken = refreshData.refreshToken || refreshToken;

    // 7. Test Atomic Delete of 1 game (leaves 5 intact)
    const delGameResp = await fetch(
      `${API_BASE}/api/users/${userId}/effective-games/${rapidGames[2].id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    assert.equal(delGameResp.status, 200);

    // 8. Cold Re-Login (simulates closing PWA / opening on another phone)
    const loginResp = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: email, password }),
    });
    const loginData = (await loginResp.json()) as any;
    assert.equal(loginResp.status, 200, `Re-login falhou: ${JSON.stringify(loginData)}`);
    accessToken = loginData.accessToken;

    const persistedGames = loginData.user?.effectiveGames || [];
    assert.equal(persistedGames.length, 5, 'Deve recuperar exatamente 5 jogos após re-login');

    const persistedFeito = persistedGames.filter((g: any) => g.status === 'FEITO');
    assert.equal(persistedFeito.length, 3, 'Os 3 jogos marcados como Realizados devem persistir');

    const persistedReanalyzed = persistedGames.find((g: any) => g.id === rapidGames[0].id);
    assert.deepEqual(persistedReanalyzed?.numbers, reanalyzeNums);
  } finally {
    // Always clean up temporary test user so ZERO test records remain in Supabase
    if (userId && accessToken) {
      await fetch(`${API_BASE}/api/users/${userId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ password }),
      }).catch(() => {});
    }
  }
});
