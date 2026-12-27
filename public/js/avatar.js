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

function addBox(parent, w, h, d, color, x, y, z, opts) {
  const mesh = boxMesh(w, h, d, color, opts);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Perna: coxa/canela em tecido + bota. Tudo pendurado no pivot da anca.
function makeLeg(color, sideX, z = 0) {
  const pivot = new THREE.Group();
  pivot.position.set(sideX, LEG_PIVOT_Y, z);
  const leg = fabricMesh(LEG_SIZE.w, LEG_PIVOT_Y - 0.14, LEG_SIZE.d, color);
  leg.position.y = -(LEG_PIVOT_Y - 0.14) / 2;
  pivot.add(leg);
  addBox(pivot, 0.24, 0.05, 0.28, 0x15171b, 0, -LEG_PIVOT_Y + 0.165, 0); // cano da bota
  addBox(pivot, 0.24, 0.14, 0.36, BOOT_COLOR, 0, -LEG_PIVOT_Y + 0.07, 0.05); // bota
  return pivot;
}

// Braço: manga em tecido + luva.
function makeArm(color, sideX) {
  const pivot = new THREE.Group();
  pivot.position.set(sideX, ARM_PIVOT_Y, 0);
  const sleeve = fabricMesh(ARM_SIZE.w, ARM_LEN - 0.14, ARM_SIZE.d, color);
  sleeve.position.y = -(ARM_LEN - 0.14) / 2;
  pivot.add(sleeve);
  addBox(pivot, 0.19, 0.05, 0.21, 0xdfe6ea, 0, -ARM_LEN + 0.15, 0); // punho
  addBox(pivot, 0.18, 0.14, 0.2, BOOT_COLOR, 0, -ARM_LEN + 0.06, 0.01); // luva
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

  // --- Pernas com botas ---
  const legL = makeLeg(legColor, -LEG_X);
  const legR = makeLeg(legColor, LEG_X);
  hips.add(legL, legR);

  // --- Corpo: o cubo do torso + dois degraus em cima para arredondar o topo ---
  const bodyMesh = fabricMesh(BODY_SIZE.w, BODY_H, BODY_SIZE.d, colorHex);
  bodyMesh.position.set(0, BODY_CENTER_Y, 0);
  hips.add(bodyMesh);
  for (const [w, h, d, y] of [[0.54, 0.11, 0.36, TORSO_TOP + 0.055], [0.4, 0.07, 0.26, TORSO_TOP + 0.145]]) {
    const cap = fabricMesh(w, h, d, colorHex);
    cap.position.set(0, y, 0);
    hips.add(cap);
  }
  // Cinto com fivela
  addBox(hips, BODY_SIZE.w + 0.03, 0.09, BODY_SIZE.d + 0.03, 0x33363d, 0, 0.78, 0);
  addBox(hips, 0.11, 0.07, 0.03, 0xf2c94c, 0, 0.78, FRONT_Z + 0.025);

  // --- Braços com luvas ---
  const armL = makeArm(armColor, -(BODY_SIZE.w / 2 + 0.09));
  const armR = makeArm(armColor, BODY_SIZE.w / 2 + 0.09);
  hips.add(armL, armR);

  // --- Visor: moldura + vidro + reflexo (eixo local +Z = frente) ---
  addBox(hips, 0.5, 0.3, 0.06, 0x23303a, 0, VISOR_Y, FRONT_Z + 0.03);
  const visorMesh = addBox(hips, 0.42, 0.22, 0.06, 0x8fdcf5, 0, VISOR_Y, FRONT_Z + 0.06, { emissive: 0x114455 });
  addBox(hips, 0.17, 0.06, 0.02, 0xf4fdff, 0.08, VISOR_Y + 0.055, FRONT_Z + 0.095, { emissive: 0x668899 });

  // --- Mochila nas costas, com tampa e tubo de spray ---
  addBox(hips, 0.44, 0.6, 0.2, shade(colorHex, -0.22), 0, 1.18, -(FRONT_Z + 0.1));
  addBox(hips, 0.36, 0.08, 0.16, shade(colorHex, -0.32), 0, 1.52, -(FRONT_Z + 0.09));
  addBox(hips, 0.08, 0.34, 0.08, 0xd8dee3, 0.27, 1.22, -(FRONT_Z + 0.12));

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
  }

  root.userData.rig = { hips, legL, legR, armL, armR, bodyMesh, visorMesh };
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
  const legColor = shade(colorHex, -0.15);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  root.add(hips);

  const legL = makeLeg(legColor, -LEG_X, 0.02);
  const legR = makeLeg(legColor, LEG_X, 0.02);
  hips.add(legL, legR);

  // Anca + tronco + cinto ficam encostados uns aos outros e às pernas, para
  // o corpo visto de cima ser uma peça só (sem partes "a flutuar").
  const pelvis = fabricMesh(0.46, 0.14, 0.24, legColor);
  pelvis.position.set(0, 0.65, -0.07);
  hips.add(pelvis);
  const chest = fabricMesh(0.48, 0.4, 0.24, colorHex);
  chest.position.set(0, 0.92, -0.08);
  hips.add(chest);
  // ombros mais estreitos no topo, para o contorno não ser um bloco liso
  const collar = fabricMesh(0.36, 0.06, 0.2, shade(colorHex, 0.08));
  collar.position.set(0, 1.15, -0.08);
  hips.add(collar);
  addBox(hips, 0.5, 0.08, 0.27, 0x33363d, 0, 0.72, -0.07); // cinto
  addBox(hips, 0.1, 0.07, 0.03, 0xf2c94c, 0, 0.72, 0.075); // fivela

  if (outfit === 'avental') addBox(hips, 0.36, 0.36, 0.03, 0xf4f4f4, 0, 0.92, 0.055);
  else if (outfit === 'gala') addBox(hips, 0.11, 0.38, 0.03, 0xf4f4f4, 0, 0.93, 0.055);
  else if (outfit === 'colete') addBox(hips, 0.52, 0.3, 0.27, 0x4a5a3a, 0, 0.95, -0.08);
  else {
    addBox(hips, 0.025, 0.38, 0.015, 0x20242a, 0, 0.93, 0.045); // fecho
    addBox(hips, 0.13, 0.09, 0.02, shade(colorHex, -0.3), -0.13, 0.99, 0.048); // bolsos
    addBox(hips, 0.13, 0.09, 0.02, shade(colorHex, -0.3), 0.13, 0.99, 0.048);
  }

  root.traverse(o => { if (o.isMesh) o.castShadow = false; });
  root.userData.rig = { hips, legL, legR, armL: new THREE.Group(), armR: new THREE.Group() };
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
  rig.hips.position.y = 0.15 * p;
  rig.legL.rotation.x = 0.2 * p;
  rig.legR.rotation.x = 0.2 * p;
  rig.armL.rotation.x = -0.6 * p;
  rig.armR.rotation.x = -0.6 * p;
}
