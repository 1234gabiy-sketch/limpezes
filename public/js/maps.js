// Desenha em 3D os mapas descritos em mapdata.mjs. Para mapas grandes andarem
// fluidos, as caixas do mesmo material juntam-se numa só malha.
import * as THREE from 'three';
import { getMapData, mapLabel, STATIC_MAPS } from './mapdata.mjs';
import { MAP_TEXTURES, pixelTexture, noisy, planks } from './textures.js';
import { TEAM_IDS, TEAM_INFO } from './rules.mjs';

export function getMapLabel(key) { return mapLabel(key); }
export function listMaps() { return STATIC_MAPS.map(key => ({ key, label: mapLabel(key) })); }

// Junta caixas numa só geometria. O UV vem das medidas no mundo, por isso a
// textura repete-se igual em paredes de qualquer tamanho.
function boxesGeometry(boxes, uvScale) {
  const pos = [], nor = [], uv = [], idx = [];
  const face = (verts, n, uvs) => {
    const start = pos.length / 3;
    verts.forEach(v => { pos.push(...v); nor.push(...n); });
    uvs.forEach(([u, v]) => uv.push(u * uvScale, v * uvScale));
    idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  for (const { x0, x1, y0, y1, z0, z1 } of boxes) {
    face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], [[-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]]);
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]);
    face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]]);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...(extra || {}) });

function makeMaterial(name, data) {
  const team = /^(team|floor|island)(\d)$/.exec(name);
  if (team) {
    const color = new THREE.Color(TEAM_INFO[TEAM_IDS[Number(team[2])]].color);
    if (team[1] === 'team') return lambert(color, { emissive: color.clone().multiplyScalar(0.22) });
    if (team[1] === 'floor') return lambert(color, { transparent: true, opacity: 0.32, depthWrite: false });
    return lambert(new THREE.Color(0x84c46a).lerp(color, 0.55));
  }
  const textures = MAP_TEXTURES[data.key];
  switch (name) {
    case 'wall': return lambert(0xffffff, { map: textures.wall() });
    case 'stall': return lambert(0x8fc3d6);
    case 'steel': return lambert(0x93a0a2, { map: noisy('#c9d2d2', '#b4bfbf', '#dde5e5') });
    case 'crate': return lambert(0xffffff, { map: planks() });
    case 'counter': return lambert(0xd9c9a8);
    case 'porcelain': return lambert(0xf4f8f8, { emissive: 0x141818 });
    case 'mirror': return lambert(0xbfe9ff, { emissive: 0x24485a });
    case 'water': return lambert(0x4fc3ff, { transparent: true, opacity: 0.5, depthWrite: false });
    case 'accent': return lambert(data.accent);
    case 'metal': return lambert(0x9aa6ad);
    case 'shelfBlock': return lambert(0xc2a774);
    case 'product0': return lambert(0xd7263d);
    case 'product1': return lambert(0x2e86de);
    case 'product2': return lambert(0xf4c430);
    case 'product3': return lambert(0x2fae5a);
    case 'fridge': return lambert(0xeaf3f5, { emissive: 0x1a2426 });
    case 'lamp': return new THREE.MeshBasicMaterial({ color: 0xffffff });
    case 'islandCenter': return lambert(0xdcc36a);
    case 'islandStep': return lambert(0x8cc96a);
    case 'dirt': return lambert(0xffffff, { map: noisy('#8a6a45', '#6f5335', '#a5835a') });
    case 'gold': return lambert(0xffd700, { emissive: 0x665000 });
    default: return lambert(0x999999);
  }
}

// Junta peças soltas (cilindros, esferas, caixas) numa malha por material.
function mergePieces(pieces) {
  const byMaterial = new Map();
  for (const { geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } of pieces) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    if (!byMaterial.has(mat)) byMaterial.set(mat, []);
    byMaterial.get(mat).push(g);
  }
  const group = new THREE.Group();
  for (const [mat, list] of byMaterial) {
    const merged = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const size = list[0].attributes[name].itemSize;
      const data = new Float32Array(list.reduce((n, g) => n + g.attributes[name].array.length, 0));
      let offset = 0;
      for (const g of list) { data.set(g.attributes[name].array, offset); offset += g.attributes[name].array.length; }
      merged.setAttribute(name, new THREE.BufferAttribute(data, size));
    }
    group.add(new THREE.Mesh(merged, mat));
  }
  return group;
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (top, bottom, h, seg = 14) => new THREE.CylinderGeometry(top, bottom, h, seg);
const ball = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);

