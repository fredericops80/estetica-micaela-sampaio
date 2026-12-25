import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { TOOL_FRAG, TOOL_VERT } from "./shaders";

/** What a treatment does to the skin. Only the ones people would recognise at a glance. */
export type Gesture = "needles" | "heat" | "glide" | "blade" | "serum" | "electro";

export const GESTURE_OF: Record<string, Gesture> = {
  microagulhamento: "needles",
  "radiofrequencia-face": "heat",
  "drenagem-facial": "glide",
  "drenagem-full-body": "glide",
  "drenagem-mami-care": "glide",
  dermaplaning: "blade",
  "combo-limpeza-dermaplaning": "blade",
  "peeling-golden-c": "serum",
  eletroestimulacao: "electro",
};

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const ease = (t: number) => smooth(clamp(t));
const NEEDLE_GAP = 0.135; // shared with the punctures drawn in SKIN_FRAG
const HEAD = 0.33;

type U = Record<string, THREE.IUniform>;
interface Dab { x: number; z: number; r: number; rate: number }

const tool = (color: number[], metal: number, rough: number) =>
  new THREE.ShaderMaterial({ vertexShader: TOOL_VERT, fragmentShader: TOOL_FRAG, side: THREE.DoubleSide, uniforms: { uColor: { value: new THREE.Vector3(...color) }, uMetal: { value: metal }, uRough: { value: rough } } });
/** Solid of revolution from [radius, height] pairs. */
const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 56);

/** Uniforms the simulation needs; idle values do nothing. */
export const gestureSimUniforms = (): U => ({
  uDab: { value: new THREE.Vector4(0, 0, 1, 0) },
  uLane: { value: new THREE.Vector4(1, 0, -9, 0) },
  uLaneC: { value: new THREE.Vector4(0, 1, 0, 0.05) },
  uServe: { value: 0 },
  uPress: { value: new THREE.Vector4(0, 0, 0, 0) },
  uPressD: { value: new THREE.Vector4(1, 0, 0.5, 0.2) },
});
export const gestureSkinUniforms = (): U => ({
  uPunch: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, HEAD, 0)) },
  uPunchOn: { value: 0 },
  uSerum: { value: 0 },
  uDropR: { value: 0.13 },
});

export class Gestures {
  /** Points being healed; the engine hands them to the simulation one per pass. */
  dabs: Dab[] = [];
  /** How fast the surface goes back to tired, per second. */
  fade = 0.05;
  repair = 0;
  glow = 0;

  private now: Gesture | null = null;
  private amount = 0;
  private t = 0;
  private wipe = 0;
  private az = 0;
  private stamped = -1;
  private punches = Array.from({ length: 6 }, () => ({ x: 0, z: 0, age: 99 }));
  private needles = new THREE.Group();
  private wand = new THREE.Group();
  private blade = new THREE.Group();
  private pads = [new THREE.Group(), new THREE.Group()];
  private flakes: THREE.InstancedMesh;
  private flake = new THREE.Object3D();

