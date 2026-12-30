// LIMPEZES — os mapas descritos só com dados (sem Three.js): paredes, móveis,
// pontos de spawn e objetivos. O cliente desenha-os (maps.js), o servidor usa os
// mesmos spawns e geradores, e os testes confirmam que ninguém nasce preso.
//
// Os três mapas normais têm 104 x 104 e são iguais nos quatro cantos (cada
// equipa tem o mesmo terreno): desenha-se um quadrante e roda-se 4 vezes.

export const TEAM_ROTATION = [0, 2, 1, 3]; // azul, vermelho, verde, amarelo
export const STATIC_MAPS = ['casa_banho', 'supermercado', 'cozinha'];

// Roda (x, z) em múltiplos de 90° à volta do centro do mapa.
export function rotXZ(x, z, k) {
  switch (((k % 4) + 4) % 4) {
    case 1: return [-z, x];
    case 2: return [-x, -z];
    case 3: return [z, -x];
    default: return [x, z];
  }
}

function rotBox(b, k) {
  const [ax, az] = rotXZ(b.x0, b.z0, k);
  const [bx, bz] = rotXZ(b.x1, b.z1, k);
  return { ...b, x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) };
}

// Caixa de colisão de cada móvel especial, antes de rodar e escalar.
export const PROP_SIZES = {
  toilet: { x0: -0.75, x1: 0.75, z0: -1.3, z1: 0.75, h: 2.05 },
  shelf: { x0: -0.7, x1: 0.7, z0: -0.27, z1: 0.27, h: 2.1 },
  stove: { x0: -0.9, x1: 0.9, z0: -0.65, z1: 0.68, h: 1.05 },
  bottle: { x0: -0.7, x1: 0.7, z0: -0.7, z1: 0.7, h: 2.6 },
  rolls: { x0: -0.9, x1: 0.9, z0: -0.9, z1: 0.9, h: 1.8 },
  duck: { x0: -1.2, x1: 1.2, z0: -1.4, z1: 1.4, h: 2.2 },
  pot: { x0: -1.3, x1: 1.3, z0: -1.3, z1: 1.3, h: 2.0 }
};

export function propBox(prop) {
  const s = PROP_SIZES[prop.type];
  const local = { x0: s.x0 * prop.scale, x1: s.x1 * prop.scale, z0: s.z0 * prop.scale, z1: s.z1 * prop.scale };
  const r = rotBox(local, prop.rot);
  return { x0: r.x0 + prop.x, x1: r.x1 + prop.x, y0: 0, y1: s.h * prop.scale, z0: r.z0 + prop.z, z1: r.z1 + prop.z };
}

class Layout {
  constructor() {
    this.parts = [];
    this.props = [];
  }

  // Caixa dada pelo centro (x, z) e tamanho (w, d, h); y é a base.
  add(x, z, w, d, h, mat, { y = 0, solid = true } = {}) {
    this.parts.push({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, mat, solid });
  }

  prop(type, x, z, rot = 0, scale = 1) {
    this.props.push({ type, x, z, rot, scale });
  }

  // Repete o que `fn` desenhar nos quatro cantos, rodando 90° de cada vez.
  fourfold(fn) {
    for (let k = 0; k < 4; k++) {
      fn({
        add: (x, z, w, d, h, mat, opts) => {
          const [rx, rz] = rotXZ(x, z, k);
          this.add(rx, rz, k % 2 ? d : w, k % 2 ? w : d, h, mat, opts);
        },
        prop: (type, x, z, rot = 0, scale = 1) => {
          const [rx, rz] = rotXZ(x, z, k);
          this.prop(type, rx, rz, (rot + k) % 4, scale);
        },
        k
      }, k);
    }
  }

  solids() {
    return [...this.parts.filter(p => p.solid).map(({ x0, x1, y0, y1, z0, z1 }) => ({ x0, x1, y0, y1, z0, z1 })),
      ...this.props.map(propBox)];
  }
}

// ------------------------------------------------------------ peças comuns
const HALF = 52;
const WALL_H = 8;
// Lugares dentro da base de canto (quadrante azul: x e z negativos).
const BASE_SPAWNS = [[-44, -44], [-40, -46], [-46, -40], [-36, -46], [-46, -36], [-40, -40]];
// Quatro pontos por quadrante = 16 spawns individuais, alternando os cantos.
const QUADRANT_SPAWNS = [[-46, -46], [-12, -44], [-44, -12], [-22, -22]];

const at = ([x, z], k) => {
  const [rx, rz] = rotXZ(x, z, k);
  return { x: rx, y: 0, z: rz };
};

