// Efeitos e projéteis: rastos de bala, explosões, granadas e rolos da bazuca.
import * as THREE from 'three';

const rollPaper = new THREE.MeshLambertMaterial({ color: 0xfdfdfd, emissive: 0x555555 });
const rollCore = new THREE.MeshLambertMaterial({ color: 0xb89b72 });
const grenadeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });

function rocketMesh() {
  const group = new THREE.Group();
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.18, 8), rollPaper);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.19, 6), rollCore);
  roll.rotation.x = core.rotation.x = Math.PI / 2;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.5), rollPaper); // folha a esvoaçar
  tail.position.set(0, 0.12, -0.3);
  group.add(roll, core, tail);
  return group;
}

export class Effects {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.tracers = [];
    this.blasts = [];
    this.grenades = [];
    this.rockets = [];
    this.time = 0;
  }

  // Traço luminoso (só visual: o acerto já foi calculado na hora).
  tracer(origin, dir, dist, color = 0xfff6c9) {
    const len = Math.max(0.3, Math.min(dist, 70));
    const geo = new THREE.CylinderGeometry(0.012, 0.012, len, 4);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, len / 2); // o lookAt aponta o +Z do objeto para o alvo
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    mesh.position.copy(origin);
    mesh.lookAt(origin.x + dir.x, origin.y + dir.y, origin.z + dir.z);
    this.scene.add(mesh);
    this.tracers.push({ mesh, born: this.time });
  }

  // Bolha que cresce + pedacinhos de papel/espuma.
  blast(center, radius, color = 0xffffff, count = 14) {
    const bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
    bubble.position.copy(center);
    bubble.scale.setScalar(0.2);
    this.scene.add(bubble);
    const bits = [];
    for (let i = 0; i < count; i++) {
      const bit = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.15),
        new THREE.MeshBasicMaterial({ color: i % 3 ? color : 0x8fdcf5 }));
      bit.position.copy(center);
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 4;
      bit.userData.vel = new THREE.Vector3(Math.cos(angle) * speed, 2 + Math.random() * 4, Math.sin(angle) * speed);
      this.scene.add(bit);
      bits.push(bit);
    }
    this.blasts.push({ bubble, bits, radius, born: this.time });
  }

  throwGrenade({ pos, vel, def, owner, onExplode }) {
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), grenadeMat);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.grenades.push({ mesh, vel: vel.clone(), def, owner, onExplode, born: this.time });
  }

  fireRocket({ pos, dir, def, owner, onHit }) {
    const mesh = rocketMesh();
    mesh.position.copy(pos);
    mesh.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z);
    this.scene.add(mesh);
    this.rockets.push({ mesh, dir: dir.clone().normalize(), def, owner, onHit, born: this.time });
  }

  /**
   * @param {number} dt
   * @param {number} gravity
   * @param {(rocket, step) => ({dist:number, id:any}|null)} hitTest  quem o rolo atravessa neste passo
   */
  update(dt, gravity, hitTest) {
    this.time += dt;
    const now = this.time;

    this.tracers = this.tracers.filter(t => {
      const age = now - t.born;
      if (age > 0.09) { this.remove(t.mesh); return false; }
      t.mesh.material.opacity = 0.9 * (1 - age / 0.09);
      return true;
    });

    this.blasts = this.blasts.filter(fx => {
      const p = (now - fx.born) / 0.5;
      if (p >= 1) { [fx.bubble, ...fx.bits].forEach(m => this.remove(m)); return false; }
      fx.bubble.scale.setScalar(0.2 + fx.radius * 0.6 * Math.sqrt(p));
      fx.bubble.material.opacity = 0.6 * (1 - p);
      for (const bit of fx.bits) {
        bit.userData.vel.y -= 11 * dt;
        bit.position.addScaledVector(bit.userData.vel, dt);
        bit.rotation.x += dt * 9;
        bit.rotation.z += dt * 7;
      }
      return true;
    });

    for (const g of this.grenades.slice()) {
      this.moveGrenade(g, dt, gravity);
      const fell = g.mesh.position.y < -15;
      if (fell || now - g.born > g.def.fuseMs / 1000) {
        this.grenades.splice(this.grenades.indexOf(g), 1);
        this.scene.remove(g.mesh);
        g.mesh.geometry.dispose();
        if (!fell && g.onExplode) g.onExplode(g.mesh.position.clone());
      }
    }

    for (const r of this.rockets.slice()) {
      const pos = r.mesh.position;
      const step = r.def.speed * dt;
      const wall = this.world.raycast(pos, r.dir, step, { floor: true });
      let dist = wall ? wall.dist : null;
      let direct = null;
      const under = hitTest ? hitTest(r, step) : null;
      if (under && (dist === null || under.dist < dist)) { dist = under.dist; direct = under.id; }
      const lost = now - r.born > 3 || Math.abs(pos.x) > 70 || Math.abs(pos.z) > 70 || pos.y > 40 || pos.y < -20;
      if (dist !== null || lost) {
        if (dist !== null) pos.addScaledVector(r.dir, Math.max(0, dist - 0.05));
        this.rockets.splice(this.rockets.indexOf(r), 1);
        this.scene.remove(r.mesh);
        r.mesh.children.forEach(m => m.geometry.dispose());
        if (r.onHit) r.onHit(pos.clone(), direct, r.dir);
        continue;
      }
      pos.addScaledVector(r.dir, step);
      r.mesh.rotateZ(dt * 10);
    }
  }

  // Ressalta nas paredes, nos blocos e no chão.
  moveGrenade(g, dt, gravity) {
    const pos = g.mesh.position;
    g.vel.y -= gravity * dt;
    for (const axis of ['x', 'y', 'z']) {
      const before = pos[axis];
      pos[axis] += g.vel[axis] * dt;
      if (this.world.solidPoint(pos.x, pos.y - 0.12, pos.z)) {
        pos[axis] = before;
        g.vel[axis] *= -0.35;
        if (axis === 'y') { g.vel.x *= 0.75; g.vel.z *= 0.75; }
      }
    }
    if (this.world.floor !== null && pos.y < 0.15) {
      pos.y = 0.15;
      g.vel.y *= -0.35;
      g.vel.x *= 0.7;
      g.vel.z *= 0.7;
    }
    g.mesh.rotation.x += dt * 8;
  }

  remove(mesh) {
    this.scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
}
