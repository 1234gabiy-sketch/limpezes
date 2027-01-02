// Os bots do Solo. Cada um percebe o que vê, escolhe um objetivo conforme o modo,
// anda pelos caminhos do mapa (nav.mjs) com as mesmas colisões que o jogador e
// ataca. Quem decide o dano continua a ser a partida (rules.mjs).
import * as THREE from 'three';
import { SUIT_COLORS, PATTERNS, OUTFITS, HATS, BACKS } from './avatar.js';
import { getWeapon, partDamage, WEAPON_SKINS } from './weapons.js';
import { stepBody, unstick } from './physics.mjs';
import { RULES, SHOP_ITEMS, GUN_LADDER, TEAM_IDS } from './rules.mjs';

export const BOT_NAMES = [
  'Zé da Limpeza', 'Dona Fátima', 'Sr. Alfacinha', 'Mestre Lixívia', 'Vassoura Vingativa', 'Capitão Esfrega',
  'Tia Detergente', 'Balde Maluco', 'Sr. Bolhas', 'Rainha do Pó', 'Esponja Ninja'
];

const JUMP_SPEED = 7.5;
const RUSH_AFTER_MS = 35000; // JuiceWars: antes disto os bots não atacam
const BOT_JUICE = 0.6;       // os bots esfregam o sumo com menos força que tu
// Distância a que cada arma gosta de lutar.
const PREFERRED = {
  spray_limpa_vidros: 13, ak_perfume: 14, aspirador_turbo: 11, cacadeira_desentupidor: 6,
  sniper_cotonete: 30, bazuca_rolo: 14, granada_lixivia: 10
};