  constructor(scene: THREE.Scene, private sim: U, private skin: U, private shared: U, private surface: (x: number, z: number) => number) {
    const porcelain = tool([0.97, 0.93, 0.9], 0, 0.28);
    const rose = tool([0.93, 0.68, 0.58], 1, 0.24);
    const steel = tool([0.86, 0.85, 0.86], 1, 0.2);

    // a round cartridge with hair-thin needles
    const pins: THREE.BufferGeometry[] = [];
    for (let row = -2; row <= 2; row++)
      for (let i = -3; i <= 3; i++) {
        const x = (i - (Math.abs(row) % 2) * 0.5) * NEEDLE_GAP;
        const z = row * NEEDLE_GAP;
        if (Math.hypot(x, z) > HEAD * 0.93) continue;
        const g = new THREE.CylinderGeometry(0.0085, 0.0012, 0.3, 8);
        g.translate(x, 0.15, z);
        pins.push(g);
      }
    this.needles.add(
      new THREE.Mesh(mergeGeometries(pins), steel),
      new THREE.Mesh(lathe([[0, 0.27], [0.33, 0.27], [0.365, 0.285], [0.375, 0.32], [0.375, 0.36]]), rose),
      new THREE.Mesh(lathe([[0.37, 0.36], [0.37, 0.42], [0.33, 0.54], [0.24, 0.68], [0.2, 0.8], [0.2, 1.24], [0.17, 1.3], [0, 1.32]]), porcelain)
    );
    // a smooth electrode that rests on the skin
    this.wand.add(
      new THREE.Mesh(lathe([[0, -0.02], [0.14, -0.012], [0.25, 0.02], [0.31, 0.075], [0.32, 0.13], [0.3, 0.17]]), rose),
      new THREE.Mesh(lathe([[0.3, 0.17], [0.29, 0.24], [0.2, 0.38], [0.17, 0.52], [0.18, 1.1], [0.15, 1.19], [0, 1.21]]), porcelain)
    );
    this.wand.rotation.order = "YXZ";
    // a fine flat edge, leaning back as it travels
    // (a shallow curve, so it catches the light instead of reading as a flat grey card)
    const plate = new THREE.CylinderGeometry(0.42, 0.42, 0.92, 24, 1, true, Math.PI / 2 - 0.02, 0.5);
    plate.rotateX(-Math.PI / 2);
    plate.translate(-0.42, 0, 0);
    const spine = new THREE.CapsuleGeometry(0.042, 0.88, 8, 24);
    spine.rotateX(Math.PI / 2);
    spine.translate(-0.055, 0.2, 0);
    const grip = lathe([[0.03, 0], [0.05, 0.03], [0.055, 0.12], [0.085, 0.3], [0.09, 0.75], [0.07, 0.86], [0, 0.89]]);
    grip.translate(0, 0.2, 0);
    const lean = new THREE.Group();
    lean.rotation.z = 0.6;
    lean.add(new THREE.Mesh(plate, steel), new THREE.Mesh(spine, rose), new THREE.Mesh(grip, porcelain));
    this.blade.add(lean);
    // what the edge lifts: fine dry flecks
    this.flakes = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 5), tool([0.95, 0.87, 0.81], 0, 0.7), 42);
    // two soft contact pads
    for (const p of this.pads)
      p.add(
        new THREE.Mesh(lathe([[0, 0.05], [0.24, 0.05], [0.3, 0.035], [0.32, 0.0], [0.31, -0.03]]), porcelain),
        new THREE.Mesh(lathe([[0.1, 0.05], [0.1, 0.085], [0.08, 0.1], [0, 0.1]]), rose)
      );
    scene.add(this.needles, this.wand, this.blade, this.flakes, ...this.pads);
    this.hide();
  }

  private hide() {
    [this.needles, this.wand, this.blade, this.flakes, ...this.pads].forEach((o) => (o.visible = false));
  }

  /** From "right / towards the viewer" to world x, z. */
  private at(r: number, f: number): [number, number] {
    const c = Math.cos(this.az), s = Math.sin(this.az);
    return [r * c + f * s, -r * s + f * c];
  }

  private begin() {
    this.t = 0;
    this.stamped = -1;
    this.wipe = 0.8;
  }

  step(dt: number, want: Gesture | null, az: number) {
    if (this.now !== want) {
      this.amount -= dt * 4;
      if (!this.now || this.amount <= 0) {
        this.now = want;
        this.az = (az * Math.PI) / 180;
        this.amount = 0;
        this.begin();
      }
    } else if (want) this.amount = Math.min(1, this.amount + dt * 2.4);
    this.amount = Math.max(0, this.amount);

    this.t += dt;
    this.wipe -= dt;
    this.fade = this.wipe > 0 ? 2.4 : 0.05;
    this.dabs = [];
    this.glow = 0;
    this.hide();
    const k = smooth(this.amount);
    const lane = this.sim.uLane.value as THREE.Vector4;
    const press = this.sim.uPress.value as THREE.Vector4;
    const heat = this.shared.uHeat.value as THREE.Vector4;
    lane.w = 0;
    press.w = 0;
    this.sim.uServe.value = 0;
    this.shared.uJolt.value *= Math.exp(-dt * 9);
    let warm = 0;
    let woven = 0;
    let round = 0.13;

    if (this.now === "needles") {
      const spots = [[-0.78, 0.5], [0.02, 0.72], [0.82, 0.42], [0.42, -0.22], [-0.4, -0.2], [0.05, 0.22]];
      const beat = 0.95;
      const i = Math.floor(this.t / beat);
      if (i >= spots.length + 3) this.begin();
      const n = Math.min(i, spots.length - 1);
      const u = i > n ? 1 : (this.t % beat) / beat;
      const from = this.at(...((spots[Math.max(0, n - 1)] as [number, number])));
      const to = this.at(...(spots[n] as [number, number]));
      const go = ease(u / 0.42);
      const x = from[0] + (to[0] - from[0]) * go, z = from[1] + (to[1] - from[1]) * go;
      const down = ease((u - 0.42) / 0.12) * (1 - ease((u - 0.64) / 0.22));
      const away = i >= spots.length ? ease((this.t - spots.length * beat) / 0.8) : 0;
      this.place(this.needles, x, z, 0.3 - down * 0.37 + (1 - k) * 1.1 + away * 1.6, k * (1 - away));
      const sh = this.skin.uDrop.value as THREE.Vector4;
      sh.set(x, 0.3 * (1 - down), z, k * (1 - away) * 0.9);
      round = 0.34;
      if (i === n && u > 0.54 && this.stamped !== n && k > 0.6) {
        this.stamped = n;
        this.punches[n] = { x: to[0], z: to[1], age: 0 };
        (this.sim.uImpact.value as THREE.Vector4).set(to[0], to[1], HEAD * 0.9, 0);
      }
      press.set(x, z, 0.05, down * k);
      (this.sim.uPressD.value as THREE.Vector4).set(1, 0, 0.36, 0.36);
      this.punches.forEach((p) => { if (p.age > 0.5 && p.age < 3.4) this.dabs.push({ x: p.x, z: p.z, r: 0.52, rate: 0.85 }); });
      woven = clamp(this.t / 7) * 0.5;
    }

    if (this.now === "heat") {
      if (this.t > 11) this.begin();
      const on = 1 - ease((this.t - 9) / 0.7);
      const a = this.t * 0.95;
      const [x, z] = this.at(0.85 * Math.sin(a), 0.42 + 0.38 * Math.sin(a * 2 + 0.6));
      this.place(this.wand, x, z, 0.015 + (1 - k) * 1.1 + (1 - on) * 1.5, k * on);
      this.wand.rotation.set(0.2, this.az, -0.16 * Math.cos(a));
      (this.skin.uDrop.value as THREE.Vector4).set(x, 0.04, z, k * on);
      round = 0.36;
      press.set(x, z, 0.035, k * on);
      (this.sim.uPressD.value as THREE.Vector4).set(1, 0, 0.34, 0.34);
      const f = this.amount < 0.2 ? 1 : 1 - Math.exp(-dt * 3.2);
      heat.x += (x - heat.x) * f;
      heat.y += (z - heat.y) * f;
      heat.z = 0.62;
      warm = k * (0.35 + 0.65 * on);
      this.dabs.push({ x: heat.x, z: heat.y, r: 0.46, rate: 0.55 * on });
      woven = ease(this.t / 8.5);
      this.glow = 0.22 * k;
    }

    if (this.now === "glide") {
      const beat = 2.1;
      const lanes = [0.82, 0.22, -0.4];
      const i = Math.floor(this.t / beat);
      if (i >= lanes.length + 1) this.begin();
      if (i < lanes.length) {
        const u = clamp(((this.t % beat) / beat) / 0.86);
        const r = -1.45 + 2.9 * smooth(u);
        const [x, z] = this.at(r, lanes[i] + 0.1 * Math.sin(u * Math.PI));
        const touch = ease(u / 0.14) * (1 - ease((u - 0.84) / 0.16)) * k;
        const [dx, dz] = this.at(1, 0);
        press.set(x, z, 0.12, touch);
        (this.sim.uPressD.value as THREE.Vector4).set(dx, dz, 0.4, 0.21);
        this.dabs.push({ x, z, r: 0.4, rate: 2.6 * touch });
        heat.set(x, z, 0.55, heat.w);
        warm = touch * 0.5;
      }
      woven = 0.2;
    }

    if (this.now === "blade") {
      const beat = 1.75;
      const lanes = [0.98, 0.06, -0.86];
      const i = Math.floor(this.t / beat);
      if (i >= lanes.length + 1) this.begin();
      const [dx, dz] = this.at(1, 0);
      if (i < lanes.length) {
        const u = (this.t % beat) / beat;
        const s = clamp((u - 0.1) / 0.78);
        const r = -1.5 + 2.9 * smooth(s);
        const lift = (1 - ease(u / 0.12)) + ease((u - 0.86) / 0.14);
        const [x, z] = this.at(r, lanes[i]);
        this.place(this.blade, x, z, 0.012 + lift * 0.35 + (1 - k) * 0.9, k);
        this.blade.rotation.y = this.az;
        // blade direction in the simulation's frame: along, then across to the lane
        lane.set(dx, dz, r, lift < 0.5 ? k : 0);
        const [cx, cz] = this.at(0, lanes[i]);
        (this.sim.uLaneC.value as THREE.Vector4).set(-cx * dz + cz * dx, 0.47, 0.03, 0.035);
        this.fly(x, z, k * (1 - lift) * Math.sin(Math.PI * s));
      }
    }

    const gold = this.now === "serum" ? k : 0;
    this.skin.uSerum.value += (gold - this.skin.uSerum.value) * (1 - Math.exp(-dt * (gold ? 9 : 2.5)));
    if (this.now === "serum") {
      if (this.t > 9) this.begin();
      const r = -2.1 + 4.4 * ease(this.t / 3.6);
      const [dx, dz] = this.at(1, 0);
      lane.set(dx, dz, r, k * 0.95);
      (this.sim.uLaneC.value as THREE.Vector4).set(0, 3, 0.75, 0.42);
      this.sim.uServe.value = this.t < 3.5 ? 0.5 * k : 0;
      this.glow = 0.14 * k * ease(this.t / 4);
    }

    if (this.now === "electro") {
      const u = (this.t % 1.7) / 1.7;
      const j = ease(u / 0.2) * (1 - ease((u - 0.5) / 0.32)) * k;
      this.shared.uJolt.value = j;
      const [cx, cz] = this.at(0, 0.4);
      const [dx, dz] = this.at(1, 0);
      press.set(cx, cz, -0.42 * j, k);
      (this.sim.uPressD.value as THREE.Vector4).set(dx, dz, 0.55, 0.62);
      this.pads.forEach((p, n) => {
        const [x, z] = this.at((n ? 1 : -1) * (0.98 - j * 0.07), 0.4);
        this.place(p, x, z, 0.03 + j * 0.05 + (1 - k) * 0.8, k);
      });
      this.dabs.push({ x: cx, z: cz, r: 0.9, rate: 0.12 });
      this.glow = 0.5 * j;
    }

    heat.w += (warm - heat.w) * (1 - Math.exp(-dt * 5));
    this.repair += (woven - this.repair) * (1 - Math.exp(-dt * 2.5));
    this.skin.uDropR.value = round;
    let live = 0;
    this.punches.forEach((p, i) => {
      p.age += dt;
      const w = this.now === "needles" || p.age < 3 ? clamp(p.age / 0.05) * (1 - ease((p.age - 0.5) / 2.6)) : 0;
      live = Math.max(live, w);
      (this.skin.uPunch.value as THREE.Vector4[])[i].set(p.x, p.z, HEAD, w);
    });
    this.skin.uPunchOn.value = live > 0.01 ? 1 : 0;
  }

  private place(o: THREE.Object3D, x: number, z: number, y: number, size: number) {
    o.visible = size > 0.02;
    o.position.set(x, this.surface(x, z) + y, z);
    o.scale.setScalar(Math.max(0.001, 0.6 + 0.4 * size) * (size < 0.25 ? size * 4 : 1));
  }

  /** Flecks gather ahead of the edge, lift and are gone. */
  private fly(x: number, z: number, amount: number) {
    this.flakes.visible = amount > 0.02;
    for (let i = 0; i < this.flakes.count; i++) {
      const a = (i * 0.618) % 1, b = (i * 0.377 + 0.2) % 1;
      const life = (this.t * (0.9 + b * 0.7) + a * 5) % 1;
      const [ox, oz] = this.at(0.05 + life * (0.1 + 0.24 * b), (a - 0.5) * 0.92);
      this.flake.position.set(x + ox, this.surface(x + ox, z + oz) + 0.02 + Math.sin(life * Math.PI * 0.8) * (0.05 + 0.2 * b), z + oz);
      this.flake.rotation.set(life * 5 + i, i * 2.1, life * 4);
      this.flake.scale.setScalar((0.007 + 0.013 * a) * amount * Math.sin(life * Math.PI));
      this.flake.updateMatrix();
      this.flakes.setMatrixAt(i, this.flake.matrix);
    }
    this.flakes.instanceMatrix.needsUpdate = true;
  }
}
