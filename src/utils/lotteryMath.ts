import type { LotteryType, LotteryGame, PlayerSuggestion } from '../types.ts';

export interface LotteryRulesConfig {
  type: LotteryType;
  name: string;
  logoUrl: string;
  specialName: string;
  specialContestName: string;
  accentColor: string;
  bgTint: string;
  minNumbers: number;
  maxNumbers: number;
  totalPoolNumbers: number;
  baseSimpleBetPrice: number;
  prizeTiers: string[];
  priceTable: Record<number, { betsEquivalent: number; price: number; probabilityOneIn: number }>;
  allTimeMostPlayed: { number: number; drawnCount: number; frequencyPct: number }[];
  specialContestMostPlayed: { number: number; drawnCount: number; frequencyPct: number }[];
}

export const ALL_LOTTERY_TYPES: LotteryType[] = [
  'MEGA_SENA',
  'LOTOFACIL',
  'QUINA',
  'LOTOMANIA',
  'TIMEMANIA',
  'DUPLA_SENA',
  'DIA_DE_SORTE',
  'SUPER_SETE',
  'MAIS_MILIONARIA',
  'LOTECA',
];

export const LOTTERY_CONFIGS: Record<LotteryType, LotteryRulesConfig> = {
  MEGA_SENA: {
    type: 'MEGA_SENA',
    name: 'Mega-Sena',
    logoUrl: '/assets/loterias/mega-sena.svg',
    specialName: 'Mega da Virada — Concurso 2950',
    specialContestName: 'Mega-Sena da Virada',
    accentColor: '#009640',
    bgTint: '#F0FDF4',
    minNumbers: 6,
    maxNumbers: 20,
    totalPoolNumbers: 60,
    baseSimpleBetPrice: 6.0,
    prizeTiers: ['Sena (6 acertos)', 'Quina (5 acertos)', 'Quadra (4 acertos)'],
    priceTable: {
      6: { betsEquivalent: 1, price: 6.0, probabilityOneIn: 50063860 },
      7: { betsEquivalent: 7, price: 42.0, probabilityOneIn: 7151980 },
      8: { betsEquivalent: 28, price: 168.0, probabilityOneIn: 1787995 },
      9: { betsEquivalent: 84, price: 504.0, probabilityOneIn: 595998 },
      10: { betsEquivalent: 210, price: 1260.0, probabilityOneIn: 238399 },
      11: { betsEquivalent: 462, price: 2772.0, probabilityOneIn: 108363 },
      12: { betsEquivalent: 924, price: 5544.0, probabilityOneIn: 54182 },
      13: { betsEquivalent: 1716, price: 10296.0, probabilityOneIn: 29175 },
      14: { betsEquivalent: 3003, price: 18018.0, probabilityOneIn: 16671 },
      15: { betsEquivalent: 5005, price: 30030.0, probabilityOneIn: 10003 },
      16: { betsEquivalent: 8008, price: 48048.0, probabilityOneIn: 6252 },
      17: { betsEquivalent: 12376, price: 74256.0, probabilityOneIn: 4045 },
      18: { betsEquivalent: 18564, price: 111384.0, probabilityOneIn: 2697 },
      19: { betsEquivalent: 27132, price: 162792.0, probabilityOneIn: 1845 },
      20: { betsEquivalent: 38760, price: 232560.0, probabilityOneIn: 1292 },
    },
    // Historical Official All-Time Most Drawn & Played Numbers (Mega-Sena)
    allTimeMostPlayed: [
      { number: 10, drawnCount: 329, frequencyPct: 11.8 },
      { number: 53, drawnCount: 319, frequencyPct: 11.4 },
      { number: 5, drawnCount: 311, frequencyPct: 11.1 },
      { number: 37, drawnCount: 304, frequencyPct: 10.9 },
      { number: 34, drawnCount: 302, frequencyPct: 10.8 },
      { number: 33, drawnCount: 300, frequencyPct: 10.7 },
      { number: 38, drawnCount: 298, frequencyPct: 10.6 },
      { number: 23, drawnCount: 297, frequencyPct: 10.5 },
      { number: 4, drawnCount: 295, frequencyPct: 10.4 },
      { number: 17, drawnCount: 294, frequencyPct: 10.4 },
      { number: 42, drawnCount: 293, frequencyPct: 10.3 },
      { number: 30, drawnCount: 291, frequencyPct: 10.2 },
    ],
    specialContestMostPlayed: [
      { number: 10, drawnCount: 5, frequencyPct: 31.2 },
      { number: 5, drawnCount: 4, frequencyPct: 25.0 },
      { number: 33, drawnCount: 4, frequencyPct: 25.0 },
      { number: 3, drawnCount: 4, frequencyPct: 25.0 },
      { number: 20, drawnCount: 4, frequencyPct: 25.0 },
      { number: 34, drawnCount: 4, frequencyPct: 25.0 },
      { number: 36, drawnCount: 4, frequencyPct: 25.0 },
      { number: 58, drawnCount: 4, frequencyPct: 25.0 },
    ],
  },
  LOTOFACIL: {
    type: 'LOTOFACIL',
    name: 'Lotofácil',
    logoUrl: '/assets/loterias/lotofacil.svg',
    specialName: 'Lotofácil da Independência / Fim de Ano',
    specialContestName: 'Lotofácil da Independência',
    accentColor: '#951B81',
    bgTint: '#FAF5FF',
    minNumbers: 15,
    maxNumbers: 20,
    totalPoolNumbers: 25,
    baseSimpleBetPrice: 3.5,
    prizeTiers: ['15 pontos', '14 pontos', '13 pontos', '12 pontos', '11 pontos'],
    priceTable: {
      15: { betsEquivalent: 1, price: 3.5, probabilityOneIn: 3268760 },
      16: { betsEquivalent: 16, price: 56.0, probabilityOneIn: 204298 },
      17: { betsEquivalent: 136, price: 476.0, probabilityOneIn: 24035 },
      18: { betsEquivalent: 816, price: 2856.0, probabilityOneIn: 4006 },
      19: { betsEquivalent: 3876, price: 13566.0, probabilityOneIn: 843 },
      20: { betsEquivalent: 15504, price: 54264.0, probabilityOneIn: 211 },
    },
    allTimeMostPlayed: [
      { number: 20, drawnCount: 2118, frequencyPct: 62.8 },
      { number: 10, drawnCount: 2104, frequencyPct: 62.4 },
      { number: 25, drawnCount: 2095, frequencyPct: 62.1 },
      { number: 11, drawnCount: 2081, frequencyPct: 61.7 },
      { number: 13, drawnCount: 2069, frequencyPct: 61.3 },
      { number: 24, drawnCount: 2062, frequencyPct: 61.1 },
      { number: 14, drawnCount: 2058, frequencyPct: 61.0 },
      { number: 3, drawnCount: 2051, frequencyPct: 60.8 },
      { number: 4, drawnCount: 2047, frequencyPct: 60.6 },
      { number: 1, drawnCount: 2040, frequencyPct: 60.4 },
      { number: 12, drawnCount: 2036, frequencyPct: 60.3 },
      { number: 2, drawnCount: 2031, frequencyPct: 60.1 },
      { number: 15, drawnCount: 2028, frequencyPct: 60.0 },
      { number: 22, drawnCount: 2020, frequencyPct: 59.8 },
      { number: 9, drawnCount: 2015, frequencyPct: 59.6 },
    ],
    specialContestMostPlayed: [
      { number: 3, drawnCount: 12, frequencyPct: 85.7 },
      { number: 6, drawnCount: 12, frequencyPct: 85.7 },
      { number: 22, drawnCount: 12, frequencyPct: 85.7 },
      { number: 12, drawnCount: 11, frequencyPct: 78.6 },
      { number: 14, drawnCount: 11, frequencyPct: 78.6 },
      { number: 23, drawnCount: 11, frequencyPct: 78.6 },
      { number: 24, drawnCount: 11, frequencyPct: 78.6 },
      { number: 25, drawnCount: 11, frequencyPct: 78.6 },
    ],
  },
  QUINA: {
    type: 'QUINA',
    name: 'Quina',
    logoUrl: '/assets/loterias/quina.svg',
    specialName: 'Quina de São João / Especial Corporativo',
    specialContestName: 'Quina de São João',
    accentColor: '#260085',
    bgTint: '#EFF6FF',
    minNumbers: 5,
    maxNumbers: 15,
    totalPoolNumbers: 80,
    baseSimpleBetPrice: 3.0,
    prizeTiers: ['Quina (5 acertos)', 'Quadra (4 acertos)', 'Terno (3 acertos)', 'Duque (2 acertos)'],
    priceTable: {
      5: { betsEquivalent: 1, price: 3.0, probabilityOneIn: 24040016 },
      6: { betsEquivalent: 6, price: 18.0, probabilityOneIn: 4006669 },
      7: { betsEquivalent: 21, price: 63.0, probabilityOneIn: 1144763 },
      8: { betsEquivalent: 56, price: 168.0, probabilityOneIn: 429286 },
      9: { betsEquivalent: 126, price: 378.0, probabilityOneIn: 190794 },
      10: { betsEquivalent: 252, price: 756.0, probabilityOneIn: 95396 },
      11: { betsEquivalent: 462, price: 1386.0, probabilityOneIn: 52035 },
      12: { betsEquivalent: 792, price: 2376.0, probabilityOneIn: 30354 },
      13: { betsEquivalent: 1287, price: 3861.0, probabilityOneIn: 18679 },
      14: { betsEquivalent: 2002, price: 6006.0, probabilityOneIn: 12008 },
      15: { betsEquivalent: 3003, price: 9009.0, probabilityOneIn: 8005 },
    },
    allTimeMostPlayed: [
      { number: 4, drawnCount: 469, frequencyPct: 7.4 },
      { number: 49, drawnCount: 454, frequencyPct: 7.2 },
      { number: 26, drawnCount: 451, frequencyPct: 7.1 },
      { number: 52, drawnCount: 448, frequencyPct: 7.1 },
      { number: 31, drawnCount: 443, frequencyPct: 7.0 },
      { number: 44, drawnCount: 440, frequencyPct: 6.9 },
      { number: 39, drawnCount: 438, frequencyPct: 6.9 },
      { number: 53, drawnCount: 436, frequencyPct: 6.8 },
      { number: 15, drawnCount: 434, frequencyPct: 6.8 },
      { number: 5, drawnCount: 431, frequencyPct: 6.7 },
    ],
    specialContestMostPlayed: [
      { number: 55, drawnCount: 4, frequencyPct: 28.6 },
      { number: 14, drawnCount: 4, frequencyPct: 28.6 },
      { number: 15, drawnCount: 3, frequencyPct: 21.4 },
      { number: 17, drawnCount: 3, frequencyPct: 21.4 },
      { number: 26, drawnCount: 3, frequencyPct: 21.4 },
      { number: 28, drawnCount: 3, frequencyPct: 21.4 },
      { number: 79, drawnCount: 3, frequencyPct: 21.4 },
      { number: 7, drawnCount: 3, frequencyPct: 21.4 },
    ],
  },
  LOTOMANIA: {
    type: 'LOTOMANIA',
    name: 'Lotomania',
    logoUrl: '/assets/loterias/lotomania.svg',
    specialName: 'Lotomania de Páscoa',
    specialContestName: 'Lotomania de Páscoa',
    accentColor: '#F78100',
    bgTint: '#FFF7ED',
    minNumbers: 20,
    maxNumbers: 50,
    totalPoolNumbers: 100,
    baseSimpleBetPrice: 3.0,
    prizeTiers: ['20 acertos', '19 acertos', '18 acertos', '17 acertos', '16 acertos', '0 acertos'],
    priceTable: {
      20: { betsEquivalent: 1, price: 3.0, probabilityOneIn: 11372635 },
      50: { betsEquivalent: 1, price: 3.0, probabilityOneIn: 11372635 },
    },
    allTimeMostPlayed: [
      { number: 47, drawnCount: 540, frequencyPct: 21.2 },
      { number: 43, drawnCount: 536, frequencyPct: 21.0 },
      { number: 49, drawnCount: 534, frequencyPct: 20.9 },
      { number: 54, drawnCount: 530, frequencyPct: 20.8 },
      { number: 31, drawnCount: 528, frequencyPct: 20.7 },
      { number: 17, drawnCount: 525, frequencyPct: 20.6 },
      { number: 41, drawnCount: 523, frequencyPct: 20.5 },
      { number: 92, drawnCount: 520, frequencyPct: 20.4 },
      { number: 24, drawnCount: 518, frequencyPct: 20.3 },
      { number: 67, drawnCount: 515, frequencyPct: 20.2 },
    ],
    specialContestMostPlayed: [
      { number: 47, drawnCount: 5, frequencyPct: 45.0 },
      { number: 17, drawnCount: 5, frequencyPct: 45.0 },
      { number: 43, drawnCount: 4, frequencyPct: 36.0 },
      { number: 31, drawnCount: 4, frequencyPct: 36.0 },
      { number: 54, drawnCount: 4, frequencyPct: 36.0 },
      { number: 92, drawnCount: 4, frequencyPct: 36.0 },
      { number: 24, drawnCount: 4, frequencyPct: 36.0 },
      { number: 67, drawnCount: 4, frequencyPct: 36.0 },
    ],
  },
  DUPLA_SENA: {
    type: 'DUPLA_SENA',
    name: 'Dupla Sena',
    logoUrl: '/assets/loterias/dupla-sena.svg',
    specialName: 'Dupla de Páscoa',
    specialContestName: 'Dupla de Páscoa',
    accentColor: '#A61324',
    bgTint: '#FFF1F2',
    minNumbers: 6,
    maxNumbers: 15,
    totalPoolNumbers: 50,
    baseSimpleBetPrice: 3.0,
    prizeTiers: ['Sena (6 acertos)', 'Quina (5 acertos)', 'Quadra (4 acertos)', 'Terno (3 acertos)'],
    priceTable: {
      6: { betsEquivalent: 1, price: 3.0, probabilityOneIn: 15890700 },
      7: { betsEquivalent: 7, price: 21.0, probabilityOneIn: 2270100 },
      8: { betsEquivalent: 28, price: 84.0, probabilityOneIn: 567525 },
      9: { betsEquivalent: 84, price: 252.0, probabilityOneIn: 189175 },
      10: { betsEquivalent: 210, price: 630.0, probabilityOneIn: 75670 },
      11: { betsEquivalent: 462, price: 1386.0, probabilityOneIn: 34395 },
      12: { betsEquivalent: 924, price: 2772.0, probabilityOneIn: 17197 },
      13: { betsEquivalent: 1716, price: 5148.0, probabilityOneIn: 9260 },
      14: { betsEquivalent: 3003, price: 9009.0, probabilityOneIn: 5291 },
      15: { betsEquivalent: 5005, price: 15015.0, probabilityOneIn: 3174 },
    },
    allTimeMostPlayed: [
      { number: 39, drawnCount: 382, frequencyPct: 14.1 },
      { number: 14, drawnCount: 378, frequencyPct: 13.9 },
      { number: 33, drawnCount: 375, frequencyPct: 13.8 },
      { number: 19, drawnCount: 372, frequencyPct: 13.7 },
      { number: 45, drawnCount: 370, frequencyPct: 13.6 },
      { number: 12, drawnCount: 368, frequencyPct: 13.5 },
      { number: 25, drawnCount: 365, frequencyPct: 13.4 },
      { number: 4, drawnCount: 362, frequencyPct: 13.3 },
      { number: 28, drawnCount: 360, frequencyPct: 13.2 },
      { number: 50, drawnCount: 358, frequencyPct: 13.1 },
    ],
    specialContestMostPlayed: [
      { number: 39, drawnCount: 4, frequencyPct: 33.3 },
      { number: 14, drawnCount: 4, frequencyPct: 33.3 },
      { number: 33, drawnCount: 4, frequencyPct: 33.3 },
      { number: 19, drawnCount: 3, frequencyPct: 25.0 },
      { number: 45, drawnCount: 3, frequencyPct: 25.0 },
      { number: 12, drawnCount: 3, frequencyPct: 25.0 },
      { number: 25, drawnCount: 3, frequencyPct: 25.0 },
      { number: 4, drawnCount: 3, frequencyPct: 25.0 },
    ],
  },
  TIMEMANIA: {
    type: 'TIMEMANIA',
    name: 'Timemania',
    logoUrl: '/assets/loterias/timemania.svg',
    specialName: 'Timemania Especial',
    specialContestName: 'Timemania Especial',
    accentColor: '#12923D',
    bgTint: '#F0FDF4',
    minNumbers: 10,
    maxNumbers: 10,
    totalPoolNumbers: 80,
    baseSimpleBetPrice: 3.5,
    prizeTiers: ['7 acertos', '6 acertos', '5 acertos', '4 acertos', '3 acertos', 'Time do Coração'],
    priceTable: {
      10: { betsEquivalent: 1, price: 3.5, probabilityOneIn: 26472637 },
    },
    allTimeMostPlayed: [
      { number: 20, drawnCount: 248, frequencyPct: 11.4 },
      { number: 72, drawnCount: 245, frequencyPct: 11.2 },
      { number: 66, drawnCount: 242, frequencyPct: 11.1 },
      { number: 21, drawnCount: 239, frequencyPct: 11.0 },
      { number: 35, drawnCount: 236, frequencyPct: 10.8 },
      { number: 50, drawnCount: 234, frequencyPct: 10.7 },
      { number: 49, drawnCount: 231, frequencyPct: 10.6 },
      { number: 79, drawnCount: 229, frequencyPct: 10.5 },
      { number: 42, drawnCount: 227, frequencyPct: 10.4 },
      { number: 15, drawnCount: 225, frequencyPct: 10.3 },
    ],
    specialContestMostPlayed: [
      { number: 20, drawnCount: 4, frequencyPct: 28.0 },
      { number: 72, drawnCount: 4, frequencyPct: 28.0 },
      { number: 66, drawnCount: 3, frequencyPct: 21.0 },
      { number: 21, drawnCount: 3, frequencyPct: 21.0 },
      { number: 35, drawnCount: 3, frequencyPct: 21.0 },
      { number: 50, drawnCount: 3, frequencyPct: 21.0 },
      { number: 49, drawnCount: 3, frequencyPct: 21.0 },
      { number: 79, drawnCount: 3, frequencyPct: 21.0 },
    ],
  },
  DIA_DE_SORTE: {
    type: 'DIA_DE_SORTE',
    name: 'Dia de Sorte',
    logoUrl: '/assets/loterias/dia-de-sorte.svg',
    specialName: 'Dia de Sorte Especial',
    specialContestName: 'Dia de Sorte Especial',
    accentColor: '#CB852B',
    bgTint: '#FFFBEB',
    minNumbers: 7,
    maxNumbers: 15,
    totalPoolNumbers: 31,
    baseSimpleBetPrice: 2.5,
    prizeTiers: ['7 acertos', '6 acertos', '5 acertos', '4 acertos', 'Mês da Sorte'],
    priceTable: {
      7: { betsEquivalent: 1, price: 2.5, probabilityOneIn: 2629575 },
      8: { betsEquivalent: 8, price: 20.0, probabilityOneIn: 328696 },
      9: { betsEquivalent: 36, price: 90.0, probabilityOneIn: 73043 },
      10: { betsEquivalent: 120, price: 300.0, probabilityOneIn: 21913 },
      11: { betsEquivalent: 330, price: 825.0, probabilityOneIn: 7968 },
      12: { betsEquivalent: 792, price: 1980.0, probabilityOneIn: 3320 },
      13: { betsEquivalent: 1716, price: 4290.0, probabilityOneIn: 1532 },
      14: { betsEquivalent: 3432, price: 8580.0, probabilityOneIn: 766 },
      15: { betsEquivalent: 6435, price: 16087.5, probabilityOneIn: 408 },
    },
    allTimeMostPlayed: [
      { number: 10, drawnCount: 256, frequencyPct: 25.4 },
      { number: 7, drawnCount: 252, frequencyPct: 25.0 },
      { number: 23, drawnCount: 249, frequencyPct: 24.7 },
      { number: 4, drawnCount: 246, frequencyPct: 24.4 },
      { number: 18, drawnCount: 244, frequencyPct: 24.2 },
      { number: 20, drawnCount: 241, frequencyPct: 23.9 },
      { number: 15, drawnCount: 239, frequencyPct: 23.7 },
      { number: 8, drawnCount: 237, frequencyPct: 23.5 },
      { number: 11, drawnCount: 235, frequencyPct: 23.3 },
      { number: 29, drawnCount: 233, frequencyPct: 23.1 },
    ],
    specialContestMostPlayed: [
      { number: 10, drawnCount: 5, frequencyPct: 35.0 },
      { number: 7, drawnCount: 5, frequencyPct: 35.0 },
      { number: 23, drawnCount: 4, frequencyPct: 28.0 },
      { number: 4, drawnCount: 4, frequencyPct: 28.0 },
      { number: 18, drawnCount: 4, frequencyPct: 28.0 },
      { number: 20, drawnCount: 4, frequencyPct: 28.0 },
      { number: 15, drawnCount: 4, frequencyPct: 28.0 },
      { number: 8, drawnCount: 4, frequencyPct: 28.0 },
    ],
  },
  SUPER_SETE: {
    type: 'SUPER_SETE',
    name: 'Super Sete',
    logoUrl: '/assets/loterias/super-sete.svg',
    specialName: 'Super Sete Especial',
    specialContestName: 'Super Sete Especial',
    accentColor: '#769F1A',
    bgTint: '#F7FEE7',
    minNumbers: 7,
    maxNumbers: 14,
    totalPoolNumbers: 70,
    baseSimpleBetPrice: 3.0,
    prizeTiers: ['7 colunas', '6 colunas', '5 colunas', '4 colunas', '3 colunas'],
    priceTable: {
      7: { betsEquivalent: 1, price: 3.0, probabilityOneIn: 10000000 },
      8: { betsEquivalent: 2, price: 6.0, probabilityOneIn: 5000000 },
      9: { betsEquivalent: 4, price: 12.0, probabilityOneIn: 2500000 },
      10: { betsEquivalent: 8, price: 24.0, probabilityOneIn: 1250000 },
      11: { betsEquivalent: 16, price: 48.0, probabilityOneIn: 625000 },
      12: { betsEquivalent: 32, price: 96.0, probabilityOneIn: 312500 },
      13: { betsEquivalent: 64, price: 192.0, probabilityOneIn: 156250 },
      14: { betsEquivalent: 128, price: 384.0, probabilityOneIn: 78125 },
    },
    allTimeMostPlayed: [
      { number: 7, drawnCount: 95, frequencyPct: 14.8 },
      { number: 14, drawnCount: 92, frequencyPct: 14.3 },
      { number: 21, drawnCount: 90, frequencyPct: 14.0 },
      { number: 28, drawnCount: 88, frequencyPct: 13.7 },
      { number: 35, drawnCount: 86, frequencyPct: 13.4 },
      { number: 42, drawnCount: 84, frequencyPct: 13.1 },
      { number: 49, drawnCount: 82, frequencyPct: 12.8 },
      { number: 56, drawnCount: 80, frequencyPct: 12.5 },
    ],
    specialContestMostPlayed: [
      { number: 7, drawnCount: 4, frequencyPct: 30.0 },
      { number: 14, drawnCount: 4, frequencyPct: 30.0 },
      { number: 21, drawnCount: 3, frequencyPct: 22.0 },
      { number: 28, drawnCount: 3, frequencyPct: 22.0 },
      { number: 35, drawnCount: 3, frequencyPct: 22.0 },
      { number: 42, drawnCount: 3, frequencyPct: 22.0 },
    ],
  },
  MAIS_MILIONARIA: {
    type: 'MAIS_MILIONARIA',
    name: '+Milionária',
    logoUrl: '/assets/loterias/mais-milionaria.svg',
    specialName: '+Milionária Especial',
    specialContestName: '+Milionária Especial',
    accentColor: '#1B365D',
    bgTint: '#EFF6FF',
    minNumbers: 6,
    maxNumbers: 12,
    totalPoolNumbers: 50,
    baseSimpleBetPrice: 6.0,
    prizeTiers: ['6 acertos + 2 trevos', '6 acertos + 1 trevo', '5 acertos + 2 trevos', '5 acertos'],
    priceTable: {
      6: { betsEquivalent: 1, price: 6.0, probabilityOneIn: 238360500 },
      7: { betsEquivalent: 7, price: 42.0, probabilityOneIn: 34051500 },
      8: { betsEquivalent: 28, price: 168.0, probabilityOneIn: 8512875 },
      9: { betsEquivalent: 84, price: 504.0, probabilityOneIn: 2837625 },
      10: { betsEquivalent: 210, price: 1260.0, probabilityOneIn: 1135050 },
      11: { betsEquivalent: 462, price: 2772.0, probabilityOneIn: 515931 },
      12: { betsEquivalent: 924, price: 5544.0, probabilityOneIn: 257965 },
    },
    allTimeMostPlayed: [
      { number: 6, drawnCount: 42, frequencyPct: 16.5 },
      { number: 15, drawnCount: 40, frequencyPct: 15.7 },
      { number: 21, drawnCount: 39, frequencyPct: 15.3 },
      { number: 25, drawnCount: 38, frequencyPct: 14.9 },
      { number: 33, drawnCount: 37, frequencyPct: 14.5 },
      { number: 41, drawnCount: 36, frequencyPct: 14.1 },
      { number: 44, drawnCount: 35, frequencyPct: 13.7 },
      { number: 49, drawnCount: 34, frequencyPct: 13.3 },
    ],
    specialContestMostPlayed: [
      { number: 6, drawnCount: 3, frequencyPct: 30.0 },
      { number: 15, drawnCount: 3, frequencyPct: 30.0 },
      { number: 21, drawnCount: 3, frequencyPct: 30.0 },
      { number: 25, drawnCount: 2, frequencyPct: 20.0 },
      { number: 33, drawnCount: 2, frequencyPct: 20.0 },
      { number: 41, drawnCount: 2, frequencyPct: 20.0 },
    ],
  },
  LOTECA: {
    type: 'LOTECA',
    name: 'Loteca',
    logoUrl: '/assets/loterias/loteca.svg',
    specialName: 'Loteca Especial',
    specialContestName: 'Loteca Especial',
    accentColor: '#0066B3',
    bgTint: '#EFF6FF',
    minNumbers: 14,
    maxNumbers: 18,
    totalPoolNumbers: 42,
    baseSimpleBetPrice: 4.0,
    prizeTiers: ['14 acertos (1ª faixa)', '13 acertos (2ª faixa)'],
    priceTable: {
      14: { betsEquivalent: 1, price: 4.0, probabilityOneIn: 4782969 },
      15: { betsEquivalent: 2, price: 8.0, probabilityOneIn: 2391484 },
      16: { betsEquivalent: 4, price: 16.0, probabilityOneIn: 1195742 },
      17: { betsEquivalent: 8, price: 32.0, probabilityOneIn: 597871 },
      18: { betsEquivalent: 16, price: 64.0, probabilityOneIn: 298935 },
    },
    allTimeMostPlayed: [
      { number: 1, drawnCount: 620, frequencyPct: 48.0 },
      { number: 4, drawnCount: 605, frequencyPct: 46.8 },
      { number: 7, drawnCount: 590, frequencyPct: 45.6 },
      { number: 10, drawnCount: 580, frequencyPct: 44.9 },
      { number: 13, drawnCount: 575, frequencyPct: 44.5 },
      { number: 16, drawnCount: 560, frequencyPct: 43.3 },
      { number: 19, drawnCount: 550, frequencyPct: 42.5 },
      { number: 22, drawnCount: 540, frequencyPct: 41.8 },
    ],
    specialContestMostPlayed: [
      { number: 1, drawnCount: 6, frequencyPct: 50.0 },
      { number: 4, drawnCount: 5, frequencyPct: 42.0 },
      { number: 7, drawnCount: 5, frequencyPct: 42.0 },
      { number: 10, drawnCount: 5, frequencyPct: 42.0 },
      { number: 13, drawnCount: 4, frequencyPct: 33.0 },
      { number: 16, drawnCount: 4, frequencyPct: 33.0 },
    ],
  },
};

