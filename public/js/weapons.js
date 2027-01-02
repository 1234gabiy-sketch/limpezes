// Definições de armas e construtores de modelos 3D "voxel" (blocos) para o LIMPEZES.
import * as THREE from 'three';

export const WEAPON_SKINS = {
  padrao: { label: 'Padrão', color: 0xb0b7bd, emissive: 0x000000 },
  ouro: { label: 'Ouro Brilhante', color: 0xffd700, emissive: 0x332200 },
  neon: { label: 'Néon Tóxico', color: 0x39ff14, emissive: 0x114400 },
  azulejo: { label: 'Camuflagem de Azulejo', color: 0xdfe9f0, emissive: 0x000000, texture: 'azulejo' },
  arco_iris: { label: 'Arco-Íris', color: 0xffffff, emissive: 0x111111, texture: 'arco_iris' },
  lava: { label: 'Lava Ardente', color: 0xff6a00, emissive: 0x441500, texture: 'lava' },
  gelo: { label: 'Gelo Polar', color: 0xbfefff, emissive: 0x0a2a3a, texture: 'gelo' },
  militar: { label: 'Camuflado Militar', color: 0x6b7f3a, emissive: 0x000000, texture: 'militar' },
  chiclete: { label: 'Rosa Chiclete', color: 0xff8fd6, emissive: 0x220011, texture: 'chiclete' },
  galaxia: { label: 'Galáxia', color: 0x5a3aa8, emissive: 0x150a30, texture: 'galaxia' }
};

// Pintor de cada skin com padrão: devolve a cor do pixel (x, y) numa grelha 8x8.
const SKIN_PIXELS = {
  azulejo: (x, y) => (x % 4 === 0 || y % 4 === 0) ? '#7f8c99' : ((x >> 2) + (y >> 2)) % 2 ? '#2e86de' : '#f4f9f9',
  arco_iris: (x, y) => ['#e8413c', '#f47b20', '#f4d93d', '#2fae5a', '#2e86de', '#7b5ce0'][Math.floor((x + y) / 2) % 6],
  lava: (x, y) => ((x * 3 + y * 5) % 11 < 2 || (x + y * 3) % 13 === 0) ? ((x + y) % 2 ? '#ffd400' : '#ff6a00') : '#33140c',
  gelo: (x, y) => (x * 5 + y * 3) % 17 === 0 ? '#ffffff' : (x + y) % 5 < 2 ? '#8fd8f5' : '#cdf2ff',
  militar: (x, y) => ['#4a5a2a', '#6b7f3a', '#8a7a4a', '#2f3a1c'][(((x + 1) >> 2) * 3 + ((y + (x >> 2)) >> 1) * 5) % 4],
  chiclete: (x, y) => [[1, 1], [2, 1], [1, 2], [5, 5], [6, 5], [5, 6], [6, 1]].some(([a, b]) => a === x && b === y) ? '#ffffff' : '#ff6fc8',
  galaxia: (x, y) => (x * 7 + y * 11) % 19 === 0 ? '#ffffff' : (x * 3 + y * 5) % 23 === 0 ? '#ffd86b' : (x + y) % 7 < 3 ? '#3b2374' : '#1c1140'
};

const skinTextures = new Map();
function skinMaterial(skinKey) {
  const skin = WEAPON_SKINS[skinKey];
  if (!skin.texture) return new THREE.MeshLambertMaterial({ color: skin.color, emissive: skin.emissive });
  let tex = skinTextures.get(skin.texture);
  if (!tex) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext('2d');
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      ctx.fillStyle = SKIN_PIXELS[skin.texture](x, y);
      ctx.fillRect(x, y, 1, 1);
    }
    tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    skinTextures.set(skin.texture, tex);
  }
  return new THREE.MeshLambertMaterial({ map: tex, emissive: skin.emissive });
}

