// Construção do avatar "Among Us" 100% em cubos (voxel/blocos): corpo, visor,
// pernas (2) e mochila são cada um o seu próprio cubo, montados num rig
// animável (pernas e braços têm um "pivot" de anca/ombro para poderem
// balançar ao andar, saltar, disparar ou morrer).
import * as THREE from 'three';
import { buildWeaponModel } from './weapons.js';

export const SUIT_COLORS = [
  { id: 'vermelho', hex: 0xd7263d },
  { id: 'azul', hex: 0x2e86de },
  { id: 'verde', hex: 0x2fae5a },
  { id: 'amarelo', hex: 0xf4d93d },
  { id: 'laranja', hex: 0xf47b20 },
  { id: 'rosa', hex: 0xff8fd6 },
  { id: 'roxo', hex: 0x7b5ce0 },
  { id: 'preto', hex: 0x2b2b2b },
  { id: 'branco', hex: 0xf0f0f0 },
  { id: 'ciano', hex: 0x4fd8e8 },
  { id: 'castanho', hex: 0x8a5a3a },
  { id: 'lima', hex: 0xb6e847 }
];

// Catálogo de personalização: id -> nome mostrado no editor.
export const PATTERN_LABELS = {
  liso: 'Liso', riscas: 'Riscas', bolhas: 'Bolhas de Sabão', xadrez: 'Xadrez', camuflagem: 'Camuflagem',
  estrelas: 'Noite Estrelada', zebra: 'Zebra', arco_iris: 'Arco-Íris', ouro: 'Ouro Maciço'
};
export const OUTFIT_LABELS = {
  nenhum: 'Nenhum', avental: 'Avental', gala: 'Fato de Gala', colete: 'Colete Tático', gravata: 'Gravata',
  cachecol: 'Cachecol', refletor: 'Colete Refletor', ferramentas: 'Cinto de Ferramentas', super: 'Super Limpador'
};
export const HAT_LABELS = {
  nenhum: 'Nenhum', mascara_gas: 'Máscara de Gás', luva_cabeca: 'Luva na Cabeça', coroa: 'Coroa', oculos: 'Óculos Escuros',
  balde: 'Balde', chef: 'Chapéu de Chef', pato: 'Pato de Borracha', cartola: 'Cartola', bone: 'Boné',
  auriculares: 'Auscultadores', aureola: 'Auréola', chifres: 'Chifres', bigode: 'Bigode'
};
export const BACK_LABELS = { mochila: 'Mochila', capa: 'Capa', asas: 'Asas', jetpack: 'Jetpack', nada: 'Nada' };

export const PATTERNS = Object.keys(PATTERN_LABELS);
export const OUTFITS = Object.keys(OUTFIT_LABELS);
export const HATS = Object.keys(HAT_LABELS);
export const BACKS = Object.keys(BACK_LABELS);

// Medidas do rig (em unidades do mundo). O visor fica à altura dos olhos do
// jogador (1.7), para a câmara em 1ª pessoa estar mesmo "na cabeça" do boneco.
export const EYE_HEIGHT = 1.7;
const LEG_PIVOT_Y = 0.64;
const LEG_SIZE = { w: 0.22, d: 0.26 };
const LEG_X = 0.15;
const TORSO_BOTTOM = 0.62;
const TORSO_TOP = 1.8;
const BODY_SIZE = { w: 0.62, d: 0.42 };
const BODY_H = TORSO_TOP - TORSO_BOTTOM;
const BODY_CENTER_Y = TORSO_BOTTOM + BODY_H / 2;
const VISOR_Y = 1.64;
const HEAD_TOP_Y = TORSO_TOP + 0.18;
const ARM_PIVOT_Y = 1.36;
const ARM_LEN = 0.62;
const ARM_SIZE = { w: 0.17, d: 0.19 };
const BOOT_COLOR = 0x2a2d34;
const FRONT_Z = BODY_SIZE.d / 2;

