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
    for (let i = -1; i <= 1; i++) addProp(i * 10, 14, 2, 3, 2); // sanitas gigantes (caixas)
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
