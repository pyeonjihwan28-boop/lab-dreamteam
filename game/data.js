// data.js - tournament data, formations, tiers and the deterministic card database.
// Pure module: no DOM access, no randomness except the seeded helpers exported here.
// Card / squad / person ids are saved by players forever: never change the id scheme.

// ---------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------

export const POSITIONS = ['GK', 'DF', 'MF', 'FW'];

export const POS_NAME = { GK: '골키퍼', DF: '수비수', MF: '미드필더', FW: '공격수' };

/** A player fits a slot only when the positions are identical. */
export function fits(playerPos, slotPos) {
  return typeof playerPos === 'string' && playerPos !== '' && playerPos === slotPos;
}

// ---------------------------------------------------------------------------
// Formations (7-a-side). x, y are % of the pitch box; y = 0 is the attacking end (top).
// ---------------------------------------------------------------------------

export const FORMATIONS = {
  '231': {
    id: '231',
    name: '2-3-1',
    slots: [
      { pos: 'FW', x: 50, y: 13 },
      { pos: 'MF', x: 17, y: 42 },
      { pos: 'MF', x: 50, y: 46 },
      { pos: 'MF', x: 83, y: 42 },
      { pos: 'DF', x: 30, y: 72 },
      { pos: 'DF', x: 70, y: 72 },
      { pos: 'GK', x: 50, y: 90 },
    ],
    edges: [[0, 1], [0, 2], [0, 3], [1, 2], [2, 3], [1, 4], [2, 4], [2, 5], [3, 5], [4, 5], [4, 6], [5, 6]],
  },
  '321': {
    id: '321',
    name: '3-2-1',
    slots: [
      { pos: 'FW', x: 50, y: 13 },
      { pos: 'MF', x: 32, y: 44 },
      { pos: 'MF', x: 68, y: 44 },
      { pos: 'DF', x: 16, y: 72 },
      { pos: 'DF', x: 50, y: 75 },
      { pos: 'DF', x: 84, y: 72 },
      { pos: 'GK', x: 50, y: 90 },
    ],
    edges: [[0, 1], [0, 2], [1, 2], [1, 3], [1, 4], [2, 4], [2, 5], [3, 4], [4, 5], [3, 6], [4, 6], [5, 6]],
  },
  '312': {
    id: '312',
    name: '3-1-2',
    slots: [
      { pos: 'FW', x: 32, y: 14 },
      { pos: 'FW', x: 68, y: 14 },
      { pos: 'MF', x: 50, y: 44 },
      { pos: 'DF', x: 16, y: 72 },
      { pos: 'DF', x: 50, y: 75 },
      { pos: 'DF', x: 84, y: 72 },
      { pos: 'GK', x: 50, y: 90 },
    ],
    edges: [[0, 1], [0, 2], [1, 2], [2, 3], [2, 4], [2, 5], [3, 4], [4, 5], [3, 6], [4, 6], [5, 6]],
  },
  '222': {
    id: '222',
    name: '2-2-2',
    slots: [
      { pos: 'FW', x: 32, y: 14 },
      { pos: 'FW', x: 68, y: 14 },
      { pos: 'MF', x: 30, y: 44 },
      { pos: 'MF', x: 70, y: 44 },
      { pos: 'DF', x: 30, y: 72 },
      { pos: 'DF', x: 70, y: 72 },
      { pos: 'GK', x: 50, y: 90 },
    ],
    edges: [[0, 1], [0, 2], [1, 3], [2, 3], [2, 4], [3, 5], [4, 5], [4, 6], [5, 6]],
  },
};

// 3-2-1 first: it is the default (every lab plays 3 DF + 1 GK; 3-1-2 fits the 2-FW labs).
export const FORMATION_IDS = ['321', '312', '231', '222'];
export const DEFAULT_FORMATION = '321';

// ---------------------------------------------------------------------------
// Tiers (OVR 70-99). bg / ink are the main card colours (SPEC 3.3);
// num = colour of the numbers, frame = border colour (star), bg2 = foil end colour (leg).
// ---------------------------------------------------------------------------

// Boundaries set so 루키 is the most common grade and 레전드 the rarest (the user asked for that
// on 2026-12-17 after the rating buffs). The card ids and OVRs do not depend on them.
export const TIERS = [
  { id: 'rook', name: '루키', min: 70, max: 80, bg: '#2a2a2a', ink: '#ffffff', num: '#ffffff', frame: null },
  { id: 'reg', name: '주전', min: 81, max: 85, bg: '#ffffff', ink: '#121212', num: '#121212', frame: null },
  { id: 'ace', name: '에이스', min: 86, max: 88, bg: '#1ed760', ink: '#121212', num: '#121212', frame: null },
  { id: 'star', name: '스타', min: 89, max: 92, bg: '#121212', ink: '#ffffff', num: '#1ed760', frame: '#1ed760' },
  { id: 'leg', name: '레전드', min: 93, max: 99, bg: '#1ed760', bg2: '#e6ff4a', ink: '#121212', num: '#121212', frame: null, foil: true },
];