export const WEAPONS = {
  spray_limpa_vidros: {
    key: 'spray_limpa_vidros', name: '.38 Limpa-Vidros', slot: 1,
    type: 'hitscan', damage: 20, fireRateMs: 260, auto: false,
    ammo: 12, reserve: 48, reloadMs: 900, range: 70, spread: 0.004,
    liquidColor: 0x3fa9f5, recoil: 0.05
  },
  ak_perfume: {
    key: 'ak_perfume', name: 'AK-Perfume', slot: 2,
    type: 'hitscan', damage: 11, fireRateMs: 95, auto: true,
    ammo: 30, reserve: 90, reloadMs: 1600, range: 55, spread: 0.02,
    liquidColor: 0xffb6e6, recoil: 0.03
  },
  granada_lixivia: {
    key: 'granada_lixivia', name: 'Granada Lixívia', slot: 4,
    type: 'grenade', damage: 70, fireRateMs: 900, auto: false,
    ammo: 3, reserve: 3, reloadMs: 0, fuseMs: 2500, radius: 7,
    throwSpeed: 16
  },
  martelo_esfregona: {
    key: 'martelo_esfregona', name: 'Martelo Esfregona', slot: 5,
    type: 'melee', damage: 70, fireRateMs: 750, auto: false,
    ammo: Infinity, reserve: Infinity, reloadMs: 0, range: 3.4, knockback: 14
  },
  cacadeira_desentupidor: {
    key: 'cacadeira_desentupidor', name: 'Caçadeira Desentupidor', slot: 3,
    type: 'spread', damage: 13, pellets: 8, fireRateMs: 850, auto: false,
    ammo: 6, reserve: 24, reloadMs: 1800, range: 20, spread: 0.12
  },
  aspirador_turbo: {
    key: 'aspirador_turbo', name: 'Aspirador Turbo', slot: 6,
    type: 'hitscan', damage: 8, fireRateMs: 65, auto: true,
    ammo: 50, reserve: 150, reloadMs: 2000, range: 40, spread: 0.045
  },
  sniper_cotonete: {
    key: 'sniper_cotonete', name: 'Sniper Cotonete', slot: 7,
    type: 'hitscan', damage: 60, fireRateMs: 1100, auto: false,
    ammo: 5, reserve: 20, reloadMs: 2200, range: 120, spread: 0, zoomFov: 28
  },
  bazuca_rolo: {
    key: 'bazuca_rolo', name: 'Bazuca Rolo', slot: 8,
    type: 'rocket', damage: 110, radius: 4.5, speed: 26, fireRateMs: 1100, auto: false,
    ammo: 1, reserve: 8, reloadMs: 1500, range: 80
  },
  vassoura_katana: {
    key: 'vassoura_katana', name: 'Vassoura Katana', slot: 9,
    type: 'melee', damage: 40, fireRateMs: 360, auto: false,
    ammo: Infinity, reserve: Infinity, reloadMs: 0, range: 3.1
  },
  // Só existe no JuiceWars: constrói pontes e muros em vez de disparar.
  blocos: {
    key: 'blocos', name: 'Blocos de Esponja', slot: 0,
    type: 'build', damage: 0, fireRateMs: 140, auto: true,
    ammo: Infinity, reserve: Infinity, reloadMs: 0, range: 5.5
  }
};

// Multiplicador de dano na cabeça. Com a arma normal (.38, 20 de dano) dá 50:
// 2 tiros na cabeça matam, 5 no tronco/braços/pernas.
export const HEAD_MULT = 2.5;

export function partDamage(def, part) {
  return part === 'head' ? Math.round(def.damage * HEAD_MULT) : def.damage;
}

export const WEAPON_ORDER = [
  'spray_limpa_vidros', 'ak_perfume', 'cacadeira_desentupidor', 'granada_lixivia', 'martelo_esfregona',
  'aspirador_turbo', 'sniper_cotonete', 'bazuca_rolo', 'vassoura_katana'
];

// Armas com que se começa sempre (grátis), mesmo no Solo. As restantes só se
// desbloqueiam comprando-as na loja com o dinheiro ganho por matar bots.
export const STARTER_WEAPONS = ['spray_limpa_vidros', 'martelo_esfregona'];

// Preço (em $) para desbloquear cada arma pela primeira vez na loja do Solo.
export const WEAPON_PRICES = {
  ak_perfume: 150,
  cacadeira_desentupidor: 120,
  granada_lixivia: 90,
  vassoura_katana: 70,
  aspirador_turbo: 180,
  sniper_cotonete: 220,
  bazuca_rolo: 280
};

