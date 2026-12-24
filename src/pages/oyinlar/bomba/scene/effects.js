import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const COLORS = ["#6161ff", "#ff5ac4", "#ffcc00", "#00c875", "#3ac9ff", "#ff7575", "#ffffff"].map((c) => new THREE.Color(c));
const SMOKE = ["#ffd45e", "#ff9f5a", "#ffffff", "#ff7fa3", "#ffe9b8"].map((c) => new THREE.Color(c));
const rand = (a, b) => a + Math.random() * (b - a);

export function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,.75)");
  g.addColorStop(0.6, "rgba(255,255,255,.18)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/** Bitta InstancedMesh ichidagi zarralar: xotira o'yin davomida o'smaydi, eskisi yangisiga joy beradi. */
class InstancedPool {
  constructor(scene, geometry, material, count) {
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.frustumCulled = false;
    this.items = Array.from({ length: count }, () => ({
      life: 0, max: 1, size: 1, grow: 0, gravity: 0, drag: 0, bounce: false,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(),
    }));
    this.cursor = 0;
    this.dummy = new THREE.Object3D();
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, COLORS[0]);
    }
    scene.add(this.mesh);
  }

  emit(color, setup) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.items.length;
    const it = this.items[i];
    setup(it);
    it.max = it.life;
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    let active = false;
    this.items.forEach((it, i) => {
      if (it.life <= 0) return;
      active = true;
      it.life -= dt;
      it.vel.y -= it.gravity * dt;
      it.vel.multiplyScalar(Math.max(0, 1 - it.drag * dt));
      it.pos.addScaledVector(it.vel, dt);
      if (it.bounce && it.pos.y < 0.06 && it.vel.y < 0) {
        it.pos.y = 0.06;
        it.vel.set(it.vel.x * 0.5, -it.vel.y * 0.32, it.vel.z * 0.5);
        it.spin.multiplyScalar(0.5);
      }
      it.rot.x += it.spin.x * dt;
      it.rot.y += it.spin.y * dt;
      it.rot.z += it.spin.z * dt;
      const t = 1 - Math.max(0, it.life) / it.max;
      const size = it.life <= 0 ? 0 : it.grow ? it.size * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) : it.size * Math.min(1, (1 - t) * 4);
      this.dummy.position.copy(it.pos);
      this.dummy.rotation.copy(it.rot);
      this.dummy.scale.setScalar(Math.max(0, size));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    if (active) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = active;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

const SPARKS = 260;

export class Effects {
  constructor(scene, { quality = 1 } = {}) {
    this.scene = scene;
    this.quality = quality;
    this.glow = glowTexture();
    this.bits = new InstancedPool(
      scene,
      new RoundedBoxGeometry(1, 1, 0.35, 2, 0.12),
      new THREE.MeshStandardMaterial({ roughness: 0.45 }),
      Math.round(420 * quality),
    );
    this.smoke = new InstancedPool(
      scene,
      new THREE.IcosahedronGeometry(1, 3),
      new THREE.MeshStandardMaterial({ roughness: 1 }),
      110,
    );

    // Uchqunlar: additive nuqtalar, rangi so'nib boradi
    this.sparkPos = new Float32Array(SPARKS * 3).fill(-999);
    this.sparkCol = new Float32Array(SPARKS * 3);
    this.sparks = Array.from({ length: SPARKS }, () => ({ life: 0, max: 1, vel: new THREE.Vector3(), color: new THREE.Color() }));
    this.sparkCursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.sparkCol, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.17, map: this.glow, vertexColors: true, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false,
      }),
    );
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.rings = Array.from({ length: 5 }, () => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.93, 1, 96),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      const flash = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      );
      flash.visible = false;
      scene.add(ring, flash);
      return { ring, flash, t: 9, size: 1 };
    });
    this.ringCursor = 0;
    this.light = new THREE.PointLight("#ffd9a0", 0, 16, 1.6);
    scene.add(this.light);
  }

  spark(pos, color, { speed = 1, life = 0.5, up = 0.6 } = {}) {
    const i = this.sparkCursor;
    this.sparkCursor = (i + 1) % SPARKS;
    const s = this.sparks[i];
    s.life = s.max = life * rand(0.6, 1.2);
    s.vel.set(rand(-1, 1), rand(-0.6, 1) + up, rand(-1, 1)).multiplyScalar(speed);
    s.color.set(color);
    pos.toArray(this.sparkPos, i * 3);
  }

  shock(pos, color, size) {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    r.t = 0;
    r.size = size;
    r.ring.material.color.set(color);
    r.flash.material.color.set(color);
    r.ring.position.set(pos.x, 0.05, pos.z);
    r.flash.position.copy(pos);
  }

  /** Yumshoq tutun bulutchasi. */
  puff(pos, count = 14) {
    for (let i = 0; i < count; i++) {
      this.smoke.emit(SMOKE[2], (it) => {
        const a = (i / count) * Math.PI * 2;
        it.pos.copy(pos);
        it.vel.set(Math.cos(a) * rand(0.6, 2), rand(0.2, 1.4), Math.sin(a) * rand(0.6, 2));
        it.spin.set(0, 0, 0);
        it.size = rand(0.14, 0.34);
        Object.assign(it, { life: rand(0.45, 0.8), gravity: -1, drag: 2.6, grow: 1, bounce: false });
      });
    }
  }

  explode(pos, waveSize) {
    const bits = Math.round(95 * this.quality);
    for (let i = 0; i < bits; i++) {
      this.bits.emit(COLORS[i % COLORS.length], (it) => {
        const a = rand(0, Math.PI * 2);
        const speed = rand(2, 7);
        it.pos.copy(pos);
        it.vel.set(Math.cos(a) * speed, rand(2.5, 8.5), Math.sin(a) * speed);
        it.spin.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
        it.size = rand(0.1, 0.24);
        Object.assign(it, { life: rand(1.5, 2.6), gravity: 13, drag: 0.5, grow: 0, bounce: true });
      });
    }
    for (let i = 0; i < 30; i++) {
      this.smoke.emit(SMOKE[i % SMOKE.length], (it) => {
        const a = (i / 30) * Math.PI * 2;
        it.pos.copy(pos);
        it.vel.set(Math.cos(a) * rand(1, 3.2), rand(0.2, 2.6), Math.sin(a) * rand(1, 3.2));
        it.spin.set(0, 0, 0);
        it.size = rand(0.16, 0.52);
        Object.assign(it, { life: rand(0.55, 1), gravity: -1, drag: 2.6, grow: 1, bounce: false });
      });
    }
    for (let i = 0; i < 40; i++) this.spark(pos, "#ffc45e", { speed: rand(3, 7), life: 0.7, up: 0.3 });
    this.shock(pos, "#ffb84d", waveSize);
    this.light.position.copy(pos);
    this.light.intensity = 26;
  }

  confettiRain(radius) {
    this.bits.emit(COLORS[Math.floor(Math.random() * COLORS.length)], (it) => {
      it.pos.set(rand(-radius, radius), rand(6, 8), rand(-radius, radius));
      it.vel.set(rand(-0.6, 0.6), rand(-1.5, -0.5), rand(-0.6, 0.6));
      it.spin.set(rand(-6, 6), rand(-6, 6), rand(-6, 6));
      it.size = rand(0.09, 0.18);
      Object.assign(it, { life: rand(3, 4.5), gravity: 2.2, drag: 1.1, grow: 0, bounce: true });
    });
  }

  update(dt) {
    this.bits.update(dt);
    this.smoke.update(dt);
    for (let i = 0; i < SPARKS; i++) {
      const s = this.sparks[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      s.vel.y -= 3 * dt;
      const o = i * 3;
      this.sparkPos[o] += s.vel.x * dt;
      this.sparkPos[o + 1] += s.vel.y * dt;
      this.sparkPos[o + 2] += s.vel.z * dt;
      const k = Math.max(0, s.life / s.max);
      this.sparkCol[o] = s.color.r * k;
      this.sparkCol[o + 1] = s.color.g * k;
      this.sparkCol[o + 2] = s.color.b * k;
      if (s.life <= 0) this.sparkPos[o + 1] = -999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    for (const r of this.rings) {
      r.t += dt;
      const k = r.t / 0.7;
      r.ring.visible = r.flash.visible = k < 1;
      if (k >= 1) continue;
      const ease = 1 - (1 - k) ** 3;
      r.ring.scale.setScalar(0.2 + ease * r.size);
      r.ring.material.opacity = (1 - k) ** 2 * 0.7;
      r.flash.scale.setScalar(r.size * (0.5 + ease * 0.6));
      r.flash.material.opacity = Math.max(0, 1 - k * 2.4);
    }
    this.light.intensity *= Math.max(0, 1 - dt * 7);
  }

  dispose() {
    this.bits.dispose();
    this.smoke.dispose();
    this.points.geometry.dispose();
    this.points.material.dispose();
    for (const r of this.rings) {
      r.ring.geometry.dispose();
      r.ring.material.dispose();
      r.flash.material.dispose();
    }
    this.glow.dispose();
  }
}
