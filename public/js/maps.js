// Geração procedimental dos 3 mapas pixelados, com texturas NearestFilter (sem blur).
import * as THREE from 'three';

function pixelTexture(drawFn, size = 16) {
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function checker(c1, c2) {
  return pixelTexture((ctx, s) => {
    ctx.fillStyle = c1; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = c2;
    ctx.fillRect(0, 0, s / 2, s / 2);
    ctx.fillRect(s / 2, s / 2, s / 2, s / 2);
  });
}

function noisy(base, dark, light) {
  return pixelTexture((ctx, s) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < s * s * 0.25; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? dark : light;
      ctx.fillRect(Math.floor(Math.random() * s), Math.floor(Math.random() * s), 1, 1);
    }
  });
}

// Texturas pixel art de verdade (desenhadas com o conector Pixelwright, não
// placeholders proceduais): cada grelha é 16x16, um carácter por pixel,
// e "legend" mapeia o carácter para a cor hex. Isto substitui o checker de
// 2 cores por padrões de azulejo/chão com grout, scuffs e chapa metálica -
// continua tudo a renderizar como THREE.CanvasTexture (NearestFilter, 3D),
// não é nenhum "asset" externo a descarregar.
function tileTexture(rows, legend) {
  return pixelTexture((ctx, s) => {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const hex = legend[row[x]];
        if (!hex) continue;
        ctx.fillStyle = hex;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }, rows.length);
}

// --- Casa de Banho Gigante: azulejo cerâmico com grout ---
const CASA_BANHO_LEGEND = { C: '#729ca6', D: '#9fd3d8', E: '#cefdfb', V: '#2e5464', y: '#2e86de' };
const CASA_BANHO_FLOOR = [
  'VVVVVVVVVVVVVVVV', 'VEEEEEEEVEEEEEEE', 'VDDDDDDDVDDDDDDD', 'VDDDDDDDVDDDDDDD',
  'VDDDDDDDVDDDDDDD', 'VDDDDDDDVDDDDDDD', 'VDDDDDDDVDDDDDDD', 'VCCCCCCCVCCCCCCC',
  'VVVVVVVVVVVVVVVV', 'VEEEEEEEVEEEEEEE', 'VDDDDDDDVDDDDDDD', 'VDDDDDDDVDDDDDDD',
  'VDDDDDDDVDDDDDDD', 'VDDDDDDDVDDDDDDD', 'VDDDDDDDVDDDDDDD', 'VCCCCCCCVCCCCCCC'
];
const CASA_BANHO_WALL = [
  'yyyyyyyyyyyyyyyy', 'yEEEEEEEEEEEEEEy', 'yDDDDDDDDDDDDDDy', 'yDDDDDDDDDDDDDDy',
  'yDDDDDDDDDDDDDDy', 'yDDDDDDDDDDDDDDy', 'yDDDDDDDDDDDDDDy', 'yCCCCCCCCCCCCCCy',
  'yyyyyyyyyyyyyyyy', 'yEEEEEEEEEEEEEEy', 'yDDDDDDDDDDDDDDy', 'yDDDDDDDDDDDDDDy',
  'yDDDDDDDDDDDDDDy', 'yDDDDDDDDDDDDDDy', 'yDDDDDDDDDDDDDDy', 'yyyyyyyyyyyyyyyy'
];

// --- Supermercado Escorregadio: linóleo com manchas + painel bege ---
const SUPERMERCADO_LEGEND = { F: '#6e5f47', H: '#cfc79f', I: '#fcf2cf', J: '#615647', K: '#918773', L: '#c2bca2', M: '#f8f2da' };
const SUPERMERCADO_FLOOR = [
  'HHHHHHHHHHHHHHHH', 'HHHHHHHHHHHHHHHH', 'HHFFFHHHHHHHHHHH', 'HHFFFHHHHHHHHHHH',
  'HHHHHHHHHHHHHHHH', 'HHHHHHHHHHIIIHHH', 'HHHHHHHHHHIIIHHH', 'HHHHHHHHHHHHHHHH',
  'HHHHHHHHHHHHHHHH', 'HHHHHHFFFHHHHHHH', 'HHHHHHFFFHHHHHHH', 'HHHHHHHHHHHHHHHH',
  'HIIIHHHHHHHHHHHH', 'HIIIHHHHHHHHHHHH', 'HHHHHHHHHHHHHHHH', 'HHHHHHHHHHHHHHHH'
];
const SUPERMERCADO_WALL = [
  'JJJJJJJJJJJJJJJJ', 'JMMMMMMMMMMMMMMJ', 'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ',
  'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ',
  'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ',
  'JLLLLLLLLLLLLLLJ', 'JLLLLLLLLLLLLLLJ', 'JKKKKKKKKKKKKKKJ', 'JJJJJJJJJJJJJJJJ'
];