function cornerSpawns() {
  const teamSpawns = TEAM_ROTATION.map(k => BASE_SPAWNS.map(p => at(p, k)));
  const ffaSpawns = [];
  for (let i = 0; i < 16; i++) ffaSpawns.push(at(QUADRANT_SPAWNS[Math.floor(i / 4)], TEAM_ROTATION[i % 4]));
  const shopSpots = TEAM_ROTATION.map(k => at([-35.5, -48], k));
  return { teamSpawns, ffaSpawns, shopSpots };
}

// Muros baixos que desenham a base de cada canto e a bandeira da equipa.
function cornerBases(L, wallMat) {
  L.fourfold((q, k) => {
    const team = TEAM_ROTATION.indexOf(k);
    q.add(-47.75, -32, 7.5, 0.6, 2.4, wallMat);
    q.add(-32, -47.75, 0.6, 7.5, 2.4, wallMat);
    q.add(-47.75, -32, 7.6, 0.7, 0.25, `team${team}`, { y: 2.4, solid: false });
    q.add(-32, -47.75, 0.7, 7.6, 0.25, `team${team}`, { y: 2.4, solid: false });
    q.add(-49.5, -49.5, 0.25, 0.25, 5, 'metal', { solid: false }); // mastro
    q.add(-48.3, -49.5, 2.2, 0.08, 1.3, `team${team}`, { y: 3.6, solid: false }); // bandeira
    q.add(-41, -41, 10, 10, 0.02, `floor${team}`, { solid: false }); // tapete da base
  });
}

function perimeter(L) {
  L.add(0, -HALF, HALF * 2 + 1, 1, WALL_H, 'wall');
  L.add(0, HALF, HALF * 2 + 1, 1, WALL_H, 'wall');
  L.add(-HALF, 0, 1, HALF * 2 + 1, WALL_H, 'wall');
  L.add(HALF, 0, 1, HALF * 2 + 1, WALL_H, 'wall');
}

// Candeeiros no teto, só para dar profundidade (não colidem).
function lamps(L) {
  for (let x = -39; x <= 39; x += 13) {
    for (let z = -39; z <= 39; z += 26) L.add(x, z, 4, 1.2, 0.15, 'lamp', { y: WALL_H - 0.2, solid: false });
  }
}

// ------------------------------------------------- Casa de Banho Gigante
function casaBanho() {
  const L = new Layout();
  perimeter(L);
  cornerBases(L, 'stall');
  L.fourfold(q => {
    // fila de cubículos, cada um com a sua sanita gigante
    for (const x of [-46, -41, -36, -31, -26]) q.add(x, -21.75, 0.3, 5.5, 3.2, 'stall');
    q.add(-36, -24.65, 20.3, 0.3, 3.2, 'stall');
    for (const x of [-43.5, -38.5, -33.5, -28.5]) q.prop('toilet', x, -22.6, 0, 1.2);
    // lavatórios com espelho
    q.add(-18, -36, 10, 1.6, 1.1, 'counter');
    q.add(-20, -36.95, 6, 0.3, 2, 'mirror', { y: 1.1 });
    for (const x of [-21, -18, -15]) q.add(x, -35.4, 1.1, 0.5, 0.04, 'water', { y: 1.1, solid: false });
    // divisórias altas
    q.add(-24, -12, 10, 0.8, 4.5, 'wall');
    q.add(-12, -24, 0.8, 10, 4.5, 'wall');
    // banheira de canto
    q.add(-42, -8, 8, 0.6, 0.9, 'porcelain');
    q.add(-42, -4, 8, 0.6, 0.9, 'porcelain');
    q.add(-45.7, -6, 0.6, 3.4, 0.9, 'porcelain');
    q.add(-38.3, -6, 0.6, 3.4, 0.9, 'porcelain');
    q.add(-42, -6, 6.8, 3.4, 0.45, 'water', { solid: false });
    // obstáculos soltos
    q.prop('bottle', -14, -34, 0, 1);
    q.prop('rolls', -34, -13, 0, 1);
    q.add(-30, -40, 1.6, 6, 1.1, 'counter');
    q.add(-6, -44, 6, 1, 2.2, 'stall');
  });
  // banheira gigante no centro, com 4 entradas
  L.fourfold(q => {
    q.add(-5.25, -8, 6.5, 1, 1.1, 'porcelain');
    q.add(5.25, -8, 6.5, 1, 1.1, 'porcelain');
    q.add(-5.25, -8, 6.6, 1.15, 0.2, 'accent', { y: 1.1, solid: false });
    q.add(5.25, -8, 6.6, 1.15, 0.2, 'accent', { y: 1.1, solid: false });
  });
  L.add(0, 0, 15, 15, 0.05, 'water', { solid: false });
  L.prop('duck', 0, 0, 0, 1);
  lamps(L);
  return {
    label: 'Casa de Banho Gigante', fog: 0xcdeef0, accent: 0x2e86de,
    ...cornerSpawns(), bossSpawn: { x: 0, y: 0, z: 5 }, koth: { x: 0, z: 0, r: 6.5 }, layout: L
  };
}

