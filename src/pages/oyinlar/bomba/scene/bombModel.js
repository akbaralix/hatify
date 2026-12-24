import * as THREE from "three";
import { glowTexture } from "./effects.js";

const BODY_CALM = new THREE.Color("#251f4a");
const BODY_HOT = new THREE.Color("#ff2d3d");
/** Bosqich rangidagi nur: bomba to'q fonda ham uzoqdan ko'rinadi. */
const HALO = ["#7d78ff", "#ffa52e", "#ff2d45"].map((c) => new THREE.Color(c));
const FUSE_END = new THREE.Vector3(0.3, 0.86, 0.02);

/** Barcha bombalar uchun umumiy geometriya va materiallar (bittadan yaratiladi). */
export function createBombKit() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.52, 0),
    new THREE.Vector3(0.03, 0.68, 0),
    new THREE.Vector3(0.16, 0.8, 0.02),
    FUSE_END,
  ]);
  const geo = {
    body: new THREE.SphereGeometry(0.46, 48, 32),
    collar: new THREE.CylinderGeometry(0.15, 0.18, 0.15, 32),
    collarTop: new THREE.TorusGeometry(0.15, 0.03, 12, 32),
    fuse: new THREE.TubeGeometry(curve, 24, 0.035, 10),
    eye: new THREE.SphereGeometry(0.115, 24, 16),
    pupil: new THREE.SphereGeometry(0.058, 16, 12),
    glint: new THREE.SphereGeometry(0.02, 10, 8),
    brow: new THREE.CapsuleGeometry(0.024, 0.15, 6, 12),
    mouth: new THREE.TorusGeometry(0.085, 0.02, 10, 24, Math.PI),
  };
  const mat = {
    metal: new THREE.MeshStandardMaterial({ color: "#f2b544", metalness: 0.85, roughness: 0.28 }),
    fuse: new THREE.MeshStandardMaterial({ color: "#e9dcc3", roughness: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.25 }),
    dark: new THREE.MeshStandardMaterial({ color: "#15102e", roughness: 0.35 }),
    glint: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
  };
  const halo = glowTexture();
  return {
    geo,
    mat,
    halo,
    dispose() {
      halo.dispose();
      Object.values(geo).forEach((g) => g.dispose());
      Object.values(mat).forEach((m) => m.dispose());
    },
  };
}

/** Yuzli bomba: bosqich oshgani sari qizaradi, qoshlari chimiriladi va tezroq "nafas oladi". */
export class Bomb {
  constructor(kit) {
    this.group = new THREE.Group();
    this.inner = new THREE.Group();
    this.group.add(this.inner);
    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: BODY_CALM.clone(),
      roughness: 0.28,
      metalness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      emissive: new THREE.Color("#ff1f2f"),
      emissiveIntensity: 0,
    });
    const add = (geo, mat, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      this.inner.add(m);
      return m;
    };
    const { geo, mat } = kit;
    add(geo.body, this.bodyMat);
    add(geo.collar, mat.metal, 0, 0.47, 0);
    add(geo.collarTop, mat.metal, 0, 0.545, 0).rotation.x = Math.PI / 2;
    add(geo.fuse, mat.fuse);

    this.haloMat = new THREE.SpriteMaterial({ map: kit.halo, color: HALO[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.halo = new THREE.Sprite(this.haloMat);
    this.halo.renderOrder = -1;
    this.group.add(this.halo);

    this.eyes = new THREE.Group();
    this.inner.add(this.eyes);
    this.brows = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * 0.155, 0.07, 0.4);
      const white = new THREE.Mesh(geo.eye, mat.white);
      white.scale.set(1, 1.2, 0.55);
      const pupil = new THREE.Mesh(geo.pupil, mat.dark);
      pupil.position.set(-side * 0.018, -0.005, 0.052);
      pupil.scale.z = 0.5;
      const glint = new THREE.Mesh(geo.glint, mat.glint);
      glint.position.set(0.018, 0.026, 0.084);
      eye.add(white, pupil, glint);
      this.eyes.add(eye);
      const brow = new THREE.Mesh(geo.brow, mat.metal);
      brow.position.set(side * 0.16, 0.255, 0.415);
      brow.rotation.set(-0.45, 0, Math.PI / 2);
      brow.userData.side = side;
      this.inner.add(brow);
      this.brows.push(brow);
    }
    this.mouth = add(geo.mouth, mat.white, 0, -0.12, 0.44);

    this.stage = 0;
    this.heatTarget = 0; // 0..1: vaqt o'tgan sari qizaradi
    this.heat = 0;
    this.phase = Math.random() * 6;
    this.blinkAt = 1 + Math.random() * 3;
  }

  update(dt, time) {
    this.heat += (this.heatTarget - this.heat) * Math.min(1, dt * 1.6);
    this.phase += dt * [3.2, 8, 17][this.stage];
    const pulse = 0.5 + 0.5 * Math.sin(this.phase);
    const amp = 0.02 + this.heat * 0.09;
    this.inner.scale.set(1 + pulse * amp, 1 + (1 - pulse) * amp, 1 + pulse * amp);
    this.bodyMat.color.lerpColors(BODY_CALM, BODY_HOT, this.heat * (0.8 + pulse * 0.2));
    this.bodyMat.emissiveIntensity = this.heat * pulse * 0.75;
    this.haloMat.color.lerp(HALO[this.stage], Math.min(1, dt * 5));
    this.haloMat.opacity = 0.55 + this.heat * pulse * 0.45;
    this.halo.scale.setScalar(2 + this.heat * (0.5 + pulse * 0.5));
    for (const brow of this.brows) brow.rotation.z = Math.PI / 2 - brow.userData.side * (0.12 + this.heat * -0.6);
    this.mouth.rotation.z = Math.PI * (this.heat < 0.6 ? 1 : 0);
    this.mouth.position.y = this.heat < 0.6 ? -0.12 : -0.2;
    // Qaltirash — faqat oxirgi soniyalarda
    this.inner.position.x = this.stage === 2 ? Math.sin(time * 61) * 0.022 : 0;
    this.blinkAt -= dt;
    if (this.blinkAt < 0) this.blinkAt = 1.6 + Math.random() * 3;
    this.eyes.scale.y = this.blinkAt < 0.12 ? 0.12 : 1;
    this.eyes.position.y = this.blinkAt < 0.12 ? 0.06 : 0;
  }

  /** Pilik uchi (uchqunlar shu yerdan chiqadi), dunyo koordinatasida. */
  fuseTip(out) {
    return this.inner.localToWorld(out.copy(FUSE_END));
  }

  dispose() {
    this.bodyMat.dispose();
    this.haloMat.dispose();
  }
}
