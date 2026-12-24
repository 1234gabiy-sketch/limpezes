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

const MAP_DEFS = {
  casa_banho: {
    label: 'Casa de Banho Gigante',
    floorTex: () => checker('#bfe8ec', '#9fd3d8'),
    wallTex: () => checker('#eaf7f8', '#cdeef0'),
    ceilTex: () => checker('#d8f2f3', '#c3e9ea'),
    fog: 0xcdeef0,
    accent: 0x2e86de,
    size: 42,
    layout: 'rooms',
    shopZone: { x: 17, z: -17, radius: 3 }
  },
  supermercado: {
    label: 'Supermercado Escorregadio',
    floorTex: () => checker('#e8e3c9', '#cfc79f'),
    wallTex: () => noisy('#d7d2bd', '#c2bca2', '#eee9d4'),
    ceilTex: () => checker('#f2f0df', '#e4e0c8'),
    fog: 0xe4e0c8,
    accent: 0xff8f1f,
    size: 48,
    layout: 'aisles',
    shopZone: { x: 20, z: 8, radius: 2.2 }
  },
  cozinha: {
    label: 'Cozinha Industrial',
    floorTex: () => checker('#c9d6d6', '#aebcbc'),
    wallTex: () => checker('#dfeaea', '#c7d6d6'),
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