// --- Móveis. A sanita, a prateleira e o fogão foram desenhados e validados no
// conector Everything_3D (OpenSCAD) e traduzidos para as mesmas primitivas.
const PROPS = {
  toilet() {
    const body = lambert(0xf2f5f5), tank = lambert(0xe3ebeb), button = lambert(0x9fb8b8);
    return [
      { geo: cyl(0.45, 0.52, 0.45, 16), mat: body, pos: [0, 0.225, 0] },
      { geo: ball(0.62), mat: body, pos: [0, 0.66, 0], scale: [1, 1, 0.85] },
      { geo: ball(0.65), mat: tank, pos: [0, 1.1, 0], scale: [1, 0.3, 0.85] },
      { geo: box(1.1, 1.0, 0.5), mat: tank, pos: [0, 1.48, -0.75] },
      { geo: box(1.2, 0.08, 0.6), mat: tank, pos: [0, 2.0, -0.75] },
      { geo: cyl(0.08, 0.08, 0.05, 12), mat: button, pos: [0, 1.98, -1.06], rot: [Math.PI / 2, 0, 0] }
    ];
  },
  shelf() {
    const post = lambert(0x8a7752), shelf = lambert(0xb89f6e);
    const cans = [0xd7263d, 0x2e86de, 0xf4c430].map(c => lambert(c));
    const W = 1.4, D = 0.5, H = 2.1, pieces = [];
    for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) {
      for (const z of [-D / 2 + 0.05, D / 2 - 0.05]) pieces.push({ geo: box(0.05, H, 0.05), mat: post, pos: [x, H / 2, z] });
    }
    [0.25, 0.85, 1.45, 1.95].forEach((y, row) => {
      pieces.push({ geo: box(W, 0.04, D), mat: shelf, pos: [0, y, 0] });
      if (!row) return;
      for (let i = 0; i < 6; i++) {
        pieces.push({ geo: cyl(0.045, 0.045, 0.11, 8), mat: cans[(row - 1) % 3], pos: [-W / 2 + (i + 0.5) * (W / 6), y + 0.07, 0] });
      }
    });
    return pieces;
  },
  stove() {
    const body = lambert(0x3a3f3f), door = lambert(0x1d1f1f), handle = lambert(0xc7d6d6);
    const burner = lambert(0x4e5858), knob = lambert(0xd7263d);
    const W = 1.8, D = 1.3, H = 1.0;
    const pieces = [
      { geo: box(W, H, D), mat: body, pos: [0, H / 2, 0] },
      { geo: box(W * 0.55, H * 0.55, 0.03), mat: door, pos: [0, H * 0.32, D / 2 + 0.015] },
      { geo: box(W * 0.45, 0.03, 0.04), mat: handle, pos: [0, H * 0.52, D / 2 + 0.03] }
    ];
    for (const x of [-W * 0.22, W * 0.22]) {
      for (const z of [-D * 0.22, D * 0.22]) {
        pieces.push({ geo: cyl(0.14, 0.14, 0.015), mat: burner, pos: [x, H + 0.01, z] });
        pieces.push({ geo: new THREE.TorusGeometry(0.1, 0.02, 6, 14), mat: burner, pos: [x, H + 0.03, z], rot: [Math.PI / 2, 0, 0] });
      }
    }
    for (const x of [-0.3, -0.1, 0.1, 0.3]) {
      pieces.push({ geo: cyl(0.03, 0.03, 0.03, 10), mat: knob, pos: [x * W, H * 0.25, D / 2 + 0.02], rot: [0, 0, Math.PI / 2] });
    }
    return pieces;
  },
  bottle() {
    const liquid = lambert(0x35c4a0), cap = lambert(0xf4f9f9), label = lambert(0xffd400);
    return [
      { geo: cyl(0.66, 0.68, 1.6, 16), mat: liquid, pos: [0, 0.8, 0] },
      { geo: cyl(0.3, 0.66, 0.35, 16), mat: liquid, pos: [0, 1.77, 0] },
      { geo: cyl(0.685, 0.695, 0.6, 16), mat: label, pos: [0, 0.8, 0] },
      { geo: cyl(0.28, 0.28, 0.2), mat: cap, pos: [0, 2.05, 0] },
      { geo: cyl(0.1, 0.1, 0.3, 8), mat: cap, pos: [0, 2.3, 0] },
      { geo: box(0.3, 0.14, 0.62), mat: cap, pos: [0, 2.5, 0.16] }
    ];
  },
  rolls() {
    const paper = lambert(0xfbfbfb, { emissive: 0x222222 }), core = lambert(0xb89b72);
    const pieces = [];
    for (const [x, y, z] of [[-0.45, 0.45, -0.4], [0.45, 0.45, -0.4], [0, 0.45, 0.42], [0, 1.35, 0]]) {
      pieces.push({ geo: cyl(0.45, 0.45, 0.9, 16), mat: paper, pos: [x, y, z] });
      pieces.push({ geo: cyl(0.16, 0.16, 0.92, 10), mat: core, pos: [x, y, z] });
    }
    pieces.push({ geo: box(0.5, 1.2, 0.02), mat: paper, pos: [0.2, 0.75, 0.88] });
    return pieces;
  },
  duck() {
    const yellow = lambert(0xffd83a, { emissive: 0x221800 }), orange = lambert(0xff8a1f), black = lambert(0x15181c);
    const white = lambert(0xffffff);
    return [
      { geo: ball(1), mat: yellow, pos: [0, 0.75, -0.05], scale: [1.15, 0.75, 1.3] },
      { geo: ball(0.6), mat: yellow, pos: [0, 1.62, 0.55] },
      { geo: box(0.5, 0.16, 0.36), mat: orange, pos: [0, 1.56, 1.2] },
      { geo: box(0.42, 0.08, 0.3), mat: orange, pos: [0, 1.43, 1.16] },
      { geo: ball(0.11, 8, 6), mat: white, pos: [-0.26, 1.82, 1.02] },
      { geo: ball(0.11, 8, 6), mat: white, pos: [0.26, 1.82, 1.02] },
      { geo: ball(0.055, 8, 6), mat: black, pos: [-0.27, 1.82, 1.12] },
      { geo: ball(0.055, 8, 6), mat: black, pos: [0.27, 1.82, 1.12] },
      { geo: ball(0.55, 10, 8), mat: yellow, pos: [-1.0, 0.85, -0.2], scale: [0.35, 0.65, 1.2] },
      { geo: ball(0.55, 10, 8), mat: yellow, pos: [1.0, 0.85, -0.2], scale: [0.35, 0.65, 1.2] },
      { geo: cyl(0, 0.35, 0.6, 8), mat: yellow, pos: [0, 1.15, -1.25], rot: [-0.7, 0, 0] }
    ];
  },
  pot() {
    const steel = lambert(0x8b969c), rim = lambert(0xc7d6d6), dark = lambert(0x2f363a), soup = lambert(0xd7503d);
    return [
      { geo: cyl(1.28, 1.18, 1.6, 20), mat: steel, pos: [0, 0.8, 0] },
      { geo: new THREE.TorusGeometry(1.28, 0.08, 6, 24), mat: rim, pos: [0, 1.6, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: cyl(1.2, 1.2, 0.04, 20), mat: soup, pos: [0, 1.6, 0] },
      { geo: box(0.35, 0.2, 0.8), mat: dark, pos: [-1.42, 1.25, 0] },
      { geo: box(0.35, 0.2, 0.8), mat: dark, pos: [1.42, 1.25, 0] },
      { geo: box(0.12, 1.4, 0.12), mat: rim, pos: [0.35, 2.05, 0.2], rot: [0.25, 0, -0.35] }
    ];
  }
};