function boxMesh(w, h, d, color, opts) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, ...(opts || {}) }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// --- Textura de tecido do fato, desenhada no conector Pixelwright --------
// Padrão de tecido cinzento (textura/entrelaçado + costura central) feito no
// estúdio pixel art e copiado para aqui como grelha de carateres - depois
// tingido (multiply) com a cor do fato escolhida no editor, para que os 12
// tons continuem todos a funcionar com a mesma textura desenhada à mão em
// vez de cubos lisos de cor sólida.
const SUIT_FABRIC_ROWS = [
  'Z010Z01YY010Z010',
  '010Z010Z010Z010Z',
  '10Z010ZYY0Z010Z0',
  '0Z010Z010Z010Z01'
];
const SUIT_FABRIC_LEGEND = { '0': '#c4c4c4', '1': '#dcdcdc', Y: '#8a8a8a', Z: '#a8a8a8' };
const suitTextureCache = new Map();

// Pontos "aleatórios" mas sempre iguais (para os padrões não mudarem).
const noise = (x, y) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;

// Cor (com transparência) que cada padrão pinta por cima do pixel (x, y), ou null.
const PATTERN_PAINT = {
  riscas: (x, y) => ((x + y) % 8 < 3 ? 'rgba(255,255,255,0.55)' : null),
  bolhas: (x, y) => {
    for (const [cx, cy, r] of [[3, 3, 2.3], [11, 6, 2.8], [5, 12, 1.8], [13, 13, 1.6]]) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r) return d > r - 1 || (x < cx && y < cy) ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.3)';
    }
    return null;
  },
  xadrez: (x, y) => (((x >> 2) + (y >> 2)) % 2 ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.18)'),
  camuflagem: (x, y) => {
    const n = noise((x + (y >> 2)) >> 2, (y + (x >> 3)) >> 2);
    return n < 0.33 ? 'rgba(0,0,0,0.5)' : n < 0.55 ? 'rgba(190,170,90,0.55)' : null;
  },
  estrelas: (x, y) => {
    if ((x * 7 + y * 13) % 41 === 0) return '#ffffff';
    if ((x * 5 + y * 3) % 47 === 7) return '#ffd86b';
    return 'rgba(12,8,45,0.6)';
  },
  zebra: (x, y) => (Math.floor((x + Math.sin(y * 0.8) * 2 + 32) / 3) % 2 ? 'rgba(10,10,10,0.82)' : null),
  arco_iris: (x, y) => ['#e8413c', '#f47b20', '#f4d93d', '#2fae5a', '#2e86de', '#7b5ce0'][Math.min(5, Math.floor(y / 2.7))],
  ouro: (x, y) => ((x + y) % 11 === 0 ? '#fff6b0' : ((x * 3 + y) % 7 < 3 ? '#e0a800' : '#ffcf1f'))
};

function buildSuitTexture(colorHex, pattern = 'liso') {
  const key = colorHex + '|' + pattern;
  const cached = suitTextureCache.get(key);
  if (cached) return cached;

  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < size; y++) {
    const row = SUIT_FABRIC_ROWS[y % SUIT_FABRIC_ROWS.length];
    for (let x = 0; x < size; x++) {
      ctx.fillStyle = SUIT_FABRIC_LEGEND[row[x]];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // "multiply" preserva as sombras e a costura do tecido cinzento, só muda
  // o tom base - assim a mesma textura serve para as 12 cores do editor.
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#' + new THREE.Color(colorHex).getHexString();
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const paint = PATTERN_PAINT[pattern];
  if (paint) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const color = paint(x, y);
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  suitTextureCache.set(key, tex);
  return tex;
}

function fabricMesh(w, h, d, colorHex, pattern) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ map: buildSuitTexture(colorHex, pattern) }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Material do tecido do fato, para as mangas dos braços em 1ª pessoa.
export function suitSleeveMaterial(colorHex, pattern) {
  return new THREE.MeshLambertMaterial({ map: buildSuitTexture(shade(colorHex, -0.06), pattern) });
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  hsl.l = Math.max(0, Math.min(1, hsl.l + amt));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return c.getHex();
}