// Draw weight per grade: when a spin picks the 4 cards shown from the squad's 7, each card's
// chance is proportional to this (weighted draw without replacement). Higher grades come up less
// often - the user asked for that on 2026-12-18 (and then "더 낮게": steeper), and later the same day
// "카드 등급별 확률 더 낮게" (0.4 / 0.15 / 0.05 / 0.015 -> 0.25 / 0.07 / 0.02 / 0.005).
// Base spin per card: 루키 ~66 % · 주전 ~25 % · 에이스 ~6.9 % · 스타 ~1.3 % · 레전드 ~0.2 %.
// (Weights alone cannot push 루키 past ~73 %: a squad shows 4 of its 7 cards and some hold few 루키.)
export const TIER_WEIGHT = { rook: 1, reg: 0.25, ace: 0.07, star: 0.02, leg: 0.005 };

/** TIERS entry for an OVR value (below 70 -> rook, above 99 -> leg). */
export function tierOf(ovr) {
  const v = Number(ovr);
  let t = TIERS[0];
  if (!Number.isFinite(v)) return t;
  for (const tier of TIERS) if (v >= tier.min) t = tier;
  return t;
}

// ---------------------------------------------------------------------------
// Tournament data (from the user's poster - copy exactly, SPEC 3.4)
// ---------------------------------------------------------------------------

export const TOURNAMENT = {
  name: '연구실 대항 축구대회',
  eng: 'LAB FOOTBALL CUP',
  teams: 4,
  players: 28,
  matches: 9,
  asOf: '포스터 기준 · 12/15(화) 경기까지',
  pointsRule: '승 3 · 무 1 · 패 0, 동점 시 골득실 순',
};

// Members in poster order (the index is part of every saved id, never reorder).
// Positions are the players' real positions, as given by the user on 2026-12-17:
// every lab has 1 GK and 3 DF; the other three are FW/MF.
export const LABS = [
  {
    code: 'KH', name: '강승환·현지우 연구실', short: '강승환·현지우', mark: '강현', color: '#1ed760',
    members: [
      { name: '천서준', pos: 'FW' },
      { name: '이석진', pos: 'MF' },
      { name: '신모수', pos: 'GK' },
      { name: '박준현', pos: 'DF' },
      { name: '김건우', pos: 'MF' },
      { name: '남경모', pos: 'DF' },
      { name: '김신우', pos: 'DF' },
    ],
  },
  {
    code: 'SY', name: '신동호·육민정 연구실', short: '신동호·육민정', mark: '신육', color: '#ffd23f',
    members: [
      { name: '전종우', pos: 'MF' },
      { name: '김규승', pos: 'DF' },
      { name: '김주영', pos: 'FW' },
      { name: '이지환', pos: 'GK' },
      { name: '김승수', pos: 'DF' },
      { name: '오창윤', pos: 'DF' },
      { name: '이동엽', pos: 'FW' },
    ],
  },
  {
    code: 'KL', name: '김광호·이상문 연구실', short: '김광호·이상문', mark: '김이', color: '#ff6b3d',
    members: [
      { name: '김현빈', pos: 'FW' },
      { name: '편지환', pos: 'FW' },
      { name: '문준혁', pos: 'GK' },
      { name: '김성국', pos: 'DF' },
      { name: '이백호', pos: 'DF' },
      { name: '김태경', pos: 'DF' },
      { name: '권은찬', pos: 'MF' },
    ],
  },
  {
    code: 'PP', name: '박재현·박남규 연구실', short: '박재현·박남규', mark: '박박', color: '#5cc8ff',
    members: [
      { name: '조우성', pos: 'DF' },
      { name: '정하람', pos: 'MF' },
      { name: '김지우', pos: 'MF' },
      { name: '이민수', pos: 'DF' },
      { name: '민길현', pos: 'FW' },
      { name: '하다빈', pos: 'DF' },
      { name: '윤지환', pos: 'GK' },
    ],
  },
];

export const LAB = Object.fromEntries(LABS.map((lab) => [lab.code, lab]));