export const OFFICIAL_LOTTERY_PRICES_VERSION = 'caixa-2025-07';

export interface LotteryPriceTariff {
  baseSimpleBetPrice: number;
  priceTable: Record<number, { betsEquivalent: number; price: number; probabilityOneIn: number }>;
}

/**
 * Returns the canonical official Caixa bet price for a lottery type and number count.
 */
export function getOfficialLotteryBetPrice(
  lotteryType: LotteryType,
  dozensCount: number
): number {
  const cfg = LOTTERY_CONFIGS[lotteryType];
  if (!cfg) return 0;
  const entry = cfg.priceTable[dozensCount] || cfg.priceTable[cfg.minNumbers];
  const rawPrice = entry?.price ?? cfg.baseSimpleBetPrice;
  return Number(rawPrice.toFixed(2));
}

/**
 * Exports the authoritative price tariff snapshot for all 10 lotteries (served via /api/lottery-prices).
 */
export function getOfficialLotteryPricesSnapshot(): Record<LotteryType, LotteryPriceTariff> {
  const result = {} as Record<LotteryType, LotteryPriceTariff>;
  for (const lt of ALL_LOTTERY_TYPES) {
    const cfg = LOTTERY_CONFIGS[lt];
    result[lt] = {
      baseSimpleBetPrice: cfg.baseSimpleBetPrice,
      priceTable: cfg.priceTable,
    };
  }
  return result;
}

