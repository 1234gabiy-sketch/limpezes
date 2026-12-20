// Motor 3D do LIMPEZES: cena Three.js, controlo FPS, armas, colisões, mapas, jogadores remotos e bots.
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { buildMap } from './maps.js';
import { buildAvatar, colorIdToHex } from './avatar.js';
import { buildWeaponModel, getWeapon, WEAPON_ORDER } from './weapons.js';
import { createBots } from './bots.js';
import * as Net from './network.js';

const PLAYER_RADIUS = 0.4;
const PLAYER_HEIGHT = 1.7;
const GRAVITY = 22;
const JUMP_SPEED = 7.5;
const WALK_SPEED = 5.2;
const RUN_SPEED = 8.2;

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
    this.controls.addEventListener('lock', () => this.hooks.onPointerLock && this.hooks.onPointerLock(true));
    this.controls.addEventListener('unlock', () => this.hooks.onPointerLock && this.hooks.onPointerLock(false));

    this.yawObject = this.controls.getObject();
    this.scene.add(this.yawObject);

    this.keys = {};
    this.velocity = new THREE.Vector3();
    this.onGround = true;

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

    this.weapons = {};
    WEAPON_ORDER.forEach(key => {
      const def = getWeapon(key);
      this.weapons[key] = { ammo: def.ammo === Infinity ? Infinity : def.ammo, reserve: def.reserve === Infinity ? Infinity : def.reserve, reloading: false };
    });
    this.currentWeaponKey = 'spray_limpa_vidros';
    this.lastShotAt = 0;
    this.viewmodelGroup = new THREE.Group();
    this.camera.add(this.viewmodelGroup);
    this.scene.add(this.camera);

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

  // ---------------------------------------------------------------------
  startMatch({ mapKey, mode, isSolo, myId, myAvatarOptions, roomPlayers, botCount }) {
    this.clearScene();
    this.mode = mode;
    this.isSolo = isSolo;
    this.myId = myId;
    this.myAvatarOptions = myAvatarOptions;
    const mapInfo = buildMap(this.scene, mapKey);
    this.walls = mapInfo.walls;
    this.spawnPoints = mapInfo.spawnPoints;
    this.bounds = mapInfo.bounds;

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
      group, name: p.name, team: p.team, health: p.health ?? 100, alive: p.alive !== false,
      targetPos: group.position.clone(), targetRotY: 0, isBoss: !!p.isBoss, weapon: p.weapon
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
    rp.targetRotY = data.rot.y;
    rp.weapon = data.weapon;
  }

  setRemoteDamaged(id, health) {
    const rp = this.remotePlayers.get(id);
    if (rp) { rp.health = health; rp.alive = health > 0; if (!rp.alive) rp.group.visible = false; }
  }

  respawnRemote(info) {
    const rp = this.remotePlayers.get(info.id);
    if (rp) { rp.alive = true; rp.health = info.health; rp.group.visible = true; }
  }

  // ---------------------------------------------------------------------
  setWeapon(key) {
    this.currentWeaponKey = key;
    this.viewmodelGroup.clear();
    const skin = (this.myAvatarOptions && this.myAvatarOptions.weaponSkin) || 'padrao';
    const model = buildWeaponModel(key, skin);
    model.position.set(0.28, -0.26, -0.55);
    model.rotation.y = Math.PI;
    this.viewmodelGroup.add(model);
    this.hooks.onWeaponChange && this.hooks.onWeaponChange(this.weaponHudState());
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
  onKey(e, isDown) {
    this.keys[e.code] = isDown;
    if (!isDown) return;
    if (e.code >= 'Digit1' && e.code <= 'Digit5') {
      const i = parseInt(e.code.replace('Digit', ''), 10) - 1;
      if (WEAPON_ORDER[i]) this.setWeapon(WEAPON_ORDER[i]);
    }
    if (e.code === 'KeyR') this.reload();
    if (e.code === 'KeyG') this.setWeapon('granada_lixivia');
    if (e.code === 'Tab') { e.preventDefault(); this.hooks.onScoreboardToggle && this.hooks.onScoreboardToggle(true); }
    if (e.code === 'Escape') this.hooks.onPauseRequest && this.hooks.onPauseRequest();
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

    Net.send('shot:fired', { weapon: this.currentWeaponKey });
  }

  reload() {
    const def = getWeapon(this.currentWeaponKey);
    const w = this.weapons[this.currentWeaponKey];
    if (def.type === 'melee' || def.type === 'grenade') return;
    if (w.reloading || w.ammo >= def.ammo || w.reserve <= 0) return;
    w.reloading = true;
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
    const ray = new THREE.Raycaster(origin, dir, 0.1, def.range);

    let closest = null;
    let closestDist = Infinity;

    const checkTargets = (list) => {
      list.forEach(t => {
        if (!t.alive) return;
        const headPos = t.position.clone(); headPos.y += 1.1;
        const dist = ray.ray.distanceToPoint(headPos);
        const alongDist = origin.distanceTo(headPos);
        if (dist < 0.6 && alongDist < closestDist && alongDist <= def.range) {
          closestDist = alongDist; closest = t;
        }
      });
    };

    if (this.isSolo) {
      checkTargets(this.bots);
    } else {
      const list = [];
      this.remotePlayers.forEach((rp, id) => list.push({ id, alive: rp.alive, position: rp.group.position, team: rp.team }));
      checkTargets(list);
    }

    // bloqueio por paredes (impede tiro atravessar paredes até ao alvo)
    if (closest) {
      const wallHitDist = this.raycastWalls(origin, dir, def.range);
      if (wallHitDist !== null && wallHitDist < closestDist - 0.3) closest = null;
    }

    if (closest) {
      if (this.isSolo) {
        closest.takeDamage(def.damage, (bot) => {
          this.hooks.onKillFeedLine && this.hooks.onKillFeedLine(`Tu desinfetaste ${bot.name}`);
          this.hooks.onLocalKill && this.hooks.onLocalKill();
        });
      } else {
        if (this.myTeam !== 'ffa' && this.myTeam === closest.team) return; // sem fogo amigo
        Net.send('player:hit', { targetId: closest.id, damage: def.damage, weapon: def.key });
      }
    }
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
            this.hooks.onLocalKill && this.hooks.onLocalKill();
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
              this.hooks.onLocalKill && this.hooks.onLocalKill();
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
      this.updateGrenades(dt);
      this.updateRemoteInterpolation(dt);
      if (this.isSolo) this.updateBots(dt);
      this.updateMinimap();
      this.broadcastState();
    }
    this.renderer.render(this.scene, this.camera);
  }

  updateMovement(dt) {
    if (!this.alive) return;
    const speed = this.keys['ShiftLeft'] ? RUN_SPEED : WALK_SPEED;
    const forward = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
    const strafe = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0; dir.normalize();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).negate();

    const move = new THREE.Vector3();
    move.addScaledVector(dir, forward);
    move.addScaledVector(right, strafe);
    if (move.lengthSq() > 0) move.normalize().multiplyScalar(speed * dt);

    const pos = this.yawObject.position;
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
    this.remotePlayers.forEach(rp => {
      rp.group.position.lerp(new THREE.Vector3(rp.targetPos.x, 0, rp.targetPos.z), Math.min(1, dt * 10));
      let dy = rp.targetRotY - rp.group.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      rp.group.rotation.y += dy * Math.min(1, dt * 10);
    });
  }

  updateBots(dt) {
    this.bots.forEach(b => {
      b.update(dt, this.yawObject.position, (bot, hit, dmg) => {
        if (hit && this.alive) {
          const dist = bot.position.distanceTo(this.yawObject.position);
          if (dist < bot.shootRange) this.takeDamage(dmg);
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

function resolveCollision(x0, z0, x1, z1, radius, walls) {
  let x = x1, z = z0;
  if (!collides(x, z, radius, walls)) { z = z1; if (collides(x, z, radius, walls)) z = z0; }
  else x = x0;
  if (!collides(x1, z1, radius, walls)) return { x: x1, z: z1 };
  return { x, z };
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
