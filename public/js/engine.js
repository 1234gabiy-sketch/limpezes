// Motor 3D do LIMPEZES: cena, controlo em 1ª pessoa, armas, blocos, o que
// acontece na partida e o ciclo de jogo. As regras estão em rules.mjs e chegam
// aqui como eventos através de session.js (Solo) ou do servidor (online).
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { buildMap, createBlockMesh, buildShopStall, getMapLabel } from './maps.js';
import { EYE_HEIGHT } from './avatar.js';
import { getWeapon, partDamage, WEAPONS, WEAPON_ORDER, STARTER_WEAPONS, WEAPON_PRICES, AMMO_REFILL_PRICE } from './weapons.js';
import { raycastAvatar } from './hitbox.js';
import { CollisionWorld, stepBody, separate, unstick, rayBox, BODY_RADIUS } from './physics.mjs';
import { NavGrid } from './nav.mjs';
import { matchConfig, describeSubs, MODES, MODE_HELP, TEAM_IDS, TEAM_INFO, RULES, SHOP_ITEMS, GUN_LADDER } from './rules.mjs';
import { Effects } from './effects.js';
import { Actor, teamColorHex, disposeTree } from './actors.js';
import { Viewmodel, SelfBody } from './viewmodel.js';
import { Objectives } from './objectives.js';
import { drawMinimap } from './minimap.js';
import { objectiveChips } from './hudtext.mjs';
import { LocalSession, NetSession } from './session.js';
import { Bot, botProfile } from './bots.js';
import * as Net from './network.js';

