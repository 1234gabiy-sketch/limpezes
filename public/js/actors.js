// Os outros bonecos (bots e jogadores online): modelo 3D, nome por cima,
// animações e o "corpo" usado nas colisões.
import * as THREE from 'three';
import { buildAvatar, setHeldWeapon, colorIdToHex, poseIdle, poseWalk, poseJump, poseShoot, poseMelee, poseDeath } from './avatar.js';
import { WEAPONS } from './weapons.js';
import { setHitboxDebug } from './hitbox.js';
import { TEAM_INFO, RULES } from './rules.mjs';

const SHOOT_ANIM = 0.26;
const MELEE_ANIM = 0.42;
const DEATH_ANIM = 0.9;

// Bolha que mostra a proteção depois de reaparecer (os tiros não contam).
const shieldGeometry = new THREE.IcosahedronGeometry(1.15, 1);
const shieldMaterial = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, wireframe: true, transparent: true, opacity: 0.45 });

export function teamColorHex(team, avatar) {
  const info = TEAM_INFO[team];
  if (info && info.color !== null) return info.color;
  return colorIdToHex((avatar && avatar.color) || 'azul');
}

// Liberta a memória da placa gráfica (as geometrias são todas de cada boneco).
export function disposeTree(root) {
  root.traverse(o => {
    if (o.geometry && o.geometry !== shieldGeometry) o.geometry.dispose();
    if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); }
  });
}

function namePlate(name, css, seeThrough) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 28px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#000';
  ctx.strokeText(name, 128, 24, 250);
  ctx.fillStyle = css;
  ctx.fillText(name, 128, 24, 250);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Os colegas de equipa veem-se através das paredes; os inimigos não.
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: !seeThrough, depthWrite: false }));
  sprite.scale.set(1.7, 0.32, 1);
  if (seeThrough) sprite.renderOrder = 20;
  return sprite;
}

export class Actor {
  constructor(scene, { id, name, team = 'ffa', juggernaut = false, mate = false, avatar = {}, weapon }) {
    this.scene = scene;
    this.id = id;
    this.name = name;
    this.team = team;
    this.juggernaut = juggernaut;
    this.mate = mate;
    this.avatar = avatar || {};
    this.weapon = WEAPONS[weapon] ? weapon : 'spray_limpa_vidros';
    // body.x/y/z = posição dos pés
    this.body = { x: 0, y: 0, z: 0, vy: 0, onGround: true };
    this.facing = 0; // rotação do boneco (a frente é +Z)
    this.alive = true;
    this.moving = false;
    this.walkT = Math.random() * 10;
    this.shootT = 0;
    this.shootMelee = false;
    this.deathT = 0;
    this.protectedT = 0;
    this.target = null; // para onde ir (só jogadores online)
    this.showHitboxes = false;
    this.build();
  }

  build() {
    if (this.group) { this.scene.remove(this.group); disposeTree(this.group); }
    const a = this.avatar;
    this.group = buildAvatar({
      colorHex: teamColorHex(this.team, a), pattern: a.pattern, outfit: a.outfit,
      hat: this.juggernaut ? 'coroa' : a.hat, back: a.back
    });
    if (this.juggernaut) this.group.scale.setScalar(1.6);
    this.rig = this.group.userData.rig;
    setHeldWeapon(this.group, this.weapon, a.weaponSkin || 'padrao');
    this.plate = namePlate(this.name, (TEAM_INFO[this.team] || TEAM_INFO.ffa).css, this.mate);
    this.plate.position.y = 2.38;
    this.shield = new THREE.Mesh(shieldGeometry, shieldMaterial);
    this.shield.position.y = 1.05;
    this.shield.visible = this.protectedT > 0;
    this.group.add(this.plate, this.shield);
    if (this.showHitboxes) setHitboxDebug(this.group, true);
    this.builtKey = `${this.team}|${this.mate}`;
    this.scene.add(this.group);
    this.sync();
  }

