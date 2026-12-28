// IA básica para o modo Solo: patrulha, persegue e dispara.
import * as THREE from 'three';
import { buildAvatar, setHeldWeapon, SUIT_COLORS, PATTERNS, OUTFITS, HATS, BACKS, poseIdle, poseWalk, poseShoot, poseDeath } from './avatar.js';
import { WEAPON_SKINS } from './weapons.js';
import { rayAABB } from './hitbox.js';

const SHOOT_ANIM_MS = 260;
const DEATH_ANIM_MS = 900;

const BOT_NAMES = ['Zé da Limpeza', 'Dona Fátima', 'Sr. Alfacinha', 'Mestre Lixívia', 'Vassoura Vingativa', 'Capitão Esfrega'];

// Os bots usam a "arma normal" (.38): 5 acertos no corpo ou 2 na cabeça matam.
// Para continuar justo, acertam só parte das vezes e raramente na cabeça.
const BOT_HIT_CHANCE = 0.35;
const BOT_HEADSHOT_CHANCE = 0.1;

const pick = list => list[Math.floor(Math.random() * list.length)];

// Verifica se não há nenhuma parede entre dois pontos (linha de vista livre).
function hasLineOfSight(from, to, walls) {
  if (!walls || !walls.length) return true;
  const dir = new THREE.Vector3().subVectors(to, from);
  const dist = dir.length();
  if (dist < 1e-6) return true;
  dir.normalize();
  for (const wall of walls) {
    const t = rayAABB(from, dir, wall.min, wall.max);
    if (t !== null && t < dist - 0.1) return false;
  }
  return true;
}

export class Bot {
  constructor(scene, mapInfo, idx) {
    this.id = 'bot_' + idx;
    this.name = BOT_NAMES[idx % BOT_NAMES.length];
    this.mapInfo = mapInfo;
    this.health = 100;
    this.alive = true;
    this.kills = 0;
    this.deaths = 0;
    this.state = 'patrol';
    this.target = null;
    this.shootCooldown = 0;
    this.speed = 2.6 + Math.random() * 0.8;
    this.visionRange = 22;
    this.shootRange = 16;

    const color = SUIT_COLORS[idx % SUIT_COLORS.length].hex;
    // Cada bot veste-se à sorte, para se verem os acessórios todos em jogo.
    this.mesh = buildAvatar({
      colorHex: color, pattern: pick(PATTERNS), outfit: pick(OUTFITS), hat: pick(HATS), back: pick(BACKS)
    });
    this.rig = this.mesh.userData.rig;
    setHeldWeapon(this.mesh, 'spray_limpa_vidros', pick(Object.keys(WEAPON_SKINS)));
    const spawn = mapInfo.spawnPoints[idx % mapInfo.spawnPoints.length];
    this.mesh.position.set(spawn.x, 0, spawn.z);
    this.position = this.mesh.position;
    this.waypoint = this.pickWaypoint();
    this.isMoving = false;
    this.walkT = Math.random() * 10;
    this.shootAnimUntil = 0;
    this.deathAnimStart = 0;
    scene.add(this.mesh);
  }

  pickWaypoint() {
    const b = this.mapInfo.bounds;
    const zone = this.mapInfo.shopZone;
    for (let attempt = 0; attempt < 8; attempt++) {
      const p = new THREE.Vector3((Math.random() * 2 - 1) * b, 0, (Math.random() * 2 - 1) * b);
      // Evita escolher um ponto de patrulha dentro da zona segura da loja -
      // os bots não devem rondar lá dentro (é um refúgio para o jogador).
      if (!zone || Math.hypot(p.x - zone.x, p.z - zone.z) > zone.radius + 1.5) return p;
    }
    return new THREE.Vector3((Math.random() * 2 - 1) * b, 0, (Math.random() * 2 - 1) * b);
  }

  takeDamage(dmg, onDeath) {
    if (!this.alive) return;
    this.health = Math.max(0, this.health - dmg);
    if (this.health <= 0) {
      this.alive = false;
      this.deaths++;
      this.deathAnimStart = performance.now();
      if (onDeath) onDeath(this);
      setTimeout(() => this.respawn(), 3000);
    }
  }

  respawn() {
    const b = this.mapInfo.bounds;
    this.position.set((Math.random() * 2 - 1) * b, 0, (Math.random() * 2 - 1) * b);
    this.health = 100;
    this.alive = true;
    this.mesh.visible = true;
    poseIdle(this.rig);
  }

