// LIMPEZES — regras partilhadas pelo servidor (multiplayer) e pelo cliente (Solo).
// Não usa Three.js nem DOM: recebe ações (tiros, blocos, compras) e um relógio,
// e devolve eventos para o jogo mostrar. Assim o Solo e o online jogam igual.

export const TEAM_IDS = ['azul', 'vermelho', 'verde', 'amarelo'];

export const TEAM_INFO = {
  azul: { label: 'AZUL', color: 0x2e86de, css: '#4aa3ff' },
  vermelho: { label: 'VERMELHO', color: 0xd7263d, css: '#ff6b7d' },
  verde: { label: 'VERDE', color: 0x2fae5a, css: '#4fd67a' },
  amarelo: { label: 'AMARELO', color: 0xf4d93d, css: '#ffe45c' },
  chefe: { label: 'CHEFE', color: 0x4a1424, css: '#ff8a3d' },
  limpadores: { label: 'LIMPADORES', color: null, css: '#7fe0ff' },
  infetados: { label: 'INFETADOS', color: 0x8cff3a, css: '#9dff5a' },
  limpos: { label: 'LIMPOS', color: null, css: '#e8fbff' },
  ffa: { label: '—', color: null, css: '#ff8d8d' }
};

export const MODES = {
  ffa: { label: 'Todos contra Todos', subs: ['respawn', 'armas', 'mutador'] },
  tdm: { label: '2 Equipas', subs: ['respawn', 'armas', 'mutador'], teams: 2 },
  teams4: { label: '4 Equipas', subs: ['respawn', 'armas', 'mutador'], teams: 4 },
  boss: { label: 'Um contra Todos', subs: ['chefe', 'respawn', 'armas', 'mutador'] },
  juicewars: { label: 'JuiceWars 🧃', subs: ['equipas', 'geradores', 'mutador'], map: 'ilhas' },
  infeccao: { label: 'Infeção 🦠', subs: ['mutador'] },
  gungame: { label: 'Corrida ao Armário 🔫', subs: ['mutador'] },
  koth: { label: 'Rei do Balde 🪣', subs: ['formato', 'mutador'] }
};
export const MODE_KEYS = Object.keys(MODES);

export const MODE_HELP = {
  ffa: 'Cada um por si.',
  tdm: 'Azul contra Vermelho.',
  teams4: 'Quatro equipas, quatro cantos.',
  boss: 'Um sozinho contra todos os outros.',
  juicewars: 'Protege o teu sumo e rebenta o dos outros. Sem sumo não há respawn.',
  infeccao: 'Quem é apanhado pelo martelo passa para os infetados. 3 minutos.',
  gungame: 'Cada eliminação dá a arma seguinte. A última é o martelo.',
  koth: 'Fica sozinho no centro para somar pontos.'
};

// A primeira opção de cada sub-modo é a que vale se ninguém votar.
export const SUBMODES = {
  respawn: { label: 'Respawn', options: [['sim', 'Com respawn'], ['nao', 'Sem respawn']] },
  chefe: { label: 'O sozinho é…', options: [['juggernaut', 'Juggernaut (500 HP)'], ['casual', 'Casual (igual aos outros)']] },
  armas: {
    label: 'Armas',
    options: [['todas', 'Todas'], ['pistola', 'Só pistola'], ['sniper', 'Só sniper'], ['corpo', 'Só corpo a corpo'], ['explosivos', 'Só explosivos']]
  },
  equipas: { label: 'Equipas', options: [['2', '2 equipas'], ['4', '4 equipas']] },
  geradores: { label: 'Geradores', options: [['normal', 'Normais'], ['rapidos', 'Rápidos ⚡']] },
  formato: { label: 'Formato', options: [['individual', 'Cada um por si'], ['equipas', '2 equipas']] },
  mutador: {
    label: 'Mutador',
    options: [['normal', 'Normal'], ['lua', 'Gravidade da Lua 🌙'], ['turbo', 'Turbo ⚡'],
      ['vidro', 'Cabeça de Vidro 🎯'], ['esponja', 'Esponja (2× vida) 🧽']]
  }
};

export const WEAPON_SETS = {
  pistola: ['spray_limpa_vidros', 'martelo_esfregona'],
  sniper: ['sniper_cotonete', 'martelo_esfregona'],
  corpo: ['vassoura_katana', 'martelo_esfregona'],
  explosivos: ['bazuca_rolo', 'granada_lixivia', 'martelo_esfregona']
};

// Corrida ao Armário: cada eliminação passa à arma seguinte.
export const GUN_LADDER = [
  'spray_limpa_vidros', 'ak_perfume', 'cacadeira_desentupidor', 'aspirador_turbo',
  'sniper_cotonete', 'bazuca_rolo', 'vassoura_katana', 'martelo_esfregona'
];