// ---------------------------------------------- Supermercado Escorregadio
function supermercado() {
  const L = new Layout();
  perimeter(L);
  cornerBases(L, 'crate');
  L.fourfold(q => {
    // três corredores de prateleiras, com uma passagem a meio
    for (const x of [-26, -19, -12]) {
      for (const [z0, z1] of [[-40, -32.5], [-29.5, -22]]) {
        const z = (z0 + z1) / 2, len = z1 - z0;
        q.add(x, z, 1.4, len, 3.2, 'shelfBlock');
        for (let i = 0; i < Math.floor(len); i++) {
          for (const [side, y] of [[-0.75, 0.35], [-0.75, 1.45], [0.75, 0.9], [0.75, 2.05]]) {
            q.add(x + side, z0 + 0.6 + i, 0.14, 0.55, 0.5, `product${(i + (y > 1 ? 1 : 0) + (side > 0 ? 2 : 0)) % 4}`, { y, solid: false });
          }
        }
      }
    }
    // caixas de pagamento
    for (const x of [-38, -33, -28]) {
      q.add(x, -13, 1.2, 6, 1.1, 'counter');
      q.add(x, -15.4, 0.5, 0.4, 0.5, 'metal', { y: 1.1, solid: false });
    }
    // paletes para subir (parkour)
    q.add(-40, -24, 2.4, 2.4, 1, 'crate');
    q.add(-42.4, -24, 2.4, 2.4, 2, 'crate');
    q.add(-42.4, -26.4, 2.4, 2.4, 1, 'crate');
    // arcas frigoríficas
    q.add(-48.5, -22, 1.8, 14, 3, 'fridge');
    q.add(-22, -48.5, 14, 1.8, 3, 'fridge');
    q.prop('shelf', -7, -20, 1, 1.5);
    q.prop('shelf', -7, -34, 1, 1.5);
    q.prop('shelf', -33, -4, 0, 1.5);
    q.add(-20, -8, 3, 3, 1.1, 'crate');
    q.add(-8, -10, 1.5, 4, 1.1, 'counter');
  });
  // pirâmide de promoções no centro (3 degraus de 1 m)
  L.add(0, 0, 6, 6, 1, 'crate');
  L.add(0, 0, 3.8, 3.8, 1, 'accent', { y: 1 });
  L.add(0, 0, 1.8, 1.8, 1, 'shelfBlock', { y: 2 });
  lamps(L);
  return {
    label: 'Supermercado Escorregadio', fog: 0xe4e0c8, accent: 0xff8f1f,
    ...cornerSpawns(), bossSpawn: { x: 0, y: 0, z: 5.5 }, koth: { x: 0, z: 0, r: 7 }, layout: L
  };
}

// --------------------------------------------------- Cozinha Industrial
function cozinha() {
  const L = new Layout();
  perimeter(L);
  cornerBases(L, 'steel');
  L.fourfold(q => {
    // bancadas (dá para saltar para cima)
    q.add(-20, -36, 8, 3, 1.1, 'counter');
    q.add(-36, -21, 3, 8, 1.1, 'counter');
    q.add(-15.5, -15.5, 5, 5, 1.1, 'counter');
    q.add(-30, -30, 3, 3, 1.1, 'counter');
    // fogões
    q.prop('stove', -27, -36, 0, 1.3);
    q.prop('stove', -36, -29.5, 1, 1.3);
    q.prop('stove', -10, -30, 1, 1.3);
    q.prop('stove', -30, -10, 0, 1.3);
    // frigoríficos altos
    q.add(-48.5, -24, 2.2, 3.4, 3.8, 'fridge');
    q.add(-48.5, -19.5, 2.2, 3.4, 3.8, 'fridge');
    q.add(-24, -48.5, 3.4, 2.2, 3.8, 'fridge');
    q.add(-19.5, -48.5, 3.4, 2.2, 3.8, 'fridge');
    // despensa com duas portas
    q.add(-47.5, -16.5, 7, 0.5, 3.5, 'wall');
    q.add(-36, -16.5, 4, 0.5, 3.5, 'wall');
    q.add(-44, -5.5, 14, 0.5, 3.5, 'wall');
    q.add(-34, -14, 0.5, 5, 3.5, 'wall');
    q.add(-34, -6.5, 0.5, 2, 3.5, 'wall');
    q.add(-48, -9, 3, 1.2, 2.2, 'crate');
    // pilares e prateleiras
    q.add(-12, -38.5, 1.6, 1.6, 8, 'steel');
    q.add(-24, -24.5, 6, 0.8, 2.6, 'steel');
    q.prop('shelf', -6, -38, 1, 1.5);
  });
  // panela gigante ao centro e bancadas à volta
  L.prop('pot', 0, 0, 0, 1);
  L.fourfold(q => q.add(0, -8.5, 7, 1.4, 1.1, 'counter'));
  lamps(L);
  return {
    label: 'Cozinha Industrial', fog: 0xb9c6c6, accent: 0xd7263d,
    ...cornerSpawns(), bossSpawn: { x: 0, y: 0, z: 5 }, koth: { x: 0, z: 0, r: 7 }, layout: L
  };
}