// Schedule order. goals per team; mom = person id (lab code + member idx).
export const MATCHES = [
  { no: '01', date: '12/14(월)', time: '5:10–5:40', teams: ['KH', 'KL'], goals: { KH: 6, KL: 0 }, mom: 'KH0', played: true },
  { no: '02', date: '12/14(월)', time: '6:20–6:50', teams: ['PP', 'SY'], goals: { PP: 1, SY: 2 }, mom: 'SY1', played: true },
  { no: '03', date: '12/15(화)', time: '12:20–12:50', teams: ['SY', 'KH'], goals: { SY: 1, KH: 1 }, mom: 'KH5', played: true },
  { no: '04', date: '12/15(화)', time: '6:20–6:50', teams: ['PP', 'KL'], goals: { PP: 2, KL: 5 }, mom: 'KL1', played: true },
  { no: '05', date: '미정', time: '', teams: ['KH', 'PP'], goals: null, mom: null, played: false },
  { no: '06', date: '미정', time: '', teams: ['KL', 'SY'], goals: null, mom: null, played: false },
];

export const KNOCKOUT = [
  { name: '3·4위전', date: '미정', time: '' },
  { name: '2·3위전', date: '미정', time: '' },
  { name: '결승전', date: '미정', time: '' },
];

// Top scorers as on the poster (rank is the poster's: 1위, 공동 2위, 3위).
export const SCORERS = [
  { person: 'KH0', goals: 4, rank: 1, rankText: '1위' },
  { person: 'KH1', goals: 3, rank: 2, rankText: '공동 2위' },
  { person: 'KL0', goals: 3, rank: 2, rankText: '공동 2위' },
  { person: 'KL1', goals: 2, rank: 3, rankText: '3위' },
];

/**
 * League table computed from the played MATCHES.
 * Points: W 3, D 1, L 0; ties broken by goal difference (then goals for, then poster order).
 * Returns fresh objects on every call.
 */
export function standings() {
  const rows = LABS.map((lab, order) => ({
    code: lab.code, rank: 0, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, order,
  }));
  const byCode = Object.fromEntries(rows.map((r) => [r.code, r]));
  for (const m of MATCHES) {
    if (!m.played || !m.goals) continue;
    const [a, b] = m.teams;
    const ra = byCode[a], rb = byCode[b];
    if (!ra || !rb) continue;
    const ga = m.goals[a], gb = m.goals[b];
    ra.played += 1; rb.played += 1;
    ra.gf += ga; ra.ga += gb;
    rb.gf += gb; rb.ga += ga;
    if (ga > gb) { ra.w += 1; rb.l += 1; } else if (ga < gb) { rb.w += 1; ra.l += 1; } else { ra.d += 1; rb.d += 1; }
  }
  for (const r of rows) {
    r.gd = r.gf - r.ga;
    r.pts = r.w * 3 + r.d;
  }
  rows.sort((x, y) => (y.pts - x.pts) || (y.gd - x.gd) || (y.gf - x.gf) || (x.order - y.order));
  return rows.map((r, i) => ({
    code: r.code, rank: i + 1, played: r.played, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, gd: r.gd, pts: r.pts,
  }));
}

// ---------------------------------------------------------------------------
// Seeded helpers
// ---------------------------------------------------------------------------

/**
 * The highest OVR anything in the game shows or plays with (the user's "오버롤 99 김규승 기준으로 강화 최대시 만점이 124이니까
 * 최대를 124로 오버롤", 2026-12-20): the best card, 99, with every 강화 star (5 × +5). Until then a card's OVR with its
 * chemistry bonus stopped at 99 and a drafted team's rating too; both now stop here.
 */
export const OVR_MAX = 124;

