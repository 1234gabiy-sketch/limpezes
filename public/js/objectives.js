// O que se disputa em cada modo, desenhado em 3D: os sumos e os geradores do
// JuiceWars, a zona do Rei do Balde e a "maré de lixívia" dos modos sem respawn.
import * as THREE from 'three';
import { buildAvatar } from './avatar.js';
import { rotXZ, TEAM_ROTATION } from './mapdata.mjs';
import { rayBox } from './physics.mjs';
import { TEAM_IDS, TEAM_INFO, RULES } from './rules.mjs';
import { disposeTree } from './actors.js';

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...(extra || {}) });
const box = (w, h, d, material, x = 0, y = 0, z = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  return mesh;
};

function label(width = 256, height = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  return { sprite, ctx: canvas.getContext('2d'), texture, width, height };
}

function drawText(ctx, text, x, y, color, size = 28) {
  ctx.font = `bold ${size}px "Courier New", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#000';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// Pacote de sumo com palhinha, em cima do pedestal (y = 1).
function juiceCarton(team) {
  const color = TEAM_INFO[team].color;
  const main = lambert(color, { emissive: new THREE.Color(color).multiplyScalar(0.25) });
  const white = lambert(0xfdfdfd, { emissive: 0x222222 });
  const group = new THREE.Group();
  group.add(box(0.72, 0.9, 0.6, main, 0, 0.45, 0));
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.5, 0.28, 4), main);
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.83;
  roof.position.y = 1.04;
  group.add(roof);
  for (const z of [0.31, -0.31]) {
    group.add(box(0.56, 0.5, 0.02, white, 0, 0.42, z));
    const fruit = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 12), lambert(0xffa31a, { emissive: 0x442200 }));
    fruit.rotation.x = Math.PI / 2;
    fruit.position.set(0, 0.42, z * 1.05);
    group.add(fruit);
    group.add(box(0.1, 0.07, 0.02, lambert(0x2fae5a), 0.06, 0.6, z * 1.1));
  }
  const straw = box(0.07, 0.55, 0.07, white, 0.18, 1.25, 0);
  straw.rotation.z = -0.35;
  group.add(straw);
  group.add(box(0.072, 0.1, 0.072, lambert(0xd7263d), 0.215, 1.35, 0));
  return group;
}

export class Objectives {
  /**
   * @param {THREE.Scene} scene
   * @param {object} data   dados do mapa
   * @param {object} cfg    matchConfig
   * @param {string[]} teams equipas em jogo
   */
  constructor(scene, data, cfg, teams) {
    this.scene = scene;
    this.data = data;
    this.cfg = cfg;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.juices = new Map();
    this.gens = [];
    this.koth = null;
    this.zone = null;
    this.zoneTarget = 0;
    this.time = 0;
    if (cfg.mode === 'juicewars') this.buildJuiceWars(teams);
    if (cfg.mode === 'koth') this.buildKoth();
    if (cfg.zone) this.buildZone();
  }

  buildJuiceWars(teams) {
    for (const spot of this.data.juices) {
      const team = TEAM_IDS[spot.team];
      if (!teams.includes(team)) continue;
      const carton = juiceCarton(team);
      carton.position.set(spot.x, spot.y, spot.z);
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.85, 20), new THREE.MeshBasicMaterial({ color: TEAM_INFO[team].color }));
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(spot.x, spot.y + 0.02, spot.z);
      puddle.visible = false;
      const tag = label(256, 72);
      tag.sprite.scale.set(2.2, 0.62, 1);
      tag.sprite.position.set(spot.x, spot.y + 2.1, spot.z);
      this.root.add(carton, puddle, tag.sprite);
      const juice = { team, x: spot.x, y: spot.y, z: spot.z, hp: -1, carton, puddle, tag };
      this.juices.set(team, juice);
      this.setJuice(team, RULES.juiceHp);
    }

    const coin = new THREE.CylinderGeometry(0.2, 0.2, 0.07, 12);
    for (const spot of this.data.generators) {
      const gold = spot.team === null || spot.team === undefined;
      const material = lambert(gold ? 0xffd700 : 0xd9e2e8, { emissive: gold ? 0x664e00 : 0x222a30 });
      const coins = [];
      for (let i = 0; i < 8; i++) {
        const mesh = new THREE.Mesh(coin, material);
        mesh.position.set(spot.x + (i >= 4 ? 0.45 : -0.05), 0.1 + (i % 4) * 0.08, spot.z + (i >= 4 ? 0.2 : 0));
        mesh.visible = false;
        this.root.add(mesh);
        coins.push(mesh);
      }
      const icon = new THREE.Mesh(coin, material);
      icon.scale.setScalar(gold ? 2.2 : 1.3);
      icon.rotation.x = Math.PI / 2;
      icon.position.set(spot.x, gold ? 2.6 : 2, spot.z);
      this.root.add(icon);
      this.gens.push({ coins, icon, max: spot.max });
    }

    for (const spot of this.data.vendors) {
      const team = TEAM_IDS[spot.team];
      if (!teams.includes(team)) continue;
      const [x, z] = rotXZ(-30, 6.6, TEAM_ROTATION[spot.team]);
      const vendor = buildAvatar({ colorHex: 0xf4f9f9, outfit: 'avental', hat: 'nenhum', back: 'nada' });
      vendor.position.set(x, 0, z);
      vendor.rotation.y = Math.atan2(spot.x - x, spot.z - z);
      const tag = label(256, 64);
      drawText(tag.ctx, '🛒 LOJA', 128, 32, '#7dffb0', 34);
      tag.texture.needsUpdate = true;
      tag.sprite.scale.set(1.8, 0.45, 1);
      tag.sprite.position.set(x, 3.1, z);
      this.root.add(vendor, tag.sprite);
    }
  }

  setJuice(team, hp) {
    const juice = this.juices.get(team);
    if (!juice || juice.hp === hp) return;
    juice.hp = hp;
    const { ctx, texture, width, height } = juice.tag;
    ctx.clearRect(0, 0, width, height);
    drawText(ctx, hp > 0 ? `SUMO ${TEAM_INFO[team].label}` : 'ENTORNADO 💥', 128, 20, TEAM_INFO[team].css, 26);
    ctx.fillStyle = '#000';
    ctx.fillRect(28, 42, 200, 22);
    ctx.fillStyle = TEAM_INFO[team].css;
    ctx.fillRect(31, 45, 194 * Math.max(0, hp) / RULES.juiceHp, 16);
    texture.needsUpdate = true;
    const dead = hp <= 0;
    juice.puddle.visible = dead;
    juice.carton.rotation.z = dead ? Math.PI / 2 : 0;
    juice.carton.position.set(juice.x + (dead ? 0.5 : 0), juice.y + (dead ? 0.3 : 0), juice.z);
  }

  juiceAlive(team) {
    const juice = this.juices.get(team);
    return !!juice && juice.hp > 0;
  }

  juiceBox(juice) {
    return { x0: juice.x - 0.45, x1: juice.x + 0.45, y0: juice.y, y1: juice.y + 1.35, z0: juice.z - 0.45, z1: juice.z + 0.45 };
  }

  // O sumo inimigo que o raio atravessa primeiro.
  raycastJuices(origin, dir, maxDist, myTeam) {
    let best = null;
    for (const juice of this.juices.values()) {
      if (juice.team === myTeam || juice.hp <= 0) continue;
      const hit = rayBox(origin, dir, this.juiceBox(juice));
      if (hit && hit.dist <= maxDist && (!best || hit.dist < best.dist)) best = { team: juice.team, dist: hit.dist };
    }
    return best;
  }

  setGens(piles) {
    if (!piles) return;
    this.gens.forEach((g, i) => {
      const shown = Math.min(g.coins.length, piles[i] || 0);
      g.coins.forEach((coin, k) => { coin.visible = k < shown; });
    });
  }

  buildKoth() {
    const { x, z, r } = this.data.koth;
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const columnMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.22, r, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.09, z);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 7, 48, 1, true), columnMat);
    column.position.set(x, 3.5, z);
    this.root.add(ring, column);
    this.koth = { ringMat, columnMat };
  }

  setKothColor(color) {
    if (!this.koth) return;
    this.koth.ringMat.color.set(color);
    this.koth.columnMat.color.set(color);
  }

  buildZone() {
    const material = new THREE.MeshBasicMaterial({ color: 0xaefcd0, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
    this.zone = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 30, 72, 1, true), material);
    this.zoneRadius = this.zoneTarget = this.data.half * 1.45;
    this.zone.scale.set(this.zoneRadius, 1, this.zoneRadius);
    this.zone.position.y = 8;
    this.root.add(this.zone);
  }

  setZone(radius) { this.zoneTarget = radius; }

  update(dt) {
    this.time += dt;
    for (const g of this.gens) g.icon.rotation.z = this.time * 2;
    if (this.zone) {
      this.zoneRadius += (this.zoneTarget - this.zoneRadius) * Math.min(1, dt * 3);
      this.zone.scale.set(this.zoneRadius, 1, this.zoneRadius);
      this.zone.material.opacity = 0.18 + Math.sin(this.time * 3) * 0.05;
    }
  }

  dispose() {
    this.scene.remove(this.root);
    disposeTree(this.root);
  }
}