// --- Cozinha Industrial: chapa de aço diamantada + azulejo de parede ---
const COZINHA_LEGEND = { B: '#7d8888', H: '#aebcbc', S: '#4e5858', V: '#2e5464', C: '#646e6e', D: '#94a1a1', E: '#c7d6d6' };
const COZINHA_FLOOR = [
  'BHBSBHBSBHBSBHBS', 'HHSBHHSBHHSBHHSB', 'BSBHBSBHBSBHBSBH', 'SBHHSBHHSBHHSBHH',
  'BHBSBHBSBHBSBHBS', 'HHSBHHSBHHSBHHSB', 'BSBHBSBHBSBHBSBH', 'SBHHSBHHSBHHSBHH',
  'BHBSBHBSBHBSBHBS', 'HHSBHHSBHHSBHHSB', 'BSBHBSBHBSBHBSBH', 'SBHHSBHHSBHHSBHH',
  'BHBSBHBSBHBSBHBS', 'HHSBHHSBHHSBHHSB', 'BSBHBSBHBSBHBSBH', 'SBHHSBHHSBHHSBHH'
];
const COZINHA_WALL = [
  'VVVVVVVVVVVVVVVV', 'VEEEEEEEVDDDDDDD', 'VEEEEEEEVDDDDDDD', 'VEEEEEEEVDDDDDDD',
  'VEEEEEEEVDDDDDDD', 'VEEEEEEEVDDDDDDD', 'VEEEEEEEVDDDDDDD', 'VCCCCCCCVCCCCCCC',
  'VVVVVVVVVVVVVVVV', 'VDDDDDDDVEEEEEEE', 'VDDDDDDDVEEEEEEE', 'VDDDDDDDVEEEEEEE',
  'VDDDDDDDVEEEEEEE', 'VDDDDDDDVEEEEEEE', 'VDDDDDDDVEEEEEEE', 'VCCCCCCCVCCCCCCC'
];

const MAP_DEFS = {
  casa_banho: {
    label: 'Casa de Banho Gigante',
    floorTex: () => tileTexture(CASA_BANHO_FLOOR, CASA_BANHO_LEGEND),
    wallTex: () => tileTexture(CASA_BANHO_WALL, CASA_BANHO_LEGEND),
    ceilTex: () => tileTexture(CASA_BANHO_FLOOR, CASA_BANHO_LEGEND),
    fog: 0xcdeef0,
    accent: 0x2e86de,
    size: 42,
    layout: 'rooms',
    shopZone: { x: 17, z: -17, radius: 3 }
  },
  supermercado: {
    label: 'Supermercado Escorregadio',
    floorTex: () => tileTexture(SUPERMERCADO_FLOOR, SUPERMERCADO_LEGEND),
    wallTex: () => tileTexture(SUPERMERCADO_WALL, SUPERMERCADO_LEGEND),
    ceilTex: () => checker('#f2f0df', '#e4e0c8'),
    fog: 0xe4e0c8,
    accent: 0xff8f1f,
    size: 48,
    layout: 'aisles',
    shopZone: { x: 20, z: 8, radius: 2.2 }
  },
  cozinha: {
    label: 'Cozinha Industrial',
    floorTex: () => tileTexture(COZINHA_FLOOR, COZINHA_LEGEND),
    wallTex: () => tileTexture(COZINHA_WALL, COZINHA_LEGEND),
    ceilTex: () => noisy('#9aa6a6', '#828e8e', '#b2bebe'),
    fog: 0xb9c6c6,
    accent: 0xd7263d,
    size: 44,
    layout: 'grid',
    shopZone: { x: 0, z: 0, radius: 3.5 }
  }
};

export function getMapLabel(key) {
  return (MAP_DEFS[key] || MAP_DEFS.casa_banho).label;
}

export function listMaps() {
  return Object.entries(MAP_DEFS).map(([key, v]) => ({ key, label: v.label }));
}

