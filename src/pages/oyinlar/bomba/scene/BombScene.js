import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createAvatarTextures } from "./avatarTexture.js";
import { Bomb, createBombKit } from "./bombModel.js";
import { Effects, glowTexture } from "./effects.js";
import { arenaLayout } from "./layout.js";

const FIGURE_SIZE = 2;
const FIGURE_PADDING = 0.05;
const FIGURE_DEPTH = 0.13;
const BOMB_Y = 2.55;
const FLIGHT_SEC = 0.65;
const THROWN_SEC = 1.7;
const LABEL_MIN_PX = 58;
const WIDE_STRETCH = 1.45;
const damp = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));
const clamp01 = (t) => Math.min(1, Math.max(0, t));

/**
 * "Bomba" o'yinining 3D sahnasi (Three.js, React'siz).
 *
 * Tashqaridan faqat holat beriladi: `setState({ status, players, bombs, winnerId })` va hodisalar
 * `playEvents([...])`. Sahna farqni o'zi topib animatsiya qiladi: yangi o'yinchi tushib keladi,
 * bomba yoy bo'ylab uchadi, portlagan o'yinchi uloqtirilib, sahnadan yo'qoladi.
 */
export class BombScene {
  constructor(canvas, labelLayer, { meId = null, reducedMotion = false, onPick = null } = {}) {
    this.canvas = canvas;
    this.labelLayer = labelLayer;
    this.meId = meId;
    this.reducedMotion = reducedMotion;
    this.onPick = onPick;
    this.bodies = []; // figuralarning ekrandagi o'rni (yozuvlar va bosish uchun)
    this.trials = new Set(); // savolga javob berayotganlar
    this.onClick = (e) => this.pick(e);
    canvas.addEventListener("click", this.onClick);
    this.isSmall = Math.min(window.innerWidth, window.innerHeight) < 600;
    this.status = "lobby";
    this.winnerId = null;
    this.figures = new Map();
    this.leaving = [];
    this.bombs = new Map();
    this.textures = new Map(); // avatar -> Promise<{front, edge}>
    this.time = 0;
    this.shake = 0;
    this.radius = 3.1;
    this.stretch = 1; // keng ekranda maydon yon tomonga cho'ziladi
    this.stretchNow = 1;
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.offset = new THREE.Vector2();
    this.disposed = false;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    // Oddiy (1x) monitor va proyektorda ham chetlar silliq: biroz kattaroq chizib, kichraytiriladi
    this.pixelRatio = Math.min(Math.max(window.devicePixelRatio || 1, 1.35), 2);
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 120);
    this.camPos = new THREE.Vector3(0, 9, 14);
    this.camTarget = new THREE.Vector3(0, 1, 0);

    this.buildLights();
    this.buildArena();
    this.kit = createBombKit();
    this.effects = new Effects(this.scene, { quality: this.isSmall ? 0.6 : 1 });

    this.figureGeo = new THREE.PlaneGeometry(FIGURE_SIZE, FIGURE_SIZE);
    this.shadowMap = glowTexture();
    this.shadowGeo = new THREE.PlaneGeometry(1, 1);
    this.shadowMat = new THREE.MeshBasicMaterial({ color: "#150d45", map: this.shadowMap, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
    this.standGeo = new THREE.CylinderGeometry(0.56, 0.62, 0.12, 48);
    this.standRingGeo = new THREE.TorusGeometry(0.58, 0.028, 10, 56);
    // Lobbidagi maskot: markazda katta, quvnoq bomba
    this.mascot = new Bomb(this.kit);
    this.mascotScale = 0;
    this.mascotShadow = this.addShadow(1);
    this.scene.add(this.mascot.group, this.mascotShadow);
    this.standMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.4 });
    this.ringMats = {
      normal: new THREE.MeshBasicMaterial({ color: "#8f8cff", toneMapped: false }),
      me: new THREE.MeshBasicMaterial({ color: "#ffd23f", toneMapped: false }),
      danger: new THREE.MeshBasicMaterial({ color: "#ff4356", toneMapped: false }),
    };

