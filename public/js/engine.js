// Motor 3D do LIMPEZES: cena Three.js, controlo FPS, armas, colisões, mapas, jogadores remotos e bots.
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { buildMap } from './maps.js';
import { buildAvatar, buildFirstPersonBody, colorIdToHex, EYE_HEIGHT, poseIdle, poseWalk, poseJump, poseShoot, poseMelee, poseDeath } from './avatar.js';
import { buildWeaponModel, getWeapon, WEAPON_ORDER, STARTER_WEAPONS, WEAPON_PRICES, AMMO_REFILL_PRICE } from './weapons.js';
import { createBots } from './bots.js';
import * as Net from './network.js';

const PLAYER_RADIUS = 0.4;
const PLAYER_HEIGHT = EYE_HEIGHT;
// Limites do olhar vertical: para baixo pára nos ~63°, o suficiente para ver o
// corpo e o chão sem a câmara "entrar" no peito. Para cima é quase livre.
// Tamanho/posição de cada arma no ecrã em 1ª pessoa (posição, rotação, escala).
const VIEWMODEL_POSES = {
  spray_limpa_vidros:     { pos: [0.23, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  ak_perfume:             { pos: [0.22, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  cacadeira_desentupidor: { pos: [0.22, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  granada_lixivia:        { pos: [0.27, -0.25, -0.56], rot: [0, -0.2, 0], scale: 0.65 },
  martelo_esfregona:      { pos: [0.34, -0.28, -0.62], rot: [-0.45, 0, -0.28], scale: 0.52 }
};
const PITCH_DOWN = -1.1;
const PITCH_UP = Math.PI / 2 - 0.05;
const clampPitch = x => Math.max(PITCH_DOWN, Math.min(PITCH_UP, x));
const GRAVITY = 22;
const JUMP_SPEED = 7.5;
const WALK_SPEED = 5.2;
const RUN_SPEED = 8.2;
const SHOOT_ANIM_MS = 260;
const MELEE_ANIM_MS = 420;
const DEATH_ANIM_MS = 900;

export class Game {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks || {};
    this.settings = { sens: 50, vol: 70, fov: 75, quality: 'media' };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 150);
    this.camera.rotation.order = 'YXZ';

    this.controls = new PointerLockControls(this.camera, canvas);
    // O rato usa os mesmos limites (polar 0 = cima, PI = baixo).
    this.controls.minPolarAngle = Math.PI / 2 - PITCH_UP;
    this.controls.maxPolarAngle = Math.PI / 2 - PITCH_DOWN;
    this.controls.addEventListener('lock', () => this.hooks.onPointerLock && this.hooks.onPointerLock(true));
    this.controls.addEventListener('unlock', () => this.hooks.onPointerLock && this.hooks.onPointerLock(false));

    this.yawObject = this.controls.getObject();
    this.scene.add(this.yawObject);

    this.keys = {};
    this.velocity = new THREE.Vector3();
    this.onGround = true;
    // Entrada tátil (mobile): joystick analógico (x=lateral, y=frente/trás, -1..1)
    this.touchMove = { x: 0, y: 0 };

    this.walls = [];
    this.spawnPoints = [];
    this.bounds = 18;

    this.remotePlayers = new Map();
    this.bots = [];
    this.isSolo = false;
    this.mode = 'ffa';
    this.myTeam = 'ffa';
    this.myId = null;
    this.alive = true;
    this.health = 100;
    this.isBoss = false;

    // ---- Economia / loja (só ativa no modo Solo) ----
    this.shopZone = null;         // { x, z, radius } - zona segura + área da loja
    this.cash = 50;                // dinheiro inicial, ganho ao matar
    this.unlockedWeapons = new Set(WEAPON_ORDER); // em MP todas já estão "desbloqueadas"
    this.inSafeZone = false;       // dentro da zona segura (imune a dano, bots ignoram-te)
    this.nearShopCounter = false;  // perto o suficiente do balcão para abrir a loja
    this.ammoRefillPrice = AMMO_REFILL_PRICE;

    this.weapons = {};
    WEAPON_ORDER.forEach(key => {
      const def = getWeapon(key);
      this.weapons[key] = { ammo: def.ammo === Infinity ? Infinity : def.ammo, reserve: def.reserve === Infinity ? Infinity : def.reserve, reloading: false };
    });
    this.currentWeaponKey = 'spray_limpa_vidros';
    this.currentWeaponModel = null;
    this.lastShotAt = 0;
    this.viewmodelGroup = new THREE.Group();
    this.camera.add(this.viewmodelGroup);
    this.scene.add(this.camera);

    // Estado de animação do viewmodel (arma em 1ª pessoa): balanço ao andar,
    // recuo ao disparar, inclinação ao recarregar.
    this.viewBobT = 0;
    this.viewRecoilUntil = 0;
    this.viewReloadUntil = 0;
    this.viewReloadMs = 0;
    this.wasOnGroundLastFrame = true;
    this.landBobUntil = 0;

    this.grenades = [];
    this.running = false;
    this.paused = false;

    this.clock = new THREE.Clock();
    this._bound = {
      onKeyDown: e => this.onKey(e, true),
      onKeyUp: e => this.onKey(e, false),
      onMouseDown: e => this.onMouseDown(e),
      onWheel: e => this.onWheel(e),
      onResize: () => this.resize()
    };
    window.addEventListener('keydown', this._bound.onKeyDown);
    window.addEventListener('keyup', this._bound.onKeyUp);
    canvas.addEventListener('mousedown', this._bound.onMouseDown);
    canvas.addEventListener('wheel', this._bound.onWheel, { passive: true });
    window.addEventListener('resize', this._bound.onResize);

    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

    this.resize();
    this.animate = this.animate.bind(this);
  }

  applySettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    const q = this.settings.quality;
    this.renderer.setPixelRatio(q === 'alta' ? Math.min(2, window.devicePixelRatio || 1) : q === 'media' ? 1 : 0.75);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  lockPointer() { this.controls.lock(); }
  unlockPointer() { this.controls.unlock(); }

  // --------- Entrada tátil (mobile): joystick e olhar por arrasto ---------
  setTouchMove(x, y) {
    this.touchMove.x = Math.max(-1, Math.min(1, x));
    this.touchMove.y = Math.max(-1, Math.min(1, y));
  }

  addLookDelta(dx, dy) {
    const sens = (this.settings.sens || 50) / 50;
    this.camera.rotation.y -= dx * 0.0032 * sens;
    this.camera.rotation.x = clampPitch(this.camera.rotation.x - dy * 0.0032 * sens);
  }

  // ---------------------------------------------------------------------
  startMatch({ mapKey, mode, isSolo, myId, myAvatarOptions, roomPlayers, botCount }) {
    this.clearScene();
    this.mode = mode;
    this.isSolo = isSolo;
    this.myId = myId;
    this.myAvatarOptions = myAvatarOptions;
    const mapInfo = buildMap(this.scene, mapKey, { includeShop: isSolo });
    this.walls = mapInfo.walls;
    this.spawnPoints = mapInfo.spawnPoints;
    this.bounds = mapInfo.bounds;
    this.shopZone = mapInfo.shopZone || null;
    this.inSafeZone = false;
    this.nearShopCounter = false;

    // No Solo só começas com o básico (spray + martelo); o resto compra-se na
    // loja com o dinheiro ganho a matar. No multijogador não há loja, por
    // isso continuam todas desbloqueadas como sempre (sem mudar o MP).
    this.cash = 50;
    this.unlockedWeapons = isSolo ? new Set(STARTER_WEAPONS) : new Set(WEAPON_ORDER);
    this.hooks.onCashChange && this.hooks.onCashChange(this.cash);

    const spawn = this.spawnPoints[Math.floor(Math.random() * this.spawnPoints.length)] || new THREE.Vector3(0, 0, 0);
    this.yawObject.position.set(spawn.x, PLAYER_HEIGHT, spawn.z);
    this.velocity.set(0, 0, 0);
    this.health = 100;
    this.alive = true;
    this.isBoss = false;
    this.myTeam = 'ffa';

    if (isSolo) {
      this.bots = createBots(this.scene, mapInfo, botCount || 5);
    } else {
      this.remotePlayers.clear();
      (roomPlayers || []).forEach(p => {
        if (p.id === myId) {
          this.myTeam = p.team || 'ffa';
          this.isBoss = !!p.isBoss;
          if (this.isBoss) this.health = 500;
          return;
        }
        this.addRemotePlayer(p);
      });
    }

    this.setWeapon(this.isBoss ? 'cacadeira_desentupidor' : 'spray_limpa_vidros');
    this.rebuildSelfBody();
    this.buildMinimapBackground();
    this.running = true;
    this.paused = false;
    this.clock.start();
    this.renderer.setAnimationLoop(this.animate);
  }

  stopMatch() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
    this.clearScene();
  }

  clearScene() {
    while (this.scene.children.length) this.scene.remove(this.scene.children[0]);
    this.scene.add(this.yawObject);
    this.scene.add(this.camera);
    this.remotePlayers.forEach(rp => this.scene.remove(rp.group));
    this.remotePlayers.clear();
    this.bots.forEach(b => b.destroy(this.scene));
    this.bots = [];
    this.grenades.forEach(g => this.scene.remove(g.mesh));
    this.grenades = [];
    this.tracers = [];
  }

  // ---------------------------------------------------------------------
  addRemotePlayer(p) {
    const colorHex = colorIdToHex((p.avatar && p.avatar.color) || 'azul');
    const group = buildAvatar({
      colorHex,
      outfit: (p.avatar && p.avatar.outfit) || 'nenhum',
      hat: (p.avatar && p.avatar.hat) || 'nenhum'
    });
    if (p.isBoss) group.scale.set(1.8, 1.8, 1.8);
    this.scene.add(group);
    this.remotePlayers.set(p.id, {
      group, rig: group.userData.rig, name: p.name, team: p.team, health: p.health ?? 100, alive: p.alive !== false,
      targetPos: group.position.clone(), targetRotY: 0, isBoss: !!p.isBoss, weapon: p.weapon,
      walkT: Math.random() * 10, shootAnimUntil: 0, deathAnimStart: 0, lastPos: group.position.clone()
    });
  }

  removeRemotePlayer(id) {
    const rp = this.remotePlayers.get(id);
    if (rp) { this.scene.remove(rp.group); this.remotePlayers.delete(id); }
  }

  updateRemoteState(id, data) {
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    rp.targetPos = new THREE.Vector3(data.pos.x, 0, data.pos.z);
    rp.targetRotY = data.rot.y + Math.PI;
    rp.weapon = data.weapon;
  }

  // Chamado quando chega um evento 'shot:fired' de outro jogador: dispara a
  // animação de tiro no avatar dele e desenha um traço de bala visível.
  remoteShotEffect(id, weaponKey) {
    const rp = this.remotePlayers.get(id);
    if (!rp || !rp.alive) return;
    const def = getWeapon(weaponKey || rp.weapon);
    if (def.type === 'melee') {
      rp.shootAnimUntil = performance.now() + MELEE_ANIM_MS;
      rp.shootAnimIsMelee = true;
    } else {
      rp.shootAnimUntil = performance.now() + SHOOT_ANIM_MS;
      rp.shootAnimIsMelee = false;
    }
    if (def.type !== 'melee' && def.type !== 'grenade') {
      const origin = rp.group.position.clone();
      origin.y += 1.3;
      const dir = new THREE.Vector3(Math.sin(rp.group.rotation.y), 0, Math.cos(rp.group.rotation.y));
      const maxDist = def.range || 20;
      const wallDist = this.raycastWalls(origin, dir, maxDist);
      const dist = (wallDist !== null && wallDist < maxDist) ? wallDist : maxDist;
      this.spawnBulletTracer(origin, dir, dist);
    }
  }

  setRemoteDamaged(id, health) {
    const rp = this.remotePlayers.get(id);
    if (rp) {
      rp.health = health;
      const wasAlive = rp.alive;
      rp.alive = health > 0;
      if (wasAlive && !rp.alive) rp.deathAnimStart = performance.now();
    }
  }

  respawnRemote(info) {
    const rp = this.remotePlayers.get(info.id);
    if (rp) {
      rp.alive = true;
      rp.health = info.health;
      rp.group.visible = true;
      if (rp.rig) poseIdle(rp.rig);
    }
  }

  // ---------------------------------------------------------------------
  setWeapon(key) {
    if (this.isSolo && !this.unlockedWeapons.has(key)) {
      const def = getWeapon(key);
      this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`🔒 Precisas de comprar "${def.name}" na loja!`);
      return;
    }
    this.currentWeaponKey = key;
    this.viewmodelGroup.clear();
    const skin = (this.myAvatarOptions && this.myAvatarOptions.weaponSkin) || 'padrao';
    const sleeve = colorIdToHex((this.myAvatarOptions && this.myAvatarOptions.color) || 'azul');
    const model = buildWeaponModel(key, skin, sleeve);
    // Um pouco mais centrada/perto do que antes, para a arma (e o recuo ao
    // disparar) ficarem bem visíveis em vez de escondidos no canto do ecrã.
    const view = VIEWMODEL_POSES[key] || VIEWMODEL_POSES.spray_limpa_vidros;
    model.position.set(...view.pos);
    model.rotation.set(...view.rot);
    model.scale.setScalar(view.scale);
    this.viewmodelGroup.add(model);
    this.currentWeaponModel = model;
    this.hooks.onWeaponChange && this.hooks.onWeaponChange(this.weaponHudState());
  }

  // Posição no mundo do bocal/cano da arma atual (onde a bala deve nascer
  // visualmente), calculada a partir do marcador "muzzle" dentro do modelo
  // 3D da arma. Cai de volta para a frente da câmara se não encontrar nada.
  getMuzzleWorldPosition() {
    const out = new THREE.Vector3();
    if (this.currentWeaponModel) {
      const muzzle = this.currentWeaponModel.getObjectByName('muzzle');
      if (muzzle) {
        muzzle.getWorldPosition(out);
        return out;
      }
    }
    this.camera.getWorldPosition(out);
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    out.addScaledVector(dir, 0.4);
    out.y -= 0.15;
    return out;
  }

  weaponHudState() {
    const def = getWeapon(this.currentWeaponKey);
    const w = this.weapons[this.currentWeaponKey];
    return {
      name: def.name,
      ammo: w.ammo === Infinity ? '∞' : w.ammo,
      reserve: w.reserve === Infinity ? '∞' : w.reserve,
      reloading: w.reloading
    };
  }

  cycleWeapon(dir) {
    const idx = WEAPON_ORDER.indexOf(this.currentWeaponKey);
    const next = (idx + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.setWeapon(WEAPON_ORDER[next]);
  }

  // ---------------------------------------------------------------------
  // Economia / loja (Solo): dinheiro ganho por kill, compra de armas novas e
  // de munição, e a zona segura à volta do balcão.
  addCash(amount) {
    this.cash = (this.cash || 0) + amount;
    this.hooks.onCashChange && this.hooks.onCashChange(this.cash);
  }

  registerLocalKill(reward = 25) {
    this.hooks.onLocalKill && this.hooks.onLocalKill();
    this.addCash(reward);
  }

  // Devolve a lista de armas à venda com preço, se já está comprada, e se dá
  // para comprar agora (dinheiro suficiente) - usado para desenhar a loja.
  getShopOfferings() {
    return WEAPON_ORDER.filter(key => WEAPON_PRICES[key] != null).map(key => {
      const def = getWeapon(key);
      const owned = this.unlockedWeapons.has(key);
      const price = WEAPON_PRICES[key];
      return { key, name: def.name, price, owned, canAfford: this.cash >= price };
    });
  }

  buyWeapon(key) {
    if (!this.isSolo) return { ok: false, reason: 'Só dá para comprar no modo Solo.' };
    const price = WEAPON_PRICES[key];
    if (price == null) return { ok: false, reason: 'Essa arma não está à venda.' };
    if (this.unlockedWeapons.has(key)) return { ok: false, reason: 'Já tens essa arma.' };
    if (this.cash < price) return { ok: false, reason: 'Dinheiro insuficiente.' };
    this.cash -= price;
    this.unlockedWeapons.add(key);
    const def = getWeapon(key);
    this.weapons[key] = { ammo: def.ammo === Infinity ? Infinity : def.ammo, reserve: def.reserve === Infinity ? Infinity : def.reserve, reloading: false };
    this.hooks.onCashChange && this.hooks.onCashChange(this.cash);
    this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`🛒 Compraste "${def.name}"!`);
    this.setWeapon(key);
    return { ok: true };
  }

  buyAmmo(key) {
    if (!this.isSolo) return { ok: false, reason: 'Só dá para comprar no modo Solo.' };
    if (!this.unlockedWeapons.has(key)) return { ok: false, reason: 'Ainda não tens essa arma.' };
    const def = getWeapon(key);
    if (def.reserve === Infinity) return { ok: false, reason: 'Essa arma já tem munição infinita.' };
    if (this.cash < AMMO_REFILL_PRICE) return { ok: false, reason: 'Dinheiro insuficiente.' };
    const w = this.weapons[key];
    if (w.ammo >= def.ammo && w.reserve >= def.reserve) return { ok: false, reason: 'Já está cheia.' };
    this.cash -= AMMO_REFILL_PRICE;
    w.ammo = def.ammo;
    w.reserve = def.reserve;
    this.hooks.onCashChange && this.hooks.onCashChange(this.cash);
    if (key === this.currentWeaponKey) this.hooks.onWeaponChange && this.hooks.onWeaponChange(this.weaponHudState());
    this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`🛒 Recarregaste a munição de "${def.name}"!`);
    return { ok: true };
  }

  // Chamado todos os frames: atualiza se estás dentro da zona segura (imune a
  // dano, bots ignoram-te) e se estás perto o suficiente do balcão para abrir
  // a loja (mostra a dica "prime E").
  updateShopProximity() {
    if (!this.shopZone) { this.inSafeZone = false; this.nearShopCounter = false; return; }
    const dx = this.yawObject.position.x - this.shopZone.x;
    const dz = this.yawObject.position.z - this.shopZone.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const wasNear = this.nearShopCounter;
    this.inSafeZone = this.alive && dist <= this.shopZone.radius;
    this.nearShopCounter = this.alive && dist <= Math.min(2.2, this.shopZone.radius);
    if (this.nearShopCounter !== wasNear) {
      this.hooks.onNearShopChange && this.hooks.onNearShopChange(this.nearShopCounter);
    }
  }

  // ---------------------------------------------------------------------
  onKey(e, isDown) {
    this.keys[e.code] = isDown;
    if (!isDown) return;
    if (e.code === 'Escape') { this.hooks.onPauseRequest && this.hooks.onPauseRequest(); return; }
    if (e.code === 'KeyE' && this.nearShopCounter && !this.paused) {
      this.hooks.onShopOpenRequest && this.hooks.onShopOpenRequest();
      return;
    }
    // Com um menu aberto (pausa ou loja) os atalhos de jogo ficam desligados,
    // para não trocar de arma ou recarregar "por baixo" do ecrã de loja.
    if (this.paused) return;
    if (e.code >= 'Digit1' && e.code <= 'Digit5') {
      const i = parseInt(e.code.replace('Digit', ''), 10) - 1;
      if (WEAPON_ORDER[i]) this.setWeapon(WEAPON_ORDER[i]);
    }
    if (e.code === 'KeyR') this.reload();
    if (e.code === 'KeyG') this.setWeapon('granada_lixivia');
    if (e.code === 'Tab') { e.preventDefault(); this.hooks.onScoreboardToggle && this.hooks.onScoreboardToggle(true); }
  }

  onWheel(e) { this.cycleWeapon(e.deltaY > 0 ? 1 : -1); }

  onMouseDown(e) {
    if (!this.controls.isLocked) return;
    if (e.button === 0) this.fire();
  }

  // ---------------------------------------------------------------------
  fire() {
    if (!this.alive || this.paused) return;
    const def = getWeapon(this.currentWeaponKey);
    const w = this.weapons[this.currentWeaponKey];
    const now = performance.now();
    if (w.reloading) return;
    if (now - this.lastShotAt < def.fireRateMs) return;
    if (def.type !== 'melee' && def.type !== 'grenade' && w.ammo <= 0) { this.reload(); return; }
    this.lastShotAt = now;

    if (def.type === 'grenade') {
      if (w.ammo <= 0) return;
      w.ammo--;
      this.throwGrenade(def);
    } else if (def.type === 'melee') {
      this.meleeAttack(def);
    } else if (def.type === 'spread') {
      w.ammo--;
      for (let i = 0; i < def.pellets; i++) this.hitscan(def, def.spread);
    } else {
      w.ammo--;
      this.hitscan(def, def.spread);
    }
    this.hooks.onWeaponChange && this.hooks.onWeaponChange(this.weaponHudState());
    this.hooks.onMuzzleFlash && this.hooks.onMuzzleFlash();

    // Animação do viewmodel: recuo (armas de fogo) ou investida (corpo-a-corpo).
    this.viewRecoilIsMelee = def.type === 'melee';
    this.viewRecoilUntil = performance.now() + (this.viewRecoilIsMelee ? MELEE_ANIM_MS : SHOOT_ANIM_MS);

    Net.send('shot:fired', { weapon: this.currentWeaponKey });
  }

  reload() {
    const def = getWeapon(this.currentWeaponKey);
    const w = this.weapons[this.currentWeaponKey];
    if (def.type === 'melee' || def.type === 'grenade') return;
    if (w.reloading || w.ammo >= def.ammo || w.reserve <= 0) return;
    w.reloading = true;
    this.viewReloadMs = def.reloadMs;
    this.viewReloadUntil = performance.now() + def.reloadMs;
    this.hooks.onWeaponChange && this.hooks.onWeaponChange(this.weaponHudState());
    setTimeout(() => {
      const need = def.ammo - w.ammo;
      const take = Math.min(need, w.reserve);
      w.ammo += take; w.reserve -= take;
      w.reloading = false;
      this.hooks.onWeaponChange && this.hooks.onWeaponChange(this.weaponHudState());
    }, def.reloadMs);
  }

  getAimDirection(spread = 0) {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    if (spread > 0) {
      dir.x += (Math.random() - 0.5) * spread;
      dir.y += (Math.random() - 0.5) * spread;
      dir.z += (Math.random() - 0.5) * spread;
      dir.normalize();
    }
    return dir;
  }

  hitscan(def, spread) {
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.getAimDirection(spread);
    
    let closest = null;
    let closestDist = Infinity;

    const checkTargets = (list) => {
      list.forEach(t => {
        if (!t.alive) return;
        const s = t.scale || 1;
        const min = new THREE.Vector3(t.position.x - 0.42 * s, t.position.y, t.position.z - 0.42 * s);
        const max = new THREE.Vector3(t.position.x + 0.42 * s, t.position.y + 2.0 * s, t.position.z + 0.42 * s);
        const hitDist = rayAABB(origin, dir, min, max);
        if (hitDist !== null && hitDist < closestDist && hitDist <= def.range) {
          closestDist = hitDist; closest = t;
        }
      });
    };

    if (this.isSolo) {
      checkTargets(this.bots);
    } else {
      const list = [];
      this.remotePlayers.forEach((rp, id) => list.push({ id, alive: rp.alive, position: rp.group.position, team: rp.team, scale: rp.group.scale.x }));
      checkTargets(list);
    }

    // bloqueio por paredes (impede tiro atravessar paredes até ao alvo)
    const wallHitDist = this.raycastWalls(origin, dir, def.range);
    if (closest) {
      if (wallHitDist !== null && wallHitDist < closestDist - 0.3) closest = null;
    }

    // Rasto de bala visível: até ao alvo atingido, até à parede, ou ao alcance máximo.
    // A deteção de acerto usa sempre o raio a partir da câmara (mira precisa
    // e centrada), mas o traço desenhado nasce no cano da arma (muzzle) e
    // converge para o mesmo ponto de impacto - assim a bala parece sair da
    // arma e não "de cima" (da cabeça/câmara).
    const tracerDist = closest ? closestDist : (wallHitDist !== null ? wallHitDist : def.range);
    const aimEnd = origin.clone().addScaledVector(dir, tracerDist);
    const muzzlePos = this.getMuzzleWorldPosition();
    const toEnd = aimEnd.clone().sub(muzzlePos);
    const tracerLen = Math.max(0.05, toEnd.length());
    this.spawnBulletTracer(muzzlePos, toEnd.normalize(), tracerLen);

    if (closest) {
      if (this.isSolo) {
        closest.takeDamage(def.damage, (bot) => {
          this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`Tu desinfetaste ${bot.name}`);
          this.registerLocalKill();
        });
      } else {
        if (this.myTeam !== 'ffa' && this.myTeam === closest.team) return; // sem fogo amigo
        Net.send('player:hit', { targetId: closest.id, damage: def.damage, weapon: def.key });
      }
    }
  }

  // Cria um pequeno traço luminoso que percorre rapidamente a trajetória do tiro,
  // puramente visual (o acerto já foi calculado por hitscan instantâneo).
  spawnBulletTracer(origin, dir, dist) {
    const len = Math.max(0.3, Math.min(dist, 60));
    const geo = new THREE.CylinderGeometry(0.012, 0.012, len, 5);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, -len / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff6c9, transparent: true, opacity: 0.9 });
    const tracer = new THREE.Mesh(geo, mat);
    tracer.position.copy(origin);
    tracer.lookAt(origin.clone().add(dir));
    this.scene.add(tracer);
    if (!this.tracers) this.tracers = [];
    this.tracers.push({ mesh: tracer, born: performance.now() });
  }

  updateTracers() {
    if (!this.tracers || !this.tracers.length) return;
    const now = performance.now();
    this.tracers = this.tracers.filter(t => {
      const age = now - t.born;
      if (age > 90) { this.scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); return false; }
      t.mesh.material.opacity = 0.9 * (1 - age / 90);
      return true;
    });
  }

  raycastWalls(origin, dir, maxDist) {
    let minT = null;
    for (const wall of this.walls) {
      const t = rayAABB(origin, dir, wall.min, wall.max);
      if (t !== null && t < maxDist && (minT === null || t < minT)) minT = t;
    }
    return minT;
  }

  meleeAttack(def) {
    const origin = this.yawObject.position.clone();
    const dir = this.getAimDirection();
    const check = (pos) => {
      const to = new THREE.Vector3().subVectors(pos, origin);
      to.y = 0;
      const dist = to.length();
      if (dist > def.range) return false;
      to.normalize();
      const flatDir = dir.clone(); flatDir.y = 0; flatDir.normalize();
      return flatDir.dot(to) > 0.5;
    };
    if (this.isSolo) {
      this.bots.forEach(b => {
        if (b.alive && check(b.position)) {
          b.takeDamage(def.damage, (bot) => {
            this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`Tu esfregaste ${bot.name} até ao osso`);
            this.registerLocalKill();
          });
        }
      });
    } else {
      this.remotePlayers.forEach((rp, id) => {
        if (rp.alive && check(rp.group.position) && !(this.myTeam !== 'ffa' && this.myTeam === rp.team)) {
          Net.send('player:hit', { targetId: id, damage: def.damage, weapon: def.key });
        }
      });
    }
  }

  throwGrenade(def) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    mesh.position.copy(origin);
    const dir = this.getAimDirection();
    const vel = dir.clone().multiplyScalar(def.throwSpeed);
    vel.y += 3;
    this.scene.add(mesh);
    const g = { mesh, vel, born: performance.now(), def, exploded: false };
    this.grenades.push(g);
    Net.send('grenade:thrown', { pos: { x: origin.x, y: origin.y, z: origin.z }, dir: { x: dir.x, y: dir.y, z: dir.z } });
  }

  spawnRemoteGrenade(data) {
    const def = getWeapon('granada_lixivia');
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    mesh.position.set(data.pos.x, data.pos.y, data.pos.z);
    const vel = new THREE.Vector3(data.dir.x, data.dir.y + 0.2, data.dir.z).multiplyScalar(def.throwSpeed);
    this.scene.add(mesh);
    this.grenades.push({ mesh, vel, born: performance.now(), def, exploded: false, remote: true });
  }

  explodeGrenade(g) {
    g.exploded = true;
    this.scene.remove(g.mesh);
    const flash = new THREE.PointLight(0xffffff, 3, 10);
    flash.position.copy(g.mesh.position);
    this.scene.add(flash);
    setTimeout(() => this.scene.remove(flash), 150);

    const center = g.mesh.position;
    const myDist = this.yawObject.position.distanceTo(center);
    if (myDist < g.def.radius && this.alive && !g.remote) {
      this.hooks.onWhiteout && this.hooks.onWhiteout(true);
      setTimeout(() => this.hooks.onWhiteout && this.hooks.onWhiteout(false), 1200);
    }

    if (!g.remote) {
      if (this.isSolo) {
        this.bots.forEach(b => {
          if (!b.alive) return;
          const d = b.position.distanceTo(center);
          if (d < g.def.radius) {
            const dmg = g.def.damage * (1 - d / g.def.radius);
            b.takeDamage(dmg, (bot) => {
              this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`Nuvem tóxica eliminou ${bot.name}`);
              this.registerLocalKill();
            });
          }
        });
      } else {
        this.remotePlayers.forEach((rp, id) => {
          if (!rp.alive) return;
          const d = rp.group.position.distanceTo(center);
          if (d < g.def.radius && !(this.myTeam !== 'ffa' && this.myTeam === rp.team)) {
            const dmg = Math.round(g.def.damage * (1 - d / g.def.radius));
            Net.send('player:hit', { targetId: id, damage: dmg, weapon: 'granada_lixivia' });
          }
        });
      }
    }
  }

  // ---------------------------------------------------------------------
  takeDamage(amount) {
    if (this.isSolo && this.inSafeZone) return; // imune dentro da zona segura da loja
    this.health = Math.max(0, this.health - amount);
    this.hooks.onHealthChange && this.hooks.onHealthChange(this.health, this.isBoss);
    if (this.health <= 0 && this.alive) {
      this.alive = false;
      this.hooks.onLocalDied && this.hooks.onLocalDied();
    }
  }

  localRespawn() {
    const spawn = this.spawnPoints[Math.floor(Math.random() * this.spawnPoints.length)] || new THREE.Vector3(0, 0, 0);
    this.yawObject.position.set(spawn.x, PLAYER_HEIGHT, spawn.z);
    this.health = this.isBoss ? 500 : 100;
    this.alive = true;
    this.hooks.onHealthChange && this.hooks.onHealthChange(this.health, this.isBoss);
  }

  // ---------------------------------------------------------------------
  animate() {
    if (!this.running) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    if (!this.paused) {
      this.updateMovement(dt);
      this.updateLocalDeathFall(dt);
      this.updateViewmodel(dt);
      this.updateSelfBody(dt);
      this.updateGrenades(dt);
      this.updateTracers();
      this.updateRemoteInterpolation(dt);
      this.updateShopProximity();
      if (this.isSolo) this.updateBots(dt);
      this.updateMinimap();
      this.broadcastState();
    }
    this.renderer.render(this.scene, this.camera);
  }

  updateMovement(dt) {
    if (!this.alive) return;
    const speed = this.keys['ShiftLeft'] ? RUN_SPEED : WALK_SPEED;
    const forward = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0) + this.touchMove.y;
    const strafe = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0) + this.touchMove.x;

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0; dir.normalize();
    // cross(frente, cima) já dá o vetor para a DIREITA da câmara (convenção
    // padrão do Three.js: +X direita, +Y cima, -Z frente) - um .negate() a
    // mais aqui estava a inverter para a esquerda, trocando A/D e o joystick.
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));

    const move = new THREE.Vector3();
    move.addScaledVector(dir, forward);
    move.addScaledVector(right, strafe);
    // Limita a magnitude a 1 (em vez de normalizar sempre) para o joystick tátil
    // dar velocidade proporcional; teclas digitais continuam a dar sempre 1.
    if (move.length() > 1) move.normalize();
    move.multiplyScalar(speed * dt);

    const pos = this.yawObject.position;
    // Rede de segurança: se por alguma razão (spawn mal colocado, empurrão de granada, etc.)
    // o jogador ficar fisicamente dentro de uma parede, empurra-o suavemente para fora
    // em vez de o deixar bloqueado para sempre.
    unstickFromWalls(pos, PLAYER_RADIUS, this.walls);
    const nextX = pos.x + move.x;
    const nextZ = pos.z + move.z;
    const resolved = resolveCollision(pos.x, pos.z, nextX, nextZ, PLAYER_RADIUS, this.walls);
    pos.x = resolved.x; pos.z = resolved.z;

    pos.x = Math.max(-this.bounds, Math.min(this.bounds, pos.x));
    pos.z = Math.max(-this.bounds, Math.min(this.bounds, pos.z));

    // gravidade / salto
    if (this.onGround && this.keys['Space']) {
      this.velocity.y = JUMP_SPEED;
      this.onGround = false;
    }
    this.velocity.y -= GRAVITY * dt;
    pos.y += this.velocity.y * dt;
    if (pos.y <= PLAYER_HEIGHT) {
      pos.y = PLAYER_HEIGHT;
      this.velocity.y = 0;
      this.onGround = true;
    }

    if (!this.wasOnGroundLastFrame && this.onGround) {
      this.landBobUntil = performance.now() + 150;
    }
    this.wasOnGroundLastFrame = this.onGround;
  }

  // Corpo em 1ª pessoa: peito, cintura, pernas e botas na cor/roupa escolhidas
  // no editor. A cabeça é a própria câmara e os braços vêm presos à arma.
  rebuildSelfBody() {
    if (this.selfBody) this.scene.remove(this.selfBody);
    const colorHex = colorIdToHex((this.myAvatarOptions && this.myAvatarOptions.color) || 'azul');
    const outfit = (this.myAvatarOptions && this.myAvatarOptions.outfit) || 'nenhum';
    this.selfBody = buildFirstPersonBody({ colorHex, outfit });
    if (this.isBoss) this.selfBody.scale.set(1.15, 1, 1.15);
    this.selfWalkT = 0;
    this.scene.add(this.selfBody);
  }

  // O corpo segue a posição e o YAW da câmara (não o pitch), um pouco atrás
  // dela - a câmara está onde ficaria o visor, na frente da cabeça.
  updateSelfBody(dt) {
    const body = this.selfBody;
    if (!body) return;
    body.visible = this.alive;
    if (!this.alive) return;

    const pos = this.yawObject.position;
    const yaw = this.camera.rotation.y;
    const back = 0.1;
    body.position.set(pos.x + Math.sin(yaw) * back, pos.y - PLAYER_HEIGHT, pos.z + Math.cos(yaw) * back);
    body.rotation.y = yaw + Math.PI;

    const moving = this.onGround && (
      this.keys['KeyW'] || this.keys['KeyA'] || this.keys['KeyS'] || this.keys['KeyD'] ||
      Math.abs(this.touchMove.x) > 0.1 || Math.abs(this.touchMove.y) > 0.1
    );
    if (moving) this.selfWalkT += dt * (this.keys['ShiftLeft'] ? 1.3 : 1);

    const rig = body.userData.rig;
    if (!this.onGround) poseJump(rig);
    else if (moving) poseWalk(rig, this.selfWalkT, 1);
    else poseIdle(rig);
    rig.hips.position.y = 0; // sem "bob": evita o peito entrar no ecrã ao andar
  }

  // Animação do viewmodel (arma em 1ª pessoa): balanço ao andar, mergulho ao
  // saltar/aterrar, recuo ao disparar e inclinação ao recarregar. Tudo isto é
  // puramente visual — a lógica de dano/alcance já foi resolvida noutro lado.
  updateViewmodel(dt) {
    const group = this.viewmodelGroup;
    if (!this.alive) { group.visible = false; return; }
    group.visible = true;
    const now = performance.now();

    const moving = this.onGround && (this.keys['KeyW'] || this.keys['KeyA'] || this.keys['KeyS'] || this.keys['KeyD']);
    if (moving) this.viewBobT += dt * (this.keys['ShiftLeft'] ? 11 : 8);
    const bobX = moving ? Math.sin(this.viewBobT) * 0.012 : 0;
    const bobY = moving ? Math.abs(Math.sin(this.viewBobT)) * 0.016 : 0;

    let jumpOffset = this.onGround ? 0 : -0.03;
    if (now < this.landBobUntil) {
      const p = 1 - (this.landBobUntil - now) / 150;
      jumpOffset += Math.sin(Math.max(0, Math.min(1, p)) * Math.PI) * 0.05;
    }

    let reloadOffsetY = 0, reloadRotX = 0, reloadRotZ = 0;
    if (now < this.viewReloadUntil && this.viewReloadMs > 0) {
      const p = 1 - (this.viewReloadUntil - now) / this.viewReloadMs;
      const curve = Math.sin(Math.max(0, Math.min(1, p)) * Math.PI);
      // Mergulho + inclinação bem exagerados, de propósito: a arma desce e
      // vira quase de lado, para a recarga ser impossível de não notar.
      reloadOffsetY = -curve * 0.22;
      reloadRotX = curve * 0.75;
      reloadRotZ = curve * 0.35;
    }

    let recoilOffsetZ = 0, recoilRotX = 0, camKick = 0;
    if (now < this.viewRecoilUntil) {
      const ms = this.viewRecoilIsMelee ? MELEE_ANIM_MS : SHOOT_ANIM_MS;
      const p = Math.max(0, Math.min(1, 1 - (this.viewRecoilUntil - now) / ms));
      if (this.viewRecoilIsMelee) {
        recoilOffsetZ = -Math.sin(p * Math.PI) * 0.3;
      } else {
        const kick = Math.sin(p * Math.PI) * (1 - p);
        // Recuo bem mais forte que antes, para se notar mesmo com a arma
        // no canto do ecrã (dobrei a amplitude face à primeira versão).
        recoilOffsetZ = kick * 0.17;
        recoilRotX = -kick * 0.3;
        camKick = -kick * 0.035; // pequeno "kick" de câmara, clássico de FPS
      }
    }

    group.position.set(bobX, bobY + jumpOffset + reloadOffsetY, recoilOffsetZ);
    group.rotation.set(reloadRotX + recoilRotX, 0, reloadRotZ);

    // O kick de câmara é aplicado de forma incremental (só a diferença face ao
    // frame anterior) para nunca "roubar" permanentemente a mira do jogador -
    // sobe no disparo e desce sozinho outra vez exatamente à mesma posição.
    const camDelta = camKick - (this._lastCamKick || 0);
    if (camDelta !== 0) {
      this.camera.rotation.x = clampPitch(this.camera.rotation.x + camDelta);
    }
    this._lastCamKick = camKick;
  }

  // Efeito de "queda" em 1ª pessoa ao morrer: baixa a câmara gradualmente,
  // já que não há corpo visível em primeira pessoa para animar a cair.
  updateLocalDeathFall(dt) {
    if (this.alive) {
      this._deathFallStart = 0;
      return;
    }
    if (!this._deathFallStart) this._deathFallStart = performance.now();
    const progress = Math.min(1, (performance.now() - this._deathFallStart) / DEATH_ANIM_MS);
    this.yawObject.position.y = PLAYER_HEIGHT - (PLAYER_HEIGHT - 0.5) * Math.sin(progress * Math.PI * 0.5);
  }

  updateGrenades(dt) {
    const now = performance.now();
    for (const g of this.grenades.slice()) {
      if (g.exploded) continue;
      g.vel.y -= GRAVITY * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      if (g.mesh.position.y < 0.15) {
        g.mesh.position.y = 0.15;
        g.vel.y *= -0.35;
        g.vel.x *= 0.7; g.vel.z *= 0.7;
      }
      g.mesh.rotation.x += dt * 8;
      if (now - g.born > g.def.fuseMs) {
        this.explodeGrenade(g);
        this.grenades = this.grenades.filter(x => x !== g);
      }
    }
  }

  updateRemoteInterpolation(dt) {
    const now = performance.now();
    this.remotePlayers.forEach(rp => {
      if (!rp.alive) {
        if (rp.rig) {
          const progress = Math.min(1, (now - rp.deathAnimStart) / DEATH_ANIM_MS);
          poseDeath(rp.rig, progress);
          if (progress >= 1) rp.group.visible = false;
        }
        return;
      }

      rp.group.position.lerp(new THREE.Vector3(rp.targetPos.x, 0, rp.targetPos.z), Math.min(1, dt * 10));
      let dy = rp.targetRotY - rp.group.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      rp.group.rotation.y += dy * Math.min(1, dt * 10);

      if (!rp.rig) return;
      const movedDist = rp.group.position.distanceTo(rp.lastPos);
      rp.lastPos.copy(rp.group.position);
      const isMoving = movedDist > 0.004;
      rp.walkT += dt;

      if (now < rp.shootAnimUntil) {
        const ms = rp.shootAnimIsMelee ? MELEE_ANIM_MS : SHOOT_ANIM_MS;
        const progress = 1 - (rp.shootAnimUntil - now) / ms;
        if (rp.shootAnimIsMelee) poseMelee(rp.rig, progress);
        else poseShoot(rp.rig, progress);
      } else if (isMoving) {
        poseWalk(rp.rig, rp.walkT, 1);
      } else {
        poseIdle(rp.rig);
      }
    });
  }

  updateBots(dt) {
    // Modo FFA real: a lista de alvos inclui o jogador local (se vivo) E todos
    // os outros bots vivos, para que os bots também se combatam entre si em
    // vez de perseguirem sempre só o jogador.
    const targets = [];
    // Dentro da zona segura da loja o jogador fica "invisível" para os bots -
    // não entra na lista de alvos, por isso não é perseguido nem alvejado lá.
    if (this.alive && !this.inSafeZone) {
      targets.push({ id: 'local', position: this.yawObject.position, alive: true, isPlayer: true });
    }
    this.bots.forEach(b => {
      targets.push({ id: b.id, position: b.position, alive: b.alive, isPlayer: false, ref: b });
    });

    this.bots.forEach(b => {
      b.update(dt, targets, this.walls, (attacker, target, hit, dmg) => {
        const origin = attacker.position.clone(); origin.y += 1.3;
        const aim = new THREE.Vector3().subVectors(target.position, attacker.position);
        const fullDist = aim.length();
        aim.y = 0; aim.normalize();
        // Corta o traço de bala na primeira parede no caminho, para nunca se
        // ver uma bala a atravessar visualmente uma parede ou prop.
        const wallDist = this.raycastWalls(origin, aim, fullDist);
        const dist = (wallDist !== null && wallDist < fullDist) ? wallDist : fullDist;
        this.spawnBulletTracer(origin, aim, dist);
        if (!hit) return;
        if (target.isPlayer) {
          if (this.alive) this.takeDamage(dmg);
        } else if (target.ref && target.ref.alive) {
          target.ref.takeDamage(dmg, victim => {
            attacker.kills++;
            this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`${attacker.name} desinfetou ${victim.name}`);
          });
        }
      });
    });
  }

  broadcastState() {
    if (this.isSolo) return;
    const now = performance.now();
    if (now - (this._lastBroadcast || 0) < 50) return;
    this._lastBroadcast = now;
    Net.send('player:update', {
      pos: { x: this.yawObject.position.x, y: 0, z: this.yawObject.position.z },
      rot: { y: this.camera.rotation.y },
      weapon: this.currentWeaponKey,
      anim: 'move'
    });
  }

  buildMinimapBackground() {
    this._minimapWalls = this.walls;
  }

  updateMinimap() {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const size = this.minimapCanvas.width = this.minimapCanvas.clientWidth || 140;
    this.minimapCanvas.height = size;
    ctx.clearRect(0, 0, size, size);
    const scale = size / (this.bounds * 2.4);
    const center = size / 2;

    ctx.fillStyle = '#0a1a22';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#2e86de55';
    (this._minimapWalls || []).forEach(w => {
      const x = center + ((w.min.x + w.max.x) / 2 - this.yawObject.position.x) * scale;
      const y = center + ((w.min.z + w.max.z) / 2 - this.yawObject.position.z) * scale;
      const ww = Math.max(2, (w.max.x - w.min.x) * scale);
      const hh = Math.max(2, (w.max.z - w.min.z) * scale);
      ctx.fillRect(x - ww / 2, y - hh / 2, ww, hh);
    });

    // jogador local (seta)
    ctx.save();
    ctx.translate(center, center);
    ctx.rotate(this.camera.rotation.y);
    ctx.fillStyle = '#ffd400';
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.closePath();
    ctx.fill();
    ctx.restore();

    const drawDot = (pos, color) => {
      const x = center + (pos.x - this.yawObject.position.x) * scale;
      const y = center + (pos.z - this.yawObject.position.z) * scale;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    };
    if (this.isSolo) {
      this.bots.forEach(b => b.alive && drawDot(b.position, '#ff4d4d'));
    } else {
      this.remotePlayers.forEach(rp => rp.alive && drawDot(rp.group.position, '#ff4d4d'));
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._bound.onKeyDown);
    window.removeEventListener('keyup', this._bound.onKeyUp);
    window.removeEventListener('resize', this._bound.onResize);
    this.renderer.setAnimationLoop(null);
  }
}