  setHitboxes(on) {
    this.showHitboxes = on;
    setHitboxDebug(this.group, on);
  }

  // Se estiver a meio da queda, o boneco novo só aparece quando reaparecer.
  setTeam(team, mate) {
    this.team = team;
    this.mate = mate;
    if (this.alive && this.builtKey !== `${team}|${mate}`) this.build();
  }

  setWeapon(key) {
    if (!WEAPONS[key] || key === this.weapon) return;
    this.weapon = key;
    setHeldWeapon(this.group, key, this.avatar.weaponSkin || 'padrao');
  }

  shoot(melee) {
    this.shootMelee = !!melee;
    this.shootT = melee ? MELEE_ANIM : SHOOT_ANIM;
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.moving = false;
    this.deathT = 0;
    this.protectedT = 0;
    this.shield.visible = false;
    this.plate.visible = false;
  }

  revive(x, y, z, facing) {
    if (this.builtKey !== `${this.team}|${this.mate}`) this.build();
    this.alive = true;
    Object.assign(this.body, { x, y, z, vy: 0, onGround: true });
    this.facing = facing;
    this.target = null;
    this.shootT = 0;
    this.protectedT = RULES.protectMs / 1000;
    this.group.visible = true;
    this.plate.visible = true;
    this.shield.visible = true;
    poseIdle(this.rig);
    this.sync();
  }

  hide() {
    this.alive = false;
    this.group.visible = false;
  }

  // Posição do bocal da arma na mão (de onde sai o traço da bala).
  muzzle() {
    const held = this.rig.held;
    const point = held && held.getObjectByName('muzzle');
    this.group.updateMatrixWorld(true);
    if (point) return point.getWorldPosition(new THREE.Vector3());
    return new THREE.Vector3(this.body.x, this.body.y + 1.3, this.body.z);
  }

  // Jogadores online: aproxima-se suavemente da última posição recebida.
  setTarget(pos, facing) {
    this.target = { x: pos.x, y: pos.y, z: pos.z, facing };
  }

  interpolate(dt) {
    const t = this.target;
    if (!t || !this.alive) return;
    const b = this.body;
    const dx = t.x - b.x, dy = t.y - b.y, dz = t.z - b.z;
    const k = Math.hypot(dx, dz) > 8 ? 1 : Math.min(1, dt * 12);
    this.moving = Math.hypot(dx, dz) > 0.06;
    b.onGround = Math.abs(dy) < 0.14;
    b.x += dx * k;
    b.y += dy * Math.min(1, dt * 16);
    b.z += dz * k;
    const turn = Math.atan2(Math.sin(t.facing - this.facing), Math.cos(t.facing - this.facing));
    this.facing += turn * Math.min(1, dt * 12);
  }

  sync() {
    this.group.position.set(this.body.x, this.body.y, this.body.z);
    this.group.rotation.y = this.facing;
  }

  animate(dt) {
    const rig = this.rig;
    if (!this.alive) {
      if (!this.group.visible) return;
      this.deathT += dt;
      poseDeath(rig, this.deathT / DEATH_ANIM);
      if (this.deathT > DEATH_ANIM + 0.5) this.group.visible = false;
      return;
    }
    this.walkT += dt;
    if (!this.body.onGround) poseJump(rig);
    else if (this.moving) poseWalk(rig, this.walkT, 1);
    else poseIdle(rig);
    if (this.shootT > 0) {
      this.shootT = Math.max(0, this.shootT - dt);
      const progress = 1 - this.shootT / (this.shootMelee ? MELEE_ANIM : SHOOT_ANIM);
      if (this.shootMelee) poseMelee(rig, progress);
      else poseShoot(rig, progress);
    }
    if (this.protectedT > 0) {
      this.protectedT -= dt;
      this.shield.visible = this.protectedT > 0;
      this.shield.rotation.y += dt * 2;
    }
    this.sync();
  }

  dispose() {
    this.scene.remove(this.group);
    disposeTree(this.group);
  }
}