// Constrói o balcão/vendedor e o anel no chão que marca a zona segura da loja
// (só usado no modo Solo). É tudo em cubos, para combinar com o resto do jogo.
function buildShopStall(scene, zone) {
  const group = new THREE.Group();
  group.position.set(zone.x, 0, zone.z);

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.1, 0.9),
    new THREE.MeshLambertMaterial({ color: 0x3a6b4f })
  );
  counter.position.set(0, 0.55, 0);
  group.add(counter);

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.5, 0.1),
    new THREE.MeshLambertMaterial({ color: 0xf4c430, emissive: 0x332200 })
  );
  sign.position.set(0, 2.1, 0);
  group.add(sign);

  const post = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1.1, 0.12),
    new THREE.MeshLambertMaterial({ color: 0x5a4632 })
  );
  post.position.set(0, 1.5, 0);
  group.add(post);

  // Anel luminoso no chão a marcar os limites da zona segura.
  const ringGeo = new THREE.RingGeometry(zone.radius - 0.12, zone.radius, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
    color: 0x3dffa0, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
  }));
  ring.position.set(0, 0.03, 0);
  group.add(ring);

  const fillGeo = new THREE.CircleGeometry(zone.radius, 48);
  fillGeo.rotateX(-Math.PI / 2);
  const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({
    color: 0x3dffa0, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false
  }));
  fill.position.set(0, 0.02, 0);
  group.add(fill);

  scene.add(group);
  return group;
}

// --- Props "a sério" desenhados e validados no conector Everything_3D (CAD
// paramétrico, não é Meshy nem engine 2D): a geometria em si (pedestal +
// esfera achatada da sanita, postes/tábuas/latas da prateleira, corpo +
// queimadores do fogão) foi modelada em OpenSCAD lá fora, o conector
// confirmou superfície fechada/volume válido/malha sem erros para as 3
// peças, e aqui está traduzida 1:1 para as mesmas primitivas em Three.js
// (o Everything_3D não devolve bytes de malha através da chamada da
// ferramenta, só um link; por isso não há um .glb para "importar" - a
// geometria validada é escrita diretamente, sem precisar de descarregar
// nada de fora).

function buildSanitaGigante(scene, walls, cx, cz) {
  const g = new THREE.Group();
  const matBody = new THREE.MeshLambertMaterial({ color: 0xf2f5f5 });
  const matTank = new THREE.MeshLambertMaterial({ color: 0xe3ebeb });
  const matBtn = new THREE.MeshLambertMaterial({ color: 0x9fb8b8 });

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 0.45, 16), matBody);
  pedestal.position.y = 0.225;
  g.add(pedestal);

  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), matBody);
  bowl.scale.set(1, 1, 0.85);
  bowl.position.y = 0.66;
  g.add(bowl);

  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 12), matTank);
  lid.scale.set(1, 0.3, 0.85);
  lid.position.y = 1.1;
  g.add(lid);

  const cistern = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.5), matTank);
  cistern.position.set(0, 1.48, -0.75);
  g.add(cistern);

  const cisternLid = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.6), matTank);
  cisternLid.position.set(0, 2.0, -0.75);
  g.add(cisternLid);

  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 12), matBtn);
  button.rotation.x = Math.PI / 2;
  button.position.set(0, 1.98, -1.06);
  g.add(button);

  g.position.set(cx, 0, cz);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  walls.push({
    min: new THREE.Vector3(cx - 0.75, 0, cz - 1.3),
    max: new THREE.Vector3(cx + 0.75, 2.05, cz + 0.75)
  });
}

function buildPrateleiraMercado(scene, walls, cx, cz) {
  const g = new THREE.Group();
  const matPost = new THREE.MeshLambertMaterial({ color: 0x8a7752 });
  const matShelf = new THREE.MeshLambertMaterial({ color: 0xb89f6e });
  const canColors = [0xd7263d, 0x2e86de, 0xf4c430];
  const W = 1.4, D = 0.5, H = 2.1;

  for (const sx of [-W / 2 + 0.05, W / 2 - 0.05]) {
    for (const sz of [-D / 2 + 0.05, D / 2 - 0.05]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, H, 0.05), matPost);
      post.position.set(sx, H / 2, sz);
      g.add(post);
    }
  }

  const shelfYs = [0.25, 0.85, 1.45, 1.95];
  for (const y of shelfYs) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(W, 0.04, D), matShelf);
    shelf.position.set(0, y, 0);
    g.add(shelf);
  }

  shelfYs.slice(1).forEach((y, rowIdx) => {
    const canMat = new THREE.MeshLambertMaterial({ color: canColors[rowIdx % canColors.length] });
    const n = 6;
    for (let i = 0; i < n; i++) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.11, 10), canMat);
      can.position.set(-W / 2 + (i + 0.5) * (W / n), y + 0.07, 0);
      g.add(can);
    }
  });

  g.position.set(cx, 0, cz);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  walls.push({
    min: new THREE.Vector3(cx - W / 2, 0, cz - D / 2),
    max: new THREE.Vector3(cx + W / 2, H, cz + D / 2)
  });
}