/**
 * Synchronizes LOTTERY_CONFIGS in-memory with authoritative prices received from the server.
 */
export function applySyncedLotteryPrices(
  pricesMap?: Partial<Record<LotteryType, Partial<LotteryPriceTariff>>>
): boolean {
  if (!pricesMap || typeof pricesMap !== 'object') return false;
  let changed = false;
  for (const lt of ALL_LOTTERY_TYPES) {
    const incoming = pricesMap[lt];
    if (!incoming) continue;
    const cfg = LOTTERY_CONFIGS[lt];
    if (
      typeof incoming.baseSimpleBetPrice === 'number' &&
      Number.isFinite(incoming.baseSimpleBetPrice) &&
      incoming.baseSimpleBetPrice > 0 &&
      incoming.baseSimpleBetPrice !== cfg.baseSimpleBetPrice
    ) {
      cfg.baseSimpleBetPrice = Number(incoming.baseSimpleBetPrice.toFixed(2));
      changed = true;
    }
    if (incoming.priceTable && typeof incoming.priceTable === 'object') {
      for (const [dzKey, row] of Object.entries(incoming.priceTable)) {
        const dz = Number(dzKey);
        if (
          !Number.isFinite(dz) ||
          !row ||
          typeof row.price !== 'number' ||
          !Number.isFinite(row.price) ||
          row.price <= 0
        ) {
          continue;
        }
        const existing = cfg.priceTable[dz];
        const nextPrice = Number(row.price.toFixed(2));
        if (!existing || existing.price !== nextPrice) {
          cfg.priceTable[dz] = {
            betsEquivalent: existing?.betsEquivalent ?? row.betsEquivalent ?? 1,
            price: nextPrice,
            probabilityOneIn: existing?.probabilityOneIn ?? row.probabilityOneIn ?? 1,
          };
          changed = true;
        }
      }
    }
  }
  return changed;
}

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