    this.v1 = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
    this.clock = new THREE.Timer();
    this.slow = { frames: 0, total: 0, level: 0 };
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
    this.resize();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  // ================= Sahna =================
  buildLights() {
    this.scene.add(new THREE.HemisphereLight("#cfd0ff", "#2a1d5c", 1.1));
    const sun = new THREE.DirectionalLight("#fff3e0", 2.6);
    sun.position.set(5, 12, 7);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight("#8d7bff", 1.6);
    rim.position.set(-7, 5, -8);
    this.scene.add(rim);
  }

  buildArena() {
    this.arena = new THREE.Group();
    this.scene.add(this.arena);
    const lathe = (points, material) => {
      const mesh = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 128), material);
      this.arena.add(mesh);
      return mesh;
    };
    // Radius 1 ga teng: o'yinchilar soniga qarab x/z bo'yicha masshtablanadi
    lathe(
      [[0, 0], [0.94, 0], [0.965, -0.012], [0.985, -0.05], [1, -0.12], [1, -0.42], [0.95, -0.6], [0, -0.6]],
      new THREE.MeshStandardMaterial({ color: "#3a2f98", roughness: 0.42, metalness: 0.05 }),
    );
    const flat = (inner, outer, color, y, opts = {}) => {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 128),
        opts.basic
          ? new THREE.MeshBasicMaterial({ color, toneMapped: false })
          : new THREE.MeshStandardMaterial({ color, roughness: 0.5 }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      this.arena.add(mesh);
      return mesh;
    };
    flat(0, 0.9, "#4238b4", 0.006);
    flat(0, 0.3, "#5148cc", 0.012);
    flat(0.3, 0.312, "#a7a2ff", 0.014, { basic: true });
    this.edgeRing = flat(0.905, 0.922, "#a7a2ff", 0.014, { basic: true });

    // Suzib yuruvchi mayda yulduzchalar — fon chuqurligi
    const count = this.isSmall ? 70 : 140;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 9 + Math.random() * 22;
      pos.set([Math.cos(a) * r, Math.random() * 18 - 6, Math.sin(a) * r], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.starMap = glowTexture();
    this.stars = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: "#cfcbff", map: this.starMap, size: 6 * this.pixelRatio, sizeAttenuation: false, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    this.scene.add(this.stars);
  }

  // ================= Holat =================
  setMe(meId) {
    if (this.meId === meId) return;
    this.meId = meId;
    this.relayout();
  }

  setState({ status, players, bombs, trials, winnerId }) {
    if (status) this.status = status;
    this.winnerId = winnerId || null;
    if (players) this.syncPlayers(players);
    if (bombs) this.syncBombs(bombs);
    if (trials) this.trials = new Set(trials.map((t) => t.playerId));
  }

  /** Figura ustiga bosildi: eng oldindagi o'yinchi tanlanadi. */
  pick({ offsetX, offsetY }) {
    const hit = this.bodies
      .filter((b) => b.fig && b.fig.id !== this.meId && Math.abs(b.x - offsetX) < b.w && Math.abs(b.y - offsetY) < b.h)
      .sort((a, b) => a.depth - b.depth)[0];
    if (hit) this.onPick?.(hit.fig.id);
  }

  syncPlayers(players) {
    const ids = new Set(players.map((p) => p.id));
    let changed = false;
    for (const [id, fig] of this.figures) {
      if (ids.has(id)) continue;
      this.figures.delete(id);
      if (!fig.thrown) fig.fade = 0;
      this.leaving.push(fig);
      fig.label.remove();
      changed = true;
    }
    const fresh = players.filter((p) => !this.figures.has(p.id));
    // Bir vaqtda ko'p o'yinchi kelsa (sahifa ochilganda) ketma-ket tushadi
    fresh.forEach((p, i) => this.figures.set(p.id, this.createFigure(p, Math.min(i * 0.05, 1.2))));
    for (const p of players) {
      const fig = this.figures.get(p.id);
      fig.order = players.indexOf(p);
      if (fig.avatar !== p.avatar) this.applyAvatar(fig, p.avatar);
      if (fig.name !== p.name) {
        fig.name = p.name;
        fig.label.textContent = p.name;
      }
      fig.online = p.connected !== false;
    }
    if (changed || fresh.length) this.relayout();
  }

  relayout() {
    const list = [...this.figures.values()].sort((a, b) => a.order - b.order);
    const { slots, radius } = arenaLayout(list.length, this.stretch);
    this.targetRadius = Math.max(radius + 1.15, 3.1);
    // O'z figurasi doim oldinda, kameraga eng yaqin joyda turadi
    const mine = list.findIndex((f) => f.id === this.meId);
    if (mine > 0) list.unshift(list.splice(mine, 1)[0]);
    list.forEach((fig, i) => fig.home.set(slots[i].x, 0, slots[i].z));
    for (const fig of list) if (!fig.placed) { fig.pos.copy(fig.home); fig.placed = true; }
    this.count = list.length;
  }

  /** Yumshoq soya: haqiqiy (shadow map) soya oddiy videokartada kadrlarni uch baravar sekinlashtirardi. */
  addShadow(size) {
    const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.setScalar(size);
    return shadow;
  }

  createFigure(player, delay) {
    const group = new THREE.Group();
    const body = new THREE.Group();
    const stand = new THREE.Mesh(this.standGeo, this.standMat);
    stand.position.y = 0.07;
    const ring = new THREE.Mesh(this.standRingGeo, this.ringMats.normal);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.13;
    const shadow = this.addShadow(1.9);
    shadow.position.set(-0.12, 0.02, -0.12);
    group.add(shadow, stand, ring, body);
    this.scene.add(group);
    const label = document.createElement("span");
    label.className = "bomb-label";
    label.textContent = player.name;
    this.labelLayer.appendChild(label);

    const fig = {
      id: player.id, name: player.name, avatar: null, order: 0, online: true,
      group, body, stand, ring, label, materials: [], placed: false,
      pos: new THREE.Vector3(), home: new THREE.Vector3(),
      age: -delay, bob: Math.random() * 6, squash: 0, squashV: 0, soot: 0, cheer: 0, thrown: null, fade: null,
    };
    this.applyAvatar(fig, player.avatar);
    return fig;
  }

  async applyAvatar(fig, avatar) {
    fig.avatar = avatar;
    const isMe = fig.id === this.meId;
    const size = this.isSmall ? (isMe ? 768 : 384) : 640;
    const key = `${avatar}@${size}`;
    if (!this.textures.has(key)) this.textures.set(key, createAvatarTextures(avatar, size, this.maxAnisotropy));
    let tex;
    try {
      tex = await this.textures.get(key);
    } catch {
      this.textures.delete(key);
      return;
    }
    if (this.disposed || fig.avatar !== avatar) return;
    this.clearBody(fig);

    // Qalinlik: bir necha qatlam siluet, oldida — rasmning o'zi
    const layers = this.isSmall || this.count > 16 ? 5 : 8;
    const edgeMat = new THREE.MeshBasicMaterial({ map: tex.edge, alphaTest: 0.5, alphaToCoverage: true, toneMapped: false });
    // Old tomoni aralashtirib (blending) chiziladi — hoshiya cheti tishsiz, silliq
    const frontMat = new THREE.MeshBasicMaterial({ map: tex.front, transparent: true, alphaTest: 0.03, toneMapped: false });
    fig.materials = [edgeMat, frontMat];
    const y = FIGURE_SIZE * (0.5 - FIGURE_PADDING);
    const edge = new THREE.InstancedMesh(this.figureGeo, edgeMat, layers);
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < layers; i++) edge.setMatrixAt(i, matrix.makeTranslation(0, y, FIGURE_DEPTH * (i / layers - 0.5)));
    edge.frustumCulled = false;
    const front = new THREE.Mesh(this.figureGeo, frontMat);
    front.position.set(0, y, FIGURE_DEPTH / 2);
    fig.body.add(edge, front);
  }

  clearBody(fig) {
    fig.body.children.forEach((mesh) => mesh.isInstancedMesh && mesh.dispose());
    fig.body.clear();
    fig.materials.forEach((m) => m.dispose());
    fig.materials = [];
  }

  removeFigure(fig) {
    this.scene.remove(fig.group);
    fig.label.remove();
    this.clearBody(fig);
  }

  syncBombs(bombs) {
    const ids = new Set(bombs.map((b) => b.id));
    for (const [id, item] of this.bombs) {
      if (ids.has(id)) continue;
      this.scene.remove(item.bomb.group, item.shadow);
      item.bomb.dispose();
      this.bombs.delete(id);
    }
    for (const b of bombs) {
      let item = this.bombs.get(b.id);
      if (!item) {
        const bomb = new Bomb(this.kit);
        const shadow = this.addShadow(1);
        this.scene.add(bomb.group, shadow);
        item = { bomb, shadow, holderId: null, from: new THREE.Vector3(0, 8, 0), t: 0 };
        bomb.group.position.copy(item.from);
        this.bombs.set(b.id, item);
      }
      item.bomb.stage = b.stage;
      item.bomb.heatTarget = b.heat;
      if (item.holderId !== b.holderId) {
        item.from.copy(item.bomb.group.position);
        item.holderId = b.holderId;
        item.t = 0;
      }
    }
  }

  /** `setState` dan OLDIN chaqiriladi: portlash joyi va qurboni hali sahnada bo'ladi. */
  playEvents(events) {
    for (const e of events) {
      if (e.type === "explode") {
        const fig = this.figures.get(e.playerId);
        const item = this.bombs.get(e.bombId);
        const at = item ? item.bomb.group.position.clone() : fig ? fig.pos.clone().setY(1.6) : null;
        if (!at) continue;
        at.y = Math.max(1.2, at.y - 0.4);
        // To'lqin maydon chetidan chiqib ketmasin
        this.effects.explode(at, THREE.MathUtils.clamp(this.radius - Math.hypot(at.x / this.stretchNow, at.z), 1.1, 2.6));
        this.shake = this.reducedMotion ? 0 : 0.55;
        if (fig) {
          fig.squashV -= 9;
          fig.soot = 1;
        }
        // Yonidagilar zarbdan chayqaladi
        for (const other of this.figures.values()) {
          if (other !== fig) other.squashV -= 7 / (1 + other.pos.distanceTo(at));
        }
      } else if (e.type === "out") {
        const fig = this.figures.get(e.playerId);
        if (!fig) continue;
        const out = fig.pos.lengthSq() > 0.1 ? fig.pos.clone().setY(0).normalize() : new THREE.Vector3(1, 0, 0);
        fig.stand.visible = fig.ring.visible = false;
        fig.thrown = { t: 0, vel: out.multiplyScalar(5.5).setY(9.5), spin: Math.random() < 0.5 ? -9 : 9 };
        this.effects.puff(fig.pos.clone().setY(0.7));
      } else if (e.type === "saved") {
        const fig = this.figures.get(e.playerId);
        if (!fig) continue;
        fig.cheer = 1.5;
        this.effects.shock(fig.pos.clone().setY(1.2), "#3dffa8", 1.5);
      } else if (e.type === "pass" && e.reason === "throw") {
        const fig = this.figures.get(e.from);
        if (fig) fig.squashV += 5;
      } else if (e.type === "start") {
        this.effects.shock(new THREE.Vector3(0, 1.4, 0), "#a7a2ff", 5);
      }
    }
  }

  // ================= Kadr =================
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const stretch = w / h > 1.15 ? WIDE_STRETCH : 1;
    if (stretch !== this.stretch) {
      this.stretch = stretch;
      this.relayout();
    }
    this.camera.updateProjectionMatrix();
    // O'lcham o'zgarganda canvas tozalanadi — bo'sh kadr miltillamasin
    if (this.camReady) this.renderer.render(this.scene, this.camera);
  }

  /** Ekranning interfeys yopib turgan chetlari (px): sahna qolgan joyning markaziga joylashadi. */
  setInsets(insets) {
    this.insets = { ...this.insets, ...insets };
  }

  /** Butun maydon (figuralar va bombalari bilan) kadrga sig'adigan eng yaqin masofa va balandlik. */
  fitArena(pitch, tan, tanX) {
    const r = this.radius;
    const sin = Math.sin(pitch);
    const cos = Math.cos(pitch);
    const rx = r * this.stretchNow;
    const points = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = Math.sin(a);
      const z = Math.cos(a);
      points.push([x * rx, -0.5, z * r], [x * (rx - 0.6), this.status === "playing" ? 3.4 : 2.3, z * (r - 0.9)]);
    }
    // Kamera o'qlarida: yuqoriga (up) va kameraga tomon (near)
    const view = points.map(([x, y, z]) => ({ x: Math.abs(x), up: y * cos - z * sin, near: y * sin + z * cos }));
    let lo = 1;
    let hi = 90;
    let shift = 0;
    for (let i = 0; i < 18; i++) {
      const d = (lo + hi) / 2;
      let min = -Infinity;
      let max = Infinity;
      let ok = true;
      for (const p of view) {
        const depth = d - p.near;
        if (depth < 0.5 || p.x > depth * tanX) {
          ok = false;
          break;
        }
        min = Math.max(min, p.up - depth * tan);
        max = Math.min(max, p.up + depth * tan);
      }
      if (ok && min <= max) {
        hi = d;
        shift = (min + max) / 2;
      } else lo = d;
    }
    return { distance: hi, shift };
  }

  updateCamera(dt) {
    const mine = this.figures.get(this.meId);
    const closeUp = mine && this.status === "playing" && this.trials.has(this.meId);
    const pos = this.v1;
    const target = this.v2;
    const { top, right, bottom, left } = this.insets;
    const safeW = Math.max(120, this.width - left - right);
    const safeH = Math.max(120, this.height - top - bottom);
    const tan = (Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * safeH) / this.height;
    const aspect = safeW / safeH;
    const sway = this.reducedMotion ? 0 : Math.sin(this.time * 0.22) * 0.12;

    if (closeUp) {
      // Bomba menda portladi, savol menga: kamera yuzma-yuz yaqinlashadi
      const d = Math.max(2.9 / (2 * tan), 2.7 / (2 * tan * aspect));
      target.copy(mine.pos).setY(1.15);
      pos.set(mine.pos.x + Math.sin(sway) * d, 1.7, mine.pos.z + d);
    } else if (this.status === "ended") {
      const d = Math.max(4.4 / (2 * tan), 3.4 / (2 * tan * aspect));
      target.set(0, 1.25, 0);
      pos.set(Math.sin(sway * 2.4) * d, 2.4, Math.cos(sway * 2.4) * d);
    } else {
      const pitch = aspect < 0.9 ? 0.86 : 0.64;
      const { distance, shift } = this.fitArena(pitch, tan * 0.95, tan * aspect * 0.95);
      const sin = Math.sin(pitch);
      const cos = Math.cos(pitch);
      const back = -shift * sin; // kadrni markazlash uchun "yuqori" o'qi bo'ylab siljish
      target.set(Math.sin(sway) * back, shift * cos, Math.cos(sway) * back);
      pos.set(Math.sin(sway) * cos * distance, sin * distance, Math.cos(sway) * cos * distance).add(target);
    }
    const speed = closeUp ? 3.4 : 2.4;
    const first = !this.camReady;
    for (const axis of ["x", "y", "z"]) {
      this.camPos[axis] = first ? pos[axis] : damp(this.camPos[axis], pos[axis], speed, dt);
      this.camTarget[axis] = first ? target[axis] : damp(this.camTarget[axis], target[axis], speed, dt);
    }
    const ox = (left - right) / 2;
    const oy = (top - bottom) / 2;
    this.offset.x = first ? ox : damp(this.offset.x, ox, speed, dt);
    this.offset.y = first ? oy : damp(this.offset.y, oy, speed, dt);
    this.camera.setViewOffset(this.width, this.height, -this.offset.x, -this.offset.y, this.width, this.height);
    this.camReady = true;
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.004) {
      this.shake = damp(this.shake, 0, 4.5, dt);
      this.camera.position.x += Math.sin(this.time * 71) * this.shake * 0.45;
      this.camera.position.y += Math.sin(this.time * 83 + 1) * this.shake * 0.45;
    }
    this.camera.lookAt(this.camTarget);
  }

  updateFigure(fig, dt, holding) {
    const onTrial = this.trials.has(fig.id);
    const carrying = holding || onTrial;
    fig.age += dt;
    const move = 1 - Math.exp(-4 * dt);
    fig.pos.lerp(fig.home, move);
    const drop = clamp01(fig.age / 0.55);
    const land = drop >= 1 && !fig.landed;
    if (land) {
      fig.landed = true;
      fig.squashV -= 5;
    }
    // Prujina: qo'nish, bomba tushishi va zarbda figura eziladi, keyin tiklanadi
    fig.squashV += (-fig.squash * 170 - fig.squashV * 11) * dt;
    fig.squash += fig.squashV * dt;
    const breathe = Math.sin(this.time * (carrying ? 13 : 2.6) + fig.bob) * (carrying ? 0.022 : 0.016);
    const sy = THREE.MathUtils.clamp(1 + fig.squash + breathe, 0.55, 1.4);
    fig.body.scale.set(1 / Math.sqrt(sy), sy, 1);
    fig.body.position.y = 0.13;

    const isWinner = this.status === "ended" && fig.id === this.winnerId;
    if (fig.cheer > 0) fig.cheer -= dt;
    const hop = isWinner || fig.cheer > 0 ? Math.abs(Math.sin(this.time * (isWinner ? 4.2 : 8))) * 0.45 : 0;
    // Portlashdan qorayadi, savolni topsa asta tozalanadi
    if (!onTrial && !fig.thrown) fig.soot = damp(fig.soot, 0, 2.5, dt);
    fig.materials[1]?.color.setScalar(1 - fig.soot * 0.62);
    fig.body.position.y += hop;
    fig.group.visible = fig.age > 0;
    fig.group.position.copy(fig.pos);
    fig.group.position.y = (1 - drop) ** 2 * 7;
    fig.group.rotation.y = Math.atan2(this.camPos.x - fig.pos.x, this.camPos.z - fig.pos.z) * 0.85;

    fig.body.rotation.z = onTrial ? Math.sin(this.time * 9) * 0.05 : Math.sin(this.time * 1.7 + fig.bob) * 0.022;
    fig.ring.material = carrying ? this.ringMats.danger : fig.id === this.meId ? this.ringMats.me : this.ringMats.normal;
    const pulse = carrying ? 1.1 + Math.sin(this.time * 9) * 0.1 : 1;
    fig.ring.scale.set(pulse, pulse, 1);
  }

  updateLeaving(dt) {
    this.leaving = this.leaving.filter((fig) => {
      let done;
      if (fig.thrown) {
        const th = fig.thrown;
        th.t += dt;
        th.vel.y -= 17 * dt;
        fig.pos.addScaledVector(th.vel, dt);
        fig.group.position.copy(fig.pos);
        fig.body.rotation.z += th.spin * dt;
        const k = clamp01(1 - (th.t - 0.55) / (THROWN_SEC - 0.55));
        fig.group.scale.setScalar(Math.max(0.001, k));
        done = th.t >= THROWN_SEC;
      } else {
        fig.fade += dt;
        fig.group.scale.setScalar(Math.max(0.001, 1 - fig.fade / 0.35));
        done = fig.fade >= 0.35;
      }
      if (done) this.removeFigure(fig);
      return !done;
    });
  }

  updateBomb(item, dt) {
    const { bomb } = item;
    const holder = this.figures.get(item.holderId);
    const wasFlying = item.t < 1;
    item.t = Math.min(1, item.t + dt / FLIGHT_SEC);
    if (holder) {
      const t = item.t;
      const to = this.v1.copy(holder.pos);
      to.y = BOMB_Y + Math.sin(this.time * 3.1) * 0.06;
      const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const p = bomb.group.position.lerpVectors(item.from, to, ease);
      const arc = Math.min(3.2, 1.2 + item.from.distanceTo(to) * 0.22);
      p.y += Math.sin(Math.PI * ease) * arc * (item.from.y > 6 ? 0 : 1);
      bomb.group.rotation.set(0, Math.atan2(this.camPos.x - p.x, this.camPos.z - p.z), t < 1 ? -ease * Math.PI * 2 : Math.sin(this.time * 2.3) * 0.07);
      if (t < 1) this.effects.spark(p, "#8f8cff", { speed: 0.5, life: 0.45, up: 0 });
      if (wasFlying && t >= 1) {
        holder.squashV -= 6.5;
        this.effects.shock(this.v2.copy(holder.pos).setY(BOMB_Y), "#ff6b7a", 1.5);
      }
    }
    const { x, y, z } = bomb.group.position;
    item.shadow.position.set(x, 0.03, z);
    item.shadow.scale.setScalar(THREE.MathUtils.clamp(2.1 - y * 0.22, 0.4, 1.8));
    bomb.update(dt, this.time);
    bomb.group.updateMatrixWorld();
    const sparks = bomb.stage === 2 ? 3 : 1;
    bomb.fuseTip(this.v2);
    for (let i = 0; i < sparks; i++) {
      this.effects.spark(this.v2, i % 2 ? "#ff7a3d" : "#ffd36b", { speed: 0.7 + bomb.stage * 0.5, life: 0.35, up: 0.7 });
    }
  }

  updateLabels() {
    const holders = new Set([...this.bombs.values()].map((b) => b.holderId));
    const unit = this.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camPos.distanceTo(this.camTarget));
    const roomy = unit * 1.62 >= LABEL_MIN_PX;
    const rect = this.v2;
    const closeUp = this.trials.has(this.meId) && this.status === "playing";
    // Har figuraning ekrandagi o'rni: orqadagining ismi oldindagining yuzini yopmasin
    const bodies = [];
    for (const fig of this.figures.values()) {
      rect.copy(fig.pos).setY(1);
      const depth = rect.distanceTo(this.camPos);
      const px = (unit * this.camPos.distanceTo(this.camTarget)) / depth;
      rect.project(this.camera);
      bodies.push({ fig, depth, x: ((rect.x + 1) / 2) * this.width, y: ((1 - rect.y) / 2) * this.height, w: px * 0.72, h: px * 0.95 });
    }
    this.bodies = bodies.slice();
    const hazards = [...this.bombs.values()].map((b) => b.bomb.group);
    if (this.mascot.group.visible) hazards.push(this.mascot.group);
    for (const group of hazards) {
      rect.copy(group.position);
      const depth = rect.distanceTo(this.camPos);
      const px = ((unit * this.camPos.distanceTo(this.camTarget)) / depth) * 0.5 * group.scale.x;
      rect.project(this.camera);
      bodies.push({ depth, x: ((rect.x + 1) / 2) * this.width, y: ((1 - rect.y) / 2) * this.height, w: px, h: px });
    }
    const covered = (fig, x, y) => {
      const own = bodies.find((b) => b.fig === fig).depth;
      return bodies.some((b) => b.depth < own - 0.2 && Math.abs(b.x - x) < b.w + 14 && Math.abs(b.y - y) < b.h);
    };
    for (const fig of this.figures.values()) {
      const onTrial = this.trials.has(fig.id);
      const special = holders.has(fig.id) || onTrial || fig.id === this.meId || fig.id === this.winnerId;
      rect.copy(fig.pos).setY(0.05);
      rect.z += 0.6;
      rect.project(this.camera);
      let show = (closeUp ? fig.id === this.meId : roomy || special) && fig.age > 0.3 && rect.z < 1 && Math.abs(rect.x) < 1.05 && Math.abs(rect.y) < 1.05;
      const { style, classList } = fig.label;
      const x = Math.round(((rect.x + 1) / 2) * this.width);
      const y = Math.round(((1 - rect.y) / 2) * this.height);
      if (show && !special && covered(fig, x, y + 12)) show = false;
      style.display = show ? "" : "none";
      if (!show) continue;
      style.transform = `translate(${x}px, ${Math.min(y, this.height - this.insets.bottom - 28)}px) translate(-50%, 0)`;
      style.maxWidth = `${Math.round(Math.max(special ? 140 : LABEL_MIN_PX, unit * 1.7))}px`;
      style.zIndex = special ? 2 : 1;
      classList.toggle("is-holder", holders.has(fig.id));
      classList.toggle("is-trial", onTrial);
      classList.toggle("is-me", fig.id === this.meId);
      classList.toggle("is-offline", !fig.online);
    }
  }

  /** Sekin qurilmada sifat piksel zichligi bosqichma-bosqich kamayadi. */
  watchPerformance(dt) {
    // Birinchi soniyalar (teksturalar chizilyapti) va fon rejimidan qaytish hisobga olinmaydi
    if (this.time < 4 || dt > 0.3) return;
    this.slow.frames += 1;
    this.slow.total += dt;
    if (this.slow.frames < 90 && this.slow.total < 2.5) return;
    const fps = this.slow.frames / this.slow.total;
    this.slow.frames = this.slow.total = 0;
    if (fps >= 38 || this.slow.level >= 2) return;
    this.slow.level += 1;
    this.pixelRatio = Math.min(this.pixelRatio, this.slow.level === 1 ? 1.2 : 1);
    this.resize();
  }

  frame(timestamp) {
    this.clock.update(timestamp);
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    if (dt <= 0 || !this.width) return;
    this.time += dt;

    this.radius = damp(this.radius, this.targetRadius || 3.1, 2.2, dt);
    this.stretchNow = damp(this.stretchNow, this.status === "ended" ? 1 : this.stretch, 2.2, dt);
    this.arena.scale.set(this.radius * this.stretchNow, 1, this.radius);
    const danger = [...this.bombs.values()].some((b) => b.bomb.stage === 2);
    this.edgeRing.material.color.set(danger && Math.sin(this.time * 11) > 0 ? "#ff5566" : "#a7a2ff");
    this.stars.rotation.y += dt * 0.012;

    this.updateCamera(dt);
    const holders = new Set([...this.bombs.values()].filter((b) => b.t >= 1).map((b) => b.holderId));
    for (const fig of this.figures.values()) this.updateFigure(fig, dt, holders.has(fig.id));
    this.updateLeaving(dt);
    for (const item of this.bombs.values()) this.updateBomb(item, dt);
    this.updateMascot(dt);
    if (this.status === "ended" && this.winnerId && Math.random() < dt * 34) this.effects.confettiRain(4);
    this.effects.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
    this.watchPerformance(rawDt);
  }

  updateMascot(dt) {
    const { mascot } = this;
    const show = this.status === "lobby" || this.status === "countdown";
    // Bitta o'yinchi markazda turadi — maskot unga joy beradi
    const size = !show ? 0 : this.status === "countdown" ? 1.6 : 1.25;
    this.mascotScale = damp(this.mascotScale, size, 7, dt);
    mascot.stage = this.status === "countdown" ? 1 : 0;
    mascot.heatTarget = mascot.stage / 2;
    mascot.group.visible = this.mascotShadow.visible = this.mascotScale > 0.02;
    if (!mascot.group.visible) return;
    const hop = Math.abs(Math.sin(this.time * 2.1));
    const solo = this.count === 1 ? 2.3 : 0;
    mascot.group.position.set(-solo * 0.7, 0.5 * this.mascotScale + hop * 0.35, 0);
    mascot.group.scale.setScalar(this.mascotScale);
    this.mascotShadow.position.set(mascot.group.position.x, 0.03, 0);
    this.mascotShadow.scale.setScalar(this.mascotScale * (1.7 - hop * 0.35));
    mascot.group.rotation.y = Math.atan2(this.camPos.x, this.camPos.z) + Math.sin(this.time * 0.9) * 0.35;
    mascot.update(dt, this.time);
    mascot.group.updateMatrixWorld();
    mascot.fuseTip(this.v2);
    this.effects.spark(this.v2, "#ffd36b", { speed: 0.8, life: 0.4, up: 0.7 });
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener("click", this.onClick);
    [...this.figures.values(), ...this.leaving].forEach((fig) => this.removeFigure(fig));
    this.bombs.forEach((item) => item.bomb.dispose());
    this.mascot.dispose();
    this.kit.dispose();
    this.effects.dispose();
    for (const promise of this.textures.values()) {
      promise.then(({ front, edge }) => { front.dispose(); edge.dispose(); }).catch(() => {});
    }
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) [].concat(o.material).forEach((m) => m.dispose());
    });
    this.starMap.dispose();
    this.shadowMap.dispose();
    this.envTarget.dispose();
    this.renderer.dispose();
  }
}