/** Deterministic 32-bit unsigned hash (FNV-1a over UTF-16 code units + murmur3 finalizer). */
export function hashStr(str) {
  const s = String(str);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Small seeded PRNG: returns a function producing floats in [0, 1). */
export function mulberry32(seed) {
  let a = (Number(seed) >>> 0);
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Card database (SPEC 3.5). Deterministic; recomputed from the data above.
// ---------------------------------------------------------------------------

const RESULT_BONUS = { W: 3, D: 1, L: 0 };
// Extra OVR on the MOM's card of that match. Was +8; the user found it too strong (2026-12-17).
export const MOM_BONUS = 4;

// Hand-tuned rating buffs (+) and nerfs (-) asked for by the user (2026-12-17), by person id,
// added to the person's base OVR before every card is computed (so all of that person's cards
// move together). Cards still stay within 70-99.
export const OVR_ADJUST = {
  KH0: 3, // 천서준
  KH1: 3, // 이석진
  KH2: 5, // 신모수
  KH3: 10, // 박준현
  KH6: -5, // 김신우
  SY0: 10, // 전종우
  SY1: 15, // 김규승
  SY2: 10, // 김주영
  SY5: 5, // 오창윤
  SY6: 5, // 이동엽
  KL0: 5, // 김현빈
  KL1: 5, // 편지환
  KL3: 10, // 김성국
  PP0: 10, // 조우성
  PP1: 10, // 정하람
  PP2: 15, // 김지우
  PP4: 10, // 민길현
};
const RESULT_WORD = { W: '승', D: '무', L: '패' };

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function build() {
  const table = standings();
  const rankOf = Object.fromEntries(table.map((r) => [r.code, r.rank]));
  const rankBonus = (code) => (rankOf[code] === 1 ? 2 : rankOf[code] === 2 ? 1 : 0);

  const goalsOf = {};
  for (const s of SCORERS) goalsOf[s.person] = (goalsOf[s.person] || 0) + s.goals;
  const momsOf = {};
  for (const m of MATCHES) if (m.played && m.mom) momsOf[m.mom] = (momsOf[m.mom] || 0) + 1;

  // Persons
  const persons = [];
  const personById = {};
  for (const lab of LABS) {
    lab.members.forEach((mem, idx) => {
      const id = lab.code + idx;
      const goals = goalsOf[id] || 0;
      const moms = momsOf[id] || 0;
      const base = clamp(
        73 + (hashStr(id + ':b') % 5) + 2 * goals + 2 * moms + rankBonus(lab.code) + (OVR_ADJUST[id] || 0),
        70, 99,
      );
      const p = { id, lab: lab.code, idx, name: mem.name, pos: mem.pos, goals, moms, base, cardIds: [] };
      persons.push(p);
      personById[id] = p;
    });
  }

  // Squads (lab-major order: KHB, KH01, KH03, SYB, ...) and their cards
  const squads = [];
  const squadById = {};
  const cards = [];
  const byId = {};
  for (const lab of LABS) {
    const editions = [{ edition: 'B', match: null }];
    for (const m of MATCHES) if (m.played && m.goals && m.teams.includes(lab.code)) editions.push({ edition: m.no, match: m });

    for (const { edition, match } of editions) {
      const id = lab.code + edition;
      let result = null, score = null, resultText = '', opp = null, mom = null, cleanSheet = false;
      if (match) {
        opp = match.teams[0] === lab.code ? match.teams[1] : match.teams[0];
        const own = match.goals[lab.code], other = match.goals[opp];
        result = own > other ? 'W' : own < other ? 'L' : 'D';
        score = `${own}:${other}`;
        resultText = `${score} ${RESULT_WORD[result]}`;
        cleanSheet = other === 0;
        mom = match.mom && personById[match.mom] && personById[match.mom].lab === lab.code ? match.mom : null;
      }
      const label = edition === 'B' ? '기본' : `${edition}경기`;
      const squad = { id, lab: lab.code, edition, label, result, score, resultText, opp, mom, strength: 0, cardIds: [] };

      let sum = 0;
      lab.members.forEach((mem, idx) => {
        const person = personById[lab.code + idx];
        const cardId = `${id}-${idx}`;
        const isMom = mom === person.id;
        let ovr = person.base;
        if (match) {
          ovr = clamp(
            person.base
              + RESULT_BONUS[result]
              + (cleanSheet && (person.pos === 'GK' || person.pos === 'DF') ? 2 : 0)
              + (isMom ? MOM_BONUS : 0)
              + ((hashStr(cardId + ':j') % 3) - 1),
            70, 99,
          );
        }
        const card = {
          id: cardId, squad: id, lab: lab.code, person: person.id, edition, label,
          pos: person.pos, ovr, tier: tierOf(ovr).id, name: person.name, mom: isMom,
        };
        cards.push(card);
        byId[cardId] = card;
        squad.cardIds.push(cardId);
        person.cardIds.push(cardId);
        sum += ovr;
      });
      squad.strength = sum / lab.members.length;
      squads.push(squad);
      squadById[id] = squad;
    }
  }

  return {
    persons, personById, squads, squadById, cards, byId, total: cards.length,
    momCardIds: cards.filter((c) => c.mom).map((c) => c.id),
  };
}

let memo = null;

/**
 * The card database (memoized).
 * DB = { persons, personById, squads, squadById, cards, byId, total, momCardIds }
 */
export function buildDB() {
  if (!memo) memo = build();
  return memo;
}

/** The card that stands for a lab where one is chosen (선호 연구실): its highest OVR, of equals the first of the cards. A plain rule over the data, no name is written anywhere. null: a lab without cards. */
export function topCard(code, cards = buildDB().cards) {
  return cards.reduce((best, c) => (c.lab === code && (!best || c.ovr > best.ovr) ? c : best), null);
}