/**
 * Calculates the most played numbers by players of a specific company
 * combining official games and player suggestions (palpites).
 */
export function calculateCompanyMostPlayedNumbers(
  companyGames: LotteryGame[],
  companySuggestions: PlayerSuggestion[],
  topLimit = 12
): { number: number; count: number; percentage: number }[] {
  const counts: Record<number, number> = {};
  const totalTickets = Math.max(1, companyGames.length + companySuggestions.length);

  companyGames.forEach((g) => {
    g.numbers.forEach((n) => {
      counts[n] = (counts[n] || 0) + 1;
    });
  });

  companySuggestions.forEach((s) => {
    s.numbers.forEach((n) => {
      counts[n] = (counts[n] || 0) + 1;
    });
  });

  return Object.entries(counts)
    .map(([numStr, count]) => ({
      number: Number(numStr),
      count,
      percentage: Math.min(100, Math.round((count / totalTickets) * 100)),
    }))
    .sort((a, b) => b.count - a.count || a.number - b.number)
    .slice(0, topLimit);
}

/**
 * Generates a smart combination merging All-Time Most Played numbers + Company Players' Most Played numbers
 */
export function generateStatisticalSmartBet(
  lotteryType: LotteryType,
  dozensCount: number,
  companyTopNumbers: number[]
): number[] {
  const config = LOTTERY_CONFIGS[lotteryType];
  const allTimeTop = config.allTimeMostPlayed.map((item) => item.number);
  const selected = new Set<number>();

  // Take 50% from Company's favorite numbers, 50% from All-Time Historical Top numbers
  const half = Math.ceil(dozensCount / 2);
  for (const n of companyTopNumbers) {
    if (selected.size < half && n >= 1 && n <= config.totalPoolNumbers) {
      selected.add(n);
    }
  }
  for (const n of allTimeTop) {
    if (selected.size < dozensCount && n >= 1 && n <= config.totalPoolNumbers) {
      selected.add(n);
    }
  }

  // Fill any remaining slots with balanced numbers
  while (selected.size < dozensCount) {
    const candidate = Math.floor(1 + Math.random() * config.totalPoolNumbers);
    selected.add(candidate);
  }

  return Array.from(selected).sort((a, b) => a - b);
}

export interface LotteryFrequencyItem {
  number: number;
  drawnCount: number;
  frequencyPct: number;
  delayConcursos: number;
  temperature: 'HOT' | 'COLD' | 'NEUTRAL';
}

export interface RecentContestResult {
  contestNumber: string;
  drawDate: string;
  drawnNumbers: number[];
  accumulated?: boolean;
}

export interface NextContestInfo {
  contestNumber: string;
  drawDate: string;
  estimatedPrize: number;
}

export interface LotteryStatsResponse {
  lotteryType: LotteryType;
  source: string;
  updatedAt: string;
  latestContest: RecentContestResult;
  nextContest?: NextContestInfo;
  specialAccumulatedPrize?: number;
  recentContests: RecentContestResult[];
  hotNumbers: LotteryFrequencyItem[];
  coldNumbers: LotteryFrequencyItem[];
  allFrequencies: LotteryFrequencyItem[];
  officialBetPrices?: LotteryPriceTariff;
}

export function formatRelativeDrawDate(drawDateBR: string): string {
  const parts = String(drawDateBR || '').trim().split('/');
  if (parts.length !== 3) return 'Próximo sorteio';
  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const year = Number(parts[2]);
  if (!day || !month || !year) return 'Próximo sorteio';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const drawStart = new Date(year, month - 1, day).getTime();
  const diffDays = Math.round((drawStart - todayStart) / 86_400_000);

  if (diffDays <= 0) return 'Hoje';
  if (diffDays === 1) return 'Amanhã';
  return `Em ${diffDays} dias`;
}

