// Construção do avatar "Among Us" 100% em cubos (voxel/blocos): corpo, visor,
// pernas (2) e mochila são cada um o seu próprio cubo, montados num rig
// animável (pernas e braços têm um "pivot" de anca/ombro para poderem
// balançar ao andar, saltar, disparar ou morrer).
import * as THREE from 'three';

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

export const OUTFITS = ['nenhum', 'avental', 'gala', 'colete'];
export const HATS = ['nenhum', 'mascara_gas', 'luva_cabeca', 'coroa', 'oculos'];

// Medidas do rig (em unidades do mundo). Pernas penduradas de um pivot à
// altura da anca para poderem rodar como um pêndulo na animação de andar.
const LEG_PIVOT_Y = 0.5;
const LEG_LEN = 0.5;
const LEG_SIZE = { w: 0.16, d: 0.18 };
const BODY_H = 0.6;
const BODY_SIZE = { w: 0.5, d: 0.36 };
const BODY_CENTER_Y = LEG_PIVOT_Y + BODY_H / 2;
const ARM_PIVOT_Y = BODY_CENTER_Y + 0.22;
const ARM_LEN = 0.46;
const ARM_SIZE = { w: 0.14, d: 0.14 };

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

function buildSuitTexture(colorHex) {
  const cached = suitTextureCache.get(colorHex);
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  suitTextureCache.set(colorHex, tex);
  return tex;
}

function fabricMesh(w, h, d, colorHex) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ map: buildSuitTexture(colorHex) }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  hsl.l = Math.max(0, Math.min(1, hsl.l + amt));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return c.getHex();
}

function makeLimb(pivotY, len, size, color, sideX) {
  const pivot = new THREE.Group();
  pivot.position.set(sideX, pivotY, 0);
  const mesh = fabricMesh(size.w, len, size.d, color);
  mesh.position.set(0, -len / 2, 0);
  pivot.add(mesh);
  return pivot;
}

/**
 * Constrói o avatar completo, 100% em cubos, como um THREE.Group.
 * options: { colorHex, outfit, hat, name }
 *
 * O grupo devolvido pode ser usado exatamente como antes (scene.add, position,
 * rotation.y, scale, visible...). Para animar, usa `group.userData.rig`, que
 * expõe os sub-grupos posáveis: { hips, legL, legR, armL, armR }.
 */
