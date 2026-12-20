// IA básica para o modo Solo: patrulha, persegue e dispara.
import * as THREE from 'three';
import { buildAvatar, SUIT_COLORS } from './avatar.js';

const BOT_NAMES = ['Zé da Limpeza', 'Dona Fátima', 'Sr. Alfacinha', 'Mestre Lixívia', 'Vassoura Vingativa', 'Capitão Esfrega'];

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
    const spawn = mapInfo.spawnPoints[idx % mapInfo.spawnPoints.length];
    this.mesh.position.set(spawn.x, 0, spawn.z);
    this.position = this.mesh.position;
    this.waypoint = this.pickWaypoint();
    scene.add(this.mesh);
  }

  pickWaypoint() {
    const b = this.mapInfo.bounds;
    return new THREE.Vector3((Math.random() * 2 - 1) * b, 0, (Math.random() * 2 - 1) * b);
  }

  takeDamage(dmg, onDeath) {
    if (!this.alive) return;
    this.health = Math.max(0, this.health - dmg);
    if (this.health <= 0) {
      this.alive = false;
      this.deaths++;
      this.mesh.visible = false;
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
  }

  update(dt, localPlayerPos, onShoot) {
    if (!this.alive) return;
    const distToPlayer = this.position.distanceTo(localPlayerPos);

    if (distToPlayer < this.visionRange) {
      this.state = 'chase';
    } else if (distToPlayer > this.visionRange * 1.4) {
      this.state = 'patrol';
    }

    if (this.state === 'patrol') {
      const dir = new THREE.Vector3().subVectors(this.waypoint, this.position);
      dir.y = 0;
      if (dir.length() < 1) {
        this.waypoint = this.pickWaypoint();
      } else {
        dir.normalize();
        this.position.addScaledVector(dir, this.speed * dt);
        this.mesh.rotation.y = Math.atan2(dir.x, dir.z);
      }
    } else if (this.state === 'chase') {
      const dir = new THREE.Vector3().subVectors(localPlayerPos, this.position);
      dir.y = 0;
      const dist = dir.length();
      dir.normalize();
      this.mesh.rotation.y = Math.atan2(dir.x, dir.z);

      if (dist > this.shootRange * 0.7) {
        this.position.addScaledVector(dir, this.speed * dt);
      }

      this.shootCooldown -= dt;
      if (dist < this.shootRange && this.shootCooldown <= 0) {
        this.shootCooldown = 0.9 + Math.random() * 0.6;
        const hit = Math.random() < 0.55; // bots não são snipers perfeitos
        if (onShoot) onShoot(this, hit, 8 + Math.random() * 10);
      }
    }

    const b = this.mapInfo.bounds;
    this.position.x = Math.max(-b, Math.min(b, this.position.x));
    this.position.z = Math.max(-b, Math.min(b, this.position.z));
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