export function getSpecialContestInfo(
  lotteryType: LotteryType,
  latestContestNumber?: string
): NextContestInfo {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const nextAnnualDateBR = (day: number, month: number): string => {
    let target = new Date(now.getFullYear(), month - 1, day);
    if (target.getTime() < todayStart) {
      target = new Date(now.getFullYear() + 1, month - 1, day);
    }
    const dd = String(target.getDate()).padStart(2, '0');
    const mm = String(target.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${target.getFullYear()}`;
  };

  // Datas e estimativas oficiais divulgadas pela Caixa Econômica Federal
  const specialSchedule: Record<
    LotteryType,
    {
      day: number;
      month: number;
      estimatedPrize: number;
      contestStep: number;
      fixedContestNumber?: string;
    }
  > = {
    MEGA_SENA: {
      day: 1,
      month: 1,
      estimatedPrize: 1_000_000_000,
      contestStep: 10,
      fixedContestNumber: '3100',
    },
    LOTOFACIL: { day: 7, month: 9, estimatedPrize: 300_000_000, contestStep: 50 },
    QUINA: { day: 24, month: 6, estimatedPrize: 260_000_000, contestStep: 50 },
    DUPLA_SENA: { day: 4, month: 4, estimatedPrize: 40_000_000, contestStep: 20 },
    LOTOMANIA: { day: 31, month: 12, estimatedPrize: 25_000_000, contestStep: 10 },
    TIMEMANIA: { day: 31, month: 12, estimatedPrize: 35_000_000, contestStep: 10 },
    DIA_DE_SORTE: { day: 31, month: 12, estimatedPrize: 15_000_000, contestStep: 10 },
    SUPER_SETE: { day: 31, month: 12, estimatedPrize: 20_000_000, contestStep: 10 },
    MAIS_MILIONARIA: { day: 31, month: 12, estimatedPrize: 150_000_000, contestStep: 10 },
    LOTECA: { day: 31, month: 12, estimatedPrize: 12_000_000, contestStep: 10 },
  };

  const spec = specialSchedule[lotteryType];
  const baseNum = Number(latestContestNumber || 0);
  const specialContestNum =
    spec.fixedContestNumber ||
    (!isNaN(baseNum) && baseNum > 0
      ? String(Math.ceil((baseNum + 1) / spec.contestStep) * spec.contestStep)
      : 'Especial');

  return {
    contestNumber: specialContestNum,
    drawDate: nextAnnualDateBR(spec.day, spec.month),
    estimatedPrize: spec.estimatedPrize,
  };
}

export interface ContestAvailability {
  regular: {
    isAvailable: boolean;
    isPausedForSpecial?: boolean;
    statusLabel: string;
    reason?: string;
  };
  special: {
    isAvailable: boolean;
    hasAnnualSpecial: boolean;
    statusLabel: string;
    reason?: string;
    expectedPeriodLabel?: string;
    expectedShortLabel?: string;
    openingMonthLabel?: string;
  };
}

function getDaysUntilBRDate(drawDateBR: string): number | null {
  const parts = String(drawDateBR || '').trim().split('/');
  if (parts.length !== 3) return null;
  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const year = Number(parts[2]);
  if (!day || !month || !year) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(year, month - 1, day).getTime();
  return Math.round((targetStart - todayStart) / 86_400_000);
}

const PT_BR_MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function getContestAvailability(
  lotteryType: LotteryType,
  stats: LotteryStatsResponse
): ContestAvailability {
  const annualSpecialWindowDays: Partial<
    Record<
      LotteryType,
      {
        salesWindowDays: number;
        exclusiveWindowDays: number;
        displayMonth: number; // 1-12
        openingMonthLabel: string;
      }
    >
  > = {
    MEGA_SENA: {
      salesWindowDays: 62,
      exclusiveWindowDays: 10,
      displayMonth: 12,
      openingMonthLabel: 'Novembro',
    },
    LOTOFACIL: {
      salesWindowDays: 45,
      exclusiveWindowDays: 10,
      displayMonth: 9,
      openingMonthLabel: 'Agosto',
    },
    QUINA: {
      salesWindowDays: 45,
      exclusiveWindowDays: 10,
      displayMonth: 6,
      openingMonthLabel: 'Maio',
    },
    DUPLA_SENA: {
      salesWindowDays: 45,
      exclusiveWindowDays: 10,
      displayMonth: 4,
      openingMonthLabel: 'Março',
    },
  };

  const nextContest = stats.nextContest;
  const hasValidNextRegular = Boolean(
    nextContest && nextContest.contestNumber && nextContest.drawDate
  );

  const specialWindow = annualSpecialWindowDays[lotteryType];
  if (!specialWindow) {
    return {
      regular: hasValidNextRegular
        ? { isAvailable: true, statusLabel: 'Apostas abertas' }
        : {
            isAvailable: false,
            statusLabel: 'Indisponível',
            reason: 'Aguardando abertura do próximo concurso',
          },
      special: {
        isAvailable: false,
        hasAnnualSpecial: false,
        statusLabel: 'Indisponível',
        reason: 'Modalidade sem concurso especial anual',
      },
    };
  }

  const specialInfo = getSpecialContestInfo(
    lotteryType,
    stats.latestContest?.contestNumber
  );
  const daysUntilSpecial = getDaysUntilBRDate(specialInfo.drawDate);

  const drawParts = specialInfo.drawDate.split('/');
  const drawMonthNum = Number(drawParts[1]) || specialWindow.displayMonth;
  const drawYearNum = Number(drawParts[2]) || new Date().getFullYear();
  // Para Mega da Virada (01/01/YYYY), o evento refere-se à virada de Dezembro do ano anterior
  const displayYear =
    lotteryType === 'MEGA_SENA' && drawMonthNum === 1 ? drawYearNum - 1 : drawYearNum;
  const displayMonthName = PT_BR_MONTHS[specialWindow.displayMonth - 1] || 'Dezembro';
  const expectedPeriodLabel = `${displayMonthName} de ${displayYear}`;
  const expectedShortLabel = `${displayMonthName}/${displayYear}`;

  const isNextDrawTheSpecialItself = Boolean(
    nextContest?.contestNumber &&
      specialInfo.contestNumber &&
      String(nextContest.contestNumber) === String(specialInfo.contestNumber)
  );

  const isSpecialOpen =
    isNextDrawTheSpecialItself ||
    (daysUntilSpecial !== null &&
      daysUntilSpecial >= 0 &&
      daysUntilSpecial <= specialWindow.salesWindowDays);

  const isExclusiveSpecialPeriod =
    isNextDrawTheSpecialItself ||
    (daysUntilSpecial !== null &&
      daysUntilSpecial >= 0 &&
      daysUntilSpecial <= specialWindow.exclusiveWindowDays);

  const regularAvailable = hasValidNextRegular && !isExclusiveSpecialPeriod;

  return {
    regular: regularAvailable
      ? { isAvailable: true, statusLabel: 'Apostas abertas' }
      : {
          isAvailable: false,
          isPausedForSpecial: isExclusiveSpecialPeriod,
          statusLabel: 'Indisponível',
          reason: isExclusiveSpecialPeriod
            ? 'Suspenso · Período exclusivo do concurso especial'
            : 'Aguardando abertura do próximo concurso',
        },
    special: isSpecialOpen
      ? {
          isAvailable: true,
          hasAnnualSpecial: true,
          statusLabel: 'Apostas abertas',
          expectedPeriodLabel,
          expectedShortLabel,
          openingMonthLabel: specialWindow.openingMonthLabel,
        }
      : {
          isAvailable: false,
          hasAnnualSpecial: true,
          statusLabel: 'Aguardando abertura',
          reason: `Previsto para ${expectedShortLabel} · Abertura em ${specialWindow.openingMonthLabel}`,
          expectedPeriodLabel,
          expectedShortLabel,
          openingMonthLabel: specialWindow.openingMonthLabel,
        },
  };
}

const COLD_NUMBERS_SEED: Record<
  LotteryType,
  { number: number; drawnCount: number; frequencyPct: number; delayConcursos: number }[]
> = {
  MEGA_SENA: [
    { number: 26, drawnCount: 242, frequencyPct: 8.6, delayConcursos: 41 },
    { number: 21, drawnCount: 245, frequencyPct: 8.7, delayConcursos: 34 },
    { number: 55, drawnCount: 251, frequencyPct: 8.9, delayConcursos: 29 },
    { number: 15, drawnCount: 254, frequencyPct: 9.0, delayConcursos: 27 },
    { number: 22, drawnCount: 257, frequencyPct: 9.1, delayConcursos: 23 },
    { number: 48, drawnCount: 259, frequencyPct: 9.2, delayConcursos: 21 },
    { number: 31, drawnCount: 261, frequencyPct: 9.3, delayConcursos: 19 },
    { number: 3, drawnCount: 262, frequencyPct: 9.3, delayConcursos: 18 },
    { number: 40, drawnCount: 264, frequencyPct: 9.4, delayConcursos: 16 },
    { number: 9, drawnCount: 265, frequencyPct: 9.4, delayConcursos: 15 },
    { number: 57, drawnCount: 266, frequencyPct: 9.5, delayConcursos: 14 },
    { number: 19, drawnCount: 268, frequencyPct: 9.5, delayConcursos: 12 },
  ],
  LOTOFACIL: [
    { number: 16, drawnCount: 1912, frequencyPct: 56.6, delayConcursos: 6 },
    { number: 8, drawnCount: 1924, frequencyPct: 57.0, delayConcursos: 5 },
    { number: 23, drawnCount: 1938, frequencyPct: 57.4, delayConcursos: 4 },
    { number: 6, drawnCount: 1945, frequencyPct: 57.6, delayConcursos: 4 },
    { number: 17, drawnCount: 1953, frequencyPct: 57.8, delayConcursos: 3 },
    { number: 7, drawnCount: 1961, frequencyPct: 58.1, delayConcursos: 3 },
    { number: 21, drawnCount: 1969, frequencyPct: 58.3, delayConcursos: 3 },
    { number: 5, drawnCount: 1975, frequencyPct: 58.5, delayConcursos: 2 },
    { number: 18, drawnCount: 1982, frequencyPct: 58.7, delayConcursos: 2 },
    { number: 19, drawnCount: 1989, frequencyPct: 58.9, delayConcursos: 2 },
  ],
  QUINA: [
    { number: 3, drawnCount: 356, frequencyPct: 5.6, delayConcursos: 58 },
    { number: 47, drawnCount: 362, frequencyPct: 5.7, delayConcursos: 49 },
    { number: 25, drawnCount: 368, frequencyPct: 5.8, delayConcursos: 44 },
    { number: 68, drawnCount: 371, frequencyPct: 5.8, delayConcursos: 39 },
    { number: 58, drawnCount: 374, frequencyPct: 5.9, delayConcursos: 36 },
    { number: 20, drawnCount: 376, frequencyPct: 5.9, delayConcursos: 33 },
    { number: 65, drawnCount: 379, frequencyPct: 6.0, delayConcursos: 30 },
    { number: 11, drawnCount: 381, frequencyPct: 6.0, delayConcursos: 28 },
    { number: 77, drawnCount: 383, frequencyPct: 6.0, delayConcursos: 25 },
    { number: 32, drawnCount: 385, frequencyPct: 6.1, delayConcursos: 22 },
  ],
  LOTOMANIA: [
    { number: 84, drawnCount: 445, frequencyPct: 17.5, delayConcursos: 15 },
    { number: 13, drawnCount: 448, frequencyPct: 17.6, delayConcursos: 14 },
    { number: 69, drawnCount: 451, frequencyPct: 17.7, delayConcursos: 12 },
    { number: 98, drawnCount: 454, frequencyPct: 17.8, delayConcursos: 11 },
    { number: 2, drawnCount: 456, frequencyPct: 17.9, delayConcursos: 10 },
    { number: 38, drawnCount: 459, frequencyPct: 18.0, delayConcursos: 9 },
  ],
  DUPLA_SENA: [
    { number: 1, drawnCount: 312, frequencyPct: 11.4, delayConcursos: 28 },
    { number: 47, drawnCount: 315, frequencyPct: 11.5, delayConcursos: 24 },
    { number: 22, drawnCount: 318, frequencyPct: 11.6, delayConcursos: 21 },
    { number: 9, drawnCount: 320, frequencyPct: 11.7, delayConcursos: 19 },
    { number: 31, drawnCount: 322, frequencyPct: 11.8, delayConcursos: 16 },
    { number: 40, drawnCount: 325, frequencyPct: 11.9, delayConcursos: 14 },
  ],
  TIMEMANIA: [
    { number: 16, drawnCount: 185, frequencyPct: 8.5, delayConcursos: 32 },
    { number: 54, drawnCount: 188, frequencyPct: 8.6, delayConcursos: 28 },
    { number: 9, drawnCount: 190, frequencyPct: 8.7, delayConcursos: 25 },
    { number: 73, drawnCount: 192, frequencyPct: 8.8, delayConcursos: 22 },
    { number: 38, drawnCount: 195, frequencyPct: 8.9, delayConcursos: 19 },
    { number: 61, drawnCount: 198, frequencyPct: 9.1, delayConcursos: 17 },
  ],
  DIA_DE_SORTE: [
    { number: 31, drawnCount: 142, frequencyPct: 14.1, delayConcursos: 18 },
    { number: 22, drawnCount: 198, frequencyPct: 19.6, delayConcursos: 14 },
    { number: 16, drawnCount: 202, frequencyPct: 20.0, delayConcursos: 12 },
    { number: 13, drawnCount: 205, frequencyPct: 20.3, delayConcursos: 10 },
    { number: 26, drawnCount: 208, frequencyPct: 20.6, delayConcursos: 9 },
    { number: 30, drawnCount: 210, frequencyPct: 20.8, delayConcursos: 8 },
  ],
  SUPER_SETE: [
    { number: 3, drawnCount: 54, frequencyPct: 8.4, delayConcursos: 15 },
    { number: 19, drawnCount: 56, frequencyPct: 8.7, delayConcursos: 12 },
    { number: 33, drawnCount: 58, frequencyPct: 9.0, delayConcursos: 10 },
    { number: 47, drawnCount: 60, frequencyPct: 9.3, delayConcursos: 9 },
    { number: 62, drawnCount: 61, frequencyPct: 9.5, delayConcursos: 8 },
    { number: 70, drawnCount: 63, frequencyPct: 9.8, delayConcursos: 7 },
  ],
  MAIS_MILIONARIA: [
    { number: 11, drawnCount: 18, frequencyPct: 7.1, delayConcursos: 22 },
    { number: 19, drawnCount: 19, frequencyPct: 7.5, delayConcursos: 19 },
    { number: 27, drawnCount: 20, frequencyPct: 7.8, delayConcursos: 16 },
    { number: 38, drawnCount: 21, frequencyPct: 8.2, delayConcursos: 14 },
    { number: 42, drawnCount: 22, frequencyPct: 8.6, delayConcursos: 12 },
    { number: 50, drawnCount: 23, frequencyPct: 9.0, delayConcursos: 10 },
  ],
  LOTECA: [
    { number: 3, drawnCount: 310, frequencyPct: 24.0, delayConcursos: 14 },
    { number: 6, drawnCount: 315, frequencyPct: 24.4, delayConcursos: 12 },
    { number: 9, drawnCount: 320, frequencyPct: 24.8, delayConcursos: 11 },
    { number: 12, drawnCount: 325, frequencyPct: 25.1, delayConcursos: 9 },
    { number: 15, drawnCount: 330, frequencyPct: 25.5, delayConcursos: 8 },
    { number: 18, drawnCount: 335, frequencyPct: 25.9, delayConcursos: 7 },
  ],
};

export function getDefaultLotteryStats(lotteryType: LotteryType): LotteryStatsResponse {
  const config = LOTTERY_CONFIGS[lotteryType];
  const hotSeed = config.allTimeMostPlayed;
  const coldSeed = COLD_NUMBERS_SEED[lotteryType];

  const hotMap = new Map(hotSeed.map((h, idx) => [h.number, { ...h, delay: (idx % 4) + 1 }]));
  const coldMap = new Map(coldSeed.map((c) => [c.number, c]));

  const allFrequencies: LotteryFrequencyItem[] = [];
  for (let n = 1; n <= config.totalPoolNumbers; n++) {
    const hotEntry = hotMap.get(n);
    const coldEntry = coldMap.get(n);
    if (hotEntry) {
      allFrequencies.push({
        number: n,
        drawnCount: hotEntry.drawnCount,
        frequencyPct: hotEntry.frequencyPct,
        delayConcursos: hotEntry.delay,
        temperature: 'HOT',
      });
    } else if (coldEntry) {
      allFrequencies.push({
        number: n,
        drawnCount: coldEntry.drawnCount,
        frequencyPct: coldEntry.frequencyPct,
        delayConcursos: coldEntry.delayConcursos,
        temperature: 'COLD',
      });
    } else {
      const avgCount =
        lotteryType === 'LOTOFACIL' ? 2002 : lotteryType === 'QUINA' ? 410 : 280;
      const avgPct =
        lotteryType === 'LOTOFACIL' ? 59.3 : lotteryType === 'QUINA' ? 6.4 : 9.9;
      allFrequencies.push({
        number: n,
        drawnCount: avgCount + ((n * 7) % 15) - 7,
        frequencyPct: avgPct,
        delayConcursos: ((n * 3) % 11) + 3,
        temperature: 'NEUTRAL',
      });
    }
  }

  const sortedByFreqDesc = [...allFrequencies].sort(
    (a, b) => b.drawnCount - a.drawnCount || a.number - b.number
  );
  const sortedByFreqAsc = [...allFrequencies].sort(
    (a, b) => a.drawnCount - b.drawnCount || b.delayConcursos - a.delayConcursos
  );

  const recentDefaults: Record<LotteryType, RecentContestResult[]> = {
    MEGA_SENA: [
      {
        contestNumber: '2949',
        drawDate: '31/10/2026',
        drawnNumbers: [4, 10, 23, 34, 37, 53],
        accumulated: true,
      },
      {
        contestNumber: '2948',
        drawDate: '29/10/2026',
        drawnNumbers: [5, 10, 17, 28, 33, 53],
        accumulated: true,
      },
      {
        contestNumber: '2947',
        drawDate: '27/10/2026',
        drawnNumbers: [8, 14, 23, 30, 38, 53],
        accumulated: false,
      },
      {
        contestNumber: '2946',
        drawDate: '24/10/2026',
        drawnNumbers: [4, 11, 23, 35, 42, 58],
        accumulated: true,
      },
      {
        contestNumber: '2945',
        drawDate: '22/10/2026',
        drawnNumbers: [5, 10, 27, 34, 46, 59],
        accumulated: true,
      },
    ],
    LOTOFACIL: [
      {
        contestNumber: '3348',
        drawDate: '02/11/2026',
        drawnNumbers: [1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15, 20, 22, 24, 25],
        accumulated: false,
      },
      {
        contestNumber: '3347',
        drawDate: '31/10/2026',
        drawnNumbers: [1, 3, 5, 6, 8, 10, 11, 13, 15, 17, 19, 20, 21, 24, 25],
        accumulated: false,
      },
      {
        contestNumber: '3346',
        drawDate: '30/10/2026',
        drawnNumbers: [2, 3, 4, 7, 9, 10, 12, 13, 14, 16, 18, 20, 22, 23, 25],
        accumulated: false,
      },
      {
        contestNumber: '3345',
        drawDate: '29/10/2026',
        drawnNumbers: [1, 3, 4, 5, 9, 10, 11, 13, 14, 16, 18, 20, 21, 24, 25],
        accumulated: false,
      },
      {
        contestNumber: '3344',
        drawDate: '28/10/2026',
        drawnNumbers: [2, 3, 6, 8, 10, 11, 12, 13, 15, 17, 19, 20, 22, 24, 25],
        accumulated: false,
      },
    ],
    QUINA: [
      {
        contestNumber: '6685',
        drawDate: '02/11/2026',
        drawnNumbers: [4, 15, 26, 49, 52],
        accumulated: true,
      },
      {
        contestNumber: '6684',
        drawDate: '31/10/2026',
        drawnNumbers: [4, 31, 39, 49, 71],
        accumulated: true,
      },
      {
        contestNumber: '6683',
        drawDate: '30/10/2026',
        drawnNumbers: [12, 15, 37, 49, 64],
        accumulated: false,
      },
      {
        contestNumber: '6682',
        drawDate: '29/10/2026',
        drawnNumbers: [4, 18, 26, 52, 79],
        accumulated: true,
      },
      {
        contestNumber: '6681',
        drawDate: '28/10/2026',
        drawnNumbers: [15, 31, 44, 52, 73],
        accumulated: true,
      },
    ],
    LOTOMANIA: [
      {
        contestNumber: '2715',
        drawDate: '01/11/2026',
        drawnNumbers: [3, 8, 12, 17, 24, 29, 31, 36, 41, 43, 47, 49, 54, 62, 67, 73, 81, 88, 92, 99],
        accumulated: true,
      },
      {
        contestNumber: '2714',
        drawDate: '30/10/2026',
        drawnNumbers: [4, 8, 15, 17, 22, 27, 31, 39, 41, 48, 51, 56, 62, 65, 71, 77, 81, 89, 92, 97],
        accumulated: false,
      },
      {
        contestNumber: '2713',
        drawDate: '28/10/2026',
        drawnNumbers: [3, 8, 14, 17, 24, 28, 31, 37, 43, 47, 50, 54, 62, 68, 73, 78, 81, 86, 92, 95],
        accumulated: true,
      },
      {
        contestNumber: '2712',
        drawDate: '25/10/2026',
        drawnNumbers: [1, 8, 12, 19, 24, 30, 31, 36, 41, 45, 49, 55, 62, 66, 72, 79, 81, 88, 91, 99],
        accumulated: true,
      },
      {
        contestNumber: '2711',
        drawDate: '23/10/2026',
        drawnNumbers: [5, 10, 17, 21, 24, 29, 33, 38, 41, 44, 47, 52, 58, 62, 69, 74, 81, 85, 92, 96],
        accumulated: false,
      },
    ],
    DUPLA_SENA: [
      {
        contestNumber: '2760',
        drawDate: '01/11/2026',
        drawnNumbers: [4, 12, 14, 25, 33, 39],
        accumulated: true,
      },
      {
        contestNumber: '2759',
        drawDate: '30/10/2026',
        drawnNumbers: [7, 14, 25, 35, 45, 50],
        accumulated: false,
      },
      {
        contestNumber: '2758',
        drawDate: '28/10/2026',
        drawnNumbers: [4, 11, 14, 28, 33, 44],
        accumulated: true,
      },
      {
        contestNumber: '2757',
        drawDate: '25/10/2026',
        drawnNumbers: [2, 12, 19, 25, 39, 48],
        accumulated: true,
      },
      {
        contestNumber: '2756',
        drawDate: '23/10/2026',
        drawnNumbers: [4, 14, 21, 33, 41, 49],
        accumulated: false,
      },
    ],
    TIMEMANIA: [
      {
        contestNumber: '2185',
        drawDate: '01/11/2026',
        drawnNumbers: [15, 20, 21, 35, 49, 66, 72],
        accumulated: true,
      },
      {
        contestNumber: '2184',
        drawDate: '30/10/2026',
        drawnNumbers: [8, 15, 29, 35, 50, 66, 79],
        accumulated: true,
      },
      {
        contestNumber: '2183',
        drawDate: '28/10/2026',
        drawnNumbers: [12, 20, 35, 42, 49, 66, 74],
        accumulated: true,
      },
      {
        contestNumber: '2182',
        drawDate: '25/10/2026',
        drawnNumbers: [6, 15, 21, 38, 49, 60, 72],
        accumulated: false,
      },
      {
        contestNumber: '2181',
        drawDate: '23/10/2026',
        drawnNumbers: [10, 20, 28, 35, 55, 66, 77],
        accumulated: true,
      },
    ],
    DIA_DE_SORTE: [
      {
        contestNumber: '1012',
        drawDate: '01/11/2026',
        drawnNumbers: [4, 7, 10, 15, 18, 20, 23],
        accumulated: false,
      },
      {
        contestNumber: '1011',
        drawDate: '30/10/2026',
        drawnNumbers: [2, 7, 10, 14, 18, 25, 29],
        accumulated: true,
      },
      {
        contestNumber: '1010',
        drawDate: '28/10/2026',
        drawnNumbers: [4, 7, 11, 15, 20, 23, 28],
        accumulated: true,
      },
      {
        contestNumber: '1009',
        drawDate: '25/10/2026',
        drawnNumbers: [3, 7, 10, 18, 20, 24, 30],
        accumulated: false,
      },
      {
        contestNumber: '1008',
        drawDate: '23/10/2026',
        drawnNumbers: [4, 9, 10, 15, 19, 23, 27],
        accumulated: true,
      },
    ],
    SUPER_SETE: [
      {
        contestNumber: '642',
        drawDate: '01/11/2026',
        drawnNumbers: [7, 14, 21, 28, 35, 42, 49],
        accumulated: true,
      },
      {
        contestNumber: '641',
        drawDate: '30/10/2026',
        drawnNumbers: [3, 14, 24, 28, 42, 56, 68],
        accumulated: false,
      },
      {
        contestNumber: '640',
        drawDate: '28/10/2026',
        drawnNumbers: [7, 12, 21, 28, 36, 49, 61],
        accumulated: true,
      },
      {
        contestNumber: '639',
        drawDate: '25/10/2026',
        drawnNumbers: [5, 14, 21, 31, 42, 50, 64],
        accumulated: true,
      },
      {
        contestNumber: '638',
        drawDate: '23/10/2026',
        drawnNumbers: [7, 18, 28, 35, 44, 49, 67],
        accumulated: false,
      },
    ],
    MAIS_MILIONARIA: [
      {
        contestNumber: '205',
        drawDate: '01/11/2026',
        drawnNumbers: [6, 15, 21, 25, 33, 44],
        accumulated: true,
      },
      {
        contestNumber: '204',
        drawDate: '29/10/2026',
        drawnNumbers: [4, 15, 18, 25, 41, 49],
        accumulated: true,
      },
      {
        contestNumber: '203',
        drawDate: '26/10/2026',
        drawnNumbers: [6, 12, 21, 29, 33, 47],
        accumulated: true,
      },
      {
        contestNumber: '202',
        drawDate: '22/10/2026',
        drawnNumbers: [6, 15, 24, 30, 44, 48],
        accumulated: true,
      },
      {
        contestNumber: '201',
        drawDate: '19/10/2026',
        drawnNumbers: [9, 15, 21, 25, 36, 44],
        accumulated: true,
      },
    ],
    LOTECA: [
      {
        contestNumber: '1150',
        drawDate: '01/11/2026',
        drawnNumbers: [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34, 37, 40],
        accumulated: false,
      },
      {
        contestNumber: '1149',
        drawDate: '25/10/2026',
        drawnNumbers: [1, 5, 7, 11, 13, 17, 19, 23, 25, 29, 31, 35, 37, 41],
        accumulated: true,
      },
      {
        contestNumber: '1148',
        drawDate: '18/10/2026',
        drawnNumbers: [1, 4, 8, 10, 14, 16, 19, 22, 26, 28, 32, 34, 37, 42],
        accumulated: false,
      },
      {
        contestNumber: '1147',
        drawDate: '11/10/2026',
        drawnNumbers: [2, 4, 7, 10, 13, 18, 20, 22, 25, 30, 31, 36, 38, 40],
        accumulated: true,
      },
      {
        contestNumber: '1146',
        drawDate: '04/10/2026',
        drawnNumbers: [1, 4, 7, 12, 13, 16, 21, 22, 25, 28, 33, 34, 39, 40],
        accumulated: false,
      },
    ],
  };

  const drawDaysByLottery: Record<LotteryType, number[]> = {
    MEGA_SENA: [2, 4, 6],
    LOTOFACIL: [1, 2, 3, 4, 5, 6],
    QUINA: [1, 2, 3, 4, 5, 6],
    LOTOMANIA: [1, 3, 5],
    TIMEMANIA: [2, 4, 6],
    DUPLA_SENA: [1, 3, 5],
    DIA_DE_SORTE: [2, 4, 6],
    SUPER_SETE: [1, 3, 5],
    MAIS_MILIONARIA: [3, 6],
    LOTECA: [6],
  };

  const defaultEstimatedPrizeByLottery: Record<LotteryType, number> = {
    MEGA_SENA: 75_000_000,
    LOTOFACIL: 2_000_000,
    QUINA: 50_000_000,
    LOTOMANIA: 2_800_000,
    TIMEMANIA: 30_500_000,
    DUPLA_SENA: 15_300_000,
    DIA_DE_SORTE: 100_000,
    SUPER_SETE: 700_000,
    MAIS_MILIONARIA: 118_000_000,
    LOTECA: 1_000_000,
  };

  const computeNextDrawDateBR = (lt: LotteryType): string => {
    const allowedDays = drawDaysByLottery[lt] || [2, 4, 6];
    const now = new Date();
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    for (let offset = 0; offset <= 7; offset += 1) {
      const test = new Date(candidate.getTime() + offset * 86_400_000);
      if (allowedDays.includes(test.getDay())) {
        const dd = String(test.getDate()).padStart(2, '0');
        const mm = String(test.getMonth() + 1).padStart(2, '0');
        const yyyy = test.getFullYear();
        return `${dd}/${mm}/${yyyy}`;
      }
    }
    const dd = String(candidate.getDate()).padStart(2, '0');
    const mm = String(candidate.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${candidate.getFullYear()}`;
  };

  const defaultRecent = recentDefaults[lotteryType];
  const firstSeenDefaultDelay = new Map<number, number>();
  defaultRecent.forEach((c, idx) => {
    c.drawnNumbers.forEach((n) => {
      if (!firstSeenDefaultDelay.has(n)) firstSeenDefaultDelay.set(n, idx);
    });
  });

  const syncedFrequencies = allFrequencies.map((item) => {
    const recentIdx = firstSeenDefaultDelay.get(item.number);
    return {
      ...item,
      delayConcursos:
        recentIdx !== undefined
          ? recentIdx
          : Math.max(item.delayConcursos, defaultRecent.length),
    };
  });

  const latestDefault = defaultRecent[0];
  const latestDefaultNum = Number(latestDefault.contestNumber);
  const nextContestNumber = !isNaN(latestDefaultNum)
    ? String(latestDefaultNum + 1)
    : latestDefault.contestNumber;

  return {
    lotteryType,
    source: 'Base Estatística Oficial dos Sorteios',
    updatedAt: new Date().toISOString(),
    latestContest: latestDefault,
    nextContest: {
      contestNumber: nextContestNumber,
      drawDate: computeNextDrawDateBR(lotteryType),
      estimatedPrize: defaultEstimatedPrizeByLottery[lotteryType],
    },
    recentContests: defaultRecent,
    hotNumbers: sortedByFreqDesc.slice(0, 12).map((i) => ({ ...i, temperature: 'HOT' })),
    coldNumbers: sortedByFreqAsc.slice(0, 12).map((i) => ({ ...i, temperature: 'COLD' })),
    allFrequencies: syncedFrequencies,
  };
}

export interface RepeatedNumberStat {
  number: number;
  count: number;
  totalContests: number;
  pct: number;
  contests: string[];
  drawnCount: number;
  delayConcursos: number;
}

export interface DelayedNumberStat {
  number: number;
  delayConcursos: number;
  drawnCount: number;
  frequencyPct: number;
  temperature: 'HOT' | 'COLD' | 'NEUTRAL';
}

export function computeDelayedAndRepeatedStats(
  stats: LotteryStatsResponse,
  windowSize: 3 | 5
): {
  contestsUsed: RecentContestResult[];
  repeated: RepeatedNumberStat[];
  hasTrueRepeats: boolean;
  delayed: DelayedNumberStat[];
} {
  const sourceContests =
    stats.recentContests && stats.recentContests.length > 0
      ? stats.recentContests
      : stats.latestContest
        ? [stats.latestContest]
        : [];
  const contestsUsed = sourceContests.slice(0, windowSize);
  const totalContests = Math.max(1, contestsUsed.length);

  const freqMap = new Map<number, LotteryFrequencyItem>();
  for (const item of stats.allFrequencies || []) {
    freqMap.set(item.number, item);
  }

  const recentMap = new Map<number, { count: number; contests: string[]; firstIdx: number }>();
  contestsUsed.forEach((contest, idx) => {
    const seenInContest = new Set<number>(contest.drawnNumbers || []);
    seenInContest.forEach((num) => {
      const existing = recentMap.get(num);
      if (existing) {
        existing.count += 1;
        existing.contests.push(contest.contestNumber);
      } else {
        recentMap.set(num, {
          count: 1,
          contests: [contest.contestNumber],
          firstIdx: idx,
        });
      }
    });
  });

  const allRepeated: RepeatedNumberStat[] = Array.from(recentMap.entries())
    .map(([num, info]) => {
      const f = freqMap.get(num);
      return {
        number: num,
        count: info.count,
        totalContests,
        pct: Math.round((info.count / totalContests) * 100),
        contests: info.contests,
        drawnCount: f?.drawnCount ?? 0,
        delayConcursos: info.firstIdx,
      };
    })
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.delayConcursos - b.delayConcursos ||
        b.drawnCount - a.drawnCount ||
        a.number - b.number
    );

  const trueRepeats = allRepeated.filter((r) => r.count >= 2);
  const hasTrueRepeats = trueRepeats.length > 0;
  const repeated = hasTrueRepeats ? trueRepeats : allRepeated;

  const delayed: DelayedNumberStat[] = (stats.allFrequencies || [])
    .map((item) => {
      const recentInfo = recentMap.get(item.number);
      const effectiveDelay =
        recentInfo !== undefined
          ? recentInfo.firstIdx
          : Math.max(item.delayConcursos, contestsUsed.length);
      return {
        number: item.number,
        delayConcursos: effectiveDelay,
        drawnCount: item.drawnCount,
        frequencyPct: item.frequencyPct,
        temperature: item.temperature,
      };
    })
    .filter((item) => item.delayConcursos >= 1)
    .sort(
      (a, b) =>
        b.delayConcursos - a.delayConcursos ||
        b.drawnCount - a.drawnCount ||
        a.number - b.number
    );

  return {
    contestsUsed,
    repeated,
    hasTrueRepeats,
    delayed,
  };
}