// ------------------------------------------------------- Ilhas do Sumo
// Mapa do JuiceWars: ilhas sobre o vazio. O chão são as próprias ilhas.
function ilhas() {
  const L = new Layout();
  const juices = [], generators = [], vendors = [], teamSpawns = [];
  const island = (x0, x1, z0, z1, k, top) => {
    const b = rotBox({ x0, x1, z0, z1 }, k);
    const w = b.x1 - b.x0, d = b.z1 - b.z0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    L.add(x, z, w, d, 0.6, top, { y: -0.6 });
    L.add(x, z, w - 0.8, d - 0.8, 2.4, 'dirt', { y: -3 });
  };
  TEAM_ROTATION.forEach((k, team) => {
    island(-37, -23, -7, 7, k, `island${team}`);
    const [jx, jz] = rotXZ(-34.5, 0.5, k);
    L.add(jx, jz, 1, 1, 1, 'metal'); // pedestal do sumo
    juices.push({ team, x: jx, y: 1, z: jz });
    const [gx, gz] = rotXZ(-29.5, -4.5, k);
    generators.push({ team, x: gx, z: gz, value: 1, interval: 1000, max: 32 });
    L.add(gx, gz, 1.6, 1.6, 0.06, 'metal', { solid: false });
    const [vx, vz] = rotXZ(-30, 5.5, k);
    L.add(vx, vz, k % 2 ? 1 : 2, k % 2 ? 2 : 1, 1, 'crate'); // balcão do vendedor
    L.add(vx, vz, 0.7, 0.7, 0.7, `team${team}`, { y: 1.9, solid: false });
    const [sx, sz] = rotXZ(-30, 4.2, k);
    vendors.push({ team, x: sx, z: sz });
    teamSpawns.push([[-30.5, -1.5], [-30.5, 1.5], [-27.5, -1.5], [-27.5, 1.5], [-32.5, -3], [-32.5, 3]].map(p => at(p, k)));
  });
  L.fourfold(q => {
    q.add(-5.5, 0, 1, 6, 2, 'crate'); // muros à volta do gerador dourado
  });
  L.fourfold((q, k) => island(-21, -15, -21, -15, k, 'islandStep'));
  L.add(0, 0, 18, 18, 0.6, 'islandCenter', { y: -0.6 });
  L.add(0, 0, 17.2, 17.2, 2.4, 'dirt', { y: -3 });
  L.add(0, 0, 2.2, 2.2, 0.06, 'gold', { solid: false });
  generators.push({ team: null, x: 0, z: 0, value: 4, interval: 3000, max: 8 });
  return {
    label: 'Ilhas do Sumo', fog: 0x9fd8ff, accent: 0xffd400, juiceOnly: true,
    half: 48, bounds: 46, voidY: -10, ceiling: null,
    teamSpawns, ffaSpawns: teamSpawns.flat(), shopSpots: [], juices, generators, vendors,
    bossSpawn: { x: 0, y: 0, z: 3 }, koth: { x: 0, z: 0, r: 6 }, layout: L
  };
}

const BUILDERS = { casa_banho: casaBanho, supermercado, cozinha, ilhas };
const cache = new Map();

export function getMapData(key) {
  const name = BUILDERS[key] ? key : 'casa_banho';
  if (!cache.has(name)) {
    const data = BUILDERS[name]();
    const { layout } = data;
    delete data.layout;
    cache.set(name, {
      key: name, half: HALF, bounds: HALF - 0.9, ceiling: WALL_H, ...data,
      parts: layout.parts, props: layout.props, solids: layout.solids()
    });
  }
  return cache.get(name);
}

export function mapLabel(key) {
  return getMapData(key).label;
}