function addBox(parent, w, h, d, color, x, y, z, opts) {
  const mesh = boxMesh(w, h, d, color, opts);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Perna: coxa/canela em tecido + bota. Tudo pendurado no pivot da anca.
function makeLeg(color, sideX, z = 0, pattern) {
  const pivot = new THREE.Group();
  pivot.position.set(sideX, LEG_PIVOT_Y, z);
  const leg = fabricMesh(LEG_SIZE.w, LEG_PIVOT_Y - 0.14, LEG_SIZE.d, color, pattern);
  leg.position.y = -(LEG_PIVOT_Y - 0.14) / 2;
  pivot.add(leg);
  addBox(pivot, 0.24, 0.05, 0.28, 0x15171b, 0, -LEG_PIVOT_Y + 0.165, 0); // cano da bota
  addBox(pivot, 0.24, 0.14, 0.36, BOOT_COLOR, 0, -LEG_PIVOT_Y + 0.07, 0.05); // bota
  return pivot;
}

// Braço: manga em tecido + luva.
function makeArm(color, sideX, pattern) {
  const pivot = new THREE.Group();
  pivot.position.set(sideX, ARM_PIVOT_Y, 0);
  const sleeve = fabricMesh(ARM_SIZE.w, ARM_LEN - 0.14, ARM_SIZE.d, color, pattern);
  sleeve.position.y = -(ARM_LEN - 0.14) / 2;
  pivot.add(sleeve);
  addBox(pivot, 0.19, 0.05, 0.21, 0xdfe6ea, 0, -ARM_LEN + 0.15, 0); // punho
  addBox(pivot, 0.18, 0.14, 0.2, BOOT_COLOR, 0, -ARM_LEN + 0.06, 0.01); // luva
  return pivot;
}

function addBackItem(hips, back, colorHex) {
  const z = -(FRONT_Z + 0.1);
  if (back === 'mochila') {
    addBox(hips, 0.44, 0.6, 0.2, shade(colorHex, -0.22), 0, 1.18, z);
    addBox(hips, 0.36, 0.08, 0.16, shade(colorHex, -0.32), 0, 1.52, z + 0.01);
    addBox(hips, 0.08, 0.34, 0.08, 0xd8dee3, 0.27, 1.22, z - 0.02);
  } else if (back === 'capa') {
    addBox(hips, 0.5, 0.07, 0.05, 0xf2c94c, 0, 1.45, -(FRONT_Z + 0.02));
    const cape = addBox(hips, 0.56, 1.06, 0.035, 0xc0392b, 0, 0.93, -(FRONT_Z + 0.09));
    cape.rotation.x = 0.09;
    addBox(cape, 0.56, 0.05, 0.04, 0x8f1f2d, 0, -0.5, 0);
  } else if (back === 'asas') {
    for (const side of [-1, 1]) {
      for (const [w, h, x, y, tilt] of [[0.34, 0.17, 0.4, 1.42, 0.55], [0.36, 0.14, 0.48, 1.26, 0.25], [0.28, 0.12, 0.46, 1.11, -0.05]]) {
        const feather = addBox(hips, w, h, 0.045, 0xf4f9f9, side * x, y, -(FRONT_Z + 0.06), { emissive: 0x333a40 });
        feather.rotation.z = side * tilt;
      }
    }
  } else if (back === 'jetpack') {
    for (const x of [-0.12, 0.12]) {
      addBox(hips, 0.18, 0.52, 0.18, 0xaab4bd, x, 1.18, z);
      addBox(hips, 0.14, 0.07, 0.14, 0xd7263d, x, 1.47, z);
      addBox(hips, 0.12, 0.08, 0.12, 0x33363d, x, 0.88, z);
      addBox(hips, 0.08, 0.1, 0.08, 0xffa41f, x, 0.8, z, { emissive: 0xaa5500 });
    }
    addBox(hips, 0.08, 0.08, 0.1, 0x33363d, 0, 1.2, z);
  }
}

function addExtraOutfit(hips, outfit) {
  const f = FRONT_Z;
  const w = BODY_SIZE.w, d = BODY_SIZE.d;
  if (outfit === 'gravata') {
    addBox(hips, 0.24, 0.08, 0.03, 0xf4f4f4, 0, 1.43, f + 0.02);
    addBox(hips, 0.08, 0.08, 0.04, 0x8f1f2d, 0, 1.4, f + 0.035);
    addBox(hips, 0.1, 0.38, 0.025, 0xd7263d, 0, 1.17, f + 0.025);
    addBox(hips, 0.07, 0.07, 0.025, 0xd7263d, 0, 0.98, f + 0.025).rotation.z = Math.PI / 4;
  } else if (outfit === 'cachecol') {
    addBox(hips, w + 0.07, 0.11, d + 0.07, 0xf47b20, 0, 1.43, 0);
    addBox(hips, 0.14, 0.34, 0.05, 0xf47b20, 0.14, 1.22, f + 0.05);
    addBox(hips, 0.15, 0.05, 0.055, 0xf4f4f4, 0.14, 1.11, f + 0.05);
    addBox(hips, 0.15, 0.05, 0.055, 0xf4f4f4, 0.14, 1.27, f + 0.05);
  } else if (outfit === 'refletor') {
    addBox(hips, w + 0.04, 0.56, d + 0.04, 0xd9ff2e, 0, 1.12, 0);
    for (const y of [1.0, 1.22]) addBox(hips, w + 0.055, 0.055, d + 0.055, 0xdfe6ea, 0, y, 0, { emissive: 0x555a60 });
  } else if (outfit === 'ferramentas') {
    addBox(hips, w + 0.07, 0.13, d + 0.07, 0x7a4f2a, 0, 0.8, 0);
    addBox(hips, 0.15, 0.18, 0.08, 0x8a5a34, -0.18, 0.72, f + 0.06);
    addBox(hips, 0.04, 0.2, 0.04, 0xc9a876, 0.1, 0.72, f + 0.07); // martelo
    addBox(hips, 0.13, 0.05, 0.06, 0x6d7680, 0.1, 0.84, f + 0.07);
    addBox(hips, 0.08, 0.16, 0.07, 0x3fa9f5, 0.23, 0.75, f + 0.06); // frasco
  } else if (outfit === 'super') {
    addBox(hips, 0.26, 0.26, 0.025, 0xffd400, 0, 1.17, f + 0.015).rotation.z = Math.PI / 4;
    addBox(hips, 0.06, 0.2, 0.03, 0xd7263d, -0.05, 1.18, f + 0.03); // "L" de Limpeza
    addBox(hips, 0.15, 0.055, 0.03, 0xd7263d, -0.005, 1.1, f + 0.03);
    addBox(hips, w + 0.035, 0.09, d + 0.035, 0xd7263d, 0, 0.78, 0);
  }
}

function addExtraHat(hips, hat) {
  const top = HEAD_TOP_Y, f = FRONT_Z;
  if (hat === 'balde') {
    addBox(hips, 0.52, 0.05, 0.42, 0x6d7680, 0, top - 0.04, 0);
    addBox(hips, 0.45, 0.24, 0.35, 0x9aa4ad, 0, top + 0.09, 0);
    addBox(hips, 0.46, 0.03, 0.36, 0x6d7680, 0, top + 0.14, 0);
    addBox(hips, 0.5, 0.025, 0.025, 0x33363d, 0, top + 0.03, 0.22);
  } else if (hat === 'chef') {
    addBox(hips, 0.38, 0.12, 0.28, 0xf4f4f4, 0, top + 0.04, 0);
    addBox(hips, 0.48, 0.18, 0.36, 0xffffff, 0, top + 0.18, 0, { emissive: 0x222222 });
    addBox(hips, 0.34, 0.08, 0.26, 0xffffff, 0, top + 0.3, 0, { emissive: 0x222222 });
  } else if (hat === 'pato') {
    addBox(hips, 0.2, 0.12, 0.25, 0xffd400, 0, top + 0.06, -0.01);
    addBox(hips, 0.13, 0.12, 0.12, 0xffd400, 0, top + 0.17, 0.08);
    addBox(hips, 0.09, 0.04, 0.07, 0xf47b20, 0, top + 0.15, 0.17);
    for (const x of [-0.04, 0.04]) addBox(hips, 0.025, 0.025, 0.012, 0x111111, x, top + 0.2, 0.142);
    addBox(hips, 0.08, 0.06, 0.06, 0xffd400, 0, top + 0.14, -0.14);
  } else if (hat === 'cartola') {
    addBox(hips, 0.5, 0.045, 0.4, 0x17171c, 0, top + 0.02, 0);
    addBox(hips, 0.3, 0.3, 0.26, 0x1f1f26, 0, top + 0.19, 0);
    addBox(hips, 0.315, 0.06, 0.275, 0xd7263d, 0, top + 0.08, 0);
  } else if (hat === 'bone') {
    addBox(hips, 0.44, 0.11, 0.34, 0xd7263d, 0, top + 0.035, 0);
    addBox(hips, 0.32, 0.03, 0.2, 0xa81e30, 0, top + 0.0, 0.26);
    addBox(hips, 0.07, 0.035, 0.07, 0xf4f4f4, 0, top + 0.1, 0);
  } else if (hat === 'auriculares') {
    addBox(hips, 0.72, 0.05, 0.08, 0x23262d, 0, top + 0.015, 0);
    for (const x of [-0.355, 0.355]) {
      addBox(hips, 0.035, 0.34, 0.06, 0x23262d, x, top - 0.15, 0);
      addBox(hips, 0.09, 0.2, 0.17, 0xd7263d, x * 1.02, VISOR_Y, 0);
    }
  } else if (hat === 'aureola') {
    const glow = { emissive: 0x997a00 };
    for (const z of [-0.15, 0.15]) addBox(hips, 0.36, 0.035, 0.045, 0xffe45e, 0, top + 0.2, z, glow);
    for (const x of [-0.18, 0.18]) addBox(hips, 0.045, 0.035, 0.3, 0xffe45e, x, top + 0.2, 0, glow);
  } else if (hat === 'chifres') {
    for (const side of [-1, 1]) {
      addBox(hips, 0.09, 0.13, 0.09, 0xd7263d, side * 0.16, top + 0.05, 0).rotation.z = -side * 0.3;
      addBox(hips, 0.055, 0.1, 0.055, 0xa81e30, side * 0.2, top + 0.15, 0).rotation.z = -side * 0.6;
    }
  } else if (hat === 'bigode') {
    for (const side of [-1, 1]) {
      addBox(hips, 0.14, 0.06, 0.045, 0x4a2c14, side * 0.07, VISOR_Y - 0.2, f + 0.03);
      addBox(hips, 0.08, 0.045, 0.045, 0x4a2c14, side * 0.16, VISOR_Y - 0.235, f + 0.03);
    }
  }
}

/**
 * Constrói o avatar completo, 100% em cubos, como um THREE.Group.
 * options: { colorHex, pattern, outfit, hat, back }
 *
 * O grupo devolvido pode ser usado exatamente como antes (scene.add, position,
 * rotation.y, scale, visible...). Para animar, usa `group.userData.rig`, que
 * expõe os sub-grupos posáveis: { hips, legL, legR, armL, armR }.
 */
export function buildAvatar(options = {}) {
  const colorHex = options.colorHex ?? 0x2e86de;
  const outfit = options.outfit || 'nenhum';
  const hat = options.hat || 'nenhum';
  const pattern = options.pattern || 'liso';
  const back = options.back || 'mochila';
  // Valores de sombra mais suaves do que antes: agora a textura de tecido
  // (fabricMesh) já traz o seu próprio contraste de sombra/costura - escurecer
  // demais aqui por cima deixava as pernas quase pretas depois do "multiply".
  const legColor = shade(colorHex, -0.15);
  const armColor = shade(colorHex, -0.06);

  const root = new THREE.Group();
  root.name = 'avatar';

  // "hips" é o nó que sobe/desce ligeiramente durante o andar (bob) e que
  // roda para a frente na animação de morte.
  const hips = new THREE.Group();
  root.add(hips);

  // --- Pernas com botas ---
  const legL = makeLeg(legColor, -LEG_X, 0, pattern);
  const legR = makeLeg(legColor, LEG_X, 0, pattern);
  hips.add(legL, legR);

  // --- Corpo: o cubo do torso + dois degraus em cima para arredondar o topo ---
  const bodyMesh = fabricMesh(BODY_SIZE.w, BODY_H, BODY_SIZE.d, colorHex, pattern);
  bodyMesh.position.set(0, BODY_CENTER_Y, 0);
  hips.add(bodyMesh);
  for (const [w, h, d, y] of [[0.54, 0.11, 0.36, TORSO_TOP + 0.055], [0.4, 0.07, 0.26, TORSO_TOP + 0.145]]) {
    const cap = fabricMesh(w, h, d, colorHex, pattern);
    cap.position.set(0, y, 0);
    hips.add(cap);
  }
  // Cinto com fivela
  addBox(hips, BODY_SIZE.w + 0.03, 0.09, BODY_SIZE.d + 0.03, 0x33363d, 0, 0.78, 0);
  addBox(hips, 0.11, 0.07, 0.03, 0xf2c94c, 0, 0.78, FRONT_Z + 0.025);

  // --- Braços com luvas ---
  const armL = makeArm(armColor, -(BODY_SIZE.w / 2 + 0.09), pattern);
  const armR = makeArm(armColor, BODY_SIZE.w / 2 + 0.09, pattern);
  hips.add(armL, armR);

  // --- Visor: moldura + vidro + reflexo (eixo local +Z = frente) ---
  addBox(hips, 0.5, 0.3, 0.06, 0x23303a, 0, VISOR_Y, FRONT_Z + 0.03);
  const visorMesh = addBox(hips, 0.42, 0.22, 0.06, 0x8fdcf5, 0, VISOR_Y, FRONT_Z + 0.06, { emissive: 0x114455 });
  addBox(hips, 0.17, 0.06, 0.02, 0xf4fdff, 0.08, VISOR_Y + 0.055, FRONT_Z + 0.095, { emissive: 0x668899 });

  // --- Costas: mochila, capa, asas, jetpack ou nada ---
  addBackItem(hips, back, colorHex);

  // --- Roupa opcional (cubos extra sobre o corpo) ---
  if (outfit === 'avental') {
    addBox(hips, 0.48, 0.72, 0.05, 0xf4f4f4, 0, 0.98, FRONT_Z + 0.025);
    addBox(hips, 0.24, 0.16, 0.03, 0xd5d9dd, 0, 0.92, FRONT_Z + 0.06);
  } else if (outfit === 'gala') {
    addBox(hips, 0.52, 0.6, 0.05, 0x151518, 0, 1.14, FRONT_Z + 0.02);
    addBox(hips, 0.14, 0.5, 0.02, 0xf4f4f4, 0, 1.17, FRONT_Z + 0.055);
    addBox(hips, 0.18, 0.09, 0.04, 0x8f1f2d, 0, 1.43, FRONT_Z + 0.07);
  } else if (outfit === 'colete') {
    addBox(hips, BODY_SIZE.w + 0.05, 0.56, BODY_SIZE.d + 0.05, 0x4a5a3a, 0, 1.14, 0);
    addBox(hips, 0.16, 0.16, 0.08, 0x2f3a26, -0.15, 0.98, FRONT_Z + 0.06);
    addBox(hips, 0.16, 0.16, 0.08, 0x2f3a26, 0.15, 0.98, FRONT_Z + 0.06);
  } else {
    addExtraOutfit(hips, outfit);
  }

  // --- Chapéu / Máscara opcional ---
  if (hat === 'mascara_gas') {
    addBox(hips, 0.34, 0.2, 0.18, 0x333333, 0, VISOR_Y - 0.18, FRONT_Z + 0.09);
    addBox(hips, 0.12, 0.12, 0.1, 0x6b7075, -0.13, VISOR_Y - 0.22, FRONT_Z + 0.2);
    addBox(hips, 0.12, 0.12, 0.1, 0x6b7075, 0.13, VISOR_Y - 0.22, FRONT_Z + 0.2);
  } else if (hat === 'luva_cabeca') {
    addBox(hips, 0.34, 0.14, 0.3, 0xffcc44, 0, HEAD_TOP_Y + 0.07, 0);
    for (let i = 0; i < 4; i++) addBox(hips, 0.065, 0.16, 0.08, 0xffcc44, -0.12 + i * 0.08, HEAD_TOP_Y + 0.22, 0);
  } else if (hat === 'coroa') {
    addBox(hips, 0.4, 0.1, 0.3, 0xffd700, 0, HEAD_TOP_Y + 0.05, 0);
    for (const x of [-0.16, 0, 0.16]) addBox(hips, 0.08, 0.13, 0.08, 0xffd700, x, HEAD_TOP_Y + 0.16, 0);
    addBox(hips, 0.06, 0.06, 0.02, 0xd7263d, 0, HEAD_TOP_Y + 0.05, 0.16);
  } else if (hat === 'oculos') {
    addBox(hips, 0.2, 0.14, 0.03, 0x111111, -0.12, VISOR_Y, FRONT_Z + 0.11);
    addBox(hips, 0.2, 0.14, 0.03, 0x111111, 0.12, VISOR_Y, FRONT_Z + 0.11);
    addBox(hips, 0.06, 0.03, 0.03, 0x111111, 0, VISOR_Y + 0.03, FRONT_Z + 0.11);
  } else {
    addExtraHat(hips, hat);
  }

  // hasBackpack diz à hitbox se há um volume nas costas que se possa acertar.
  const hasBackpack = back === 'mochila' || back === 'jetpack';
  root.userData.rig = { hips, legL, legR, armL, armR, bodyMesh, visorMesh, hasBackpack };
  root.userData.headHeight = HEAD_TOP_Y + 0.3;
  root.userData.animT = 0;
  root.userData.deathT = 0;
  return root;
}

/**
 * Corpo para a 1ª pessoa: só o que se veria com os olhos no visor - peito,
 * cintura, pernas e botas. Não tem cabeça, visor nem mochila (ficariam dentro
 * da câmara), e os braços são os que seguram a arma (ver weapons.js).
 * O torso é mais fino e recuado do que as pernas, para não as tapar.
 */
export function buildFirstPersonBody(options = {}) {
  const colorHex = options.colorHex ?? 0x2e86de;
  const outfit = options.outfit || 'nenhum';
  const pattern = options.pattern || 'liso';
  const legColor = shade(colorHex, -0.15);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  root.add(hips);

  const legL = makeLeg(legColor, -LEG_X, 0.02, pattern);
  const legR = makeLeg(legColor, LEG_X, 0.02, pattern);
  hips.add(legL, legR);

  // Anca + tronco + cinto ficam encostados uns aos outros e às pernas, para
  // o corpo visto de cima ser uma peça só (sem partes "a flutuar").
  const pelvis = fabricMesh(0.46, 0.14, 0.24, legColor, pattern);
  pelvis.position.set(0, 0.65, -0.07);
  hips.add(pelvis);
  const chest = fabricMesh(0.48, 0.4, 0.24, colorHex, pattern);
  chest.position.set(0, 0.92, -0.08);
  hips.add(chest);
  // ombros mais estreitos no topo, para o contorno não ser um bloco liso
  const collar = fabricMesh(0.36, 0.06, 0.2, shade(colorHex, 0.08), pattern);
  collar.position.set(0, 1.15, -0.08);
  hips.add(collar);
  addBox(hips, 0.5, 0.08, 0.27, 0x33363d, 0, 0.72, -0.07); // cinto
  addBox(hips, 0.1, 0.07, 0.03, 0xf2c94c, 0, 0.72, 0.075); // fivela

  if (outfit === 'avental') addBox(hips, 0.36, 0.36, 0.03, 0xf4f4f4, 0, 0.92, 0.055);
  else if (outfit === 'gala') addBox(hips, 0.11, 0.38, 0.03, 0xf4f4f4, 0, 0.93, 0.055);
  else if (outfit === 'colete') addBox(hips, 0.52, 0.3, 0.27, 0x4a5a3a, 0, 0.95, -0.08);
  else if (outfit === 'gravata') addBox(hips, 0.1, 0.36, 0.03, 0xd7263d, 0, 0.93, 0.055);
  else if (outfit === 'cachecol') {
    addBox(hips, 0.42, 0.07, 0.27, 0xf47b20, 0, 1.15, -0.08);
    addBox(hips, 0.12, 0.3, 0.035, 0xf47b20, 0.12, 0.99, 0.055);
  } else if (outfit === 'refletor') {
    addBox(hips, 0.5, 0.32, 0.26, 0xd9ff2e, 0, 0.94, -0.08);
    for (const y of [0.86, 1.02]) addBox(hips, 0.52, 0.04, 0.28, 0xdfe6ea, 0, y, -0.08, { emissive: 0x555a60 });
  } else if (outfit === 'ferramentas') {
    addBox(hips, 0.54, 0.11, 0.3, 0x7a4f2a, 0, 0.73, -0.07);
    addBox(hips, 0.13, 0.14, 0.07, 0x8a5a34, -0.17, 0.68, 0.09);
    addBox(hips, 0.07, 0.14, 0.06, 0x3fa9f5, 0.2, 0.7, 0.09);
  } else if (outfit === 'super') {
    addBox(hips, 0.2, 0.2, 0.03, 0xffd400, 0, 0.94, 0.045).rotation.z = Math.PI / 4;
    addBox(hips, 0.04, 0.14, 0.035, 0xd7263d, -0.035, 0.95, 0.06);
    addBox(hips, 0.11, 0.04, 0.035, 0xd7263d, 0, 0.89, 0.06);
  } else {
    addBox(hips, 0.025, 0.38, 0.015, 0x20242a, 0, 0.93, 0.045); // fecho
    addBox(hips, 0.13, 0.09, 0.02, shade(colorHex, -0.3), -0.13, 0.99, 0.048); // bolsos
    addBox(hips, 0.13, 0.09, 0.02, shade(colorHex, -0.3), 0.13, 0.99, 0.048);
  }

  root.traverse(o => { if (o.isMesh) o.castShadow = false; });
  root.userData.rig = { hips, legL, legR, armL: new THREE.Group(), armR: new THREE.Group() };
  return root;
}

// Ângulo do braço direito quando o boneco está a segurar uma arma.
const AIM_X = -1.2;

/**
 * Põe uma arma na mão direita de um avatar (bots e outros jogadores). O braço
 * fica esticado para a frente e a arma acompanha todas as animações.
 */
export function setHeldWeapon(avatar, weaponKey, skinKey = 'padrao') {
  const rig = avatar.userData.rig;
  const id = weaponKey + '|' + skinKey;
  if (rig.heldId === id) return;
  if (rig.held) rig.armR.remove(rig.held);
  const model = buildWeaponModel(weaponKey, skinKey); // sem braços de 1ª pessoa
  const scale = 1.2;
  // Compensa a rotação do braço e vira o cano (-Z) para a frente do boneco (+Z).
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -AIM_X)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  const grip = new THREE.Vector3(...model.userData.grip).multiplyScalar(scale).applyQuaternion(turn);
  model.quaternion.copy(turn);
  model.scale.setScalar(scale);
  model.position.set(0, -(ARM_LEN - 0.06), 0.02).sub(grip);
  rig.armR.add(model);
  rig.held = model;
  rig.heldId = id;
  rig.armR.rotation.x = AIM_X;
}