export interface GeneratedPalpiteItem {
  id: string;
  lotteryType: LotteryType;
  numbers: number[];
  fromFavorites: number[];
  fromFixed: number[];
  fromHot: number[];
  fromCold: number[];
  cost: number;
  probabilityOneIn: number;
  createdAt: string;
}

export function generateCustomUserPalpites(params: {
  lotteryType: LotteryType;
  dozensCount: number;
  gamesCount: number;
  useFavorites: boolean;
  favoriteNumbers: number[];
  fixedNumbers: number[];
  excludedNumbers: number[];
  hotPercentage: number; // 0 to 100
  isPureRandom?: boolean;
  stats: LotteryStatsResponse;
}): GeneratedPalpiteItem[] {
  const {
    lotteryType,
    dozensCount,
    gamesCount,
    useFavorites,
    favoriteNumbers,
    fixedNumbers,
    excludedNumbers,
    hotPercentage,
    isPureRandom,
    stats,
  } = params;

  const config = LOTTERY_CONFIGS[lotteryType];
  const validDozens = Math.min(
    config.maxNumbers,
    Math.max(config.minNumbers, dozensCount)
  );
  const priceInfo = config.priceTable[validDozens] || {
    betsEquivalent: 1,
    price: config.baseSimpleBetPrice,
    probabilityOneIn: 50063860,
  };

  const excludedSet = new Set(excludedNumbers);
  const cleanFixed = fixedNumbers.filter(
    (n) => n >= 1 && n <= config.totalPoolNumbers && !excludedSet.has(n)
  );
  const cleanFavorites = useFavorites
    ? favoriteNumbers.filter(
        (n) =>
          n >= 1 &&
          n <= config.totalPoolNumbers &&
          !excludedSet.has(n) &&
          !cleanFixed.includes(n)
      )
    : [];

  // Rank available pool numbers by frequency
  const sortedByFreqDesc = [...stats.allFrequencies]
    .filter((item) => !excludedSet.has(item.number))
    .sort((a, b) => b.drawnCount - a.drawnCount);

  const midIndex = Math.max(1, Math.floor(sortedByFreqDesc.length / 2));
  const hotPool = sortedByFreqDesc.slice(0, midIndex).map((i) => i.number);
  const coldPool = sortedByFreqDesc.slice(midIndex).map((i) => i.number);
  const hotSet = new Set(stats.hotNumbers.map((h) => h.number));
  const coldSet = new Set(stats.coldNumbers.map((c) => c.number));

  const results: GeneratedPalpiteItem[] = [];
  const generatedKeys = new Set<string>();

  const pickRandomFrom = (candidates: number[], currentSet: Set<number>): number | null => {
    const available = candidates.filter((n) => !currentSet.has(n) && !excludedSet.has(n));
    if (available.length === 0) return null;
    const randomIndex = Math.floor(Math.random() * available.length);
    return available[randomIndex];
  };

  const allAllowedNumbers = Array.from(
    { length: config.totalPoolNumbers },
    (_, i) => i + 1
  ).filter((n) => !excludedSet.has(n));

  const batchTimestamp = new Date().toISOString();

  for (let g = 0; g < Math.max(1, Math.min(10, gamesCount)); g++) {
    let attempts = 0;
    let finalNumbers: number[] = [];

    while (attempts < 40) {
      const chosen = new Set<number>();

      // 1. Add user's fixed numbers ("dezenas para ajudar o sistema")
      for (const fn of cleanFixed) {
        if (chosen.size < validDozens) {
          chosen.add(fn);
        }
      }

      // 2. Add user's favorite numbers if enabled (shuffled so multi-game generation has variety if user has many favorites)
      if (useFavorites && cleanFavorites.length > 0 && chosen.size < validDozens) {
        const shuffledFavs = [...cleanFavorites].sort(() => Math.random() - 0.5);
        // Leave room for hot/cold mix if generating multiple games, or use up to half of remaining slots
        const maxFavSlots =
          gamesCount > 1
            ? Math.min(shuffledFavs.length, Math.ceil((validDozens - chosen.size) * 0.6))
            : shuffledFavs.length;
        for (let i = 0; i < maxFavSlots && chosen.size < validDozens; i++) {
          chosen.add(shuffledFavs[i]);
        }
      }

      // 3. Fill remaining slots according to Hot vs Cold proportion
      const remainingSlots = validDozens - chosen.size;
      if (remainingSlots > 0) {
        if (isPureRandom) {
          while (chosen.size < validDozens) {
            const picked = pickRandomFrom(allAllowedNumbers, chosen);
            if (picked === null) break;
            chosen.add(picked);
          }
        } else {
          const targetHotCount = Math.round((remainingSlots * hotPercentage) / 100);
          const targetColdCount = remainingSlots - targetHotCount;

          // Prioritize top hot numbers first, then broader hot half
          const topHotNumbers = stats.hotNumbers
            .map((h) => h.number)
            .filter((n) => !excludedSet.has(n));
          const topColdNumbers = stats.coldNumbers
            .map((c) => c.number)
            .filter((n) => !excludedSet.has(n));

          for (let h = 0; h < targetHotCount && chosen.size < validDozens; h++) {
            const pick =
              pickRandomFrom(topHotNumbers, chosen) ?? pickRandomFrom(hotPool, chosen);
            if (pick !== null) chosen.add(pick);
          }

          for (let c = 0; c < targetColdCount && chosen.size < validDozens; c++) {
            const pick =
              pickRandomFrom(topColdNumbers, chosen) ?? pickRandomFrom(coldPool, chosen);
            if (pick !== null) chosen.add(pick);
          }

          // Fallback if pool is constrained by many exclusions
          while (chosen.size < validDozens) {
            const picked = pickRandomFrom(allAllowedNumbers, chosen);
            if (picked === null) break;
            chosen.add(picked);
          }
        }
      }

      finalNumbers = Array.from(chosen).sort((a, b) => a - b);
      const key = finalNumbers.join('-');
      if (!generatedKeys.has(key) || attempts >= 35) {
        generatedKeys.add(key);
        break;
      }
      attempts++;
    }

    const favSet = new Set(cleanFavorites);
    const fixSet = new Set(cleanFixed);

    results.push({
      id: `palp_${Date.now().toString(36)}_${g}_${Math.floor(Math.random() * 1000)}`,
      lotteryType,
      numbers: finalNumbers,
      fromFixed: finalNumbers.filter((n) => fixSet.has(n)),
      fromFavorites: finalNumbers.filter((n) => !fixSet.has(n) && favSet.has(n)),
      fromHot: finalNumbers.filter(
        (n) => !fixSet.has(n) && !favSet.has(n) && hotSet.has(n)
      ),
      fromCold: finalNumbers.filter(
        (n) => !fixSet.has(n) && !favSet.has(n) && coldSet.has(n)
      ),
      cost: priceInfo.price,
      probabilityOneIn: priceInfo.probabilityOneIn,
      createdAt: batchTimestamp,
    });
  }

  return results;
}

