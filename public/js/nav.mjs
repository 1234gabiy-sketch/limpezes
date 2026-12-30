// Caminhos para os bots: A* numa grelha de 1 m. Nos mapas normais contorna
// paredes e móveis; no mapa das ilhas sabe fazer pontes e partir blocos.
import { blockKey } from './physics.mjs';

const R = 0.38;

export class NavGrid {
  constructor(world, half) {
    this.world = world;
    this.half = half;
    this.size = half * 2;
    this.voidMap = world.floor === null;
    const n = this.size * this.size;
    this.wall = new Uint8Array(n);   // obstáculo fixo
    this.ground = new Uint8Array(n); // há chão fixo por baixo
    for (let k = 0; k < this.size; k++) {
      for (let i = 0; i < this.size; i++) {
        const x = i - half + 0.5, z = k - half + 0.5, idx = k * this.size + i;
        this.ground[idx] = !this.voidMap || world.solidPoint(x, -0.2, z) ? 1 : 0;
        // obstáculo = algo mais alto que um degrau à altura do corpo
        this.wall[idx] = world.boxes.some(b => b.y1 > 0.45 && b.y0 < 1.7 &&
          b.x0 < x + R && b.x1 > x - R && b.z0 < z + R && b.z1 > z - R) ? 1 : 0;
      }
    }
  }

  cellOf(x, z) {
    const i = Math.max(0, Math.min(this.size - 1, Math.floor(x + this.half)));
    const k = Math.max(0, Math.min(this.size - 1, Math.floor(z + this.half)));
    return k * this.size + i;
  }

  center(idx) {
    return { x: (idx % this.size) - this.half + 0.5, z: Math.floor(idx / this.size) - this.half + 0.5 };
  }

  // Custo de entrar numa célula (Infinity = não dá). `need` diz o que fazer lá.
  cost(idx, canBuild) {
    if (this.wall[idx]) return { cost: Infinity };
    if (!this.voidMap) return { cost: 1 };
    const x = (idx % this.size) - this.half, z = Math.floor(idx / this.size) - this.half;
    const blocks = this.world.blocks;
    if (blocks.has(blockKey(x, 0, z)) || blocks.has(blockKey(x, 1, z))) return { cost: 9, need: 'break' };
    if (this.ground[idx] || blocks.has(blockKey(x, -1, z))) return { cost: 1 };
    return canBuild ? { cost: 5, need: 'build' } : { cost: Infinity };
  }

  nearestOpen(idx, canBuild) {
    if (this.cost(idx, canBuild).cost < Infinity) return idx;
    const ci = idx % this.size, ck = Math.floor(idx / this.size);
    for (let r = 1; r <= 5; r++) {
      for (let dk = -r; dk <= r; dk++) {
        for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dk)) !== r) continue;
          const i = ci + di, k = ck + dk;
          if (i < 0 || k < 0 || i >= this.size || k >= this.size) continue;
          if (this.cost(k * this.size + i, canBuild).cost < Infinity) return k * this.size + i;
        }
      }
    }
    return idx;
  }

  // Devolve uma lista de pontos [{x, z, need?}] até ao destino (ou até perto).
  findPath(from, to, { canBuild = false, maxNodes = 4000 } = {}) {
    const start = this.cellOf(from.x, from.z);
    const goal = this.nearestOpen(this.cellOf(to.x, to.z), canBuild);
    if (start === goal) return [{ x: to.x, z: to.z }];
    const size = this.size;
    const gi = goal % size, gk = Math.floor(goal / size);
    const diagonal = !this.voidMap; // pontes só a direito
    const h = idx => {
      const dx = Math.abs((idx % size) - gi), dz = Math.abs(Math.floor(idx / size) - gk);
      return diagonal ? Math.max(dx, dz) + 0.414 * Math.min(dx, dz) : dx + dz;
    };
    const g = new Map([[start, 0]]);
    const parent = new Map();
    const need = new Map();
    const closed = new Set();
    const heap = new Heap();
    heap.push(start, h(start));
    let best = start, bestH = h(start);
    while (heap.length && closed.size < maxNodes) {
      const current = heap.pop();
      if (closed.has(current)) continue;
      closed.add(current);
      if (current === goal) { best = goal; break; }
      const hc = h(current);
      if (hc < bestH) { best = current; bestH = hc; }
      const ci = current % size, ck = Math.floor(current / size);
      for (const [di, dk] of diagonal ? DIRS8 : DIRS4) {
        const i = ci + di, k = ck + dk;
        if (i < 0 || k < 0 || i >= size || k >= size) continue;
        const next = k * size + i;
        if (closed.has(next)) continue;
        // na diagonal não se cortam esquinas
        if (di && dk && (this.wall[ck * size + i] || this.wall[k * size + ci])) continue;
        const info = this.cost(next, canBuild);
        if (info.cost === Infinity) continue;
        const total = g.get(current) + info.cost * (di && dk ? 1.414 : 1);
        if (total >= (g.get(next) ?? Infinity)) continue;
        g.set(next, total);
        parent.set(next, current);
        if (info.need) need.set(next, info.need); else need.delete(next);
        heap.push(next, total + h(next));
      }
    }
    const cells = [];
    for (let c = best; c !== start && c !== undefined; c = parent.get(c)) cells.push(c);
    cells.reverse();
    const path = cells.map(c => ({ ...this.center(c), need: need.get(c) }));
    return this.voidMap ? path : this.smooth(from, path);
  }

  // Salta pontos intermédios quando se pode ir a direito.
  smooth(from, path) {
    const out = [];
    let anchor = from, i = 0;
    while (i < path.length) {
      let j = i;
      while (j + 1 < path.length && j - i < 14 && this.walkable(anchor, path[j + 1])) j++;
      out.push(path[j]);
      anchor = path[j];
      i = j + 1;
    }
    return out;
  }

  walkable(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const steps = Math.ceil(len / 0.3);
    const nx = len ? -dz / len * R : 0, nz = len ? dx / len * R : 0;
    for (let s = 0; s <= steps; s++) {
      const t = steps ? s / steps : 0;
      const x = a.x + dx * t, z = a.z + dz * t;
      if (this.wall[this.cellOf(x + nx, z + nz)] || this.wall[this.cellOf(x - nx, z - nz)]) return false;
    }
    return true;
  }
}

const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIRS8 = [...DIRS4, [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Fila de prioridade mínima (heap binário).
class Heap {
  constructor() { this.items = []; this.keys = []; }
  get length() { return this.items.length; }
  push(item, key) {
    let i = this.items.length;
    this.items.push(item);
    this.keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.items[i] = this.items[p];
      this.keys[i] = this.keys[p];
      i = p;
    }
    this.items[i] = item;
    this.keys[i] = key;
  }
  pop() {
    const top = this.items[0];
    const item = this.items.pop(), key = this.keys.pop();
    const n = this.items.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.keys[c + 1] < this.keys[c]) c++;
        if (this.keys[c] >= key) break;
        this.items[i] = this.items[c];
        this.keys[i] = this.keys[c];
        i = c;
      }
      this.items[i] = item;
      this.keys[i] = key;
    }
    return top;
  }
}