export function colorIdToHex(id) {
  const found = SUIT_COLORS.find(c => c.id === id);
  return found ? found.hex : SUIT_COLORS[1].hex;
}

// --------------------------- Animação do rig ---------------------------
// Pequenas funções "pose" que recebem o rig (root.userData.rig) e definem a
// rotação/posição das pernas, braços e anca para cada tipo de ação. São
// chamadas a cada frame pelo motor (engine.js) e pelos bots (bots.js),
// conforme o estado de cada personagem (parado, a andar, a saltar, etc).

export function poseIdle(rig) {
  rig.legL.rotation.x = 0;
  rig.legR.rotation.x = 0;
  rig.armL.rotation.x = 0;
  rig.armR.rotation.x = rig.held ? AIM_X : 0;
  rig.hips.position.y = 0;
  rig.hips.rotation.z = 0;
  rig.hips.rotation.x = 0;
}

export function poseWalk(rig, t, speedScale = 1) {
  const w = t * 9 * speedScale;
  const swing = Math.sin(w) * 0.55;
  rig.legL.rotation.x = swing;
  rig.legR.rotation.x = -swing;
  rig.armL.rotation.x = -swing * 0.7;
  rig.armR.rotation.x = rig.held ? AIM_X + swing * 0.1 : swing * 0.7;
  rig.hips.position.y = Math.abs(Math.sin(w)) * 0.05;
  rig.hips.rotation.z = 0;
  rig.hips.rotation.x = 0;
}