export interface PrizeEvaluationResult {
  isAwarded: boolean;
  tierLabel: string | null;
  requiredDrawnCount: number;
}

export function evaluatePrizeTier(
  lotteryType: LotteryType,
  hitsCount: number
): PrizeEvaluationResult {
  switch (lotteryType) {
    case 'MEGA_SENA':
      if (hitsCount >= 6) {
        return { isAwarded: true, tierLabel: 'Sena (6 acertos)', requiredDrawnCount: 6 };
      }
      if (hitsCount === 5) {
        return { isAwarded: true, tierLabel: 'Quina (5 acertos)', requiredDrawnCount: 6 };
      }
      if (hitsCount === 4) {
        return { isAwarded: true, tierLabel: 'Quadra (4 acertos)', requiredDrawnCount: 6 };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 6 };

    case 'LOTOFACIL':
      if (hitsCount >= 11) {
        return {
          isAwarded: true,
          tierLabel: `${Math.min(15, hitsCount)} Pontos`,
          requiredDrawnCount: 15,
        };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 15 };

    case 'QUINA':
      if (hitsCount >= 5) {
        return { isAwarded: true, tierLabel: 'Quina (5 acertos)', requiredDrawnCount: 5 };
      }
      if (hitsCount === 4) {
        return { isAwarded: true, tierLabel: 'Quadra (4 acertos)', requiredDrawnCount: 5 };
      }
      if (hitsCount === 3) {
        return { isAwarded: true, tierLabel: 'Terno (3 acertos)', requiredDrawnCount: 5 };
      }
      if (hitsCount === 2) {
        return { isAwarded: true, tierLabel: 'Duque (2 acertos)', requiredDrawnCount: 5 };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 5 };

    case 'LOTOMANIA':
      if (hitsCount >= 15) {
        return {
          isAwarded: true,
          tierLabel: `${Math.min(20, hitsCount)} acertos`,
          requiredDrawnCount: 20,
        };
      }
      if (hitsCount === 0) {
        return { isAwarded: true, tierLabel: '0 acertos (Faixa Especial)', requiredDrawnCount: 20 };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 20 };

    case 'DUPLA_SENA':
      if (hitsCount >= 6) {
        return { isAwarded: true, tierLabel: 'Sena (6 acertos)', requiredDrawnCount: 6 };
      }
      if (hitsCount === 5) {
        return { isAwarded: true, tierLabel: 'Quina (5 acertos)', requiredDrawnCount: 6 };
      }
      if (hitsCount === 4) {
        return { isAwarded: true, tierLabel: 'Quadra (4 acertos)', requiredDrawnCount: 6 };
      }
      if (hitsCount === 3) {
        return { isAwarded: true, tierLabel: 'Terno (3 acertos)', requiredDrawnCount: 6 };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 6 };

    case 'TIMEMANIA':
      if (hitsCount >= 3) {
        return {
          isAwarded: true,
          tierLabel: `${Math.min(7, hitsCount)} acertos`,
          requiredDrawnCount: 7,
        };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 7 };

    case 'DIA_DE_SORTE':
      if (hitsCount >= 4) {
        return {
          isAwarded: true,
          tierLabel: `${Math.min(7, hitsCount)} acertos`,
          requiredDrawnCount: 7,
        };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 7 };

    case 'SUPER_SETE':
      if (hitsCount >= 3) {
        return {
          isAwarded: true,
          tierLabel: `${Math.min(7, hitsCount)} colunas`,
          requiredDrawnCount: 7,
        };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 7 };

    case 'MAIS_MILIONARIA':
      if (hitsCount >= 4) {
        return {
          isAwarded: true,
          tierLabel: `${Math.min(6, hitsCount)} acertos`,
          requiredDrawnCount: 6,
        };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 6 };

    case 'LOTECA':
      if (hitsCount >= 13) {
        return {
          isAwarded: true,
          tierLabel: `${Math.min(14, hitsCount)} acertos`,
          requiredDrawnCount: 14,
        };
      }
      return { isAwarded: false, tierLabel: null, requiredDrawnCount: 14 };
  }
}