export const RULES = {
  respawnMs: 3000,
  juiceRespawnMs: 4000,
  protectMs: 2000,
  ffaLimit: 20,
  soloFfaLimit: 15,
  teamLimit: 25,
  soloTeamLimit: 20,
  bossKills: { juggernaut: 18, casual: 10 },
  juggernautDamage: 0.75, // tem 500 de vida, por isso bate um bocado menos
  juggernautSpeed: 0.88,
  casualTeamKills: 12,
  kothTarget: 60,
  infectionMs: 180000,
  timeLimitMs: 600000,
  suddenDeathMs: 600000,
  juiceMaxMs: 900000,
  juiceHp: 250,
  blockHp: 30,
  startBlocks: 24,
  respawnBlocks: 16,
  maxBlocks: 600,
  buildReach: 8,
  zoneStartMs: 45000,
  zoneEndMs: 165000,
  zoneEndRadius: 11,
  zoneDps: 6,
  zoneFinalMs: 240000
};

export const SHOP_ITEMS = [
  { key: 'blocos', name: '16 Blocos de Esponja', price: 8, desc: 'Pontes e muros à volta do sumo' },
  { key: 'penso', name: 'Penso Rápido', price: 10, desc: 'Vida cheia' },
  { key: 'municao', name: 'Munições', price: 10, desc: 'Recarrega todas as armas' },
  { key: 'colete', name: 'Colete de Esponja', price: 30, desc: '-30% de dano até morreres' },
  { key: 'granadas', name: '2 Granadas de Lixívia', price: 16, desc: 'Nuvem em área' },
  { key: 'vassoura_katana', name: 'Vassoura Katana', price: 20, desc: 'Corpo a corpo rápido', weapon: true },
  { key: 'cacadeira_desentupidor', name: 'Caçadeira Desentupidor', price: 30, desc: 'Letal de perto', weapon: true },
  { key: 'aspirador_turbo', name: 'Aspirador Turbo', price: 35, desc: 'Automática rapidíssima', weapon: true },
  { key: 'ak_perfume', name: 'AK-Perfume', price: 40, desc: 'Automática certeira', weapon: true },
  { key: 'sniper_cotonete', name: 'Sniper Cotonete', price: 50, desc: 'Uma na cabeça e cai', weapon: true },
  { key: 'bazuca_rolo', name: 'Bazuca Rolo', price: 60, desc: 'Rebenta blocos e sumos', weapon: true }
];

const KILL_VERBS = ['desinfetou', 'esfregou', 'deu polimento a', 'passou a esfregona em', 'borrifou', 'limpou o sebo a'];

export function defaultSubs(mode) {
  const out = {};
  for (const key of (MODES[mode] || MODES.ffa).subs) out[key] = SUBMODES[key].options[0][0];
  return out;
}

export function resolveSubs(mode, subs = {}) {
  const out = defaultSubs(mode);
  for (const key of Object.keys(out)) {
    if (SUBMODES[key].options.some(([value]) => value === subs[key])) out[key] = subs[key];
  }
  return out;
}

export function subLabel(key, value) {
  const found = SUBMODES[key] && SUBMODES[key].options.find(([v]) => v === value);
  return found ? found[1] : value;
}

// Resumo curto dos sub-modos escolhidos (só o que foge ao normal).
export function describeSubs(mode, subs) {
  const s = resolveSubs(mode, subs);
  return Object.entries(s)
    .filter(([key, value]) => !(key === 'armas' && value === 'todas') && !(key === 'mutador' && value === 'normal'))
    .map(([key, value]) => subLabel(key, value))
    .join(' · ');
}

export function matchConfig(mode, subs = {}) {
  const key = MODES[mode] ? mode : 'ffa';
  const s = resolveSubs(key, subs);
  const cfg = {
    mode: key,
    subs: s,
    teams: MODES[key].teams || 0,
    respawn: s.respawn !== 'nao',
    weapons: WEAPON_SETS[s.armas] || null,
    gravity: s.mutador === 'lua' ? 9 : 22,
    speed: s.mutador === 'turbo' ? 1.5 : 1,
    hpMult: s.mutador === 'esponja' ? 2 : 1,
    headshotKills: s.mutador === 'vidro',
    zone: false
  };
  if (key === 'juicewars') cfg.teams = Number(s.equipas);
  if (key === 'koth' && s.formato === 'equipas') cfg.teams = 2;
  cfg.zone = !cfg.respawn; // sem respawn há "maré de lixívia" a fechar o mapa
  return cfg;
}

