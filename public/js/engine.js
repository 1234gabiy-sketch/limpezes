// Motor 3D do LIMPEZES: cena Three.js, controlo FPS, armas, colisões, mapas, jogadores remotos e bots.
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { buildMap } from './maps.js';
import { buildAvatar, buildFirstPersonBody, setHeldWeapon, suitSleeveMaterial, colorIdToHex, EYE_HEIGHT, poseIdle, poseWalk, poseJump, poseShoot, poseMelee, poseDeath } from './avatar.js';
import { buildWeaponModel, getWeapon, partDamage, WEAPONS, WEAPON_ORDER, STARTER_WEAPONS, WEAPON_PRICES, AMMO_REFILL_PRICE } from './weapons.js';
import { rayAABB, raycastAvatar, setHitboxDebug } from './hitbox.js';
import { createBots } from './bots.js';
import * as Net from './network.js';

const PLAYER_RADIUS = 0.4;
const PLAYER_HEIGHT = EYE_HEIGHT;
// Tamanho/posição de cada arma no ecrã em 1ª pessoa (posição, rotação, escala).
const VIEWMODEL_POSES = {
  spray_limpa_vidros:     { pos: [0.23, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  ak_perfume:             { pos: [0.22, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  cacadeira_desentupidor: { pos: [0.22, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  granada_lixivia:        { pos: [0.27, -0.25, -0.56], rot: [0, -0.2, 0], scale: 0.65 },
  martelo_esfregona:      { pos: [0.34, -0.28, -0.62], rot: [-0.45, 0, -0.28], scale: 0.52 },
  aspirador_turbo:        { pos: [0.24, -0.23, -0.55], rot: [0.04, 0.42, 0], scale: 0.72 },
  sniper_cotonete:        { pos: [0.21, -0.22, -0.5], rot: [0, 0.05, 0], scale: 0.7 },
  bazuca_rolo:            { pos: [0.28, -0.25, -0.62], rot: [0.02, 0.34, 0], scale: 0.7 },
  vassoura_katana:        { pos: [0.33, -0.24, -0.62], rot: [-0.45, 0, -0.3], scale: 0.54 }
};
// Limites do olhar vertical: para baixo pára nos ~63°, o suficiente para ver o
// corpo e o chão sem a câmara "entrar" no peito. Para cima é quase livre.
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
    this.controls.addEventListener('unlock', () => {
      this.mouseHeld = false;
      this.setZoom(false);
      this.hooks.onPointerLock && this.hooks.onPointerLock(false);
    });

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
    this.rockets = [];
    this.effects = [];
    this.mouseHeld = false; // botão esquerdo premido (armas automáticas)
    this.zoomed = false;    // mira telescópica
    this.running = false;
    this.paused = false;

    this.clock = new THREE.Clock();
    this._bound = {
      onKeyDown: e => this.onKey(e, true),
      onKeyUp: e => this.onKey(e, false),
      onMouseDown: e => this.onMouseDown(e),
      onMouseUp: e => this.onMouseUp(e),
      onContextMenu: e => e.preventDefault(),
      onWheel: e => this.onWheel(e),
      onResize: () => this.resize()
    };
    window.addEventListener('keydown', this._bound.onKeyDown);
    window.addEventListener('keyup', this._bound.onKeyUp);
    canvas.addEventListener('mousedown', this._bound.onMouseDown);
    window.addEventListener('mouseup', this._bound.onMouseUp);
    canvas.addEventListener('contextmenu', this._bound.onContextMenu);
    canvas.addEventListener('wheel', this._bound.onWheel, { passive: true });
    window.addEventListener('resize', this._bound.onResize);

    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas ? this.minimapCanvas.getContext('2d') : null;

    this.resize();
    this.animate = this.animate.bind(this);
  }

  applySettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.applyFov();
    const q = this.settings.quality;
    this.renderer.setPixelRatio(q === 'alta' ? Math.min(2, window.devicePixelRatio || 1) : q === 'media' ? 1 : 0.75);
    this.refreshHitboxDebug();
  }

  // FOV e sensibilidade do rato, contando com o zoom da mira telescópica.
  applyFov() {
    const def = getWeapon(this.currentWeaponKey);
    this.camera.fov = this.zoomed ? def.zoomFov : this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.controls.pointerSpeed = ((this.settings.sens || 50) / 50) * (this.zoomed ? 0.35 : 1);
  }

  setZoom(on) {
    const def = getWeapon(this.currentWeaponKey);
    const state = this.weapons && this.weapons[this.currentWeaponKey];
    const zoom = !!(on && def.zoomFov && this.alive && !this.paused && state && !state.reloading);
    if (zoom === this.zoomed) return;
    this.zoomed = zoom;
    this.applyFov();
    this.hooks.onZoomChange && this.hooks.onZoomChange(zoom);
  }

  toggleZoom() { this.setZoom(!this.zoomed); }

  refreshHitboxDebug() {
    const on = !!this.settings.hitboxes;
    this.bots.forEach(b => setHitboxDebug(b.mesh, on));
    this.remotePlayers.forEach(rp => setHitboxDebug(rp.group, on));
  }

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
    this.touchMove.x = Math.max(-1, Math.min(1, x));
    this.touchMove.y = Math.max(-1, Math.min(1, y));
  }

  addLookDelta(dx, dy) {
    const sens = ((this.settings.sens || 50) / 50) * (this.zoomed ? 0.35 : 1);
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
    this.resetWeapons();
    this.setZoom(false);
    this.mouseHeld = false;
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
      this.refreshHitboxDebug();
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
    this.hooks.onHealthChange && this.hooks.onHealthChange(this.health, this.isBoss);
    this.rebuildSelfBody();
    this.buildMinimapBackground();
    this.running = true;
    this.paused = false;
    this.clock.start();
    this.renderer.setAnimationLoop(this.animate);
  }

  resetWeapons() {
    WEAPON_ORDER.forEach(key => {
      const def = getWeapon(key);
      this.weapons[key] = { ammo: def.ammo, reserve: def.reserve, reloading: false };
    });
    this.lastShotAt = 0;
    this.viewReloadUntil = 0;
  }

  stopMatch() {
    this.setZoom(false);
    this.mouseHeld = false;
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
    this.rockets = [];
    this.effects = [];
    this.tracers = [];
  }

  // ---------------------------------------------------------------------
  addRemotePlayer(p) {
    const colorHex = colorIdToHex((p.avatar && p.avatar.color) || 'azul');
    const avatar = p.avatar || {};
    const group = buildAvatar({
      colorHex, pattern: avatar.pattern, outfit: avatar.outfit, hat: avatar.hat, back: avatar.back
    });
    if (p.isBoss) group.scale.set(1.8, 1.8, 1.8);
    const skin = avatar.weaponSkin || 'padrao';
    setHeldWeapon(group, WEAPONS[p.weapon] ? p.weapon : 'spray_limpa_vidros', skin);
    setHitboxDebug(group, !!this.settings.hitboxes);
    this.scene.add(group);
    this.remotePlayers.set(p.id, {
      group, skin, rig: group.userData.rig, name: p.name, team: p.team, health: p.health ?? 100, alive: p.alive !== false,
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
    if (WEAPONS[data.weapon]) setHeldWeapon(rp.group, data.weapon, rp.skin);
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
    if (def.type === 'hitscan' || def.type === 'spread') {
      const origin = this.avatarMuzzle(rp.group);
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
    this.setZoom(false);
    if (key !== this.currentWeaponKey) this.viewReloadUntil = 0;
    this.currentWeaponKey = key;
    this.viewmodelGroup.clear();
    const skin = (this.myAvatarOptions && this.myAvatarOptions.weaponSkin) || 'padrao';
    const sleeve = suitSleeveMaterial(
      colorIdToHex((this.myAvatarOptions && this.myAvatarOptions.color) || 'azul'),
      this.myAvatarOptions && this.myAvatarOptions.pattern);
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
      reloading: w.reloading,
      zoomable: !!def.zoomFov
    };
  }

  // Passa à arma seguinte/anterior, saltando as que ainda não compraste.
  cycleWeapon(dir) {
    const n = WEAPON_ORDER.length;
    const idx = WEAPON_ORDER.indexOf(this.currentWeaponKey);
    for (let i = 1; i < n; i++) {
      const key = WEAPON_ORDER[((idx + dir * i) % n + n) % n];
      if (!this.isSolo || this.unlockedWeapons.has(key)) { this.setWeapon(key); return; }
    }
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
    // A .38 é grátis, mas aparece para se poder recarregar.
    return WEAPON_ORDER.filter(key => WEAPON_PRICES[key] != null || key === 'spray_limpa_vidros').map(key => {
      const def = getWeapon(key);
      const owned = this.unlockedWeapons.has(key);
      const price = WEAPON_PRICES[key] || 0;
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
    if (/^Digit[1-9]$/.test(e.code)) {
      const i = parseInt(e.code.replace('Digit', ''), 10) - 1;
      if (WEAPON_ORDER[i]) this.setWeapon(WEAPON_ORDER[i]);
    }
    if (e.code === 'KeyR') this.reload();
    if (e.code === 'KeyG') this.setWeapon('granada_lixivia');
    if (e.code === 'KeyH') { this.settings.hitboxes = !this.settings.hitboxes; this.refreshHitboxDebug(); }
    if (e.code === 'Tab') { e.preventDefault(); this.hooks.onScoreboardToggle && this.hooks.onScoreboardToggle(true); }
  }

  onWheel(e) { this.cycleWeapon(e.deltaY > 0 ? 1 : -1); }

  onMouseDown(e) {
    if (!this.controls.isLocked) return;
    if (e.button === 0) { this.mouseHeld = true; this.fire(); }
    if (e.button === 2) this.setZoom(true);
  }

  onMouseUp(e) {
    if (e.button === 0) this.mouseHeld = false;
    if (e.button === 2) this.setZoom(false);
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
    } else if (def.type === 'rocket') {
      w.ammo--;
      this.fireRocket(def);
    } else {
      w.ammo--;
      // A caçadeira lança vários chumbos; o indicador de acerto soma-os todos.
      const hits = [];
      for (let i = 0; i < (def.pellets || 1); i++) {
        const hit = this.hitscan(def, def.spread);
        if (hit) hits.push(hit);
      }
      this.reportHits(hits);
    }
    this.hooks.onWeaponChange && this.hooks.onWeaponChange(this.weaponHudState());
    this.hooks.onMuzzleFlash && this.hooks.onMuzzleFlash();

    // Animação do viewmodel: recuo (armas de fogo) ou investida (corpo-a-corpo).
    this.viewRecoilIsMelee = def.type === 'melee';
    this.viewRecoilUntil = performance.now() + (this.viewRecoilIsMelee ? MELEE_ANIM_MS : SHOOT_ANIM_MS);

    Net.send('shot:fired', { weapon: this.currentWeaponKey });
    if (def.type === 'rocket' && w.ammo <= 0) this.reload(); // a bazuca recarrega sozinha
  }

  reload() {
    const def = getWeapon(this.currentWeaponKey);
    const w = this.weapons[this.currentWeaponKey];
    if (def.type === 'melee' || def.type === 'grenade') return;
    if (w.reloading || w.ammo >= def.ammo || w.reserve <= 0) return;
    this.setZoom(false);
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

  // Inimigos vivos que se podem acertar (bots no Solo, jogadores no multi).
  combatTargets() {
    if (this.isSolo) {
      return this.bots.filter(b => b.alive).map(b => ({ id: b.id, group: b.mesh, bot: b, team: 'ffa' }));
    }
    const list = [];
    this.remotePlayers.forEach((rp, id) => { if (rp.alive) list.push({ id, group: rp.group, team: rp.team }); });
    return list;
  }

  // O alvo (e a parte do corpo) mais próximo que o raio atravessa.
  raycastTargets(origin, dir, maxDist) {
    let best = null;
    for (const target of this.combatTargets()) {
      const hit = raycastAvatar(target.group, origin, dir, maxDist);
      if (hit && (!best || hit.dist < best.dist)) best = { target, part: hit.part, dist: hit.dist };
    }
    return best;
  }

  // Aplica dano a um alvo. Devolve o que mostrar no indicador de acerto.
  dealDamage(target, amount, weaponKey, head, killText) {
    if (this.myTeam !== 'ffa' && this.myTeam === target.team) return null; // sem fogo amigo
    let kill = false;
    if (this.isSolo) {
      target.bot.takeDamage(amount, bot => {
        kill = true;
        this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(killText(bot.name) + (head ? ' 🎯 na cabeça' : ''));
        this.registerLocalKill();
      });
    } else {
      Net.send('player:hit', { targetId: target.id, damage: Math.round(amount), weapon: weaponKey, headshot: head });
    }
    return { damage: Math.round(amount), head, kill };
  }

  reportHits(hits) {
    if (!hits.length || !this.hooks.onHit) return;
    this.hooks.onHit({
      damage: hits.reduce((total, h) => total + h.damage, 0),
      head: hits.some(h => h.head),
      kill: hits.some(h => h.kill)
    });
  }

  hitscan(def, spread) {
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.getAimDirection(spread);

    let hit = this.raycastTargets(origin, dir, def.range);
    // bloqueio por paredes (impede o tiro de atravessar paredes até ao alvo)
    const wallHitDist = this.raycastWalls(origin, dir, def.range);
    if (hit && wallHitDist !== null && wallHitDist < hit.dist) hit = null;

    // Rasto de bala visível: até ao alvo atingido, até à parede, ou ao alcance máximo.
    // A deteção de acerto usa sempre o raio a partir da câmara (mira precisa
    // e centrada), mas o traço desenhado nasce no cano da arma (muzzle) e
    // converge para o mesmo ponto de impacto - assim a bala parece sair da
    // arma e não "de cima" (da cabeça/câmara).
    const tracerDist = hit ? hit.dist : (wallHitDist !== null ? wallHitDist : def.range);
    const aimEnd = origin.clone().addScaledVector(dir, tracerDist);
    const muzzlePos = this.getMuzzleWorldPosition();
    const toEnd = aimEnd.clone().sub(muzzlePos);
    const tracerLen = Math.max(0.05, toEnd.length());
    this.spawnBulletTracer(muzzlePos, toEnd.normalize(), tracerLen);

    if (!hit) return null;
    return this.dealDamage(hit.target, partDamage(def, hit.part), def.key, hit.part === 'head',
      name => `Tu desinfetaste ${name}`);
  }

  // Cano da arma na mão de um boneco (bot ou outro jogador).
  avatarMuzzle(avatar) {
    const held = avatar.userData.rig.held;
    const muzzle = held && held.getObjectByName('muzzle');
    if (muzzle) return muzzle.getWorldPosition(new THREE.Vector3());
    const pos = avatar.position.clone(); pos.y += 1.3;
    return pos;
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
    const hits = [];
    for (const target of this.combatTargets()) {
      if (!check(target.group.position)) continue;
      const hit = this.dealDamage(target, def.damage, def.key, false, name => `Tu esfregaste ${name} até ao osso`);
      if (hit) hits.push(hit);
    }
    this.reportHits(hits);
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
    if (data.type === 'rocket') {
      this.spawnRocket(new THREE.Vector3(data.pos.x, data.pos.y, data.pos.z),
        new THREE.Vector3(data.dir.x, data.dir.y, data.dir.z), getWeapon('bazuca_rolo'), true);
      return;
    }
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
    const center = g.mesh.position;
    this.spawnBlast(center, g.def.radius, 0xd8f5ff);
    if (g.remote) return;

    if (this.alive && this.yawObject.position.distanceTo(center) < g.def.radius) {
      this.hooks.onWhiteout && this.hooks.onWhiteout(true);
      setTimeout(() => this.hooks.onWhiteout && this.hooks.onWhiteout(false), 1200);
    }
    const hits = [];
    for (const target of this.combatTargets()) {
      const d = target.group.position.distanceTo(center);
      if (d >= g.def.radius) continue;
      const hit = this.dealDamage(target, g.def.damage * (1 - d / g.def.radius), 'granada_lixivia', false,
        name => `Nuvem tóxica eliminou ${name}`);
      if (hit) hits.push(hit);
    }
    this.reportHits(hits);
  }

  // ------------------------- Bazuca Rolo -------------------------
  buildRocketMesh() {
    const group = new THREE.Group();
    const paper = new THREE.MeshLambertMaterial({ color: 0xfdfdfd, emissive: 0x555555 });
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.18, 8), paper);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.19, 6), new THREE.MeshLambertMaterial({ color: 0xb89b72 }));
    roll.rotation.x = core.rotation.x = Math.PI / 2;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.5), paper); // folha a esvoaçar
    tail.position.set(0, 0.12, -0.3);
    group.add(roll, core, tail);
    return group;
  }

  spawnRocket(pos, dir, def, remote) {
    const mesh = this.buildRocketMesh();
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(dir));
    this.scene.add(mesh);
    const rocket = { mesh, dir: dir.clone().normalize(), def, remote, born: performance.now() };
    this.rockets.push(rocket);
    return rocket;
  }

  fireRocket(def) {
    const origin = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.getAimDirection();
    // Descobre o que está por baixo da mira, para o rolo ir mesmo para lá.
    let aimDist = def.range;
    const wall = this.raycastWalls(origin, dir, def.range);
    if (wall !== null) aimDist = wall;
    if (dir.y < 0) aimDist = Math.min(aimDist, (origin.y - 0.05) / -dir.y);
    const under = this.raycastTargets(origin, dir, aimDist);
    if (under) aimDist = under.dist;

    const muzzle = this.getMuzzleWorldPosition();
    const flight = origin.clone().addScaledVector(dir, aimDist).sub(muzzle).normalize();
    Net.send('grenade:thrown', { type: 'rocket', pos: { x: muzzle.x, y: muzzle.y, z: muzzle.z }, dir: { x: flight.x, y: flight.y, z: flight.z } });

    if (aimDist < 1.5) { // encostado a alguma coisa: rebenta logo ali
      const mesh = this.buildRocketMesh();
      mesh.position.copy(origin).addScaledVector(dir, Math.max(0, aimDist - 0.1));
      this.explodeRocket({ mesh, dir, def, remote: false }, under && under.target);
      return;
    }
    this.spawnRocket(muzzle, flight, def, false);
  }

  updateRockets(dt) {
    for (const r of this.rockets.slice()) {
      const pos = r.mesh.position;
      const step = r.def.speed * dt;
      let hitDist = this.raycastWalls(pos, r.dir, step);
      let direct = null;
      if (r.dir.y < 0) { // chão
        const t = (pos.y - 0.05) / -r.dir.y;
        if (t >= 0 && t < step && (hitDist === null || t < hitDist)) hitDist = t;
      }
      if (!r.remote) {
        const under = this.raycastTargets(pos, r.dir, step);
        if (under && (hitDist === null || under.dist < hitDist)) { hitDist = under.dist; direct = under.target; }
      } else if (hitDist === null && pos.distanceTo(this.yawObject.position) < 0.7) {
        hitDist = 0;
      }
      const lost = performance.now() - r.born > 3000 ||
        Math.abs(pos.x) > this.bounds + 8 || Math.abs(pos.z) > this.bounds + 8 || pos.y > 40;

      if (hitDist !== null || lost) {
        if (hitDist !== null) pos.addScaledVector(r.dir, Math.max(0, hitDist - 0.05));
        this.scene.remove(r.mesh);
        this.rockets = this.rockets.filter(x => x !== r);
        this.explodeRocket(r, direct);
        continue;
      }
      pos.addScaledVector(r.dir, step);
      r.mesh.rotateZ(dt * 10);
    }
  }

  explodeRocket(r, direct) {
    const center = r.mesh.position.clone();
    this.spawnBlast(center, r.def.radius, 0xffffff);
    if (r.remote) return; // o dano é calculado por quem disparou
    const hits = [];
    for (const target of this.combatTargets()) {
      let damage = 0;
      if (direct && target.id === direct.id) {
        damage = r.def.damage;
      } else {
        const chest = target.group.position.clone(); chest.y += target.group.scale.y;
        const to = chest.sub(center);
        const d = to.length();
        if (d < r.def.radius) {
          const from = center.clone().addScaledVector(r.dir, -0.15);
          // As paredes protegem da explosão.
          if (this.raycastWalls(from, to.normalize(), d) === null) damage = r.def.damage * (1 - d / r.def.radius);
        }
      }
      if (damage < 1) continue;
      const hit = this.dealDamage(target, damage, r.def.key, false, name => `Enrolaste ${name} em papel higiénico 🧻`);
      if (hit) hits.push(hit);
    }
    this.reportHits(hits);
  }

  // Explosão visual: bolha que cresce + pedacinhos de papel/espuma.
  spawnBlast(center, radius, color) {
    const bubble = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false })
    );
    bubble.position.copy(center);
    bubble.scale.setScalar(0.2);
    this.scene.add(bubble);
    const bits = [];
    for (let i = 0; i < 14; i++) {
      const bit = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.02, 0.15),
        new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffffff : 0x8fdcf5 })
      );
      bit.position.copy(center);
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 4;
      bit.userData.vel = new THREE.Vector3(Math.cos(angle) * speed, 2 + Math.random() * 4, Math.sin(angle) * speed);
      this.scene.add(bit);
      bits.push(bit);
    }
    this.effects.push({ bubble, bits, radius, born: performance.now() });
  }

  updateEffects(dt) {
    const now = performance.now();
    this.effects = this.effects.filter(fx => {
      const p = (now - fx.born) / 500;
      if (p >= 1) {
        for (const mesh of [fx.bubble, ...fx.bits]) {
          this.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose();
        }
        return false;
      }
      fx.bubble.scale.setScalar(0.2 + fx.radius * 0.6 * Math.sqrt(p));
      fx.bubble.material.opacity = 0.6 * (1 - p);
      for (const bit of fx.bits) {
        bit.userData.vel.y -= GRAVITY * 0.5 * dt;
        bit.position.addScaledVector(bit.userData.vel, dt);
        bit.rotation.x += dt * 9; bit.rotation.z += dt * 7;
      }
      return true;
    });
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
    if (!this.isSolo) { // no multijogador voltas com as munições cheias
      this.resetWeapons();
      this.setWeapon(this.currentWeaponKey);
    }
    this.hooks.onHealthChange && this.hooks.onHealthChange(this.health, this.isBoss);
  }

  // ---------------------------------------------------------------------
  animate() {
    if (!this.running) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.zoomed && (this.paused || !this.alive)) this.setZoom(false);
    if (!this.paused) {
      if (this.mouseHeld && getWeapon(this.currentWeaponKey).auto) this.fire();
      this.updateMovement(dt);
      this.updateLocalDeathFall(dt);
      this.updateViewmodel(dt);
      this.updateSelfBody(dt);
      this.updateGrenades(dt);
      this.updateRockets(dt);
      this.updateEffects(dt);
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
    const pattern = this.myAvatarOptions && this.myAvatarOptions.pattern;
    this.selfBody = buildFirstPersonBody({ colorHex, outfit, pattern });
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
    group.visible = !this.zoomed; // com a mira telescópica só se vê a mira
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

    const botWeapon = getWeapon('spray_limpa_vidros');
    this.bots.forEach(b => {
      b.update(dt, targets, this.walls, (attacker, target, hit, part) => {
        const origin = this.avatarMuzzle(attacker.mesh);
        // O traço aponta à cabeça ou ao peito do alvo (o jogador está à
        // altura dos olhos, os bots têm a posição nos pés).
        const aimPoint = target.position.clone();
        aimPoint.y += (target.isPlayer ? -PLAYER_HEIGHT : 0) + (hit && part === 'head' ? 1.65 : 1.05);
        const aim = aimPoint.sub(origin);
        const fullDist = aim.length();
        aim.normalize();
        // Corta o traço de bala na primeira parede no caminho, para nunca se
        // ver uma bala a atravessar visualmente uma parede ou prop.
        const wallDist = this.raycastWalls(origin, aim, fullDist);
        const dist = (wallDist !== null && wallDist < fullDist) ? wallDist : fullDist;
        this.spawnBulletTracer(origin, aim, dist);
        if (!hit) return;
        const damage = partDamage(botWeapon, part);
        if (target.isPlayer) {
          if (this.alive) this.takeDamage(damage);
        } else if (target.ref && target.ref.alive) {
          target.ref.takeDamage(damage, victim => {
            attacker.kills++;
            this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(
              `${attacker.name} desinfetou ${victim.name}${part === 'head' ? ' 🎯' : ''}`);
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
    window.removeEventListener('mouseup', this._bound.onMouseUp);
    this.canvas.removeEventListener('mousedown', this._bound.onMouseDown);
    this.canvas.removeEventListener('contextmenu', this._bound.onContextMenu);
    this.canvas.removeEventListener('wheel', this._bound.onWheel);
    this.controls.dispose();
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