// Limites do olhar vertical: para baixo pára nos ~63°, o suficiente para ver o
// corpo e o chão sem a câmara "entrar" no peito. Para cima é quase livre.
const PITCH_DOWN = -1.1;
const PITCH_UP = Math.PI / 2 - 0.05;
const clampPitch = x => Math.max(PITCH_DOWN, Math.min(PITCH_UP, x));
const JUMP_SPEED = 7.5;
const WALK_SPEED = 5.2;
const RUN_SPEED = 8.2;
const DEATH_TIME = 0.9;
const SPECTATE_AFTER = 1.8;
const ALL_WEAPONS = [...WEAPON_ORDER, 'blocos'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const vec = p => new THREE.Vector3(p.x, p.y, p.z);
const plain = v => ({ x: v.x, y: v.y, z: v.z });

export class Game {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks || {};
    this.settings = { sens: 50, vol: 70, fov: 75, quality: 'media' };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 220);
    this.camera.rotation.order = 'YXZ';

    this.controls = new PointerLockControls(this.camera, canvas);
    // O rato usa os mesmos limites (polar 0 = cima, PI = baixo).
    this.controls.minPolarAngle = Math.PI / 2 - PITCH_UP;
    this.controls.maxPolarAngle = Math.PI / 2 - PITCH_DOWN;
    this.controls.addEventListener('lock', () => this.emit('onPointerLock', true));
    this.controls.addEventListener('unlock', () => {
      this.mouseHeld = false;
      this.setZoom(false);
      this.emit('onPointerLock', false);
    });

    this.viewmodel = new Viewmodel(this.camera);
    this.scene.add(this.camera);
    this.keys = {};
    this.touchMove = { x: 0, y: 0 };
    this.actors = new Map();
    this.players = new Map();
    this.bots = [];
    this.botById = new Map();
    this.blockMeshes = new Map();
    this.weapons = {};
    this.weaponKey = 'spray_limpa_vidros';
    this.running = false;
    this.paused = false;
    this.zoomed = false;
    this.mouseHeld = false;
    this.clock = new THREE.Clock();

    this._bound = {
      keydown: e => this.onKey(e, true),
      keyup: e => this.onKey(e, false),
      mouseup: e => this.onMouseUp(e),
      mousedown: e => this.onMouseDown(e),
      contextmenu: e => e.preventDefault(),
      wheel: e => this.cycleWeapon(e.deltaY > 0 ? 1 : -1),
      resize: () => this.resize()
    };
    window.addEventListener('keydown', this._bound.keydown);
    window.addEventListener('keyup', this._bound.keyup);
    window.addEventListener('mouseup', this._bound.mouseup);
    window.addEventListener('resize', this._bound.resize);
    canvas.addEventListener('mousedown', this._bound.mousedown);
    canvas.addEventListener('contextmenu', this._bound.contextmenu);
    canvas.addEventListener('wheel', this._bound.wheel, { passive: true });

    this.minimap = document.getElementById('minimap-canvas');
    this.resize();
    this.animate = this.animate.bind(this);
  }

  emit(hook, ...args) { if (this.hooks[hook]) this.hooks[hook](...args); }
  feed(line) { this.emit('onKillFeedLine', line); }
  banner(text, ms) { this.emit('onBanner', text, ms); }
  get me() { return this.players.get(this.myId); }

  // ------------------------------------------------------------- definições
  applySettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.applyFov();
    const q = this.settings.quality;
    this.renderer.setPixelRatio(q === 'alta' ? Math.min(2, window.devicePixelRatio || 1) : q === 'media' ? 1 : 0.75);
    this.resize();
    this.refreshHitboxDebug();
  }

  // FOV e sensibilidade do rato, contando com o zoom da mira telescópica.
  applyFov() {
    const def = getWeapon(this.weaponKey);
    this.camera.fov = this.zoomed ? def.zoomFov : this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.controls.pointerSpeed = ((this.settings.sens || 50) / 50) * (this.zoomed ? 0.35 : 1);
  }

  setZoom(on) {
    const def = getWeapon(this.weaponKey);
    const w = this.weapons[this.weaponKey];
    const zoom = !!(on && def.zoomFov && this.canAct() && w && w.reloadLeft <= 0);
    if (zoom === this.zoomed) return;
    this.zoomed = zoom;
    this.applyFov();
    this.emit('onZoomChange', zoom);
  }

  toggleZoom() { this.setZoom(!this.zoomed); }
  refreshHitboxDebug() { this.actors.forEach(a => a.setHitboxes(!!this.settings.hitboxes)); }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // O iPhone não tem Pointer Lock: sem estas guardas, abrir a loja ou acabar
  // uma partida rebentava a meio.
  lockPointer() { if (this.canvas.requestPointerLock) this.controls.lock(); }
  unlockPointer() { if (document.exitPointerLock) this.controls.unlock(); }

  // --------- Entrada tátil (mobile): joystick e olhar por arrasto ---------
  setTouchMove(x, y) {
    this.touchMove.x = clamp(x, -1, 1);
    this.touchMove.y = clamp(y, -1, 1);
  }

  addLookDelta(dx, dy) {
    const sens = ((this.settings.sens || 50) / 50) * (this.zoomed ? 0.35 : 1);
    this.camera.rotation.y -= dx * 0.0032 * sens;
    this.camera.rotation.x = clampPitch(this.camera.rotation.x - dy * 0.0032 * sens);
  }

  // ------------------------------------------------------------- arranque
  startMatch({ mapKey, mode, subs, isSolo, myId, myAvatarOptions, roomPlayers, botCount = 5, bossChoice = 'sorte', state = null }) {
    this.stopMatch();
    this.isSolo = isSolo;
    this.myId = myId;
    this.avatarOptions = myAvatarOptions || {};
    this.cfg = matchConfig(mode, subs);
    this.mode = this.cfg.mode;
    this.mapKey = mapKey;

    const map = buildMap(this.scene, mapKey);
    this.data = map.data;
    this.mapGroup = map.group;
    this.world = new CollisionWorld(this.data.solids, { floor: this.data.voidY !== undefined ? null : 0 });
    this.effects = new Effects(this.scene, this.world);
    this.time = 0;
    this.lastShotAt = -10;
    this.netTimer = 0;
    this.frame = 0;
    this.ended = false;
    this.spectating = false;
    this.inSafeZone = false;
    this.nearShop = false;
    this.zoneRadius = this.cfg.zone ? this.data.half * 1.45 : 0;
    this.knock = { x: 0, z: 0 };
    this.body = { x: 0, y: 0, z: 0, vy: 0, onGround: true };
    this.protectT = RULES.protectMs / 1000;
    this.moving = false;
    this.deathT = 0;
    this.warnedAt = -10;

    let list = roomPlayers || [];
    if (isSolo) list = this.createLocalMatch(mode, subs, botCount, bossChoice);
    else this.session = new NetSession();

    // No Solo clássico começas com o básico e compras o resto com o dinheiro
    // das eliminações, numa zona segura junto ao balcão.
    this.soloShop = isSolo && ['ffa', 'tdm', 'teams4', 'boss'].includes(this.mode) && !this.cfg.weapons;
    this.cash = 50;
    this.unlocked = new Set(STARTER_WEAPONS);
    this.inv = {
      coins: 0, blocks: this.mode === 'juicewars' ? RULES.startBlocks : 0, armor: false,
      owned: new Set(['spray_limpa_vidros', 'martelo_esfregona'])
    };

    this.setupPlayers(list);
    const teams = [...new Set([...this.players.values()].map(p => p.team))];
    this.objectives = new Objectives(this.scene, this.data, this.cfg, teams);
    this.nav = isSolo ? new NavGrid(this.world, this.data.half) : null;
    this.bots = isSolo ? list.filter(p => p.isBot).map((p, i) => new Bot(this, p.id, i)) : [];
    this.botById = new Map(this.bots.map(b => [b.id, b]));

    this.shopZone = null;
    if (this.soloShop) {
      const spot = this.data.shopSpots[Math.max(0, TEAM_IDS.indexOf(this.me.team))];
      this.shopZone = { x: spot.x, z: spot.z, radius: 2.8 };
      buildShopStall(this.scene, this.shopZone);
    }

    this.resetAmmo();
    if (this.isJuggernaut(this.me)) this.unlocked.add('cacadeira_desentupidor');
    this.weaponKey = this.defaultWeapon();
    this.refreshViewmodel();
    this.rebuildSelfBody();
    this.viewmodel.reset();
    this.refreshHitboxDebug();

    this.running = true;
    this.paused = false;
    this.resize(); // o canvas pode ter estado escondido até agora
    this.selfBody.update(0, { visible: true, body: this.body, yaw: this.camera.rotation.y, moving: false, running: false, onGround: true });
    this.emit('onHealthChange', this.me.health, this.me.maxHp);
    this.emit('onWeaponChange', this.weaponHudState());
    if (this.mode === 'juicewars') this.emit('onMoney', 0, '🪙', this.inv.blocks);
    else this.emit('onMoney', this.soloShop ? this.cash : null, '💰', null);
    this.emit('onSpectator', false);
    this.updateBossBar();
    this.applyState(state || (isSolo ? this.session.match.publicState() : { elapsed: 0, scores: {}, points: {} }));
    this.banner(this.introText(), 4200);
    this.clock.start();
    this.renderer.setAnimationLoop(this.animate);
  }

  createLocalMatch(mode, subs, botCount, bossChoice) {
    const bots = Array.from({ length: botCount }, (_, i) => botProfile(i));
    const players = [{ id: this.myId, name: this.avatarOptions.name || 'Tu', avatar: this.avatarOptions }, ...bots];
    const bossId = bossChoice === 'tu' ? this.myId
      : bossChoice === 'bot' ? bots[Math.floor(Math.random() * bots.length)].id : null;
    this.session = new LocalSession(this, {
      mode, subs, map: this.data, bossId,
      players: players.map(p => ({ id: p.id, name: p.name, isBot: !!p.isBot }))
    });
    const { match } = this.session;
    return players.map(p => ({ ...match.describePlayer(match.players.get(p.id)), avatar: p.avatar, isBot: !!p.isBot }));
  }

  setupPlayers(list) {
    this.players = new Map();
    for (const p of list) {
      this.players.set(p.id, {
        id: p.id, name: p.name, team: p.team || 'ffa', isBoss: !!p.isBoss, isBot: !!p.isBot,
        health: p.health ?? 100, maxHp: p.maxHp ?? 100, alive: p.alive !== false, eliminated: !!p.eliminated,
        lives: p.lives ?? -1, kills: p.kills || 0, deaths: p.deaths || 0, level: p.level || 0
      });
    }
    for (const p of list) {
      const spawn = p.spawn || { x: 0, y: 0, z: 0, yaw: 0 };
      if (p.id === this.myId) { this.placeSelf(spawn); continue; }
      const info = this.players.get(p.id);
      const actor = new Actor(this.scene, {
        id: p.id, name: p.name, team: info.team, juggernaut: this.isJuggernaut(info), mate: this.isMate(info),
        avatar: p.avatar, weapon: p.weapon
      });
      Object.assign(actor.body, { x: spawn.x, y: spawn.y, z: spawn.z });
      actor.facing = spawn.yaw + Math.PI;
      actor.protectedT = RULES.protectMs / 1000;
      actor.sync();
      this.actors.set(p.id, actor);
    }
  }

  placeSelf(spawn) {
    Object.assign(this.body, { x: spawn.x, y: spawn.y || 0, z: spawn.z, vy: 0, onGround: true });
    this.knock.x = this.knock.z = 0;
    this.camera.rotation.set(0, spawn.yaw || 0, 0);
    this.camera.position.set(this.body.x, this.body.y + EYE_HEIGHT, this.body.z);
  }

  introText() {
    const me = this.me;
    const lines = [`${MODES[this.mode].label} · ${getMapLabel(this.mapKey)}`];
    if (me.team === 'chefe') lines.push('👑 ÉS O SOZINHO! Todos contra ti.');
    else if (this.mode === 'boss') lines.push('🧹 Derrubem o sozinho!');
    else if (me.team === 'infetados') lines.push('🦠 ÉS O INFETADO! Apanha-os com o martelo.');
    else if (TEAM_IDS.includes(me.team)) lines.push(`Equipa ${TEAM_INFO[me.team].label} · ${MODE_HELP[this.mode]}`);
    else lines.push(MODE_HELP[this.mode]);
    const subs = describeSubs(this.mode, this.cfg.subs);
    if (subs) lines.push(subs);
    return lines.join('\n');
  }

  isJuggernaut(info) { return !!info && info.isBoss && this.cfg.subs.chefe === 'juggernaut'; }
  isMate(info) { const me = this.me; return !!me && info.team !== 'ffa' && info.team === me.team; }
  myColor() { return teamColorHex(this.me ? this.me.team : 'ffa', this.avatarOptions); }

  rebuildSelfBody() {
    if (this.selfBody) this.selfBody.dispose();
    this.selfBody = new SelfBody(this.scene, {
      color: this.myColor(), outfit: this.avatarOptions.outfit, pattern: this.avatarOptions.pattern,
      big: this.isJuggernaut(this.me)
    });
  }

  stopMatch() {
    this.zoomed = false;
    this.mouseHeld = false;
    if (this.running) {
      this.emit('onZoomChange', false);
      this.emit('onNearShopChange', false);
    }
    this.running = false;
    this.keys = {};
    this.touchMove = { x: 0, y: 0 };
    this.lastState = null;
    this.renderer.setAnimationLoop(null);
    this.actors.forEach(a => a.dispose());
    this.actors.clear();
    this.players.clear();
    this.bots = [];
    this.botById.clear();
    this.viewmodel.clear();
    if (this.selfBody) { this.selfBody.dispose(); this.selfBody = null; }
    if (this.objectives) { this.objectives.dispose(); this.objectives = null; }
    if (this.mapGroup) { this.scene.remove(this.mapGroup); disposeTree(this.mapGroup); this.mapGroup = null; }
    this.blockMeshes.clear();
    while (this.scene.children.length) this.scene.remove(this.scene.children[0]);
    this.scene.add(this.camera);
  }

  // -------------------------------------------------------------- armas
  // Armas que se podem usar agora, conforme o modo.
  available() {
    const me = this.me;
    if (!me) return [];
    if (me.team === 'infetados') return ['martelo_esfregona'];
    if (this.mode === 'gungame') return [GUN_LADDER[me.level]];
    if (this.mode === 'juicewars') {
      const owned = WEAPON_ORDER.filter(k => this.inv.owned.has(k) ||
        (k === 'granada_lixivia' && this.weapons[k] && this.weapons[k].ammo > 0));
      return [...owned, 'blocos'];
    }
    if (this.cfg.weapons) return this.cfg.weapons;
    if (this.soloShop) return WEAPON_ORDER.filter(k => this.unlocked.has(k));
    return WEAPON_ORDER;
  }

  defaultWeapon() {
    const list = this.available();
    if (this.isJuggernaut(this.me) && list.includes('cacadeira_desentupidor')) return 'cacadeira_desentupidor';
    return list.includes('spray_limpa_vidros') ? 'spray_limpa_vidros' : list[0];
  }

  resetAmmo() {
    const endless = !!this.cfg.weapons || this.mode === 'gungame';
    for (const key of ALL_WEAPONS) {
      const def = getWeapon(key);
      const none = key === 'granada_lixivia' && this.mode === 'juicewars'; // compram-se
      this.weapons[key] = { ammo: none ? 0 : def.ammo, reserve: none ? 0 : endless ? Infinity : def.reserve, reloadLeft: 0 };
    }
    this.lastShotAt = -10;
  }

  refreshViewmodel() {
    this.viewmodel.set(this.weaponKey, {
      skin: this.avatarOptions.weaponSkin || 'padrao', color: this.myColor(), pattern: this.avatarOptions.pattern
    });
  }

  equip(key) {
    this.setZoom(false);
    if (key !== this.weaponKey) {
      const previous = this.weapons[this.weaponKey];
      if (previous) previous.reloadLeft = 0; // trocar de arma cancela a recarga
      this.viewmodel.cancelReload();
    }
    this.weaponKey = key;
    this.refreshViewmodel();
    this.emit('onWeaponChange', this.weaponHudState());
  }

  setWeapon(key) {
    if (!this.running || !WEAPONS[key]) return;
    if (!this.available().includes(key)) {
      const name = WEAPONS[key].name;
      if (this.soloShop && WEAPON_PRICES[key]) this.feed(`🔒 Precisas de comprar "${name}" na loja!`);
      else if (this.mode === 'juicewars' && SHOP_ITEMS.some(i => i.key === key)) this.feed(`🔒 Compra "${name}" ao vendedor`);
      return;
    }
    if (key !== this.weaponKey) this.equip(key);
  }

  cycleWeapon(dir) {
    if (!this.running) return;
    const list = this.available();
    const at = list.indexOf(this.weaponKey);
    const next = list[(((at < 0 ? 0 : at + dir) % list.length) + list.length) % list.length];
    if (next && next !== this.weaponKey) this.equip(next);
  }

  weaponHudState() {
    const def = getWeapon(this.weaponKey);
    const w = this.weapons[this.weaponKey];
    return {
      name: def.name,
      ammo: w.ammo === Infinity ? '∞' : w.ammo,
      reserve: w.reserve === Infinity ? '∞' : w.reserve,
      reloading: w.reloadLeft > 0,
      zoomable: !!def.zoomFov,
      blocks: def.type === 'build' ? this.inv.blocks : null
    };
  }

  reload() {
    const def = getWeapon(this.weaponKey);
    const w = this.weapons[this.weaponKey];
    if (!this.canAct() || ['melee', 'grenade', 'build'].includes(def.type)) return;
    if (w.reloadLeft > 0 || w.ammo >= def.ammo || w.reserve <= 0) return;
    this.setZoom(false);
    w.reloadLeft = def.reloadMs / 1000;
    this.viewmodel.reload(w.reloadLeft);
    this.emit('onWeaponChange', this.weaponHudState());
  }

  updateReload(dt) {
    const w = this.weapons[this.weaponKey];
    if (!w || w.reloadLeft <= 0) return;
    w.reloadLeft -= dt;
    if (w.reloadLeft > 0) return;
    const take = Math.min(getWeapon(this.weaponKey).ammo - w.ammo, w.reserve);
    w.ammo += take;
    w.reserve -= take;
    this.emit('onWeaponChange', this.weaponHudState());
  }

  // --------------------------------------------------------------- entrada
  onKey(e, isDown) {
    this.keys[e.code] = isDown;
    if (!isDown || !this.running) return;
    if (e.code === 'Escape') { this.emit('onPauseRequest'); return; }
    if (e.code === 'Tab') { e.preventDefault(); this.emit('onScoreboardToggle', true); return; }
    if (e.code === 'KeyE' && this.nearShop && !this.paused) { this.emit('onShopOpenRequest'); return; }
    // Com um menu aberto os atalhos de jogo ficam desligados.
    if (this.paused) return;
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) this.setWeapon(WEAPON_ORDER[Number(digit[1]) - 1]);
    if (e.code === 'KeyB' || e.code === 'Digit0') this.setWeapon('blocos');
    if (e.code === 'KeyR') this.reload();
    if (e.code === 'KeyG') this.setWeapon('granada_lixivia');
    if (e.code === 'KeyH') { this.settings.hitboxes = !this.settings.hitboxes; this.refreshHitboxDebug(); }
  }

  onMouseDown(e) {
    if (!this.controls.isLocked) return;
    if (e.button === 0) { this.mouseHeld = true; this.fire(); }
    if (e.button === 2) this.setZoom(true);
  }

  onMouseUp(e) {
    if (e.button === 0) this.mouseHeld = false;
    if (e.button === 2) this.setZoom(false);
  }

  canAct() {
    const me = this.me;
    return !!(this.running && !this.paused && !this.ended && !this.spectating && me && me.alive);
  }

  // ---------------------------------------------------------------- disparar
  eye() { return this.camera.getWorldPosition(new THREE.Vector3()); }

  aimDir(spread = 0) {
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    if (spread > 0) {
      dir.x += (Math.random() - 0.5) * spread;
      dir.y += (Math.random() - 0.5) * spread;
      dir.z += (Math.random() - 0.5) * spread;
      dir.normalize();
    }
    return dir;
  }

  fire() {
    if (!this.canAct()) return;
    const def = getWeapon(this.weaponKey);
    const w = this.weapons[this.weaponKey];
    if (w.reloadLeft > 0 || this.time - this.lastShotAt < def.fireRateMs / 1000) return;
    if (def.type === 'build') { this.lastShotAt = this.time; this.build(def); return; }
    if (w.ammo <= 0) { this.reload(); return; }
    this.lastShotAt = this.time;

    this.hitBuffer = [];
    let dir = null;
    if (def.type === 'grenade') { w.ammo--; this.throwGrenade(def); }
    else if (def.type === 'melee') this.melee(def);
    else if (def.type === 'rocket') { w.ammo--; this.fireRocket(def); }
    else { w.ammo--; dir = this.hitscan(def); }
    this.reportHits();
    this.viewmodel.recoil(def.type === 'melee');
    this.emit('onWeaponChange', this.weaponHudState());
    if (!this.isSolo) Net.send('shot:fired', { weapon: def.key, dir: dir && plain(dir) });

    if (def.type === 'rocket' && w.ammo <= 0) this.reload(); // a bazuca recarrega sozinha
    if (def.type === 'grenade' && w.ammo <= 0 && this.mode === 'juicewars') this.equip(this.defaultWeapon());
  }

  reportHits() {
    const hits = this.hitBuffer;
    this.hitBuffer = [];
    if (!hits || !hits.length) return;
    this.emit('onHit', { damage: Math.round(hits.reduce((t, h) => t + h.damage, 0)), head: hits.some(h => h.head) });
  }

  // Boneco inimigo (e a parte do corpo) mais próximo que o raio atravessa.
  raycastPlayers(origin, dir, maxDist) {
    let best = null;
    const me = this.me;
    for (const [id, actor] of this.actors) {
      if (!actor.alive || this.sameSide(me, this.players.get(id))) continue;
      const hit = raycastAvatar(actor.group, origin, dir, maxDist);
      if (hit && (!best || hit.dist < best.dist)) best = { id, actor, part: hit.part, dist: hit.dist };
    }
    return best;
  }

  // O que está primeiro na linha de tiro: jogador, sumo, bloco ou parede.
  castShot(origin, dir, range) {
    const wall = this.world.raycast(origin, dir, range, { floor: true });
    const result = { dist: wall ? wall.dist : range, cell: wall ? wall.cell : null, player: null, juice: null };
    const player = this.raycastPlayers(origin, dir, result.dist);
    if (player) Object.assign(result, { player, dist: player.dist, cell: null });
    if (this.mode === 'juicewars') {
      const juice = this.objectives.raycastJuices(origin, dir, result.dist, this.me.team);
      if (juice) Object.assign(result, { juice, dist: juice.dist, player: null, cell: null });
    }
    return result;
  }

  hitscan(def) {
    const origin = this.eye();
    const main = this.aimDir(0);
    const players = new Map(), juices = new Map(), blocks = new Map();
    for (let i = 0; i < (def.pellets || 1); i++) {
      const dir = this.aimDir(def.spread);
      const shot = this.castShot(origin, dir, def.range);
      if (shot.player && shot.player.actor.protectedT <= 0) {
        const entry = players.get(shot.player.id) || { damage: 0, head: false };
        entry.damage += partDamage(def, shot.player.part);
        entry.head = entry.head || shot.player.part === 'head';
        players.set(shot.player.id, entry);
      } else if (shot.juice) {
        juices.set(shot.juice.team, (juices.get(shot.juice.team) || 0) + def.damage);
      } else if (shot.cell) {
        const key = `${shot.cell.x},${shot.cell.y},${shot.cell.z}`;
        const entry = blocks.get(key) || { cell: shot.cell, damage: 0 };
        entry.damage += def.damage;
        blocks.set(key, entry);
      }
      // A mira conta a partir da câmara, mas o traço nasce no cano da arma.
      const muzzle = this.viewmodel.muzzle();
      const path = origin.clone().addScaledVector(dir, shot.dist).sub(muzzle);
      const length = path.length();
      this.effects.tracer(muzzle, path.normalize(), length);
    }
    for (const [id, hit] of players) {
      this.session.hit(this.myId, id, hit.damage, { weapon: def.key, headshot: hit.head });
      this.hitBuffer.push(hit);
    }
    for (const [team, damage] of juices) {
      this.session.hitJuice(this.myId, team, damage);
      this.hitBuffer.push({ damage, head: false });
    }
    for (const { cell, damage } of blocks.values()) this.session.hitBlock(this.myId, cell, damage);
    return main;
  }

  melee(def) {
    const eye = this.eye();
    const forward = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const me = this.me;
    let landed = false;
    for (const [id, actor] of this.actors) {
      if (!actor.alive || actor.protectedT > 0 || this.sameSide(me, this.players.get(id))) continue;
      const dx = actor.body.x - this.body.x, dz = actor.body.z - this.body.z;
      const d = Math.hypot(dx, dz);
      if (d > def.range + 0.2 || Math.abs(actor.body.y - this.body.y) > 2.2) continue;
      if (d > 0.01 && (dx * forward.x + dz * forward.z) / d < 0.5) continue;
      if (!this.world.lineOfSight(eye, { x: actor.body.x, y: actor.body.y + 1.2, z: actor.body.z })) continue;
      const power = def.knockback ? 10 : 6;
      this.session.hit(this.myId, id, def.damage, { weapon: def.key, knock: d > 0.01 ? { x: dx / d * power, z: dz / d * power } : null });
      this.hitBuffer.push({ damage: def.damage, head: false });
      landed = true;
    }
    if (landed) return;
    const shot = this.castShot(eye, this.aimDir(0), def.range);
    if (shot.juice) {
      this.session.hitJuice(this.myId, shot.juice.team, def.damage * 0.6);
      this.hitBuffer.push({ damage: def.damage * 0.6, head: false });
    } else if (shot.cell) this.session.hitBlock(this.myId, shot.cell, def.damage);
  }

  throwGrenade(def) {
    const origin = this.eye();
    const vel = this.aimDir(0).multiplyScalar(def.throwSpeed);
    vel.y += 3;
    this.effects.throwGrenade({ pos: origin, vel, def, owner: this.myId, onExplode: c => this.explode(c, def, this.myId) });
    if (!this.isSolo) Net.send('grenade:thrown', { pos: plain(origin), vel: plain(vel) });
  }

  fireRocket(def) {
    const origin = this.eye();
    const dir = this.aimDir(0);
    const shot = this.castShot(origin, dir, def.range); // o rolo vai para onde apontas
    const muzzle = this.viewmodel.muzzle();
    const flight = origin.clone().addScaledVector(dir, shot.dist).sub(muzzle).normalize();
    if (!this.isSolo) Net.send('grenade:thrown', { type: 'rocket', pos: plain(muzzle), dir: plain(flight) });
    if (shot.dist < 1.5) { // encostado a alguma coisa: rebenta logo ali
      const center = origin.clone().addScaledVector(dir, Math.max(0, shot.dist - 0.1));
      this.explode(center, def, this.myId, shot.player && shot.player.id, dir);
      return;
    }
    this.launchRocket(this.myId, muzzle, flight, def);
  }

  launchRocket(owner, pos, dir, def) {
    this.effects.fireRocket({
      pos, dir, def, owner,
      onHit: (center, directId, flightDir) => {
        this.hitBuffer = [];
        this.explode(center, def, owner, directId, flightDir);
        this.reportHits();
      }
    });
  }

  // Quem é atravessado pelo rolo neste passo de voo.
  rocketHitTest(rocket, step) {
    const pos = rocket.mesh.position;
    let best = null;
    for (const target of this.enemiesOf(rocket.owner)) {
      let dist = null;
      if (target.id === this.myId) {
        const b = target.body;
        const hit = rayBox(pos, rocket.dir, { x0: b.x - BODY_RADIUS, x1: b.x + BODY_RADIUS, y0: b.y, y1: b.y + 1.9, z0: b.z - BODY_RADIUS, z1: b.z + BODY_RADIUS });
        if (hit && hit.dist <= step) dist = hit.dist;
      } else {
        const hit = raycastAvatar(this.actors.get(target.id).group, pos, rocket.dir, step);
        if (hit) dist = hit.dist;
      }
      if (dist !== null && (!best || dist < best.dist)) best = { dist, id: target.id };
    }
    return best;
  }

  explode(center, def, owner, directId = null, dir = null) {
    const grenade = def.type === 'grenade';
    this.effects.blast(center, def.radius, grenade ? 0xd8f5ff : 0xffffff);
    const me = this.me;
    if (grenade && me && me.alive && this.camera.position.distanceTo(center) < def.radius) {
      this.emit('onWhiteout', true);
      setTimeout(() => this.emit('onWhiteout', false), 1200);
    }
    // o dano só é calculado por quem disparou (no Solo, também pelos bots)
    const mine = owner === this.myId;
    if (!mine && !this.isSolo) return;

    const from = dir ? center.clone().addScaledVector(dir, -0.15) : center.clone();
    for (const target of this.enemiesOf(owner)) {
      const chest = new THREE.Vector3(target.body.x, target.body.y + 1.1, target.body.z);
      let damage = 0;
      if (target.id === directId) damage = def.damage;
      else {
        const d = chest.distanceTo(center);
        if (d < def.radius && this.world.lineOfSight(from, chest)) damage = def.damage * (1 - d / def.radius);
      }
      if (damage < 1) continue;
      const away = chest.sub(center).setY(0);
      const knock = away.lengthSq() > 0.01 ? away.normalize().multiplyScalar(8) : null;
      this.session.hit(owner, target.id, damage, { weapon: def.key, knock: knock && { x: knock.x, z: knock.z } });
      if (mine) this.hitBuffer && this.hitBuffer.push({ damage, head: false });
    }

    if (this.mode !== 'juicewars') return;
    const source = this.players.get(owner);
    for (const juice of this.objectives.juices.values()) {
      if (!source || juice.team === source.team || juice.hp <= 0) continue;
      const d = center.distanceTo(new THREE.Vector3(juice.x, juice.y + 0.6, juice.z));
      if (d < def.radius) this.session.hitJuice(owner, juice.team, def.damage * 0.7 * (1 - d / def.radius) + 8);
    }
    for (const block of [...this.world.blocks.values()]) {
      const d = center.distanceTo(new THREE.Vector3(block.x + 0.5, block.y + 0.5, block.z + 0.5));
      if (d < def.radius * 0.6) this.session.hitBlock(owner, block, def.damage * 0.6);
    }
  }

  // --------------------------------------------------------------- construir
  // Onde vai ficar o próximo bloco (ou null).
  buildTarget(range) {
    const b = this.body;
    const touching = (x, y, z) => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
      .some(([dx, dy, dz]) => this.world.solidPoint(x + dx + 0.5, y + dy + 0.5, z + dz + 0.5));
    const empty = (x, y, z) => !this.world.solidPoint(x + 0.5, y + 0.5, z + 0.5);

    // ponte: a olhar para baixo, à beira do vazio, o bloco vai à frente dos pés
    if (this.data.voidY !== undefined && b.onGround && this.camera.rotation.x < -0.3) {
      const fx = -Math.sin(this.camera.rotation.y), fz = -Math.cos(this.camera.rotation.y);
      const y = Math.floor(b.y - 0.5);
      let px = Math.floor(b.x), pz = Math.floor(b.z);
      for (const d of [0.55, 1.1, 1.7]) {
        const x = Math.floor(b.x + fx * d), z = Math.floor(b.z + fz * d);
        if (!empty(x, y, z)) { px = x; pz = z; continue; }
        if (touching(x, y, z)) return { x, y, z };
        // na diagonal é preciso primeiro um bloco no canto
        if (empty(x, y, pz) && touching(x, y, pz)) return { x, y, z: pz };
        if (empty(px, y, z) && touching(px, y, z)) return { x: px, y, z };
        break;
      }
    }
    const origin = this.eye();
    const dir = this.aimDir(0);
    const hit = this.world.raycast(origin, dir, range, { floor: true });
    if (!hit) return null;
    const [nx, ny, nz] = hit.normal;
    if (hit.cell) return { x: hit.cell.x + nx, y: hit.cell.y + ny, z: hit.cell.z + nz };
    const p = origin.addScaledVector(dir, hit.dist);
    return { x: Math.floor(p.x + nx * 0.5), y: Math.floor(p.y + ny * 0.5), z: Math.floor(p.z + nz * 0.5) };
  }

  build(def) {
    if (this.inv.blocks <= 0) {
      if (this.time - this.warnedAt > 2) { this.warnedAt = this.time; this.feed('🧱 Sem blocos! Compra mais ao vendedor.'); }
      return;
    }
    const cell = this.buildTarget(def.range);
    if (!cell) return;
    this.session.placeBlock(this.myId, cell);
    this.viewmodel.recoil(true);
  }

  // ------------------------------------------------------- outros jogadores
  updateRemoteState(id, data) {
    const actor = this.actors.get(id);
    if (!actor || !data.pos || !data.rot) return;
    actor.setTarget(data.pos, data.rot.y + Math.PI);
    if (data.weapon) actor.setWeapon(data.weapon);
  }

  // Outro jogador disparou: animação e traço de bala.
  remoteShotEffect(id, weaponKey, aim) {
    const actor = this.actors.get(id);
    if (!actor || !actor.alive || !WEAPONS[weaponKey]) return;
    const def = getWeapon(weaponKey);
    actor.shoot(def.type === 'melee');
    if (def.type !== 'hitscan' && def.type !== 'spread') return;
    const origin = actor.muzzle();
    const dir = aim ? vec(aim).normalize() : new THREE.Vector3(Math.sin(actor.facing), 0, Math.cos(actor.facing));
    const wall = this.world.raycast(origin, dir, def.range, { floor: true });
    this.effects.tracer(origin, dir, wall ? wall.dist : def.range);
  }

  spawnRemoteProjectile(data) {
    if (!this.running || !data || !data.pos) return;
    if (data.type === 'rocket') {
      if (data.dir) this.launchRocket(data.id, vec(data.pos), vec(data.dir), getWeapon('bazuca_rolo'));
    } else if (data.vel) {
      const def = getWeapon('granada_lixivia');
      this.effects.throwGrenade({ pos: vec(data.pos), vel: vec(data.vel), def, owner: data.id, onExplode: c => this.explode(c, def, data.id) });
    }
  }

  removePlayer(id) {
    const actor = this.actors.get(id);
    if (actor) { actor.dispose(); this.actors.delete(id); }
    this.players.delete(id);
  }

  // -------------------------------------------------------------- consultas
  sameSide(a, b) { return !a || !b || a === b || (a.team !== 'ffa' && a.team === b.team); }

  // Inimigos vivos de alguém (o jogador local fica de fora na zona segura).
  enemiesOf(id) {
    const source = this.players.get(id);
    const out = [];
    if (!source) return out;
    for (const [otherId, actor] of this.actors) {
      if (otherId === id || !actor.alive || this.sameSide(source, this.players.get(otherId))) continue;
      out.push({ id: otherId, body: actor.body });
    }
    const me = this.me;
    if (id !== this.myId && me && me.alive && !this.spectating && !this.inSafeZone && !this.sameSide(source, me)) {
      out.push({ id: this.myId, body: this.body });
    }
    return out;
  }

  // Colisão entre jogadores e bots.
  separateBody(body, selfId) {
    const share = this.isSolo ? 0.5 : 1;
    for (const [id, actor] of this.actors) if (id !== selfId && actor.alive) separate(this.world, body, actor.body, share);
    if (selfId !== this.myId && this.me.alive && !this.spectating) separate(this.world, body, this.body, 0.5);
  }

  scoreboard() {
    const points = (this.lastState && this.lastState.points) || {};
    return [...this.players.values()]
      .map(p => ({
        id: p.id, name: p.name, team: p.team, kills: p.kills, deaths: p.deaths, level: p.level,
        points: Math.floor(points[p.team === 'ffa' ? p.id : p.team] || 0)
      }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  // ------------------------------------------------------- eventos da partida
  onMatchEvent(ev) {
    if (!this.running || !ev) return;
    switch (ev.type) {
      case 'damaged': this.onDamaged(ev); break;
      case 'eliminated': this.onEliminated(ev); break;
      case 'respawn': this.onRespawn(ev); break;
      case 'info': this.onInfo(ev); break;
      case 'level': this.onLevel(ev); break;
      case 'juice': this.onJuice(ev); break;
      case 'juiceDestroyed': this.onJuiceDestroyed(ev); break;
      case 'out': this.onOut(ev); break;
      case 'block': this.onBlock(ev); break;
      case 'inv': if (ev.to === this.myId) this.onInventory(ev); break;
      case 'bought': if (ev.to === this.myId) this.onBought(ev.item); break;
      case 'reject': if (ev.to === this.myId) this.feed(`🛒 ${ev.reason}`); break;
      case 'feed': this.feed(ev.line); break;
      case 'state': this.applyState(ev); break;
      case 'end': this.finish(ev); break;
    }
  }

  onDamaged(ev) {
    const info = this.players.get(ev.id);
    if (!info) return;
    const lost = info.health - ev.health;
    info.health = ev.health;
    if (ev.id === this.myId) {
      this.emit('onHealthChange', info.health, info.maxHp);
      if (lost > 0) this.emit('onDamageFlash', !!ev.zone);
      if (ev.knock) { this.knock.x += ev.knock.x; this.knock.z += ev.knock.z; }
    } else {
      const bot = this.botById.get(ev.id);
      if (bot && ev.knock) { bot.knock.x += ev.knock.x; bot.knock.z += ev.knock.z; }
      if (bot && ev.by) bot.hurtBy(ev.by);
    }
    if (info.isBoss) this.updateBossBar();
  }

  onEliminated(ev) {
    const info = this.players.get(ev.id);
    if (!info) return;
    Object.assign(info, { alive: false, health: 0, eliminated: ev.final, lives: ev.lives });
    info.deaths++;
    const killer = ev.by && this.players.get(ev.by);
    if (killer) killer.kills++;
    if (ev.line) this.feed(ev.line);
    if (ev.by === this.myId && ev.id !== this.myId) {
      this.emit('onHit', { kill: true, head: ev.headshot });
      if (this.soloShop) this.addCash(25);
    }
    if (ev.id === this.myId) this.onLocalDeath(ev);
    else {
      const actor = this.actors.get(ev.id);
      if (actor) actor.die();
    }
    if (info.isBoss) this.updateBossBar();
  }

  onLocalDeath(ev) {
    this.setZoom(false);
    this.mouseHeld = false;
    this.deathT = 0;
    this.deathFrom = this.camera.position.y;
    this.deathVoid = ev.weapon === 'queda';
    this.emit('onHealthChange', 0, this.me.maxHp);
    if (ev.final) this.banner('ELIMINADO 🧽 — agora assistes à faxina', 3000);
    else this.banner(`FOSTE DESINFETADO 🧽 — voltas em ${Math.round(ev.respawnIn / 1000)}s`, Math.max(800, ev.respawnIn - 200));
  }

  // Estava à espera de reaparecer e o sumo foi-se.
  onOut(ev) {
    const info = this.players.get(ev.id);
    if (!info) return;
    info.eliminated = true;
    if (ev.id === this.myId) this.banner('Sem sumo não há respawn 🧃 — agora assistes', 3000);
  }

  onRespawn(ev) {
    const info = this.players.get(ev.id);
    if (!info) return;
    Object.assign(info, { alive: true, eliminated: false, health: ev.health, maxHp: ev.maxHp, team: ev.team || info.team });
    if (ev.id === this.myId) {
      this.spectating = false;
      this.placeSelf(ev.spawn);
      this.protectT = RULES.protectMs / 1000;
      this.emit('onSpectator', false);
      if (!this.soloShop) this.resetAmmo(); // no Solo clássico as munições compram-se
      this.equip(this.available().includes(this.weaponKey) && !this.soloShop ? this.weaponKey : this.defaultWeapon());
      this.emit('onHealthChange', info.health, info.maxHp);
    } else {
      const actor = this.actors.get(ev.id);
      if (actor) actor.revive(ev.spawn.x, ev.spawn.y, ev.spawn.z, ev.spawn.yaw + Math.PI);
      const bot = this.botById.get(ev.id);
      if (bot) bot.reset();
    }
    if (info.isBoss) this.updateBossBar();
  }

  // Mudou de equipa (infeção).
  onInfo(ev) {
    const info = this.players.get(ev.id);
    if (!info) return;
    info.team = ev.team;
    if (ev.id === this.myId) {
      this.banner('🦠 ESTÁS INFETADO! Agora apanhas os limpos.', 3000);
      this.equip('martelo_esfregona');
      this.rebuildSelfBody();
    }
    for (const [id, actor] of this.actors) {
      const other = this.players.get(id);
      actor.setTeam(other.team, this.isMate(other));
    }
  }

  onLevel(ev) {
    const info = this.players.get(ev.id);
    if (!info) return;
    info.level = ev.level;
    if (ev.id === this.myId) {
      this.banner(`🔫 ${ev.level + 1}/${GUN_LADDER.length}: ${getWeapon(ev.weapon).name}`, 1600);
      this.resetAmmo();
      this.equip(ev.weapon);
    } else {
      const actor = this.actors.get(ev.id);
      if (actor) actor.setWeapon(ev.weapon);
    }
  }

  onJuice(ev) {
    this.objectives.setJuice(ev.team, ev.hp);
    if (ev.by && ev.team === this.me.team && ev.hp > 0 && this.time - this.warnedAt > 4) {
      this.warnedAt = this.time;
      this.banner('⚠️ ESTÃO A ATACAR O TEU SUMO!', 1600);
    }
  }

  onJuiceDestroyed(ev) {
    this.objectives.setJuice(ev.team, 0);
    this.feed(ev.line);
    const mine = ev.team === this.me.team;
    this.banner(mine ? '💥 O TEU SUMO ENTORNOU! Já não reapareces.' : ev.line, 3000);
  }

  onBlock(ev) {
    const key = `${ev.x},${ev.y},${ev.z}`;
    let mesh = this.blockMeshes.get(key);
    if (ev.hp <= 0) {
      this.world.removeBlock(ev.x, ev.y, ev.z);
      if (!mesh) return;
      this.scene.remove(mesh);
      this.blockMeshes.delete(key);
      const info = TEAM_INFO[ev.team];
      this.effects.blast(mesh.position.clone(), 0.5, info && info.color !== null ? info.color : 0xffe27a, 6);
      return;
    }
    this.world.setBlock(ev.x, ev.y, ev.z, { team: ev.team, hp: ev.hp });
    if (!mesh) {
      mesh = createBlockMesh(ev.team);
      mesh.position.set(ev.x + 0.5, ev.y + 0.5, ev.z + 0.5);
      this.scene.add(mesh);
      this.blockMeshes.set(key, mesh);
    }
    mesh.scale.setScalar(ev.hp < RULES.blockHp ? 0.9 : 1); // bloco amolgado
  }

  onInventory(ev) {
    this.inv = { coins: ev.coins, blocks: ev.blocks, armor: ev.armor, owned: new Set(ev.owned) };
    this.emit('onMoney', ev.coins, '🪙', ev.blocks);
    this.emit('onWeaponChange', this.weaponHudState());
    this.emit('onShopChanged');
  }

  onBought(itemKey) {
    const item = SHOP_ITEMS.find(i => i.key === itemKey);
    if (!item) return;
    this.feed(`🛒 Compraste ${item.name}!`);
    if (itemKey === 'granadas') this.weapons.granada_lixivia.ammo += 2;
    if (itemKey === 'municao') {
      for (const key of WEAPON_ORDER) {
        if (key === 'granada_lixivia') continue;
        const def = getWeapon(key);
        this.weapons[key].ammo = def.ammo;
        this.weapons[key].reserve = def.reserve;
      }
    }
    if (item.weapon) {
      this.inv.owned.add(itemKey);
      this.equip(itemKey);
    }
    this.emit('onWeaponChange', this.weaponHudState());
  }

  applyState(state) {
    if (!state || !this.objectives) return;
    for (const p of state.players || []) {
      const info = this.players.get(p.id);
      if (info) Object.assign(info, { kills: p.kills, deaths: p.deaths, lives: p.lives, level: p.level, eliminated: p.eliminated });
    }
    this.lastState = state;
    if (state.juices) for (const [team, hp] of Object.entries(state.juices)) this.objectives.setJuice(team, hp);
    this.objectives.setGens(state.gens);
    if (state.zone) {
      this.zoneRadius = state.zone.radius;
      this.objectives.setZone(state.zone.radius);
    }
    if (state.koth) {
      const holder = state.koth.holder;
      const me = this.me;
      const mine = holder && (holder === this.myId || holder === me.team);
      const color = !holder ? '#ffffff' : holder === 'contestado' ? '#ffa031'
        : TEAM_IDS.includes(holder) ? TEAM_INFO[holder].css : mine ? '#35d07f' : '#ff4d4d';
      this.objectives.setKothColor(color);
    }
    this.emit('onObjective', objectiveChips({ cfg: this.cfg, state, players: this.players, myId: this.myId, solo: this.isSolo }));
  }

  updateBossBar() {
    const boss = this.mode === 'boss' && this.cfg.subs.chefe === 'juggernaut' &&
      [...this.players.values()].find(p => p.team === 'chefe');
    this.emit('onBossBar', boss ? { health: boss.health, max: boss.maxHp, name: boss.name } : null);
  }

  finish(ev) {
    if (this.ended) return;
    this.setZoom(false);
    this.ended = true;
    this.mouseHeld = false;
    const me = this.me;
    const won = !!me && (ev.winner === this.myId || ev.winner === me.team);
    this.emit('onMatchEnd', { reason: ev.reason, winner: ev.winner, won, scoreboard: ev.scoreboard || this.scoreboard() });
  }

  // ------------------------------------------------------------------- loja
  addCash(amount) {
    this.cash += amount;
    this.emit('onMoney', this.cash, '💰');
    this.emit('onShopChanged');
  }

  buyWeapon(key) {
    const price = WEAPON_PRICES[key];
    if (!this.soloShop || price == null || this.unlocked.has(key) || this.cash < price) return false;
    this.unlocked.add(key);
    const def = getWeapon(key);
    this.weapons[key] = { ammo: def.ammo, reserve: def.reserve, reloadLeft: 0 };
    this.feed(`🛒 Compraste "${def.name}"!`);
    this.equip(key);
    this.addCash(-price);
    return true;
  }

  buyAmmo(key) {
    const def = getWeapon(key);
    const w = this.weapons[key];
    if (!this.soloShop || !this.unlocked.has(key) || def.reserve === Infinity || this.cash < AMMO_REFILL_PRICE) return false;
    if (w.ammo >= def.ammo && w.reserve >= def.reserve) return false;
    w.ammo = def.ammo;
    w.reserve = def.reserve;
    this.feed(`🛒 Recarregaste a munição de "${def.name}"!`);
    if (key === this.weaponKey) this.emit('onWeaponChange', this.weaponHudState());
    this.addCash(-AMMO_REFILL_PRICE);
    return true;
  }

  // O que há à venda agora (para o main.js desenhar a loja).
  getShop() {
    if (this.soloShop) {
      const items = WEAPON_ORDER.filter(k => WEAPON_PRICES[k] != null || k === 'spray_limpa_vidros').map(key => {
        const def = getWeapon(key);
        const owned = this.unlocked.has(key);
        const price = WEAPON_PRICES[key] || 0;
        const buttons = [];
        if (owned) {
          buttons.push({ label: 'EQUIPAR', cls: 'owned', run: () => this.setWeapon(key) });
          if (def.reserve !== Infinity) {
            const w = this.weapons[key];
            const full = w.ammo >= def.ammo && w.reserve >= def.reserve;
            buttons.push({ label: full ? 'MUNIÇÃO CHEIA' : `MUNIÇÃO $${AMMO_REFILL_PRICE}`, disabled: full || this.cash < AMMO_REFILL_PRICE, run: () => this.buyAmmo(key) });
          }
        } else buttons.push({ label: 'COMPRAR', disabled: this.cash < price, run: () => this.buyWeapon(key) });
        return { weapon: key, name: def.name, price: price ? '$' + price : 'Grátis', owned, buttons };
      });
      return { title: '🧴 LOJA DE LIMPEZA', coin: '💰', money: this.cash, items };
    }
    if (this.mode === 'juicewars') {
      const inv = this.inv;
      const items = SHOP_ITEMS.map(item => {
        const owned = !!item.weapon && inv.owned.has(item.key);
        const buttons = owned
          ? [{ label: 'EQUIPAR', cls: 'owned', run: () => this.setWeapon(item.key) }]
          : [{ label: 'COMPRAR', disabled: inv.coins < item.price || (item.key === 'colete' && inv.armor), run: () => this.session.buy(this.myId, item.key) }];
        return { weapon: item.weapon ? item.key : null, name: item.name, price: `🪙 ${item.price}`, desc: item.desc, owned, buttons };
      });
      return { title: '🧃 VENDEDOR DE ESPONJAS', coin: '🪙', money: inv.coins, items };
    }
    return null;
  }

  updateShop() {
    let near = false;
    this.inSafeZone = false;
    const alive = this.me.alive && !this.spectating;
    if (this.shopZone) {
      const d = Math.hypot(this.body.x - this.shopZone.x, this.body.z - this.shopZone.z);
      this.inSafeZone = alive && d <= this.shopZone.radius;
      near = alive && d <= 2.4;
    } else if (this.mode === 'juicewars') {
      const vendor = this.data.vendors.find(v => v.team === TEAM_IDS.indexOf(this.me.team));
      near = alive && !!vendor && Math.hypot(this.body.x - vendor.x, this.body.z - vendor.z) < 2.7;
    }
    if (near !== this.nearShop) {
      this.nearShop = near;
      this.emit('onNearShopChange', near);
    }
  }

  // ------------------------------------------------------------------ ciclo
  animate() {
    if (!this.running) return;
    this.step(Math.min(0.05, this.clock.getDelta()));
    this.render();
  }

  // Um passo de simulação (os testes chamam isto para avançar depressa).
  step(dt) {
    // Pausa: no Solo pára tudo; no multijogador o mundo continua, só tu paras.
    if (!this.running || (this.paused && this.isSolo)) return;
    this.time += dt;
    this.frame++;
    const controllable = !this.paused && !this.ended;
    if (this.zoomed && !this.canAct()) this.setZoom(false);

    if (!this.ended) {
      if (controllable && this.mouseHeld && getWeapon(this.weaponKey).auto) this.fire();
      this.updateReload(dt);
      this.updateLocal(dt, controllable);
      for (const bot of this.bots) bot.update(dt);
    }
    for (const actor of this.actors.values()) {
      if (!this.isSolo) actor.interpolate(dt);
      if (this.ended) actor.moving = false;
      actor.animate(dt);
    }
    if (!this.ended) {
      this.session.setPosition(this.myId, this.body.x, this.body.y, this.body.z);
      for (const bot of this.bots) this.session.setPosition(bot.id, bot.body.x, bot.body.y, bot.body.z);
      this.session.update(dt);
      if (!this.running) return; // um evento pode ter fechado a partida
      this.updateShop();
      this.broadcast(dt);
    }

    this.effects.update(dt, this.cfg.gravity, (rocket, step) => this.rocketHitTest(rocket, step));
    this.objectives.update(dt);

    const alive = this.me.alive && !this.spectating;
    const running = !!this.keys.ShiftLeft;
    this.viewmodel.update(dt, { visible: alive && !this.zoomed, moving: this.moving, running, onGround: this.body.onGround });
    this.selfBody.update(dt, { visible: alive, body: this.body, yaw: this.camera.rotation.y, moving: this.moving, running, onGround: this.body.onGround });
  }

  render() {
    // o solavanco do recuo é só visual: a pontaria não muda
    const kick = this.viewmodel.kick;
    this.camera.rotation.x += kick;
    this.renderer.render(this.scene, this.camera);
    this.camera.rotation.x -= kick;
    if (this.minimap && this.frame % 3 === 0) drawMinimap(this.minimap, this);
  }

  input() {
    const k = this.keys;
    return {
      forward: (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0) + this.touchMove.y,
      strafe: (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0) + this.touchMove.x
    };
  }

  updateLocal(dt, controllable) {
    const me = this.me;
    if (this.spectating) return this.updateSpectator(dt, controllable);
    if (!me.alive) return this.updateDeath(dt);
    if (this.protectT > 0) this.protectT -= dt;

    const { forward, strafe } = controllable ? this.input() : { forward: 0, strafe: 0 };
    const heft = me.team === 'infetados' ? 1.15 : this.isJuggernaut(me) ? RULES.juggernautSpeed : 1;
    const speed = (this.keys.ShiftLeft ? RUN_SPEED : WALK_SPEED) * this.cfg.speed * heft;
    const yaw = this.camera.rotation.y;
    let mx = -Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    let mz = -Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
    const length = Math.hypot(mx, mz);
    if (length > 1) { mx /= length; mz /= length; } // o joystick dá velocidade proporcional

    const b = this.body;
    if (controllable && this.keys.Space && b.onGround) b.vy = JUMP_SPEED;
    const wasOnGround = b.onGround;
    stepBody(this.world, b, (mx * speed + this.knock.x) * dt, (mz * speed + this.knock.z) * dt, dt, this.cfg.gravity);
    const decay = Math.exp(-6 * dt);
    this.knock.x *= decay;
    this.knock.z *= decay;
    unstick(this.world, b);
    this.separateBody(b, this.myId);
    b.x = clamp(b.x, -this.data.bounds, this.data.bounds);
    b.z = clamp(b.z, -this.data.bounds, this.data.bounds);
    if (!wasOnGround && b.onGround) this.viewmodel.land();
    this.moving = length > 0.1 && b.onGround;
    this.camera.position.set(b.x, b.y + EYE_HEIGHT, b.z);
  }

  // Morreste: a câmara cai até ao chão (e passas a espetador se não houver volta).
  updateDeath(dt) {
    this.moving = false;
    this.deathT += dt;
    if (!this.deathVoid) {
      const p = Math.min(1, this.deathT / DEATH_TIME);
      this.camera.position.y = this.deathFrom + (this.body.y + 0.5 - this.deathFrom) * Math.sin(p * Math.PI / 2);
    }
    if (this.me.eliminated && this.deathT > SPECTATE_AFTER) this.startSpectating();
  }

  startSpectating() {
    this.spectating = true;
    const limit = this.data.bounds;
    const p = this.camera.position;
    p.set(clamp(p.x, -limit, limit), Math.max(7, p.y + 5), clamp(p.z, -limit, limit));
    this.camera.rotation.x = -0.5;
    this.emit('onSpectator', true);
  }

  // Câmara livre: voa por onde quiseres, sem colisões.
  updateSpectator(dt, controllable) {
    this.moving = false;
    if (!controllable) return;
    const { forward, strafe } = this.input();
    const speed = (this.keys.ShiftLeft ? 22 : 11) * dt;
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3(Math.cos(this.camera.rotation.y), 0, -Math.sin(this.camera.rotation.y));
    const p = this.camera.position;
    p.addScaledVector(dir, forward * speed).addScaledVector(right, strafe * speed);
    p.y += ((this.keys.Space ? 1 : 0) - (this.keys.KeyC ? 1 : 0)) * speed;
    const limit = this.data.bounds;
    p.set(clamp(p.x, -limit, limit), clamp(p.y, 1, 40), clamp(p.z, -limit, limit));
  }

  broadcast(dt) {
    if (this.isSolo) return;
    this.netTimer += dt;
    if (this.netTimer < 0.05) return;
    this.netTimer = 0;
    if (!this.me.alive || this.spectating) return;
    const b = this.body;
    Net.send('player:update', {
      pos: { x: b.x, y: b.y, z: b.z }, rot: { y: this.camera.rotation.y },
      weapon: this.weaponKey, anim: this.moving ? 'move' : 'idle'
    });
  }

  dispose() {
    this.stopMatch();
    window.removeEventListener('keydown', this._bound.keydown);
    window.removeEventListener('keyup', this._bound.keyup);
    window.removeEventListener('mouseup', this._bound.mouseup);
    window.removeEventListener('resize', this._bound.resize);
    this.canvas.removeEventListener('mousedown', this._bound.mousedown);
    this.canvas.removeEventListener('contextmenu', this._bound.contextmenu);
    this.canvas.removeEventListener('wheel', this._bound.wheel);
    this.controls.dispose();
  }
}