const pick = list => list[Math.floor(Math.random() * list.length)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const around = (x, z, r) => {
  const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
  return { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
};

export function botProfile(i) {
  return {
    id: 'bot_' + i,
    name: BOT_NAMES[i % BOT_NAMES.length],
    isBot: true,
    avatar: {
      color: SUIT_COLORS[i % SUIT_COLORS.length].id, pattern: pick(PATTERNS), outfit: pick(OUTFITS),
      hat: pick(HATS), back: pick(BACKS), weaponSkin: pick(Object.keys(WEAPON_SKINS))
    }
  };
}

export class Bot {
  constructor(game, id, index) {
    this.game = game;
    this.id = id;
    this.index = index;
    this.actor = game.actors.get(id);
    this.body = this.actor.body;
    this.speed = 4.1 + Math.random() * 0.8;
    this.knock = { x: 0, z: 0 };
    this.weaponKey = this.actor.weapon;
    this.reset();
  }

  reset() {
    this.path = null;
    this.pathIndex = 0;
    this.replanT = 0;
    this.thinkT = Math.random() * 0.2;
    this.goal = null;
    this.goalKind = null;
    this.target = null;
    this.seenT = 0;
    this.lostT = 0;
    this.cooldown = 0.6 + Math.random() * 0.6;
    this.burst = 0;
    this.huntT = 0;
    this.strafe = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 0;
    this.stuckT = 0;
    this.stuckFrom = { x: this.body.x, z: this.body.z };
    this.block = null;
    this.juiceTarget = null;
    this.errand = false;
    this.knock.x = this.knock.z = 0;
    // JuiceWars: em cada vida junta umas moedas e escolhe por onde atacar.
    this.stage = 'gather';
    this.stageT = 0;
    this.lane = pick([-1, 0, 1]);
  }

  get state() { return this.game.session.match.players.get(this.id); }

  update(dt) {
    const me = this.state;
    if (!me || !me.alive) return;
    this.weaponKey = this.chooseWeapon(me);
    this.actor.setWeapon(this.weaponKey);
    const def = getWeapon(this.weaponKey);

    this.huntT -= dt;
    this.stageT += dt;
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = 0.17 + Math.random() * 0.08;
      this.perceive();
      this.plan(me);
    }
    if (this.target) this.seenT += dt;

    let move = this.followPath(dt, me);
    if (this.target) move = this.combatMove(dt, def, move);
    this.move(dt, me, move);
    this.attack(dt, def);
  }

  chooseWeapon(me) {
    const cfg = this.game.cfg;
    if (me.team === 'infetados') return 'martelo_esfregona';
    if (cfg.mode === 'gungame') return GUN_LADDER[me.level];
    if (cfg.weapons) return cfg.weapons[0];
    if (me.isBoss && cfg.subs.chefe === 'juggernaut') return 'cacadeira_desentupidor';
    if (cfg.mode === 'juicewars') {
      const best = ['bazuca_rolo', 'ak_perfume', 'aspirador_turbo', 'cacadeira_desentupidor', 'vassoura_katana']
        .find(key => me.owned.has(key));
      if (best) return best;
    }
    return 'spray_limpa_vidros';
  }

  // ------------------------------------------------------------------ sentidos
  perceive() {
    const { world } = this.game;
    const eye = { x: this.body.x, y: this.body.y + 1.6, z: this.body.z };
    let best = null, bestDist = 46;
    for (const other of this.game.enemiesOf(this.id)) {
      let d = flat(this.body, other.body);
      if (this.target && other.id === this.target.id) d -= 4; // não muda de alvo à toa
      if (d >= bestDist) continue;
      if (!world.lineOfSight(eye, { x: other.body.x, y: other.body.y + 1.25, z: other.body.z })) continue;
      best = other;
      bestDist = d;
    }
    if (best) {
      if (!this.target || this.target.id !== best.id) this.seenT = 0;
      this.target = best;
      this.lostT = 0;
    } else if (this.target && ++this.lostT > 2) {
      this.target = null;
      this.seenT = 0;
    }
  }

  // Levou um tiro sem ver de onde: vai ver quem foi.
  hurtBy(attackerId) {
    if (this.target) return;
    const other = this.game.enemiesOf(this.id).find(o => o.id === attackerId);
    if (other) this.setGoal({ x: other.body.x, z: other.body.z }, 'target');
  }

  // ------------------------------------------------------------------ decisões
  setGoal(point, kind) {
    if (!this.goal || this.goalKind !== kind || flat(point, this.goal) > 6) this.path = null;
    this.goal = { x: point.x, z: point.z };
    this.goalKind = kind;
  }

  reached() { return !this.goal || flat(this.body, this.goal) < 1.7; }

  hunt() {
    const enemies = this.game.enemiesOf(this.id);
    const half = this.game.data.half - 6;
    const prey = enemies.length ? pick(enemies) : null;
    const spot = prey ? around(prey.body.x, prey.body.z, 7) : around(0, 0, half);
    this.setGoal({ x: clamp(spot.x, -half, half), z: clamp(spot.z, -half, half) }, 'hunt');
    this.huntT = 4 + Math.random() * 3;
  }

  plan(me) {
    const { game, body } = this;
    const mode = game.cfg.mode;
    this.errand = false;
    this.juiceTarget = null;

    // primeiro foge à maré de lixívia
    if (game.cfg.zone && game.zoneRadius && Math.hypot(body.x, body.z) > game.zoneRadius - 4) {
      if (this.goalKind !== 'zone' || this.reached()) this.setGoal(around(0, 0, Math.max(3, game.zoneRadius * 0.5)), 'zone');
      this.errand = true;
      return;
    }
    if (mode === 'juicewars') return this.planJuice(me);
    if (mode === 'koth') {
      const zone = game.data.koth;
      if (this.goalKind !== 'koth' || this.reached()) this.setGoal(around(zone.x, zone.z, zone.r * 0.7), 'koth');
      this.errand = true;
      return;
    }
    if (mode === 'infeccao' && me.team === 'limpos' && this.target && flat(body, this.target.body) < 14) {
      const away = Math.atan2(body.z - this.target.body.z, body.x - this.target.body.x) + (Math.random() - 0.5) * 1.6;
      const half = game.data.half - 5;
      this.setGoal({ x: clamp(body.x + Math.cos(away) * 14, -half, half), z: clamp(body.z + Math.sin(away) * 14, -half, half) }, 'flee');
      return;
    }
    this.chase();
  }

  chase() {
    if (this.target) return this.setGoal(this.target.body, 'target');
    if (this.goalKind === 'target' && !this.reached()) return; // vai até onde o viu
    if (this.goalKind !== 'hunt' || this.reached() || this.huntT <= 0) this.hunt();
  }

  shoppingList(me) {
    const price = key => SHOP_ITEMS.find(i => i.key === key).price;
    if (me.hp < me.maxHp * 0.5 && me.coins >= price('penso')) return 'penso';
    if (me.blocks < 8 && me.coins >= price('blocos')) return 'blocos';
    const weapon = ['bazuca_rolo', 'ak_perfume', 'aspirador_turbo', 'cacadeira_desentupidor']
      .find(key => !me.owned.has(key) && me.coins >= price(key));
    if (weapon) return weapon;
    if (!me.armor && me.coins >= price('colete')) return 'colete';
    return null;
  }

  planJuice(me) {
    const { game, body } = this;
    const team = TEAM_IDS.indexOf(me.team);
    const home = game.data.juices.find(j => j.team === team);
    const vendor = game.data.vendors.find(v => v.team === team);
    const gen = game.data.generators.find(g => g.team === team);

    const want = this.shoppingList(me);
    if (want) {
      if (flat(body, vendor) < 3) game.session.buy(this.id, want);
      else if (flat(body, vendor) < 24 && (!this.target || flat(body, this.target.body) > 12)) {
        this.setGoal(vendor, 'shop');
        this.errand = true;
        return;
      }
    }

    // um em cada três fica a guardar o sumo; no início ficam todos em casa,
    // para dar tempo de juntar moedas e construir
    const early = game.session.match.elapsed() < RUSH_AFTER_MS;
    if ((early || this.index % 3 === 0) && game.objectives.juiceAlive(me.team)) {
      if (this.target && flat(this.target.body, home) < 15) return this.setGoal(this.target.body, 'target');
      if (this.goalKind !== 'guard' || this.reached()) {
        this.setGoal(Math.random() < 0.5 ? around(gen.x, gen.z, 1) : around(home.x, home.z, 4), 'guard');
      }
      return;
    }

    let juice = null;
    for (const spot of game.data.juices) {
      const owner = TEAM_IDS[spot.team];
      if (owner === me.team || !game.objectives.juiceAlive(owner)) continue;
      if (!juice || flat(body, spot) < flat(body, juice)) juice = spot;
    }
    if (!juice) return this.chase(); // já não há sumos: caça quem sobra
    const eye = { x: body.x, y: body.y + 1.6, z: body.z };
    if (flat(body, juice) < 18 && game.world.lineOfSight(eye, { x: juice.x, y: juice.y + 0.6, z: juice.z })) this.juiceTarget = juice;
    if (this.target && flat(body, this.target.body) < 9) return this.setGoal(this.target.body, 'target');
    this.errand = true;

    if (this.stage === 'gather') {
      if (me.coins < 12 && this.stageT < 9 && flat(body, gen) < 20) return this.setGoal(gen, 'gather');
      this.stage = 'lane';
    }
    if (this.stage === 'lane') {
      // pelos lados, para não irem todos em fila pela mesma ponte
      const dx = juice.x - home.x, dz = juice.z - home.z, len = Math.hypot(dx, dz) || 1;
      const via = { x: (home.x + juice.x) / 2 - dz / len * this.lane * 8, z: (home.z + juice.z) / 2 + dx / len * this.lane * 8 };
      if (this.lane && flat(body, via) > 4 && flat(body, juice) > flat(via, juice)) return this.setGoal(via, 'lane');
      this.stage = 'attack';
    }
    this.setGoal(juice, 'juice');
  }

  // ---------------------------------------------------------------- movimento
  followPath(dt, me) {
    const { game, body } = this;
    this.block = null;
    if (!this.goal) return null;
    this.replanT -= dt;
    if (!this.path || this.replanT <= 0) {
      this.replanT = 0.7 + Math.random() * 0.6;
      const canBuild = game.cfg.mode === 'juicewars' && me.blocks > 0;
      this.path = game.nav.findPath(body, this.goal, { canBuild, maxNodes: 3500 });
      this.pathIndex = 0;
    }
    let point = this.path[this.pathIndex];
    while (point && flat(point, body) < (point.need ? 0.25 : 0.45)) point = this.path[++this.pathIndex];
    if (!point) return null;

    if (point.need && flat(point, body) < 2.2) { // ponte ou muro no caminho
      const x = Math.floor(point.x), z = Math.floor(point.z);
      if (point.need === 'build' && !game.world.solidPoint(point.x, -0.2, point.z)) {
        this.block = { type: 'build', cell: { x, y: -1, z } };
      } else if (point.need === 'break') {
        const y = game.world.blockAt(x, 0, z) ? 0 : 1;
        if (game.world.blockAt(x, y, z)) this.block = { type: 'break', cell: { x, y, z } };
      }
    }
    const d = flat(point, body) || 1;
    return { x: (point.x - body.x) / d, z: (point.z - body.z) / d };
  }

  combatMove(dt, def, pathMove) {
    const other = this.target.body;
    const dist = flat(this.body, other) || 1;
    const toward = { x: (other.x - this.body.x) / dist, z: (other.z - this.body.z) / dist };
    // a caminho de um objetivo: continua e dispara em andamento
    if (this.errand && dist > 9 && def.type !== 'melee') return pathMove;
    const preferred = def.type === 'melee' ? def.range * 0.65 : (PREFERRED[def.key] || 12);
    if (def.type === 'melee') return dist < 5 ? (dist > preferred ? toward : null) : (pathMove || toward);
    if (dist > preferred * 1.35) return pathMove || toward;
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafeT = 0.5 + Math.random();
      this.strafe = Math.random() < 0.2 ? 0 : (Math.random() < 0.5 ? -1 : 1);
    }
    const side = { x: -toward.z * this.strafe, z: toward.x * this.strafe };
    if (dist < preferred * 0.5) return { x: side.x - toward.x * 0.8, z: side.z - toward.z * 0.8 };
    return this.strafe ? side : null;
  }

  hasGround(x, z) {
    const y = this.body.y;
    return this.game.world.overlapping(x - 0.12, x + 0.12, y - 1.6, y + 0.05, z - 0.12, z + 0.12).length > 0;
  }

  move(dt, me, dir) {
    const { game, body } = this;
    const world = game.world;
    const heft = me.team === 'infetados' ? 1.15 : me.isBoss && game.cfg.subs.chefe === 'juggernaut' ? RULES.juggernautSpeed : 1;
    const speed = this.speed * game.cfg.speed * heft;
    let vx = 0, vz = 0;
    if (dir) {
      const len = Math.hypot(dir.x, dir.z) || 1;
      vx = dir.x / len * speed;
      vz = dir.z / len * speed;
    }
    // nas ilhas não anda para o vazio de propósito (mas pode ser empurrado)
    if (world.floor === null && body.onGround && (vx || vz) && !this.hasGround(body.x + vx * 0.14, body.z + vz * 0.14)) vx = vz = 0;

    const beforeX = body.x, beforeZ = body.z;
    const blocked = stepBody(world, body, (vx + this.knock.x) * dt, (vz + this.knock.z) * dt, dt, game.cfg.gravity);
    const decay = Math.exp(-6 * dt);
    this.knock.x *= decay;
    this.knock.z *= decay;
    unstick(world, body);
    game.separateBody(body, this.id);
    const limit = game.data.bounds;
    body.x = clamp(body.x, -limit, limit);
    body.z = clamp(body.z, -limit, limit);
    this.actor.moving = !!dir && Math.hypot(body.x - beforeX, body.z - beforeZ) > speed * dt * 0.3;

    // preso numa esquina ou num móvel? salta, dá um passo ao lado e recalcula
    if (dir) {
      this.stuckT += dt;
      if (this.stuckT > 0.8) {
        if (flat(body, this.stuckFrom) < 0.5) {
          if (body.onGround) body.vy = JUMP_SPEED;
          this.knock.x += -dir.z * this.strafe * 5;
          this.knock.z += dir.x * this.strafe * 5;
          this.strafe *= -1;
          this.path = null;
          if (this.goalKind === 'hunt') this.huntT = 0;
        }
        this.stuckT = 0;
        this.stuckFrom = { x: body.x, z: body.z };
      }
    } else {
      this.stuckT = 0;
      this.stuckFrom = { x: body.x, z: body.z };
    }
    if (blocked && body.onGround && Math.random() < dt * 1.5) body.vy = JUMP_SPEED;

    // para onde olha
    const look = this.target ? this.target.body : this.juiceTarget;
    if (look) this.actor.facing = Math.atan2(look.x - body.x, look.z - body.z);
    else if (dir) this.actor.facing = Math.atan2(dir.x, dir.z);
  }

  // ------------------------------------------------------------------- ataque
  attack(dt, def) {
    this.cooldown -= dt;
    if (this.cooldown > 0) return;
    const { game } = this;
    if (this.block) {
      const { type, cell } = this.block;
      if (type === 'build') {
        game.session.placeBlock(this.id, cell);
        this.cooldown = 0.15;
      } else {
        game.session.hitBlock(this.id, cell, Math.max(15, def.damage));
        this.actor.shoot(true);
        this.cooldown = 0.45;
      }
      return;
    }
    const enemy = this.target && this.seenT > 0.35;
    // com o sumo à vista, não gasta os tiros todos em quem o defende
    if (this.juiceTarget && (!enemy || flat(this.body, this.target.body) > 7 || Math.random() < 0.45)) return this.attackJuice(def);
    if (enemy) this.attackTarget(def);
  }

  knockToward(body, power) {
    const d = flat(body, this.body) || 1;
    return { x: (body.x - this.body.x) / d * power, z: (body.z - this.body.z) / d * power };
  }

  attackTarget(def) {
    const { game } = this;
    const { id, body } = this.target;
    const dist = Math.hypot(body.x - this.body.x, body.y - this.body.y, body.z - this.body.z);
    if (def.type === 'melee') {
      if (dist > def.range * 0.9) return;
      this.cooldown = def.fireRateMs / 1000 + 0.2 + Math.random() * 0.3;
      this.actor.shoot(true);
      if (Math.random() < 0.8) {
        game.session.hit(this.id, id, def.damage, { weapon: def.key, knock: this.knockToward(body, def.knockback ? 10 : 6) });
      }
      return;
    }
    if (dist > def.range) return;
    if (def.type === 'rocket') {
      if (dist < 4) return;
      this.cooldown = 2 + Math.random() * 1.2;
      this.fireRocket(def, body);
      return;
    }
    if (def.auto) { // rajadas curtas
      if (this.burst <= 0) this.burst = 3 + Math.floor(Math.random() * 4);
      this.burst--;
      this.cooldown = this.burst > 0 ? def.fireRateMs / 1000 * 1.6 : 0.7 + Math.random() * 0.5;
    } else this.cooldown = Math.max(def.fireRateMs / 1000, 0.75) + Math.random() * 0.5;

    // os bots não são snipers perfeitos: quanto mais longe, pior
    const accuracy = clamp(0.56 - dist * 0.011, 0.12, 0.5) * (def.key === 'sniper_cotonete' ? 1.4 : 1);
    const pellets = def.pellets || 1;
    let hits = 0, heads = 0;
    for (let i = 0; i < pellets; i++) {
      if (Math.random() >= accuracy * (pellets > 1 ? Math.max(0.3, 1.5 - dist / def.range * 1.4) : 1)) continue;
      hits++;
      if (Math.random() < 0.1) heads++;
    }
    this.tracer(body, heads ? 1.65 : 1.1, hits ? 0 : 1.4);
    this.actor.shoot(false);
    if (hits) {
      const damage = def.damage * (hits - heads) + partDamage(def, 'head') * heads;
      game.session.hit(this.id, id, damage, { weapon: def.key, headshot: heads > 0 });
    }
  }

  attackJuice(def) {
    const { game } = this;
    const juice = this.juiceTarget;
    const dist = flat(juice, this.body);
    const team = TEAM_IDS[juice.team];
    if (def.type === 'melee') {
      if (dist > def.range) return;
      this.actor.shoot(true);
      game.session.hitJuice(this.id, team, def.damage * 0.6 * BOT_JUICE);
    } else {
      if (dist > Math.min(def.range, 18)) return;
      this.actor.shoot(false);
      if (def.type === 'rocket') this.fireRocket(def, { x: juice.x, y: juice.y - 0.2, z: juice.z });
      else {
        this.tracer(juice, juice.y + 0.6 - this.body.y, 0.4, true);
        game.session.hitJuice(this.id, team, def.damage * (def.pellets ? 4 : 1) * BOT_JUICE);
      }
    }
    this.cooldown = (def.type === 'rocket' ? 2 : 0.6) + Math.random() * 0.4;
  }

  tracer(target, height, spread, fromFeet = false) {
    const origin = this.actor.muzzle();
    const baseY = fromFeet ? this.body.y : target.y;
    const aim = new THREE.Vector3(target.x + (Math.random() - 0.5) * spread,
      baseY + height + (Math.random() - 0.5) * spread * 0.5, target.z + (Math.random() - 0.5) * spread);
    const dir = aim.sub(origin);
    const full = dir.length();
    dir.normalize();
    const wall = this.game.world.raycast(origin, dir, full, { floor: true });
    this.game.effects.tracer(origin, dir, wall ? wall.dist : full);
  }

  fireRocket(def, body) {
    const origin = this.actor.muzzle();
    const aim = new THREE.Vector3(body.x + (Math.random() - 0.5), body.y + 0.5, body.z + (Math.random() - 0.5));
    this.actor.shoot(false);
    this.game.launchRocket(this.id, origin, aim.sub(origin).normalize(), def);
  }
}