// --------------------------- Utilidades de colisão ---------------------------

// Tenta o movimento completo; se colidir, tenta deslizar só em X ou só em Z
// (para andar "colado" a uma parede em vez de travar de imediato).
function resolveCollision(x0, z0, x1, z1, radius, walls) {
  if (!collides(x1, z1, radius, walls)) return { x: x1, z: z1 };
  const canSlideX = !collides(x1, z0, radius, walls);
  const canSlideZ = !collides(x0, z1, radius, walls);
  if (canSlideX && !canSlideZ) return { x: x1, z: z0 };
  if (canSlideZ && !canSlideX) return { x: x0, z: z1 };
  if (canSlideX && canSlideZ) return { x: x1, z: z1 }; // nunca deveria acontecer, mas por segurança
  return { x: x0, z: z0 };
}

function collides(x, z, radius, walls) {
  for (const w of walls) {
    const closestX = Math.max(w.min.x, Math.min(x, w.max.x));
    const closestZ = Math.max(w.min.z, Math.min(z, w.max.z));
    const dx = x - closestX, dz = z - closestZ;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

// Rede de segurança: se a posição atual já está sobreposta a uma parede
// (spawn mal colocado, empurrão de granada, lag, etc.), empurra-a para fora
// pelo vetor de menor penetração, em vez de deixar o jogador preso para sempre.
function unstickFromWalls(pos, radius, walls) {
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (const w of walls) {
      const closestX = Math.max(w.min.x, Math.min(pos.x, w.max.x));
      const closestZ = Math.max(w.min.z, Math.min(pos.z, w.max.z));
      const dx = pos.x - closestX, dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq >= radius * radius) continue;

      const dist = Math.sqrt(distSq);
      if (dist > 1e-4) {
        // Caso normal: o centro está fora da caixa, mas dentro do raio do jogador.
        // Empurra-o ao longo da normal até à distância exata do raio.
        const nx = dx / dist, nz = dz / dist;
        const penetration = radius - dist;
        pos.x += nx * penetration;
        pos.z += nz * penetration;
      } else {
        // Caso extremo: o centro do jogador está mesmo dentro da caixa (closestX/Z == pos).
        // Tem de percorrer a distância até à face mais próxima MAIS o raio, para sair por completo.
        const toLeft = pos.x - w.min.x, toRight = w.max.x - pos.x;
        const toBottom = pos.z - w.min.z, toTop = w.max.z - pos.z;
        const minSide = Math.min(toLeft, toRight, toBottom, toTop);
        if (minSide === toLeft) pos.x -= toLeft + radius;
        else if (minSide === toRight) pos.x += toRight + radius;
        else if (minSide === toBottom) pos.z -= toBottom + radius;
        else pos.z += toTop + radius;
      }
      pushed = true;
    }
    if (!pushed) break;
  }
}

function rayAABB(origin, dir, min, max) {
  let tmin = 0, tmax = Infinity;
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  const mn = [min.x, min.y, min.z];
  const mx = [max.x, max.y, max.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < mn[i] || o[i] > mx[i]) return null;
    } else {
      let t1 = (mn[i] - o[i]) / d[i];
      let t2 = (mx[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}