  /**
   * Modo FFA real: o bot persegue e dispara sobre o alvo vivo mais próximo
   * de entre TODOS os combatentes (o jogador local e os outros bots), nunca
   * só o jogador — por isso os bots também se devem matar uns aos outros.
   *
   * @param {number} dt
   * @param {Array<{id:string, position:THREE.Vector3, alive:boolean, isPlayer:boolean, ref?:Bot}>} targets
   * @param {Array<{min:THREE.Vector3, max:THREE.Vector3}>} walls paredes/props do mapa, para verificar linha de vista
   * @param {(attacker:Bot, target:object, hit:boolean, part:string) => void} onShoot
   */
  update(dt, targets, walls, onShoot) {
    if (!this.alive) {
      const elapsed = performance.now() - this.deathAnimStart;
      const progress = Math.min(1, elapsed / DEATH_ANIM_MS);
      poseDeath(this.rig, progress);
      if (progress >= 1) this.mesh.visible = false; // só desaparece depois de cair
      return;
    }

    let nearest = null;
    let nearestDist = Infinity;
    for (const t of targets) {
      if (t.id === this.id || !t.alive) continue;
      const d = this.position.distanceTo(t.position);
      if (d < nearestDist) { nearest = t; nearestDist = d; }
    }

    if (nearest && nearestDist < this.visionRange) {
      this.state = 'chase';
    } else if (!nearest || nearestDist > this.visionRange * 1.4) {
      this.state = 'patrol';
    }

    this.isMoving = false;

    if (this.state === 'patrol' || !nearest) {
      const dir = new THREE.Vector3().subVectors(this.waypoint, this.position);
      dir.y = 0;
      if (dir.length() < 1) {
        this.waypoint = this.pickWaypoint();
      } else {
        dir.normalize();
        this.position.addScaledVector(dir, this.speed * dt);
        this.mesh.rotation.y = Math.atan2(dir.x, dir.z);
        this.isMoving = true;
      }
    } else if (this.state === 'chase') {
      const dir = new THREE.Vector3().subVectors(nearest.position, this.position);
      dir.y = 0;
      const dist = dir.length();
      dir.normalize();
      this.mesh.rotation.y = Math.atan2(dir.x, dir.z);

      // Só dispara se tiver mesmo linha de vista livre - sem isto os bots
      // acertavam (ou pareciam acertar) em alvos do outro lado de paredes.
      const eyeFrom = this.position.clone(); eyeFrom.y += 1.5;
      // A posição do jogador já é à altura dos olhos; a dos bots é nos pés.
      const eyeTo = nearest.position.clone();
      if (!nearest.isPlayer) eyeTo.y += 1.5;
      const canSee = hasLineOfSight(eyeFrom, eyeTo, walls);

      // Perto mas sem ver o alvo: continua a andar, senão ficavam parados
      // atrás de uma prateleira para sempre.
      if (dist > this.shootRange * 0.7 || !canSee) {
        this.position.addScaledVector(dir, this.speed * dt);
        this.isMoving = true;
      }

      this.shootCooldown -= dt;
      if (canSee && dist < this.shootRange && this.shootCooldown <= 0) {
        this.shootCooldown = 0.9 + Math.random() * 0.6;
        const hit = Math.random() < BOT_HIT_CHANCE; // bots não são snipers perfeitos
        const part = Math.random() < BOT_HEADSHOT_CHANCE ? 'head' : 'torso';
        this.shootAnimUntil = performance.now() + SHOOT_ANIM_MS;
        if (onShoot) onShoot(this, nearest, hit, part);
      }
    }

    const b = this.mapInfo.bounds;
    this.position.x = Math.max(-b, Math.min(b, this.position.x));
    this.position.z = Math.max(-b, Math.min(b, this.position.z));

    // Animação: a disparar tem prioridade visual, depois andar, depois parado.
    this.walkT += dt;
    const now = performance.now();
    if (now < this.shootAnimUntil) {
      poseShoot(this.rig, 1 - (this.shootAnimUntil - now) / SHOOT_ANIM_MS);
    } else if (this.isMoving) {
      poseWalk(this.rig, this.walkT, this.speed / 2.6);
    } else {
      poseIdle(this.rig);
    }
  }

  destroy(scene) {
    scene.remove(this.mesh);
  }
}

export function createBots(scene, mapInfo, count = 5) {
  const bots = [];
  for (let i = 0; i < count; i++) bots.push(new Bot(scene, mapInfo, i));
  return bots;
}