export function poseJump(rig) {
  rig.legL.rotation.x = -0.5;
  rig.legR.rotation.x = -0.5;
  rig.armL.rotation.x = -0.35;
  rig.armR.rotation.x = rig.held ? AIM_X : -0.35;
  rig.hips.rotation.z = 0;
}

// progress: 0 → 1, um pequeno recuo/disparo rápido do braço direito
export function poseShoot(rig, progress) {
  const kick = Math.sin(Math.min(1, progress) * Math.PI);
  rig.armR.rotation.x = rig.held ? AIM_X - kick * 0.3 : -1.0 - kick * 0.4;
}

// progress: 0 → 1, uma marretada completa com o braço direito
export function poseMelee(rig, progress) {
  const swing = Math.sin(Math.min(1, progress) * Math.PI);
  rig.armR.rotation.x = -1.6 + swing * 2.1;
}

// progress: 0 → 1, a personagem tomba para trás e afunda-se no chão
export function poseDeath(rig, progress) {
  const p = Math.min(1, progress);
  rig.hips.rotation.x = -1.4 * p;
  rig.hips.position.y = 0.15 * p;
  rig.legL.rotation.x = 0.2 * p;
  rig.legR.rotation.x = 0.2 * p;
  rig.armL.rotation.x = -0.6 * p;
  const from = rig.held ? AIM_X : 0;
  rig.armR.rotation.x = from + (-0.6 - from) * p;
}