// Opção mais votada; empate decide-se à sorte; sem votos vale o valor por omissão.
export function tallyVotes(votes, options, fallback, rng = Math.random) {
  const counts = new Map(options.map(o => [o, 0]));
  for (const v of Object.values(votes || {})) if (counts.has(v)) counts.set(v, counts.get(v) + 1);
  const max = Math.max(0, ...counts.values());
  if (max === 0) return fallback;
  const best = options.filter(o => counts.get(o) === max);
  return best[Math.floor(rng() * best.length)];
}

export function zoneRadius(elapsed, startRadius) {
  if (elapsed <= RULES.zoneStartMs) return startRadius;
  const t = Math.min(1, (elapsed - RULES.zoneStartMs) / (RULES.zoneEndMs - RULES.zoneStartMs));
  return startRadius + (RULES.zoneEndRadius - startRadius) * t;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cellKey = (x, y, z) => `${x},${y},${z}`;

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function cleanKnock(knock) {
  if (!knock) return null;
  const x = Number(knock.x), z = Number(knock.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const len = Math.hypot(x, z);
  if (len < 0.01) return null;
  const k = Math.min(1, 14 / len);
  return { x: x * k, z: z * k };
}

export class Match {
  /**
   * @param {object} o
   * @param {string} o.mode        chave em MODES
   * @param {object} o.subs        sub-modos escolhidos
   * @param {object} o.map         dados do mapa (mapdata.mjs)
   * @param {Array<{id:string,name:string,isBot?:boolean}>} o.players
   * @param {boolean} [o.solo]     partida local contra bots
   * @param {() => number} [o.clock] relógio em milissegundos
   * @param {string} [o.bossId]    quem é o sozinho (Solo)
   */
  constructor({ mode, subs, map, players, solo = false, clock = () => Date.now(), rng = Math.random, bossId = null }) {
    this.cfg = matchConfig(mode, subs);
    this.mode = this.cfg.mode;
    this.map = map;
    this.solo = solo;
    this.clock = clock;
    this.rng = rng;
    this.startedAt = clock();
    this.lastTick = this.startedAt;
    this.ended = false;
    this.players = new Map();
    this.positions = new Map();
    this.teamScores = {};
    this.points = {};
    this.juices = new Map();
    this.blocks = new Map();
    this.gens = [];
    this.kothHolder = null;
    this.suddenDeath = false;
    this.setup(players, bossId);
  }

  setup(list, bossId) {
    const { mode, cfg } = this;
    // No Solo o jogador fica sempre em primeiro (equipa azul, lugar 0).
    const order = this.solo ? list.slice() : shuffle(list.slice(), this.rng);
    let boss = null, zero = null;
    if (mode === 'boss') boss = order.find(p => p.id === bossId) || order[Math.floor(this.rng() * order.length)];
    if (mode === 'infeccao') {
      const bots = order.filter(p => p.isBot);
      const pool = this.solo && bots.length ? bots : order;
      zero = pool[Math.floor(this.rng() * pool.length)];
    }
    const slots = {};
    order.forEach((p, i) => {
      let team = 'ffa';
      if (cfg.teams) team = TEAM_IDS[i % cfg.teams];
      else if (mode === 'boss') team = p === boss ? 'chefe' : 'limpadores';
      else if (mode === 'infeccao') team = p === zero ? 'infetados' : 'limpos';
      const slotKey = cfg.teams ? team : 'todos';
      slots[slotKey] = slotKey in slots ? slots[slotKey] + 1 : 0;
      const isBoss = team === 'chefe';
      const juggernaut = isBoss && cfg.subs.chefe === 'juggernaut';
      const maxHp = (juggernaut ? 500 : 100) * cfg.hpMult;
      let lives = Infinity;
      if (!cfg.respawn) lives = isBoss && !juggernaut ? 3 : 1;
      else if (juggernaut) lives = 3;
      this.players.set(p.id, {
        id: p.id, name: p.name, isBot: !!p.isBot, team, slot: slots[slotKey], isBoss,
        maxHp, hp: maxHp, alive: true, eliminated: false, lives,
        kills: 0, deaths: 0, level: 0, armor: false, coins: 0,
        blocks: mode === 'juicewars' ? RULES.startBlocks : 0,
        owned: new Set(mode === 'juicewars' ? ['spray_limpa_vidros', 'martelo_esfregona'] : []),
        juicesBroken: 0, respawnAt: 0, protectedUntil: this.startedAt + RULES.protectMs,
        lastHitBy: null, lastHitAt: 0, zoneDebt: 0
      });
    });

    if (mode === 'juicewars') {
      for (const p of this.players.values()) this.juices.set(p.team, RULES.juiceHp);
      const fast = cfg.subs.geradores === 'rapidos' ? 0.5 : 1;
      this.gens = (this.map.generators || []).map(g => ({
        x: g.x, z: g.z, team: g.team || null, value: g.value, max: g.max,
        interval: g.interval * fast, last: this.startedAt
      }));
    }
    this.initialSides = this.aliveSides().length;
  }

  // ----------------------------------------------------------------- consultas
  sideOf(p) { return p.team === 'ffa' ? p.id : p.team; }
  sameSide(a, b) { return a === b || (a.team !== 'ffa' && a.team === b.team); }
  elapsed() { return this.clock() - this.startedAt; }

  aliveSides() {
    const set = new Set();
    for (const p of this.players.values()) if (!p.eliminated) set.add(this.sideOf(p));
    return [...set];
  }

  spawnFor(p) {
    const m = this.map;
    const ti = TEAM_IDS.indexOf(p.team);
    let s;
    if (ti >= 0 && m.teamSpawns) s = m.teamSpawns[ti][p.slot % m.teamSpawns[ti].length];
    else if (p.team === 'chefe' && m.bossSpawn) s = m.bossSpawn;
    else s = m.ffaSpawns[p.slot % m.ffaSpawns.length];
    return { x: s.x, y: s.y || 0, z: s.z, yaw: Math.atan2(s.x, s.z) };
  }

  setPosition(id, x, y, z) {
    if (this.players.has(id) && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      this.positions.set(id, { x, y, z });
    }
  }

  describePlayer(p) {
    return {
      id: p.id, name: p.name, team: p.team, slot: p.slot, isBoss: p.isBoss, health: p.hp, maxHp: p.maxHp,
      alive: p.alive, eliminated: p.eliminated, lives: p.lives === Infinity ? -1 : p.lives,
      kills: p.kills, deaths: p.deaths, level: p.level, spawn: this.spawnFor(p)
    };
  }

  inventory(p) {
    return { type: 'inv', to: p.id, id: p.id, coins: p.coins, blocks: p.blocks, armor: p.armor, owned: [...p.owned] };
  }

  scoreboard() {
    return [...this.players.values()]
      .map(p => ({
        id: p.id, name: p.name, team: p.team, kills: p.kills, deaths: p.deaths,
        points: Math.floor(this.points[this.sideOf(p)] || 0), level: p.level, juices: p.juicesBroken
      }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  publicState() {
    const state = {
      elapsed: this.elapsed(),
      scores: this.teamScores,
      points: this.points,
      players: [...this.players.values()].map(p => ({
        id: p.id, team: p.team, kills: p.kills, deaths: p.deaths, alive: p.alive, eliminated: p.eliminated,
        lives: p.lives === Infinity ? -1 : p.lives, level: p.level, health: p.hp, maxHp: p.maxHp
      }))
    };
    if (this.cfg.zone) state.zone = { radius: zoneRadius(this.elapsed(), this.zoneStartRadius()) };
    if (this.mode === 'koth') state.koth = { holder: this.kothHolder };
    if (this.mode === 'juicewars') {
      const now = this.clock();
      state.juices = Object.fromEntries(this.juices);
      state.gens = this.gens.map(g => Math.min(g.max, Math.floor((now - g.last) / g.interval)));
      state.suddenDeath = this.suddenDeath;
    }
    return state;
  }

  zoneStartRadius() { return (this.map.half || 52) * 1.45; }

  // ------------------------------------------------------------------- combate
  hit(attackerId, targetId, damage, { weapon = null, headshot = false, knock = null } = {}) {
    const ev = [];
    const a = this.players.get(attackerId);
    const t = this.players.get(targetId);
    if (this.ended || !a || !t || !t.alive || this.sameSide(a, t)) return ev;
    const now = this.clock();
    if (now < t.protectedUntil) return ev;
    let dmg = clamp(Number(damage) || 0, 0, 150);
    if (dmg <= 0) return ev;
    if (headshot && this.cfg.headshotKills) dmg = t.hp;
    else {
      if (a.isBoss && this.cfg.subs.chefe === 'juggernaut') dmg *= RULES.juggernautDamage;
      if (t.armor) dmg *= 0.7;
    }
    dmg = Math.max(1, Math.round(dmg));
    t.hp = Math.max(0, t.hp - dmg);
    t.lastHitBy = a.id;
    t.lastHitAt = now;
    ev.push({ type: 'damaged', id: t.id, health: t.hp, by: a.id, knock: cleanKnock(knock) });
    if (t.hp <= 0) this.eliminate(t, a, { weapon, headshot: !!headshot }, ev);
    return ev;
  }

  // Caiu no vazio (mapa das ilhas). Conta para quem lhe bateu há pouco.
  fall(id) {
    const ev = [];
    const v = this.players.get(id);
    if (this.ended || !v || !v.alive) return ev;
    this.eliminate(v, this.recentAttacker(v), { weapon: 'queda', headshot: false }, ev);
    return ev;
  }

  recentAttacker(v) {
    if (!v.lastHitBy || this.clock() - v.lastHitAt > 8000) return null;
    return this.players.get(v.lastHitBy) || null;
  }

  killLine(killer, victim, info) {
    if (info.weapon === 'queda') {
      return killer ? `${killer.name} atirou ${victim.name} pelo ralo 🕳️` : `${victim.name} caiu pelo ralo 🕳️`;
    }
    if (info.weapon === 'mare') return `${victim.name} foi engolido pela maré de lixívia 🌊`;
    if (!killer) return `${victim.name} foi desinfetado`;
    const verb = KILL_VERBS[Math.floor(this.rng() * KILL_VERBS.length)];
    return `${killer.name} ${verb} ${victim.name}${info.headshot ? ' 🎯 na cabeça' : ''}`;
  }

  eliminate(v, killer, info, ev) {
    const now = this.clock();
    const line = this.killLine(killer, v, info);
    v.alive = false;
    v.hp = 0;
    v.deaths++;
    v.lives -= 1;
    v.armor = false;
    if (killer) {
      killer.kills++;
      this.teamScores[killer.team] = (this.teamScores[killer.team] || 0) + 1;
    }
    let final = v.lives <= 0;
    let respawnIn = RULES.respawnMs;
    if (this.mode === 'juicewars') {
      final = !(this.juices.get(v.team) > 0);
      respawnIn = RULES.juiceRespawnMs;
      v.coins = Math.floor(v.coins / 2);
      v.blocks = Math.max(v.blocks, RULES.respawnBlocks);
    }
    v.eliminated = final;
    v.respawnAt = final ? 0 : now + respawnIn;
    ev.push({
      type: 'eliminated', id: v.id, by: killer ? killer.id : null, weapon: info.weapon, headshot: info.headshot,
      final, respawnIn: final ? 0 : respawnIn, lives: v.lives === Infinity ? -1 : v.lives, line
    });
    if (this.mode === 'juicewars') ev.push(this.inventory(v));

    // Infeção: quem cai limpo volta infetado.
    if (this.mode === 'infeccao' && v.team === 'limpos') {
      v.team = 'infetados';
      ev.push({ type: 'info', id: v.id, team: v.team, isBoss: false, health: 0, maxHp: v.maxHp });
    }
    if (this.mode === 'gungame' && killer) this.advance(killer, info.weapon, ev);
    this.checkWin(ev);
  }

  advance(p, weapon, ev) {
    const last = GUN_LADDER.length - 1;
    if (p.level >= last) {
      if (weapon === GUN_LADDER[last]) this.finish(p.id, `${p.name} arrumou o armário todo! 🏆`, ev);
      return;
    }
    p.level++;
    ev.push({ type: 'level', id: p.id, level: p.level, weapon: GUN_LADDER[p.level] });
  }

  respawn(p, ev) {
    p.alive = true;
    p.hp = p.maxHp;
    p.respawnAt = 0;
    p.lastHitBy = null;
    p.protectedUntil = this.clock() + RULES.protectMs;
    const spawn = this.spawnFor(p);
    this.positions.set(p.id, { x: spawn.x, y: spawn.y, z: spawn.z });
    ev.push({ type: 'respawn', id: p.id, spawn, health: p.hp, maxHp: p.maxHp, team: p.team });
  }

  // ----------------------------------------------------------------- JuiceWars
  hitJuice(attackerId, team, damage) {
    const ev = [];
    const p = this.players.get(attackerId);
    if (this.ended || this.mode !== 'juicewars' || !p || p.team === team) return ev;
    const hp = this.juices.get(team);
    if (!(hp > 0)) return ev;
    const next = Math.max(0, hp - Math.round(clamp(Number(damage) || 0, 1, 150)));
    this.juices.set(team, next);
    ev.push({ type: 'juice', team, hp: next, max: RULES.juiceHp, by: p.id });
    if (next === 0) {
      p.juicesBroken++;
      this.destroyedJuice(team, p, ev);
      this.checkWin(ev);
    }
    return ev;
  }

  destroyedJuice(team, by, ev) {
    const label = TEAM_INFO[team].label;
    ev.push({
      type: 'juiceDestroyed', team, by: by ? by.id : null,
      line: by ? `💥 ${by.name} entornou o sumo ${label}!` : `💥 O sumo ${label} entornou-se!`
    });
    // Quem já estava à espera de reaparecer deixa de poder.
    for (const p of this.players.values()) {
      if (p.team === team && !p.alive && !p.eliminated) {
        p.eliminated = true;
        p.respawnAt = 0;
        ev.push({ type: 'out', id: p.id });
      }
    }
  }

  solidAt(x, y, z) {
    for (const b of this.map.solids || []) {
      if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1) return true;
    }
    return false;
  }

  placeBlock(id, cell) {
    const p = this.players.get(id);
    if (this.ended || this.mode !== 'juicewars' || !p || !p.alive || p.blocks <= 0 || !cell) return [];
    const x = Math.floor(Number(cell.x)), y = Math.floor(Number(cell.y)), z = Math.floor(Number(cell.z));
    const limit = this.map.bounds || 46;
    if (![x, y, z].every(Number.isFinite) || Math.abs(x) > limit || Math.abs(z) > limit || y < -2 || y > 8) return [];
    if (this.blocks.has(cellKey(x, y, z)) || this.blocks.size >= RULES.maxBlocks) return [];
    if (this.solidAt(x + 0.5, y + 0.5, z + 0.5)) return [];
    // Tem de estar encostado a alguma coisa (nada de blocos a flutuar).
    const touching = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) =>
      this.blocks.has(cellKey(x + dx, y + dy, z + dz)) || this.solidAt(x + dx + 0.5, y + dy + 0.5, z + dz + 0.5));
    if (!touching) return [];
    const me = this.positions.get(id);
    if (me && Math.hypot(x + 0.5 - me.x, y + 0.5 - (me.y + 1.5), z + 0.5 - me.z) > RULES.buildReach) return [];
    // Não se pode prender ninguém dentro de um bloco.
    for (const other of this.players.values()) {
      if (!other.alive) continue;
      const o = this.positions.get(other.id);
      if (!o) continue;
      if (o.x + 0.3 > x && o.x - 0.3 < x + 1 && o.z + 0.3 > z && o.z - 0.3 < z + 1 &&
          o.y + 1.8 > y + 0.05 && o.y < y + 0.95) return [];
    }
    p.blocks--;
    this.blocks.set(cellKey(x, y, z), { x, y, z, team: p.team, hp: RULES.blockHp });
    return [{ type: 'block', x, y, z, hp: RULES.blockHp, team: p.team }, this.inventory(p)];
  }

  hitBlock(id, cell, damage) {
    const p = this.players.get(id);
    if (this.ended || !p || !cell) return [];
    const block = this.blocks.get(cellKey(cell.x, cell.y, cell.z));
    if (!block) return [];
    block.hp -= Math.round(clamp(Number(damage) || 0, 1, 150));
    if (block.hp <= 0) this.blocks.delete(cellKey(block.x, block.y, block.z));
    return [{ type: 'block', x: block.x, y: block.y, z: block.z, hp: Math.max(0, block.hp), team: block.team }];
  }

  buy(id, itemKey) {
    const p = this.players.get(id);
    const item = SHOP_ITEMS.find(i => i.key === itemKey);
    if (this.ended || this.mode !== 'juicewars' || !p || !item) return [];
    const reject = reason => [{ type: 'reject', to: id, id, item: itemKey, reason }];
    if (!p.alive) return reject('Espera até reapareceres.');
    if (p.coins < item.price) return reject('Moedas insuficientes.');
    if (item.weapon && p.owned.has(item.key)) return reject('Já tens essa arma.');
    if (item.key === 'colete' && p.armor) return reject('Já tens o colete vestido.');
    if (item.key === 'penso' && p.hp >= p.maxHp) return reject('Já tens a vida cheia.');
    p.coins -= item.price;
    const ev = [];
    if (item.weapon) p.owned.add(item.key);
    else if (item.key === 'blocos') p.blocks += 16;
    else if (item.key === 'colete') p.armor = true;
    else if (item.key === 'penso') {
      p.hp = p.maxHp;
      ev.push({ type: 'damaged', id, health: p.hp, by: null, knock: null });
    }
    ev.push({ type: 'bought', to: id, id, item: item.key }, this.inventory(p));
    return ev;
  }

  // -------------------------------------------------------------------- relógio
  tick() {
    const ev = [];
    if (this.ended) return ev;
    const now = this.clock();
    const dt = clamp((now - this.lastTick) / 1000, 0, 1);
    this.lastTick = now;

    for (const p of this.players.values()) {
      if (!p.alive && !p.eliminated && p.respawnAt && now >= p.respawnAt) this.respawn(p, ev);
    }
    if (this.map.voidY !== undefined) {
      for (const p of this.players.values()) {
        const pos = this.positions.get(p.id);
        if (p.alive && pos && pos.y < this.map.voidY) this.eliminate(p, this.recentAttacker(p), { weapon: 'queda', headshot: false }, ev);
        if (this.ended) return ev;
      }
    }
    if (this.cfg.zone) this.tickZone(dt, ev);
    if (this.mode === 'koth') this.tickKoth(dt, ev);
    if (this.mode === 'juicewars') this.tickJuice(ev);
    if (!this.ended) this.checkTime(ev);
    return ev;
  }

  // "Maré de lixívia": quem fica fora do círculo perde vida.
  tickZone(dt, ev) {
    const elapsed = this.elapsed();
    const radius = zoneRadius(elapsed, this.zoneStartRadius());
    const everywhere = elapsed > RULES.zoneFinalMs; // para a partida acabar sempre
    for (const p of this.players.values()) {
      if (this.ended || !p.alive) continue;
      const pos = this.positions.get(p.id);
      const outside = everywhere || (pos && Math.hypot(pos.x, pos.z) > radius);
      if (!outside) { p.zoneDebt = 0; continue; }
      p.zoneDebt += RULES.zoneDps * this.cfg.hpMult * dt * (p.isBoss ? 2 : 1);
      if (p.zoneDebt < 3) continue;
      const dmg = Math.floor(p.zoneDebt);
      p.zoneDebt -= dmg;
      p.hp = Math.max(0, p.hp - dmg);
      ev.push({ type: 'damaged', id: p.id, health: p.hp, by: null, knock: null, zone: true });
      if (p.hp <= 0) {
        const killer = this.recentAttacker(p);
        this.eliminate(p, killer, { weapon: killer ? null : 'mare', headshot: false }, ev);
      }
    }
  }

  tickKoth(dt, ev) {
    const zone = this.map.koth;
    const inside = new Set();
    for (const p of this.players.values()) {
      const pos = this.positions.get(p.id);
      if (p.alive && pos && pos.y < 4 && Math.hypot(pos.x - zone.x, pos.z - zone.z) <= zone.r) inside.add(this.sideOf(p));
    }
    this.kothHolder = inside.size === 1 ? [...inside][0] : inside.size > 1 ? 'contestado' : null;
    if (inside.size !== 1) return;
    const side = this.kothHolder;
    this.points[side] = (this.points[side] || 0) + dt;
    if (this.points[side] >= RULES.kothTarget) {
      this.finish(side, `${this.sideName(side)} é o Rei do Balde! 🪣👑`, ev);
    }
  }

  tickJuice(ev) {
    const now = this.clock();
    for (const g of this.gens) {
      const pile = Math.min(g.max, Math.floor((now - g.last) / g.interval));
      if (pile <= 0) continue;
      for (const p of this.players.values()) {
        const pos = this.positions.get(p.id);
        if (!p.alive || !pos || Math.abs(pos.y) > 1.5 || Math.hypot(pos.x - g.x, pos.z - g.z) > 1.4) continue;
        p.coins += pile * g.value;
        g.last = now;
        ev.push(this.inventory(p));
        break;
      }
    }
    if (!this.suddenDeath && this.elapsed() > RULES.suddenDeathMs) {
      this.suddenDeath = true;
      ev.push({ type: 'feed', line: '☠️ MORTE SÚBITA: todos os sumos entornaram!' });
      for (const [team, hp] of this.juices) {
        if (hp <= 0) continue;
        this.juices.set(team, 0);
        ev.push({ type: 'juice', team, hp: 0, max: RULES.juiceHp });
        this.destroyedJuice(team, null, ev);
      }
      this.checkWin(ev);
    }
  }

  checkTime(ev) {
    const elapsed = this.elapsed();
    if (this.mode === 'infeccao') {
      if (elapsed >= RULES.infectionMs) this.finish('limpos', 'Os Limpos aguentaram até ao fim! ✨', ev);
      return;
    }
    if (this.mode === 'juicewars') {
      if (elapsed >= RULES.juiceMaxMs) this.finishByScore('Tempo esgotado!', ev);
      return;
    }
    if (this.cfg.respawn && elapsed >= RULES.timeLimitMs) this.finishByScore('Tempo esgotado!', ev);
  }

  sideName(side) {
    if (TEAM_IDS.includes(side)) return `Equipa ${TEAM_INFO[side].label}`;
    const p = this.players.get(side);
    return p ? p.name : side;
  }

  // Quem vai à frente quando o tempo acaba.
  finishByScore(prefix, ev) {
    const score = new Map();
    for (const p of this.players.values()) {
      const side = this.sideOf(p);
      const prev = score.get(side) || 0;
      if (this.mode === 'juicewars') { score.set(side, prev + (p.eliminated ? 0 : 100) + p.kills); continue; }
      const value = this.mode === 'koth' ? (this.points[side] || 0)
        : this.mode === 'gungame' ? p.level * 100 + p.kills
          : p.team !== 'ffa' ? (this.teamScores[p.team] || 0) : p.kills;
      score.set(side, Math.max(prev, value));
    }
    const best = [...score.entries()].sort((a, b) => b[1] - a[1])[0];
    this.finish(best ? best[0] : null, `${prefix} ${best ? this.sideName(best[0]) : 'Ninguém'} ganha!`, ev);
  }

  checkWin(ev) {
    if (this.ended) return;
    const list = [...this.players.values()];
    if (this.mode === 'infeccao') {
      if (!list.some(p => p.team === 'limpos')) this.finish('infetados', 'Os Infetados venceram! Ninguém ficou limpo. 🦠', ev);
      return;
    }
    if (this.mode === 'boss') {
      const boss = list.find(p => p.team === 'chefe');
      const rest = list.filter(p => p.team === 'limpadores');
      const kind = this.cfg.subs.chefe;
      if (!boss || boss.eliminated) {
        this.finish('limpadores', 'A Equipa de Limpeza derrubou o Chefe da Sujidade! 🧹', ev);
      } else if (!rest.length || rest.every(p => p.eliminated)) {
        this.finish(boss.id, `${boss.name} varreu toda a gente sozinho! 👑`, ev);
      } else if (this.cfg.respawn && boss.kills >= RULES.bossKills[kind]) {
        this.finish(boss.id, `${boss.name} chegou às ${boss.kills} eliminações sozinho! 👑`, ev);
      } else if (this.cfg.respawn && kind === 'casual' && (this.teamScores.limpadores || 0) >= RULES.casualTeamKills) {
        this.finish('limpadores', 'A Equipa de Limpeza arrumou o sozinho! 🧹', ev);
      }
      return;
    }
    if (this.mode === 'juicewars' || (!this.cfg.respawn && this.mode !== 'gungame')) {
      const sides = this.aliveSides();
      if (this.initialSides > 1 && sides.length <= 1) {
        const side = sides[0] || null;
        this.finish(side, side ? `${this.sideName(side)} venceu! 🏆` : 'Empate: ficou tudo sujo.', ev);
      }
      return;
    }
    if (this.mode === 'ffa') {
      const limit = this.solo ? RULES.soloFfaLimit : RULES.ffaLimit;
      const winner = list.find(p => p.kills >= limit);
      if (winner) this.finish(winner.id, `${winner.name} dominou a limpeza com ${winner.kills} eliminações!`, ev);
    } else if (this.mode === 'tdm' || this.mode === 'teams4') {
      const limit = this.solo ? RULES.soloTeamLimit : RULES.teamLimit;
      for (const team of TEAM_IDS) {
        if ((this.teamScores[team] || 0) >= limit) {
          this.finish(team, `Equipa ${TEAM_INFO[team].label} chegou às ${limit} eliminações! 🏆`, ev);
          return;
        }
      }
    }
  }

  finish(winner, reason, ev) {
    if (this.ended) return;
    this.ended = true;
    ev.push({ type: 'end', winner, reason, scoreboard: this.scoreboard() });
  }

  // Alguém saiu a meio.
  remove(id) {
    const ev = [];
    const p = this.players.get(id);
    if (!p) return ev;
    this.players.delete(id);
    this.positions.delete(id);
    if (this.ended || this.players.size === 0) return ev;
    if (this.mode === 'infeccao' && p.team === 'infetados' && ![...this.players.values()].some(o => o.team === 'infetados')) {
      const clean = [...this.players.values()];
      if (clean.length > 1) {
        const next = clean[Math.floor(this.rng() * clean.length)];
        next.team = 'infetados';
        ev.push({ type: 'info', id: next.id, team: next.team, isBoss: false, health: next.hp, maxHp: next.maxHp });
        ev.push({ type: 'feed', line: `${next.name} é o novo infetado 🦠` });
      }
    }
    // Sobrou um lado só (o outro foi-se embora): não há contra quem jogar.
    // A Infeção e o Um contra Todos têm condições próprias no checkWin.
    const sides = new Set([...this.players.values()].map(o => this.sideOf(o)));
    if (this.players.size === 1 || (sides.size === 1 && this.mode !== 'infeccao' && this.mode !== 'boss')) {
      this.finish([...sides][0], 'Os adversários foram-se embora — vitória por falta de comparência.', ev);
    } else this.checkWin(ev);
    return ev;
  }
}
