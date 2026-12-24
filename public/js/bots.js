// IA básica para o modo Solo: patrulha, persegue e dispara.
import * as THREE from 'three';
import { buildAvatar, SUIT_COLORS, poseIdle, poseWalk, poseShoot, poseDeath } from './avatar.js';

const SHOOT_ANIM_MS = 260;
const DEATH_ANIM_MS = 900;

const BOT_NAMES = ['Zé da Limpeza', 'Dona Fátima', 'Sr. Alfacinha', 'Mestre Lixívia', 'Vassoura Vingativa', 'Capitão Esfrega'];

// Interseção raio/caixa (AABB) pelo método das "fatias" - igual ao usado no
// motor principal (engine.js), copiado aqui para os bots poderem verificar
// se têm linha de vista livre antes de disparar (para não atirarem através
// de paredes).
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
    this.mesh = buildAvatar({ colorHex: color, outfit: 'colete', hat: 'nenhum' });
    this.rig = this.mesh.userData.rig;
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
   * @param {(attacker:Bot, target:object, hit:boolean, dmg:number) => void} onShoot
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

      if (dist > this.shootRange * 0.7) {
        this.position.addScaledVector(dir, this.speed * dt);
        this.isMoving = true;
      }

      this.shootCooldown -= dt;
      if (dist < this.shootRange && this.shootCooldown <= 0) {
        // Só dispara se tiver mesmo linha de vista livre - sem isto os bots
        // acertavam (ou pareciam acertar) em alvos do outro lado de paredes.
        const eyeFrom = this.position.clone(); eyeFrom.y += 0.95;
        const eyeTo = nearest.position.clone(); eyeTo.y += 0.95;
        if (hasLineOfSight(eyeFrom, eyeTo, walls)) {
          this.shootCooldown = 0.9 + Math.random() * 0.6;
          const hit = Math.random() < 0.55; // bots não são snipers perfeitos
          this.shootAnimUntil = performance.now() + SHOOT_ANIM_MS;
          if (onShoot) onShoot(this, nearest, hit, 8 + Math.random() * 10);
        }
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
