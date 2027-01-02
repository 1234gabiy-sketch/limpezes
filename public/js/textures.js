// Texturas pixel art do LIMPEZES (NearestFilter, sem blur).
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

// Tábuas de madeira (caixotes e paletes).
function planks() {
  return pixelTexture((ctx, s) => {
    ctx.fillStyle = '#b98a52'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#8a6238';
    for (let y = 0; y < s; y += 4) ctx.fillRect(0, y, s, 1);
    for (let y = 0; y < s; y += 4) ctx.fillRect((y * 5) % s, y, 1, 4);
    ctx.fillStyle = '#d0a266';
    for (let y = 2; y < s; y += 4) ctx.fillRect((y * 3) % s, y, 3, 1);
  });
}

export const MAP_TEXTURES = {
  casa_banho: {
    floor: () => tileTexture(CASA_BANHO_FLOOR, CASA_BANHO_LEGEND),
    wall: () => tileTexture(CASA_BANHO_WALL, CASA_BANHO_LEGEND),
    ceil: () => tileTexture(CASA_BANHO_FLOOR, CASA_BANHO_LEGEND)
  },
  supermercado: {
    floor: () => tileTexture(SUPERMERCADO_FLOOR, SUPERMERCADO_LEGEND),
    wall: () => tileTexture(SUPERMERCADO_WALL, SUPERMERCADO_LEGEND),
    ceil: () => checker('#f2f0df', '#e4e0c8')
  },
  cozinha: {
    floor: () => tileTexture(COZINHA_FLOOR, COZINHA_LEGEND),
    wall: () => tileTexture(COZINHA_WALL, COZINHA_LEGEND),
    ceil: () => noisy('#9aa6a6', '#828e8e', '#b2bebe')
  }
};

export { pixelTexture, checker, noisy, planks };
