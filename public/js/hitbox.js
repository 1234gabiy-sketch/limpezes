// Hitboxes detalhadas do avatar: caixas separadas para cabeça, tronco, braços e
// pernas. Cada caixa vive dentro de um nó do rig (anca, braço, perna), por isso
// acompanha a posição, a rotação, o tamanho (Chefe) e as animações do boneco.
import * as THREE from 'three';

// Interseção raio/caixa (AABB) pelo método das "fatias". Devolve a distância
// até à entrada na caixa (0 se o raio já começa lá dentro) ou null.
export function rayAABB(origin, dir, min, max) {
  let tmin = 0, tmax = Infinity;
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  const mn = [min.x, min.y, min.z];
  const mx = [max.x, max.y, max.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < mn[i] || o[i] > mx[i]) return null;
    } else {
      let t1 = (mn[i] - o[i]) / d[i];
      let t2 = (mx[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

// Medidas em coordenadas locais do nó indicado (ver avatar.js). A "cabeça" é
// a parte de cima do boneco, da base do visor (1.45) até ao topo (1.98).
// Chapéus e acessórios NÃO contam, para ninguém ficar em desvantagem.
const HITBOXES = [
  { part: 'head', node: 'hips', center: [0, 1.625, 0.03], size: [0.62, 0.35, 0.48] },
  { part: 'head', node: 'hips', center: [0, 1.89, 0], size: [0.52, 0.18, 0.36] },
  { part: 'torso', node: 'hips', center: [0, 1.035, 0], size: [0.62, 0.83, 0.42] },
  { part: 'torso', node: 'hips', center: [0, 1.18, -0.31], size: [0.44, 0.6, 0.2], needs: 'hasBackpack' },
  { part: 'arm', node: 'armL', center: [0, -0.31, 0.01], size: [0.19, 0.64, 0.22] },
  { part: 'arm', node: 'armR', center: [0, -0.31, 0.01], size: [0.19, 0.64, 0.22] },
  { part: 'leg', node: 'legL', center: [0, -0.32, 0.03], size: [0.24, 0.64, 0.34] },
  { part: 'leg', node: 'legR', center: [0, -0.32, 0.03], size: [0.24, 0.64, 0.34] }
].map(hb => {
  const c = new THREE.Vector3(...hb.center);
  const half = new THREE.Vector3(...hb.size).multiplyScalar(0.5);
  return { ...hb, min: c.clone().sub(half), max: c.clone().add(half) };
});

const DEBUG_COLORS = { head: 0xff3b3b, torso: 0xffd400, arm: 0x3fa9f5, leg: 0x35d07f };

const _inv = new THREE.Matrix4();
const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();

/**
 * Lança um raio contra um avatar e devolve a parte atingida mais próxima:
 * { part: 'head'|'torso'|'arm'|'leg', dist, point } ou null se falhar.
 */
export function raycastAvatar(avatar, origin, dir, maxDist = Infinity) {
  const rig = avatar.userData.rig;
  if (!rig) return null;
  avatar.updateMatrixWorld(true);
  let best = null;
  for (const hb of HITBOXES) {
    if (hb.needs && !rig[hb.needs]) continue;
    const node = rig[hb.node];
    // O teste faz-se no espaço local da caixa (assim ela pode estar rodada).
    _inv.copy(node.matrixWorld).invert();
    _origin.copy(origin).applyMatrix4(_inv);
    _dir.copy(dir).transformDirection(_inv);
    const t = rayAABB(_origin, _dir, hb.min, hb.max);
    if (t === null) continue;
    const point = _origin.clone().addScaledVector(_dir, t).applyMatrix4(node.matrixWorld);
    const dist = origin.distanceTo(point);
    if (dist <= maxDist && (!best || dist < best.dist)) best = { part: hb.part, dist, point };
  }
  return best;
}

// Desenha (ou esconde) o contorno colorido das hitboxes, para se poderem ver.
export function setHitboxDebug(avatar, on) {
  const rig = avatar.userData.rig;
  if (!rig) return;
  if (!avatar.userData.hitHelpers) {
    if (!on) return;
    avatar.userData.hitHelpers = HITBOXES.filter(hb => !hb.needs || rig[hb.needs]).map(hb => {
      const box = new THREE.BoxGeometry(...hb.size);
      const lines = new THREE.LineSegments(
        new THREE.EdgesGeometry(box),
        new THREE.LineBasicMaterial({ color: DEBUG_COLORS[hb.part], depthTest: false })
      );
      box.dispose();
      lines.position.set(...hb.center);
      lines.renderOrder = 10;
      rig[hb.node].add(lines);
      return lines;
    });
  }
  avatar.userData.hitHelpers.forEach(l => { l.visible = on; });
}