/**
 * Constrói o mapa na cena. Devolve { data, group } (data = mapdata).
 */
export function buildMap(scene, key) {
  const data = getMapData(key);
  const group = new THREE.Group();
  group.name = 'mapa';
  const islands = data.voidY !== undefined;
  const size = data.half * 2;

  if (!islands) {
    const textures = MAP_TEXTURES[data.key];
    const floorTex = textures.floor();
    const ceilTex = textures.ceil();
    floorTex.repeat.set(size / 2, size / 2);
    ceilTex.repeat.set(size / 4, size / 4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), lambert(0xffffff, { map: floorTex }));
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(size, size), lambert(0xffffff, { map: ceilTex }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = data.ceiling;
    group.add(ceiling);
  }

  const byMaterial = new Map();
  for (const part of data.parts) {
    if (!byMaterial.has(part.mat)) byMaterial.set(part.mat, []);
    byMaterial.get(part.mat).push(part);
  }
  for (const [name, boxes] of byMaterial) {
    group.add(new THREE.Mesh(boxesGeometry(boxes, name === 'wall' ? 0.5 : 0.4), makeMaterial(name, data)));
  }

  // Cada tipo de móvel constrói-se uma vez e depois só se copia.
  const templates = new Map();
  for (const prop of data.props) {
    if (!templates.has(prop.type)) templates.set(prop.type, mergePieces(PROPS[prop.type]()));
    const copy = templates.get(prop.type).clone();
    copy.position.set(prop.x, 0, prop.z);
    copy.rotation.y = -prop.rot * Math.PI / 2;
    copy.scale.setScalar(prop.scale);
    group.add(copy);
  }

  if (islands) addClouds(group);

  group.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 0.65);
  sun.position.set(12, 22, 8);
  group.add(sun);
  if (islands) group.add(new THREE.HemisphereLight(0xcfeaff, 0x6a5a40, 0.35));

  scene.fog = new THREE.Fog(data.fog, islands ? 45 : 32, islands ? 160 : 112);
  scene.background = new THREE.Color(data.fog);
  scene.add(group);
  return { data, group };
}