export function buildAvatar(options = {}) {
  const colorHex = options.colorHex ?? 0x2e86de;
  const outfit = options.outfit || 'nenhum';
  const hat = options.hat || 'nenhum';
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

  // --- Pernas: dois cubos independentes, pendurados num pivot à altura da anca ---
  const legL = makeLimb(LEG_PIVOT_Y, LEG_LEN, LEG_SIZE, legColor, -0.13);
  const legR = makeLimb(LEG_PIVOT_Y, LEG_LEN, LEG_SIZE, legColor, 0.13);
  hips.add(legL, legR);

  // --- Corpo: um único cubo (torso), com a textura de tecido tingida pela cor ---
  const bodyMesh = fabricMesh(BODY_SIZE.w, BODY_H, BODY_SIZE.d, colorHex);
  bodyMesh.position.set(0, BODY_CENTER_Y, 0);
  hips.add(bodyMesh);

  // --- Braços: dois cubos, também pendurados de um pivot (ombro) ---
  const armL = makeLimb(ARM_PIVOT_Y, ARM_LEN, ARM_SIZE, armColor, -(BODY_SIZE.w / 2 + 0.08));
  const armR = makeLimb(ARM_PIVOT_Y, ARM_LEN, ARM_SIZE, armColor, (BODY_SIZE.w / 2 + 0.08));
  hips.add(armL, armR);

  // --- Visor: um cubo achatado, colado à frente do corpo (eixo local +Z = frente) ---
  const visorMesh = boxMesh(0.32, 0.18, 0.08, 0x9fe8ff, { emissive: 0x114455 });
  visorMesh.position.set(0, BODY_CENTER_Y + 0.14, BODY_SIZE.d / 2 + 0.04);
  hips.add(visorMesh);

  // --- Mochila: um cubo nas costas (eixo local -Z) ---
  const backpackMesh = boxMesh(0.26, 0.38, 0.18, shade(colorHex, -0.3));
  backpackMesh.position.set(0, BODY_CENTER_Y, -(BODY_SIZE.d / 2 + 0.09));
  hips.add(backpackMesh);

  // --- Roupa opcional (cubos extra sobre o corpo) ---
  if (outfit === 'avental') {
    const apron = boxMesh(0.4, 0.46, 0.06, 0xffffff);
    apron.position.set(0, BODY_CENTER_Y - 0.03, BODY_SIZE.d / 2 + 0.01);
    hips.add(apron);
  } else if (outfit === 'gala') {
    const bow = boxMesh(0.14, 0.08, 0.06, 0x111111);
    bow.position.set(0, BODY_CENTER_Y + 0.26, BODY_SIZE.d / 2 + 0.03);
    const jacket = boxMesh(0.42, 0.42, 0.06, 0x111111);
    jacket.position.set(0, BODY_CENTER_Y - 0.02, BODY_SIZE.d / 2 + 0.01);
    hips.add(bow, jacket);
  } else if (outfit === 'colete') {
    const vest = boxMesh(BODY_SIZE.w + 0.04, BODY_H - 0.1, BODY_SIZE.d + 0.04, 0x4a5a3a);
    vest.position.set(0, BODY_CENTER_Y, 0);
    const pouch = boxMesh(0.12, 0.12, 0.08, 0x2a2a2a);
    pouch.position.set(0.2, BODY_CENTER_Y - 0.1, BODY_SIZE.d / 2 + 0.05);
    hips.add(vest, pouch);
  }

  // --- Chapéu / Máscara opcional (sobre o topo do corpo, atrás/à volta do visor) ---
  const headTopY = BODY_CENTER_Y + BODY_H / 2;
  if (hat === 'mascara_gas') {
    const mask = boxMesh(0.3, 0.2, 0.22, 0x333333);
    mask.position.set(0, BODY_CENTER_Y + 0.12, BODY_SIZE.d / 2 + 0.06);
    const tube = boxMesh(0.06, 0.06, 0.2, 0x222222);
    tube.rotation.y = Math.PI / 2;
    tube.position.set(0.22, BODY_CENTER_Y + 0.1, BODY_SIZE.d / 2);
    hips.add(mask, tube);
  } else if (hat === 'luva_cabeca') {
    const glove = boxMesh(0.3, 0.2, 0.3, 0xffcc44);
    glove.position.set(0, headTopY + 0.1, 0);
    hips.add(glove);
  } else if (hat === 'coroa') {
    const crownBase = boxMesh(0.36, 0.1, 0.36, 0xffd700);
    crownBase.position.set(0, headTopY + 0.05, 0);
    hips.add(crownBase);
    for (let i = 0; i < 5; i++) {
      const spike = boxMesh(0.06, 0.12, 0.06, 0xffd700);
      const ang = (i / 5) * Math.PI * 2;
      spike.position.set(Math.cos(ang) * 0.15, headTopY + 0.16, Math.sin(ang) * 0.15);
      hips.add(spike);
    }
  } else if (hat === 'oculos') {
    const glasses = boxMesh(0.34, 0.08, 0.05, 0x111111);
    glasses.position.set(0, BODY_CENTER_Y + 0.14, BODY_SIZE.d / 2 + 0.08);
    hips.add(glasses);
  }

  root.userData.rig = { hips, legL, legR, armL, armR, bodyMesh, visorMesh };
  root.userData.headHeight = headTopY + 0.3;
  root.userData.animT = 0;
  root.userData.deathT = 0;
  return root;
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
  rig.armR.rotation.x = 0;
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
  rig.armR.rotation.x = swing * 0.7;
  rig.hips.position.y = Math.abs(Math.sin(w)) * 0.05;
  rig.hips.rotation.z = 0;
  rig.hips.rotation.x = 0;
}

export function poseJump(rig) {
  rig.legL.rotation.x = -0.5;
  rig.legR.rotation.x = -0.5;
  rig.armL.rotation.x = -0.35;
  rig.armR.rotation.x = -0.35;
  rig.hips.rotation.z = 0;
}

// progress: 0 → 1, um pequeno recuo/disparo rápido do braço direito
export function poseShoot(rig, progress) {
  const kick = Math.sin(Math.min(1, progress) * Math.PI);
  rig.armR.rotation.x = -1.0 - kick * 0.4;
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
  rig.hips.position.y = -0.55 * p;
  rig.legL.rotation.x = 0.2 * p;
  rig.legR.rotation.x = 0.2 * p;
  rig.armL.rotation.x = -0.6 * p;
  rig.armR.rotation.x = -0.6 * p;
}
