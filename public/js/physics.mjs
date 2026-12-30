// Colisões 3D do LIMPEZES: caixas fixas do mapa (guardadas numa grelha para as
// procurar depressa) e blocos de voxel colocados pelos jogadores. Um "corpo" é
// uma caixa vertical com os pés em (x, y, z), meia-largura r e altura h.

const EPS = 1e-4;
const GRID = 4;
export const BODY_RADIUS = 0.36;
export const BODY_HEIGHT = 1.85;
export const STEP_HEIGHT = 0.45;

export const blockKey = (x, y, z) => `${x},${y},${z}`;

export class CollisionWorld {
  constructor(solids = [], { floor = 0 } = {}) {
    this.floor = floor; // null = vazio (mapa das ilhas)
    this.boxes = [];
    this.grid = new Map();
    this.blocks = new Map();
    this.blockVersion = 0;
    solids.forEach(b => this.addSolid(b));
  }

  addSolid(box) {
    this.boxes.push(box);
    for (let i = Math.floor(box.x0 / GRID); i <= Math.floor(box.x1 / GRID); i++) {
      for (let k = Math.floor(box.z0 / GRID); k <= Math.floor(box.z1 / GRID); k++) {
        const key = `${i},${k}`;
        if (!this.grid.has(key)) this.grid.set(key, []);
        this.grid.get(key).push(box);
      }
    }
  }

  setBlock(x, y, z, data) {
    this.blocks.set(blockKey(x, y, z), { x, y, z, ...data });
    this.blockVersion++;
  }

  removeBlock(x, y, z) {
    if (this.blocks.delete(blockKey(x, y, z))) this.blockVersion++;
  }

  blockAt(x, y, z) { return this.blocks.get(blockKey(x, y, z)) || null; }

  // Todas as caixas (fixas e blocos) que se sobrepõem ao volume dado.
  overlapping(x0, x1, y0, y1, z0, z1) {
    const out = [];
    const hit = b => b.x0 < x1 - EPS && b.x1 > x0 + EPS && b.y0 < y1 - EPS && b.y1 > y0 + EPS &&
      b.z0 < z1 - EPS && b.z1 > z0 + EPS;
    for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) {
      for (let k = Math.floor(z0 / GRID); k <= Math.floor(z1 / GRID); k++) {
        const cell = this.grid.get(`${i},${k}`);
        if (!cell) continue;
        for (const b of cell) if (hit(b) && !out.includes(b)) out.push(b);
      }
    }
    if (this.blocks.size) {
      for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
        for (let y = Math.floor(y0); y <= Math.floor(y1); y++) {
          for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
            if (!this.blocks.has(blockKey(x, y, z))) continue;
            const b = { x0: x, x1: x + 1, y0: y, y1: y + 1, z0: z, z1: z + 1, block: true };
            if (hit(b)) out.push(b);
          }
        }
      }
    }
    return out;
  }

  bodyOverlaps(x, y, z, r = BODY_RADIUS, h = BODY_HEIGHT) {
    return this.overlapping(x - r, x + r, y, y + h, z - r, z + r);
  }

  solidPoint(x, y, z) { return this.overlapping(x - 0.001, x + 0.001, y - 0.001, y + 0.001, z - 0.001, z + 0.001).length > 0; }

  // Primeiro obstáculo que um raio encontra: { dist, normal, cell } ou null.
  raycast(origin, dir, maxDist, { floor = false } = {}) {
    let best = null;
    const ox = origin.x, oy = origin.y, oz = origin.z;
    const ex = ox + dir.x * maxDist, ey = oy + dir.y * maxDist, ez = oz + dir.z * maxDist;
    const sx0 = Math.min(ox, ex), sx1 = Math.max(ox, ex);
    const sy0 = Math.min(oy, ey), sy1 = Math.max(oy, ey);
    const sz0 = Math.min(oz, ez), sz1 = Math.max(oz, ez);
    for (const b of this.boxes) {
      if (b.x0 > sx1 || b.x1 < sx0 || b.y0 > sy1 || b.y1 < sy0 || b.z0 > sz1 || b.z1 < sz0) continue;
      const hit = rayBox(origin, dir, b);
      if (hit && hit.dist <= maxDist && (!best || hit.dist < best.dist)) best = { dist: hit.dist, normal: hit.normal, cell: null };
    }
    if (this.blocks.size) {
      const voxel = this.raycastBlocks(origin, dir, best ? best.dist : maxDist);
      if (voxel) best = voxel;
    }
    if (floor && this.floor !== null && dir.y < -EPS) {
      const t = (this.floor - oy) / dir.y;
      if (t >= 0 && t <= maxDist && (!best || t < best.dist)) best = { dist: t, normal: [0, 1, 0], cell: null };
    }
    return best;
  }

  // Percorre a grelha de voxels célula a célula (DDA).
  raycastBlocks(origin, dir, maxDist) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const step = [Math.sign(dir.x), Math.sign(dir.y), Math.sign(dir.z)];
    const delta = [dir.x, dir.y, dir.z].map(d => (d === 0 ? Infinity : Math.abs(1 / d)));
    const next = [[origin.x, x, 0], [origin.y, y, 1], [origin.z, z, 2]].map(([o, c, i]) => {
      if (step[i] === 0) return Infinity;
      return (step[i] > 0 ? c + 1 - o : o - c) * delta[i];
    });
    let t = 0;
    let normal = [0, 0, 0];
    while (t <= maxDist) {
      if (this.blocks.has(blockKey(x, y, z))) return { dist: t, normal, cell: { x, y, z } };
      const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : (next[1] < next[2] ? 1 : 2);
      t = next[axis];
      next[axis] += delta[axis];
      if (axis === 0) x += step[0]; else if (axis === 1) y += step[1]; else z += step[2];
      normal = [0, 0, 0];
      normal[axis] = -step[axis];
    }
    return null;
  }

  lineOfSight(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.01) return true;
    return !this.raycast(a, { x: dx / dist, y: dy / dist, z: dz / dist }, dist - 0.05);
  }
}