function buildFogaoIndustrial(scene, walls, cx, cz) {
  const g = new THREE.Group();
  const matBody = new THREE.MeshLambertMaterial({ color: 0x3a3f3f });
  const matDoor = new THREE.MeshLambertMaterial({ color: 0x1d1f1f });
  const matHandle = new THREE.MeshLambertMaterial({ color: 0xc7d6d6 });
  const matBurner = new THREE.MeshLambertMaterial({ color: 0x4e5858 });
  const matKnob = new THREE.MeshLambertMaterial({ color: 0xd7263d });
  const W = 1.8, D = 1.3, H = 1.0;

  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), matBody);
  body.position.set(0, H / 2, 0);
  g.add(body);

  const door = new THREE.Mesh(new THREE.BoxGeometry(W * 0.55, H * 0.55, 0.03), matDoor);
  door.position.set(0, H * 0.32, D / 2 + 0.015);
  g.add(door);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(W * 0.45, 0.03, 0.04), matHandle);
  handle.position.set(0, H * 0.32 + H * 0.2, D / 2 + 0.03);
  g.add(handle);

  for (const bx of [-W * 0.22, W * 0.22]) {
    for (const bz of [-D * 0.22, D * 0.22]) {
      const burner = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.015, 14), matBurner);
      burner.position.set(bx, H + 0.01, bz);
      g.add(burner);
      const grate = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 14), matBurner);
      grate.rotation.x = Math.PI / 2;
      grate.position.set(bx, H + 0.03, bz);
      g.add(grate);
    }
  }

  [-0.3, -0.1, 0.1, 0.3].forEach((kx) => {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), matKnob);
    knob.rotation.z = Math.PI / 2;
    knob.position.set(kx * W, H * 0.25, D / 2 + 0.02);
    g.add(knob);
  });

  g.position.set(cx, 0, cz);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  walls.push({
    min: new THREE.Vector3(cx - W / 2, 0, cz - D / 2),
    max: new THREE.Vector3(cx + W / 2, H + 0.05, cz + D / 2)
  });
}

/**
 * Constrói o mapa no scene e devolve
 * { walls: [{min,max}], spawnPoints: [Vector3], size, shopZone }
 * `opts.includeShop` (default false) liga o balcão/zona segura da loja -
 * só faz sentido no modo Solo, por isso o multijogador não o pede.
 */
