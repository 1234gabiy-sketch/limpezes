// Definições de armas e construtores de modelos 3D "voxel" (blocos) para o LIMPEZES.
import * as THREE from 'three';

export const WEAPON_SKINS = {
  padrao: { label: 'Padrão', color: 0xb0b7bd, emissive: 0x000000 },
  ouro: { label: 'Ouro Brilhante', color: 0xffd700, emissive: 0x332200 },
  neon: { label: 'Néon Tóxico', color: 0x39ff14, emissive: 0x114400 },
  azulejo: { label: 'Camuflagem de Azulejo', color: 0xdfe9f0, emissive: 0x000000, pattern: true }
};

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
  }
};

export const WEAPON_ORDER = ['spray_limpa_vidros', 'ak_perfume', 'cacadeira_desentupidor', 'granada_lixivia', 'martelo_esfregona'];

// Armas com que se começa sempre (grátis), mesmo no Solo. As restantes só se
// desbloqueiam comprando-as na loja com o dinheiro ganho por matar bots.
export const STARTER_WEAPONS = ['spray_limpa_vidros', 'martelo_esfregona'];

// Preço (em $) para desbloquear cada arma pela primeira vez na loja do Solo.
export const WEAPON_PRICES = {
  ak_perfume: 150,
  cacadeira_desentupidor: 120,
  granada_lixivia: 90
};

// Preço para recarregar a reserva de munição ao máximo de uma arma já comprada.
export const AMMO_REFILL_PRICE = 30;

function mat(color, emissive, skinInfo) {
  return new THREE.MeshLambertMaterial({ color, emissive: emissive || 0x000000 });
}

function box(w, h, d, color, emissive) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const m = mat(color, emissive);
  return new THREE.Mesh(geo, m);
}

/**
 * Constrói um modelo "voxel" (blocos) para uma arma, devolvendo um THREE.Group
 * já orientado para ser usado como viewmodel (mão do jogador) ou arma no mundo.
 */
export function buildWeaponModel(weaponKey, skinKey) {
  const skin = WEAPON_SKINS[skinKey] || WEAPON_SKINS.padrao;
  const group = new THREE.Group();
  const bodyColor = skin.color;
  const bodyEmissive = skin.emissive;

  // Ponto de saída do cano/bocal ("muzzle"), usado para desenhar o rasto da
  // bala a sair da própria arma em vez de a sair do centro da câmara (o que
  // parecia o tiro vir "de cima"). É um Object3D vazio, só para posição.
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';

  switch (weaponKey) {
    case 'spray_limpa_vidros': {
      const body = box(0.09, 0.16, 0.3, bodyColor, bodyEmissive);
      const grip = box(0.08, 0.16, 0.08, 0x3a3a3a);
      grip.position.set(0, -0.14, 0.08);
      const nozzle = box(0.05, 0.05, 0.08, 0x224477);
      nozzle.position.set(0, 0.05, -0.18);
      muzzle.position.set(0, 0.05, -0.22);
      group.add(body, grip, nozzle);
      break;
    }
    case 'ak_perfume': {
      const body = box(0.1, 0.14, 0.55, bodyColor, bodyEmissive);
      const mag = box(0.07, 0.22, 0.1, 0xdddddd);
      mag.position.set(0, -0.18, 0.05);
      mag.rotation.x = 0.3;
      const stock = box(0.08, 0.1, 0.22, 0x5a3a2a);
      stock.position.set(0, -0.02, 0.35);
      const barrel = box(0.04, 0.04, 0.2, 0x333333);
      barrel.position.set(0, 0.02, -0.35);
      muzzle.position.set(0, 0.02, -0.45);
      group.add(body, mag, stock, barrel);
      break;
    }
    case 'cacadeira_desentupidor': {
      const body = box(0.12, 0.14, 0.5, bodyColor, bodyEmissive);
      const plunger = box(0.16, 0.16, 0.16, 0xaa3322);
      plunger.position.set(0, 0, -0.33);
      const handle = box(0.06, 0.18, 0.1, 0x3a2a1a);
      handle.position.set(0, -0.18, 0.22);
      muzzle.position.set(0, 0, -0.41);
      group.add(body, plunger, handle);
      break;
    }
    case 'granada_lixivia': {
      const main = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), mat(0xf4f9f9, 0x113322));
      const cap = box(0.08, 0.06, 0.08, 0x2e86de);
      cap.position.set(0, 0.14, 0);
      muzzle.position.set(0, 0, -0.14);
      group.add(main, cap);
      break;
    }
    case 'martelo_esfregona': {
      const handle = box(0.05, 0.75, 0.05, 0xc9a876);
      handle.position.set(0, -0.1, 0);
      const head = box(0.22, 0.14, 0.14, bodyColor, bodyEmissive);
      head.position.set(0, 0.32, 0);
      const strands = box(0.26, 0.1, 0.16, 0xf4f9f9);
      strands.position.set(0, 0.2, 0);
      muzzle.position.set(0, 0.32, -0.1);
      group.add(handle, head, strands);
      break;
    }
    default: {
      group.add(box(0.1, 0.1, 0.3, 0x888888));
      muzzle.position.set(0, 0, -0.15);
    }
  }
  group.add(muzzle);
  group.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return group;
}

export function getWeapon(key) {
  return WEAPONS[key] || WEAPONS.spray_limpa_vidros;
}