// Preço para recarregar a reserva de munição ao máximo de uma arma já comprada.
export const AMMO_REFILL_PRICE = 30;

function mat(color, emissive) {
  return new THREE.MeshLambertMaterial({ color, emissive: emissive || 0x000000 });
}

// `color` pode ser um número ou um material já feito (skins, tecido do fato).
function box(w, h, d, color, emissive) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const m = color && color.isMaterial ? color : mat(color, emissive);
  return new THREE.Mesh(geo, m);
}

function part(group, w, h, d, color, x, y, z, emissive) {
  const m = box(w, h, d, color, emissive);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

// Antebraço (manga) + luva a agarrar um ponto da arma. O braço vai do ponto
// "elbow" (fora do ecrã, em baixo) até à mão.
function addArm(group, hand, elbow, sleeveColor) {
  const from = new THREE.Vector3(...elbow);
  const to = new THREE.Vector3(...hand);
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  dir.normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const add = (w, h, d, color, dist) => {
    const m = box(w, h, d, color);
    m.position.copy(from).addScaledVector(dir, dist);
    m.quaternion.copy(quat);
    group.add(m);
  };
  add(0.085, 0.085, len, sleeveColor, len / 2);
  add(0.095, 0.095, 0.03, 0xdfe6ea, len - 0.055); // punho
  add(0.09, 0.085, 0.09, 0x2a2d34, len); // luva
  const thumb = box(0.028, 0.06, 0.035, 0x2a2d34);
  thumb.position.copy(to).add(new THREE.Vector3(-0.045, 0.035, -0.02));
  group.add(thumb);
}

/**
 * Constrói um modelo "voxel" (blocos) para uma arma, devolvendo um THREE.Group
 * já orientado para ser usado como viewmodel: o cano aponta para -Z (a mesma
 * direção para onde a câmara olha) e +Z fica do lado do jogador.
 * Se `sleeveColor` for dado, junta os braços e luvas do jogador.
 */
export function buildWeaponModel(weaponKey, skinKey, sleeveColor, tint = 0xffe27a) {
  const skin = WEAPON_SKINS[skinKey] || WEAPON_SKINS.padrao;
  const group = new THREE.Group();
  const c = skin.color;
  // Peças pintáveis: com a skin "Padrão" ficam com a cor natural, com as
  // outras recebem a skin escolhida.
  const sk = natural => (skin === WEAPON_SKINS.padrao ? natural : skinMaterial(skinKey));
  const dark = 0x2b2f36, steel = 0x6d7680, wood = 0x8a5a34, woodDark = 0x5a3822;

  // Ponto de saída do cano/bocal ("muzzle"), usado para desenhar o rasto da
  // bala a sair da própria arma.
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';

  let rightHand = [0, -0.1, 0.07];
  let leftHand = null;

  switch (weaponKey) {
    case 'spray_limpa_vidros': {
      // Frasco de spray em forma de pistola: cabeça com gatilho + depósito azul
      part(group, 0.085, 0.085, 0.26, sk(c), 0, 0.035, 0);
      part(group, 0.095, 0.03, 0.2, dark, 0, 0.09, 0.02);
      part(group, 0.06, 0.06, 0.07, 0x224477, 0, 0.04, -0.16);
      part(group, 0.035, 0.035, 0.04, 0xff8f1f, 0, 0.04, -0.21);
      part(group, 0.012, 0.035, 0.02, dark, 0, 0.12, -0.08); // mira
      part(group, 0.11, 0.09, 0.11, 0x3fa9f5, 0, -0.05, -0.06, 0x0a2c4a); // depósito
      part(group, 0.115, 0.035, 0.115, 0xf4f9f9, 0, -0.05, -0.06); // rótulo
      part(group, 0.07, 0.17, 0.075, sk(dark), 0, -0.085, 0.085).rotation.x = -0.25; // punho
      part(group, 0.018, 0.07, 0.02, 0xd7263d, 0, -0.045, 0.02).rotation.x = 0.3; // gatilho
      muzzle.position.set(0, 0.04, -0.24);
      break;
    }
    case 'ak_perfume': {
      part(group, 0.095, 0.11, 0.34, sk(c), 0, 0, 0.02); // caixa
      part(group, 0.085, 0.085, 0.17, sk(wood), 0, -0.005, -0.23); // guarda-mão
      part(group, 0.04, 0.04, 0.2, dark, 0, 0.015, -0.4); // cano
      part(group, 0.06, 0.06, 0.06, steel, 0, 0.015, -0.52); // tapa-chamas
      part(group, 0.012, 0.07, 0.015, dark, 0, 0.07, -0.44); // mira da frente
      part(group, 0.05, 0.035, 0.03, dark, 0, 0.07, 0.14); // mira de trás
      part(group, 0.065, 0.12, 0.085, 0xff9fd8, 0, -0.11, -0.04).rotation.x = 0.2; // carregador curvo
      part(group, 0.065, 0.11, 0.085, 0xff7fc8, 0, -0.21, -0.075).rotation.x = 0.5;
      part(group, 0.055, 0.14, 0.065, woodDark, 0, -0.11, 0.14).rotation.x = -0.3; // punho
      part(group, 0.075, 0.09, 0.17, sk(wood), 0, -0.02, 0.27); // coronha
      part(group, 0.08, 0.14, 0.05, woodDark, 0, -0.045, 0.37);
      part(group, 0.07, 0.085, 0.07, 0xffc9ec, 0, 0.1, -0.02, 0x3a0c28); // frasco de perfume
      part(group, 0.03, 0.035, 0.03, 0xffd700, 0, 0.16, -0.02);
      muzzle.position.set(0, 0.015, -0.56);
      rightHand = [0, -0.11, 0.14];
      leftHand = [-0.01, -0.06, -0.22];
      break;
    }
    case 'cacadeira_desentupidor': {
      part(group, 0.11, 0.11, 0.22, sk(c), 0, 0, 0.08); // caixa
      part(group, 0.05, 0.05, 0.36, steel, -0.03, 0.025, -0.2); // canos duplos
      part(group, 0.05, 0.05, 0.36, steel, 0.03, 0.025, -0.2);
      part(group, 0.09, 0.07, 0.13, sk(wood), 0, -0.035, -0.19); // bomba
      part(group, 0.13, 0.09, 0.05, 0xc0392b, 0, 0.02, -0.4); // ventosa do desentupidor
      part(group, 0.18, 0.14, 0.04, 0xaa3322, 0, 0.02, -0.44);
      part(group, 0.21, 0.17, 0.025, 0x7f2318, 0, 0.02, -0.47);
      part(group, 0.055, 0.14, 0.07, woodDark, 0, -0.11, 0.14).rotation.x = -0.35;
      part(group, 0.08, 0.11, 0.18, sk(wood), 0, -0.035, 0.28);
      muzzle.position.set(0, 0.02, -0.5);
      rightHand = [0, -0.11, 0.14];
      leftHand = [-0.01, -0.075, -0.19];
      break;
    }
    case 'granada_lixivia': {
      // Garrafa de lixívia com argola de granada
      part(group, 0.15, 0.17, 0.12, sk(0xf4f9f9), 0, -0.02, 0, 0x111a1a);
      part(group, 0.12, 0.05, 0.1, sk(0xe4ecec), 0, 0.09, 0);
      part(group, 0.06, 0.04, 0.06, 0xf4f9f9, 0.015, 0.135, 0);
      part(group, 0.075, 0.035, 0.075, 0x2e86de, 0.015, 0.17, 0);
      part(group, 0.155, 0.07, 0.125, 0x39c24a, 0, -0.025, 0, 0x0a2a10); // rótulo
      part(group, 0.05, 0.05, 0.005, 0x15171b, 0, -0.025, 0.065);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 4, 8), mat(0xffd700));
      ring.position.set(-0.05, 0.17, 0);
      group.add(ring);
      muzzle.position.set(0, 0, -0.14);
      rightHand = [0.01, -0.11, 0.04];
      break;
    }
    case 'martelo_esfregona': {
      part(group, 0.045, 0.72, 0.045, sk(0xc9a876), 0, -0.08, 0);
      part(group, 0.055, 0.1, 0.055, dark, 0, -0.34, 0); // fita do cabo
      part(group, 0.065, 0.04, 0.065, steel, 0, 0.19, 0);
      part(group, 0.24, 0.12, 0.13, sk(c), 0, 0.33, 0); // cabeça
      part(group, 0.04, 0.15, 0.16, steel, -0.13, 0.33, 0);
      part(group, 0.04, 0.15, 0.16, steel, 0.13, 0.33, 0);
      for (let i = 0; i < 6; i++) { // franjas da esfregona
        const x = -0.1 + i * 0.04;
        part(group, 0.028, 0.15 + (i % 2) * 0.04, 0.03, 0xf4f9f9, x, 0.2, -0.07);
        part(group, 0.028, 0.13 + ((i + 1) % 2) * 0.04, 0.03, 0xd9e6ea, x, 0.21, 0.07);
      }
      muzzle.position.set(0, 0.32, -0.1);
      rightHand = [0, -0.16, 0];
      leftHand = [0, -0.33, 0];
      break;
    }
    case 'aspirador_turbo': {
      // Aspirador de mão: motor vermelho, tubo sanfonado e bocal largo
      part(group, 0.15, 0.14, 0.24, sk(0xd7263d), 0, 0, 0.07);
      part(group, 0.12, 0.05, 0.18, sk(0xa81e30), 0, 0.09, 0.08);
      part(group, 0.1, 0.09, 0.02, 0x8fdcf5, 0, 0, -0.06, 0x0a2c4a); // janela
      for (let i = 0; i < 6; i++) {
        const thick = i % 2 ? 0.055 : 0.07;
        part(group, thick, thick, 0.034, i % 2 ? dark : 0x505761, 0, -0.005, -0.09 - i * 0.034);
      }
      part(group, 0.17, 0.045, 0.07, dark, 0, -0.012, -0.32); // bocal
      part(group, 0.19, 0.02, 0.03, 0xf4d93d, 0, -0.03, -0.35);
      part(group, 0.04, 0.03, 0.14, dark, 0, 0.145, 0.07); // pega
      part(group, 0.035, 0.05, 0.03, dark, 0, 0.12, 0.01);
      part(group, 0.035, 0.05, 0.03, dark, 0, 0.12, 0.13);
      part(group, 0.055, 0.13, 0.065, dark, 0, -0.11, 0.13).rotation.x = -0.3; // punho
      muzzle.position.set(0, -0.012, -0.37);
      rightHand = [0, -0.11, 0.13];
      leftHand = [-0.02, -0.04, -0.13];
      break;
    }
    case 'sniper_cotonete': {
      part(group, 0.08, 0.1, 0.3, sk(c), 0, 0, 0.06); // caixa
      part(group, 0.032, 0.032, 0.48, 0xf4f9f9, 0, 0.012, -0.33); // haste do cotonete
      part(group, 0.065, 0.065, 0.09, 0xfdfdfd, 0, 0.012, -0.6, 0x333333); // algodão
      part(group, 0.045, 0.045, 0.04, 0xfdfdfd, 0, 0.012, -0.665, 0x333333);
      part(group, 0.055, 0.055, 0.2, dark, 0, 0.11, 0.03); // mira telescópica
      part(group, 0.07, 0.07, 0.035, dark, 0, 0.11, -0.085);
      part(group, 0.048, 0.048, 0.006, 0x3fa9f5, 0, 0.11, -0.106, 0x114455);
      part(group, 0.02, 0.035, 0.025, steel, 0, 0.065, -0.03);
      part(group, 0.02, 0.035, 0.025, steel, 0, 0.065, 0.09);
      part(group, 0.07, 0.1, 0.22, sk(wood), 0, -0.02, 0.31); // coronha
      part(group, 0.075, 0.15, 0.04, sk(woodDark), 0, -0.04, 0.43);
      part(group, 0.05, 0.13, 0.06, woodDark, 0, -0.1, 0.14).rotation.x = -0.3; // punho
      part(group, 0.04, 0.09, 0.07, dark, 0, -0.085, 0.01); // carregador
      part(group, 0.012, 0.13, 0.012, steel, -0.035, -0.055, -0.25).rotation.z = -0.4; // bipé
      part(group, 0.012, 0.13, 0.012, steel, 0.035, -0.055, -0.25).rotation.z = 0.4;
      muzzle.position.set(0, 0.012, -0.7);
      rightHand = [0, -0.1, 0.14];
      leftHand = [-0.01, -0.05, -0.1];
      break;
    }
    case 'bazuca_rolo': {
      // Tubo com um rolo de papel higiénico a espreitar na boca
      part(group, 0.15, 0.15, 0.52, sk(0x5b6b3a), 0, 0.03, -0.02);
      part(group, 0.17, 0.17, 0.04, dark, 0, 0.03, -0.25);
      part(group, 0.17, 0.17, 0.04, 0xb89b72, 0, 0.03, 0.25);
      part(group, 0.155, 0.155, 0.04, 0xf4d93d, 0, 0.03, -0.15);
      part(group, 0.21, 0.21, 0.09, 0xfdfdfd, 0, 0.03, -0.32, 0x333333); // rolo, maior que o tubo
      part(group, 0.08, 0.08, 0.008, 0xb89b72, 0, 0.03, -0.37); // cartão do meio
      part(group, 0.012, 0.17, 0.08, 0xfdfdfd, 0.11, -0.09, -0.32, 0x333333); // folha solta
      part(group, 0.025, 0.06, 0.09, dark, 0, 0.135, 0); // mira
      part(group, 0.05, 0.13, 0.06, woodDark, 0, -0.1, 0.1).rotation.x = -0.3; // punhos
      part(group, 0.045, 0.1, 0.05, woodDark, 0, -0.09, -0.11);
      muzzle.position.set(0, 0.03, -0.38);
      rightHand = [0, -0.11, 0.1];
      leftHand = [-0.01, -0.1, -0.11];
      break;
    }
    case 'vassoura_katana': {
      part(group, 0.04, 0.6, 0.04, sk(0xc9a876), 0, -0.04, 0); // cabo
      part(group, 0.052, 0.16, 0.052, dark, 0, -0.27, 0); // punho enrolado
      part(group, 0.09, 0.028, 0.09, 0xf4d93d, 0, -0.18, 0); // guarda
      part(group, 0.09, 0.07, 0.075, sk(0xd7263d), 0, 0.28, 0); // amarração
      part(group, 0.2, 0.045, 0.06, wood, 0, 0.33, 0);
      for (let i = 0; i < 9; i++) { // cerdas
        part(group, 0.019, 0.22 + (i % 3) * 0.02, 0.045, i % 2 ? 0xe8b84a : 0xc98f2a, -0.092 + i * 0.023, 0.46, 0);
      }
      muzzle.position.set(0, 0.45, -0.05);
      rightHand = [0, -0.22, 0];
      leftHand = [0, -0.31, 0];
      break;
    }
    case 'blocos': {
      // Cubo de esponja na cor da equipa, com os poros mais escuros
      const dots = new THREE.Color(tint).multiplyScalar(0.6).getHex();
      part(group, 0.19, 0.19, 0.19, tint, 0, 0.02, -0.02);
      for (const [x, y] of [[-0.05, 0.05], [0.04, 0.02], [-0.02, -0.04], [0.06, -0.05], [0.05, 0.08]]) {
        part(group, 0.028, 0.028, 0.006, dots, x, y + 0.02, 0.078);
        part(group, 0.028, 0.006, 0.028, dots, x, 0.118, y - 0.02);
      }
      muzzle.position.set(0, 0.02, -0.14);
      rightHand = [0.02, -0.1, 0.04];
      break;
    }
    default: {
      part(group, 0.1, 0.1, 0.3, 0x888888, 0, 0, 0);
      muzzle.position.set(0, 0, -0.15);
    }
  }

  if (sleeveColor !== undefined) {
    const [rx, ry, rz] = rightHand;
    addArm(group, rightHand, [rx + 0.14, ry - 0.2, rz + 0.3], sleeveColor);
    if (leftHand) {
      const [lx, ly, lz] = leftHand;
      addArm(group, leftHand, [lx - 0.26, ly - 0.2, lz + 0.34], sleeveColor);
    }
  }

  group.add(muzzle);
  group.userData.grip = rightHand; // onde a mão segura (usado na 3ª pessoa)
  group.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return group;
}

export function getWeapon(key) {
  return WEAPONS[key] || WEAPONS.spray_limpa_vidros;
}