export function buildMap(scene, key, opts = {}) {
  const def = MAP_DEFS[key] || MAP_DEFS.casa_banho;
  const size = def.size;
  const walls = [];
  const wallMat = new THREE.MeshLambertMaterial({ map: def.wallTex() });
  const floorMat = new THREE.MeshLambertMaterial({ map: def.floorTex() });
  const ceilMat = new THREE.MeshLambertMaterial({ map: def.ceilTex(), side: THREE.BackSide });

  floorMat.map.repeat.set(size / 2, size / 2);
  ceilMat.map.repeat.set(size / 2, size / 2);

  scene.fog = new THREE.Fog(def.fog, 18, 60);
  scene.background = new THREE.Color(def.fog);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(size, size), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 6;
  scene.add(ceiling);

  function addWall(cx, cz, w, d, h = 6) {
    const geo = new THREE.BoxGeometry(w, h, d);
    wallMat.map.repeat.set(Math.max(1, w / 2), Math.max(1, h / 2));
    const mesh = new THREE.Mesh(geo, wallMat.clone());
    mesh.position.set(cx, h / 2, cz);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    walls.push({
      min: new THREE.Vector3(cx - w / 2, 0, cz - d / 2),
      max: new THREE.Vector3(cx + w / 2, h, cz + d / 2)
    });
  }

  const half = size / 2;
  // Perímetro exterior
  addWall(0, -half, size, 1);
  addWall(0, half, size, 1);
  addWall(-half, 0, 1, size);
  addWall(half, 0, 1, size);

  const spawnPoints = [];
  const accentMat = new THREE.MeshLambertMaterial({ color: def.accent });

  function addProp(cx, cz, w, h, d, propMat) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), propMat || accentMat);
    mesh.position.set(cx, h / 2, cz);
    mesh.castShadow = true;
    scene.add(mesh);
    walls.push({
      min: new THREE.Vector3(cx - w / 2, 0, cz - d / 2),
      max: new THREE.Vector3(cx + w / 2, h, cz + d / 2)
    });
  }

  if (def.layout === 'rooms') {
    // Divisórias tipo cubículos de casa de banho gigante
    addWall(-8, 0, 1, 20, 4.5);
    addWall(8, 0, 1, 20, 4.5);
    addWall(0, 10, 16, 1, 4.5);
    addWall(0, -10, 16, 1, 4.5);
    for (let i = -1; i <= 1; i++) buildSanitaGigante(scene, walls, i * 10, 14); // sanitas gigantes a sério
    addProp(-14, -14, 4, 2.6, 2, accentMat);
    addProp(14, -14, 4, 2.6, 2, accentMat);
    // Nota: os pontos de spawn têm de ficar FORA das caixas de colisão acima
    // (props e divisórias) — nunca em cima ou dentro delas, senão o jogador
    // reaparece preso dentro de uma parede.
    spawnPoints.push(
      new THREE.Vector3(-14, 1.6, -8), new THREE.Vector3(14, 1.6, -8),
      new THREE.Vector3(-14, 1.6, 14), new THREE.Vector3(14, 1.6, 14),
      new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(0, 1.6, 16), new THREE.Vector3(0, 1.6, -16), new THREE.Vector3(16,1.6,0)
    );
  } else if (def.layout === 'aisles') {
    // Corredores de supermercado: prateleiras paralelas
    for (let i = -2; i <= 2; i++) {
      addProp(i * 7, 0, 1.4, 3.2, 26, accentMat);
    }
    addWall(0, 20, size - 4, 1, 4);
    addWall(0, -20, size - 4, 1, 4);
    buildPrateleiraMercado(scene, walls, -20, 8); // prateleira a sério, com latas
    buildPrateleiraMercado(scene, walls, 20, -14);
    // Pontos de spawn afastados das paredes internas (z=±20) e das prateleiras.
    spawnPoints.push(
      new THREE.Vector3(-20, 1.6, 16), new THREE.Vector3(20, 1.6, 16),
      new THREE.Vector3(-20, 1.6, -16), new THREE.Vector3(20, 1.6, -16),
      new THREE.Vector3(-20, 1.6, 0), new THREE.Vector3(20, 1.6, 0),
      new THREE.Vector3(0, 1.6, 16), new THREE.Vector3(0, 1.6, -16)
    );
  } else {
    // Grelha de ilhas de cozinha industrial
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        if (gx === 0 && gz === 0) continue;
        if (gx === 0 && gz === 1) { buildFogaoIndustrial(scene, walls, gx * 14, gz * 14); continue; } // fogão a sério
        addProp(gx * 14, gz * 14, 5, 2.4, 3, accentMat);
      }
    }
    spawnPoints.push(
      new THREE.Vector3(-18, 1.6, -18), new THREE.Vector3(18, 1.6, -18),
      new THREE.Vector3(-18, 1.6, 18), new THREE.Vector3(18, 1.6, 18),
      new THREE.Vector3(0, 1.6, 18), new THREE.Vector3(0, 1.6, -18),
      new THREE.Vector3(18, 1.6, 0), new THREE.Vector3(-18, 1.6, 0)
    );
  }

  // Luz ambiente + direcional suave (look pixel sem sombras duras demais)
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const dir = new THREE.DirectionalLight(0xffffff, 0.6);
  dir.position.set(10, 20, 10);
  scene.add(dir);

  let shopZone = null;
  if (opts.includeShop && def.shopZone) {
    shopZone = { ...def.shopZone };
    buildShopStall(scene, shopZone);
  }

  return { walls, spawnPoints, size, bounds: half - 1.2, shopZone };
}