// Nuvens de sabão por baixo das ilhas, para se perceber a altura da queda.
function addClouds(group) {
  const boxes = [];
  for (let i = 0; i < 90; i++) {
    const a = i * 2.39996, r = 8 + (i % 17) * 5;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, y = -16 - (i % 7) * 2;
    const w = 6 + (i % 5) * 2;
    boxes.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + 1, z0: z - w / 3, z1: z + w / 3 });
  }
  group.add(new THREE.Mesh(boxesGeometry(boxes, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.75 })));
}

// Bloco de esponja colocado por um jogador, na cor da equipa.
const blockGeometry = new THREE.BoxGeometry(1, 1, 1);
const blockMaterials = new Map();
export function createBlockMesh(team) {
  if (!blockMaterials.has(team)) {
    const base = new THREE.Color((TEAM_INFO[team] && TEAM_INFO[team].color) || 0xffe27a);
    const css = c => '#' + c.getHexString();
    const texture = pixelTexture((ctx, s) => {
      ctx.fillStyle = css(base); ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = css(base.clone().multiplyScalar(0.65));
      for (const [x, y] of [[2, 2], [9, 3], [5, 7], [12, 9], [3, 12], [8, 13], [13, 4]]) ctx.fillRect(x, y, 2, 2);
      ctx.fillRect(0, 0, s, 1); ctx.fillRect(0, 0, 1, s);
      ctx.fillStyle = css(base.clone().lerp(new THREE.Color(0xffffff), 0.35));
      ctx.fillRect(1, s - 1, s - 1, 1); ctx.fillRect(s - 1, 1, 1, s - 1);
    });
    blockMaterials.set(team, lambert(0xffffff, { map: texture }));
  }
  return new THREE.Mesh(blockGeometry, blockMaterials.get(team));
}

// Balcão do vendedor e anel da zona segura (loja do Solo).
export function buildShopStall(scene, zone) {
  const group = new THREE.Group();
  group.position.set(zone.x, 0, zone.z);
  const counter = new THREE.Mesh(box(2.2, 1.1, 0.9), lambert(0x3a6b4f));
  counter.position.set(0, 0.55, -1.1);
  const sign = new THREE.Mesh(box(1.6, 0.5, 0.1), lambert(0xf4c430, { emissive: 0x332200 }));
  sign.position.set(0, 2.1, -1.1);
  const post = new THREE.Mesh(box(0.12, 1.1, 0.12), lambert(0x5a4632));
  post.position.set(0, 1.5, -1.1);
  group.add(counter, sign, post);
  const flat = (geo, opacity, y) => {
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: 0x3dffa0, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false
    }));
    mesh.position.y = y;
    group.add(mesh);
  };
  flat(new THREE.RingGeometry(zone.radius - 0.12, zone.radius, 48), 0.55, 0.04);
  flat(new THREE.CircleGeometry(zone.radius, 48), 0.08, 0.03);
  scene.add(group);
  return group;
}
