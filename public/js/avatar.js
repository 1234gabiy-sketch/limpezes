// Construção do avatar "Among Us" pixelado/voxel: cápsula + mochila + visor + acessórios.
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

function boxMesh(w, h, d, color) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
}

/**
 * Constrói o avatar completo como THREE.Group.
 * options: { colorHex, outfit, hat, name }
 */
export function buildAvatar(options = {}) {
  const colorHex = options.colorHex ?? 0x2e86de;
  const outfit = options.outfit || 'nenhum';
  const hat = options.hat || 'nenhum';

  const group = new THREE.Group();
  group.name = 'avatar';

  // Corpo tipo cápsula (Among Us)
  const bodyMat = new THREE.MeshLambertMaterial({ color: colorHex });
  const bodyGeo = new THREE.CapsuleGeometry(0.34, 0.55, 4, 10);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.6;
  group.add(body);

  // Visor (vidro)
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 10, 8, 0, Math.PI * 1.3, 0, Math.PI * 0.7),
    new THREE.MeshPhongMaterial({ color: 0x9fe8ff, shininess: 90 })
  );
  visor.scale.set(1, 0.75, 0.6);
  visor.position.set(0.14, 0.88, 0);
  visor.rotation.y = Math.PI / 2;
  group.add(visor);

  // Mochila
  const backpack = boxMesh(0.22, 0.34, 0.2, shade(colorHex, -0.25));
  backpack.position.set(-0.26, 0.62, 0);
  group.add(backpack);

  // Pernas simples (dois pequenos blocos)
  const legMat = new THREE.MeshLambertMaterial({ color: shade(colorHex, -0.35) });
  const legL = boxMesh(0.14, 0.22, 0.16, 0x000000);
  legL.material = legMat; legL.position.set(0.1, 0.11, 0.12);
  const legR = legL.clone(); legR.position.z = -0.12;
  group.add(legL, legR);

  // Roupa opcional
  if (outfit === 'avental') {
    const apron = boxMesh(0.38, 0.5, 0.06, 0xffffff);
    apron.position.set(0.2, 0.55, 0);
    group.add(apron);
  } else if (outfit === 'gala') {
    const bow = boxMesh(0.14, 0.08, 0.06, 0x111111);
    bow.position.set(0.2, 0.95, 0);
    const jacket = boxMesh(0.4, 0.4, 0.06, 0x111111);
    jacket.position.set(0.19, 0.55, 0);
    group.add(bow, jacket);
  } else if (outfit === 'colete') {
    const vest = boxMesh(0.4, 0.42, 0.42, 0x4a5a3a);
    vest.position.set(0, 0.6, 0);
    vest.scale.set(1.02, 1.0, 1.02);
    const pouch = boxMesh(0.12, 0.12, 0.08, 0x2a2a2a);
    pouch.position.set(0.22, 0.45, 0.15);
    group.add(vest, pouch);
  }

  // Chapéu / Máscara opcional
  if (hat === 'mascara_gas') {
    const mask = boxMesh(0.3, 0.26, 0.26, 0x333333);
    mask.position.set(0.1, 0.9, 0);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), new THREE.MeshLambertMaterial({ color: 0x222222 }));
    tube.rotation.z = Math.PI / 2;
    tube.position.set(0.25, 0.82, 0);
    group.add(mask, tube);
  } else if (hat === 'luva_cabeca') {
    const glove = boxMesh(0.3, 0.22, 0.3, 0xffcc44);
    glove.position.set(0, 1.08, 0);
    group.add(glove);
  } else if (hat === 'coroa') {
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.1, 8), new THREE.MeshLambertMaterial({ color: 0xffd700 }));
    crownBase.position.set(0, 1.08, 0);
    group.add(crownBase);
    for (let i = 0; i < 5; i++) {
      const spike = boxMesh(0.05, 0.12, 0.05, 0xffd700);
      const ang = (i / 5) * Math.PI * 2;
      spike.position.set(Math.cos(ang) * 0.17, 1.18, Math.sin(ang) * 0.17);
      group.add(spike);
    }
  } else if (hat === 'oculos') {
    const glasses = boxMesh(0.32, 0.08, 0.05, 0x111111);
    glasses.position.set(0.2, 0.9, 0);
    group.add(glasses);
  }

  group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.userData.headHeight = 1.5;
  return group;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  hsl.l = Math.max(0, Math.min(1, hsl.l + amt));
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return c.getHex();
}

export function colorIdToHex(id) {
  const found = SUIT_COLORS.find(c => c.id === id);
  return found ? found.hex : SUIT_COLORS[1].hex;
}
