// A vista em 1ª pessoa: a arma nas mãos (balanço, recuo, recarga) e o teu
// próprio corpo, que se vê quando olhas para baixo.
import * as THREE from 'three';
import { buildFirstPersonBody, suitSleeveMaterial, poseIdle, poseWalk, poseJump } from './avatar.js';
import { buildWeaponModel } from './weapons.js';
import { disposeTree } from './actors.js';

// Posição, rotação e tamanho de cada arma no ecrã.
const POSES = {
  spray_limpa_vidros: { pos: [0.23, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  ak_perfume: { pos: [0.22, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  cacadeira_desentupidor: { pos: [0.22, -0.22, -0.52], rot: [0, 0.06, 0], scale: 0.72 },
  granada_lixivia: { pos: [0.27, -0.25, -0.56], rot: [0, -0.2, 0], scale: 0.65 },
  martelo_esfregona: { pos: [0.34, -0.28, -0.62], rot: [-0.45, 0, -0.28], scale: 0.52 },
  aspirador_turbo: { pos: [0.24, -0.23, -0.55], rot: [0.04, 0.42, 0], scale: 0.72 },
  sniper_cotonete: { pos: [0.21, -0.22, -0.5], rot: [0, 0.05, 0], scale: 0.7 },
  bazuca_rolo: { pos: [0.28, -0.25, -0.62], rot: [0.02, 0.34, 0], scale: 0.7 },
  vassoura_katana: { pos: [0.33, -0.24, -0.62], rot: [-0.45, 0, -0.3], scale: 0.54 },
  blocos: { pos: [0.29, -0.25, -0.56], rot: [0.15, 0.55, 0], scale: 0.8 }
};
const SHOOT_ANIM = 0.26;
const MELEE_ANIM = 0.42;
const clamp01 = v => Math.max(0, Math.min(1, v));

export class Viewmodel {
  constructor(camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    camera.add(this.group);
    this.model = null;
    this.reset();
  }

  reset() {
    this.bobT = 0;
    this.recoilT = 0;
    this.recoilMelee = false;
    this.reloadT = 0;
    this.reloadTotal = 1;
    this.landT = 0;
    this.kick = 0; // solavanco da câmara (só visual)
  }

  set(key, { skin = 'padrao', color, pattern }) {
    this.clear();
    const model = buildWeaponModel(key, skin, suitSleeveMaterial(color, pattern), color);
    const pose = POSES[key] || POSES.spray_limpa_vidros;
    model.position.set(...pose.pos);
    model.rotation.set(...pose.rot);
    model.scale.setScalar(pose.scale);
    this.group.add(model);
    this.model = model;
  }

  clear() {
    if (!this.model) return;
    this.group.remove(this.model);
    disposeTree(this.model);
    this.model = null;
  }

  recoil(melee) {
    this.recoilMelee = !!melee;
    this.recoilT = melee ? MELEE_ANIM : SHOOT_ANIM;
  }

  reload(seconds) { this.reloadT = this.reloadTotal = seconds; }
  cancelReload() { this.reloadT = 0; }
  land() { this.landT = 0.15; }

  update(dt, { visible, moving, running, onGround }) {
    this.group.visible = visible;
    if (moving) this.bobT += dt * (running ? 11 : 8);
    const bobX = moving ? Math.sin(this.bobT) * 0.012 : 0;
    const bobY = moving ? Math.abs(Math.sin(this.bobT)) * 0.016 : 0;

    let lift = onGround ? 0 : -0.03;
    if (this.landT > 0) {
      this.landT -= dt;
      lift += Math.sin(clamp01(1 - this.landT / 0.15) * Math.PI) * 0.05;
    }

    // Recarga: a arma desce e vira quase de lado, para se notar bem.
    let dropY = 0, rotX = 0, rotZ = 0;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      const curve = Math.sin(clamp01(1 - this.reloadT / this.reloadTotal) * Math.PI);
      dropY = -curve * 0.22;
      rotX = curve * 0.75;
      rotZ = curve * 0.35;
    }

    let push = 0, tilt = 0;
    this.kick = 0;
    if (this.recoilT > 0) {
      this.recoilT -= dt;
      const p = clamp01(1 - this.recoilT / (this.recoilMelee ? MELEE_ANIM : SHOOT_ANIM));
      if (this.recoilMelee) push = -Math.sin(p * Math.PI) * 0.3;
      else {
        const force = Math.sin(p * Math.PI) * (1 - p);
        push = force * 0.17;
        tilt = -force * 0.3;
        this.kick = force * 0.035;
      }
    }
    this.group.position.set(bobX, bobY + lift + dropY, push);
    this.group.rotation.set(rotX + tilt, 0, rotZ);
  }

  // De onde sai visualmente a bala.
  muzzle() {
    const point = this.model && this.model.getObjectByName('muzzle');
    this.camera.updateMatrixWorld(true);
    if (point) return point.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const out = this.camera.getWorldPosition(new THREE.Vector3()).addScaledVector(dir, 0.4);
    out.y -= 0.15;
    return out;
  }
}

export class SelfBody {
  constructor(scene, { color, outfit, pattern, big }) {
    this.scene = scene;
    this.group = buildFirstPersonBody({ colorHex: color, outfit, pattern });
    if (big) this.group.scale.set(1.15, 1, 1.15);
    this.walkT = 0;
    scene.add(this.group);
  }

  // Segue a posição e a rotação horizontal da câmara (nunca a vertical).
  update(dt, { visible, body, yaw, moving, running, onGround }) {
    this.group.visible = visible;
    if (!visible) return;
    const back = 0.1;
    this.group.position.set(body.x + Math.sin(yaw) * back, body.y, body.z + Math.cos(yaw) * back);
    this.group.rotation.y = yaw + Math.PI;
    if (moving) this.walkT += dt * (running ? 1.3 : 1);
    const rig = this.group.userData.rig;
    if (!onGround) poseJump(rig);
    else if (moving) poseWalk(rig, this.walkT, 1);
    else poseIdle(rig);
    rig.hips.position.y = 0; // sem "bob", para o peito não entrar no ecrã
  }

  dispose() {
    this.scene.remove(this.group);
    disposeTree(this.group);
  }
}