// Raio contra caixa (método das fatias), com a normal da face atingida.
export function rayBox(origin, dir, b) {
  let tmin = -Infinity, tmax = Infinity, axis = -1;
  const o = [origin.x, origin.y, origin.z], d = [dir.x, dir.y, dir.z];
  const mn = [b.x0, b.y0, b.z0], mx = [b.x1, b.y1, b.z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < mn[i] || o[i] > mx[i]) return null;
      continue;
    }
    let t1 = (mn[i] - o[i]) / d[i], t2 = (mx[i] - o[i]) / d[i];
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tmin) { tmin = t1; axis = i; }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  const normal = [0, 0, 0];
  if (tmin > 0 && axis >= 0) normal[axis] = -Math.sign(d[axis]);
  return { dist: Math.max(0, tmin), normal };
}

/**
 * Move um corpo { x, y, z, vy, onGround } eixo a eixo, a parar nas caixas.
 * `dx`/`dz` é o deslocamento horizontal; a gravidade aplica-se antes, em vy.
 * Devolve true se bateu em algo na horizontal.
 */
export function moveBody(world, body, dx, dy, dz, { r = BODY_RADIUS, h = BODY_HEIGHT, step = STEP_HEIGHT } = {}) {
  const count = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 0.25));
  let blocked = false;
  let landed = false;
  for (let s = 0; s < count; s++) {
    for (const [axis, amount] of [['x', dx / count], ['z', dz / count]]) {
      if (!amount) continue;
      body[axis] += amount;
      const hits = world.bodyOverlaps(body.x, body.y, body.z, r, h);
      if (!hits.length) continue;
      // degrau baixo: sobe em vez de travar
      const top = Math.max(...hits.map(b => b.y1));
      if (body.onGround && top - body.y <= step && !world.bodyOverlaps(body.x, top, body.z, r, h).length) {
        body.y = top;
        continue;
      }
      blocked = true;
      const lo = axis + '0', hi = axis + '1';
      body[axis] = amount > 0
        ? Math.min(...hits.map(b => b[lo])) - r - EPS
        : Math.max(...hits.map(b => b[hi])) + r + EPS;
    }
    if (dy) {
      body.y += dy / count;
      const hits = world.bodyOverlaps(body.x, body.y, body.z, r, h);
      if (hits.length) {
        if (dy < 0) { body.y = Math.max(...hits.map(b => b.y1)); landed = true; }
        else body.y = Math.min(...hits.map(b => b.y0)) - h - EPS;
        body.vy = 0;
        dy = 0;
      }
      if (world.floor !== null && body.y <= world.floor) {
        body.y = world.floor;
        body.vy = 0;
        landed = true;
        dy = 0;
      }
    }
  }
  body.onGround = landed;
  return blocked;
}

// Gravidade + movimento de um frame.
export function stepBody(world, body, dx, dz, dt, gravity, opts) {
  body.vy = Math.max(-30, body.vy - gravity * dt);
  return moveBody(world, body, dx, body.vy * dt, dz, opts);
}

// Rede de segurança: se o corpo estiver dentro de uma caixa, sai pelo lado
// mais curto (nunca fica preso para sempre).
export function unstick(world, body, r = BODY_RADIUS, h = BODY_HEIGHT) {
  for (let pass = 0; pass < 4; pass++) {
    const hits = world.bodyOverlaps(body.x, body.y, body.z, r, h);
    if (!hits.length) return;
    const b = hits[0];
    const exits = [
      ['x', b.x0 - r - EPS, Math.abs(body.x - (b.x0 - r))],
      ['x', b.x1 + r + EPS, Math.abs(b.x1 + r - body.x)],
      ['z', b.z0 - r - EPS, Math.abs(body.z - (b.z0 - r))],
      ['z', b.z1 + r + EPS, Math.abs(b.z1 + r - body.z)],
      ['y', b.y1, Math.abs(b.y1 - body.y) * 1.2]
    ].sort((a, c) => a[2] - c[2]);
    body[exits[0][0]] = exits[0][1];
  }
}

// Colisão entre jogadores/bots: empurra `body` para fora de `other`.
// `share` = parte do recuo que cabe a `body` (1 = só ele se mexe).
export function separate(world, body, other, share = 0.5, r = BODY_RADIUS, h = BODY_HEIGHT) {
  if (Math.abs(body.y - other.y) > h * 0.85) return false;
  let dx = body.x - other.x, dz = body.z - other.z;
  let dist = Math.hypot(dx, dz);
  const min = r * 2;
  if (dist >= min) return false;
  if (dist < 1e-4) { dx = 1; dz = 0; dist = 1; }
  const push = (min - Math.min(dist, min)) * share;
  const onGround = body.onGround;
  moveBody(world, body, (dx / dist) * push, 0, (dz / dist) * push, { r, h, step: 0 });
  body.onGround = onGround;
  return true;
}
