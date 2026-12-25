import * as THREE from "three";
import {
  BAKE_FRAG, DROP_FRAG, DROP_VERT, FAT_FRAG, FAT_VERT, FIBER_FRAG, FIBER_VERT,
  GEL_FRAG, GEL_VERT, GROUND_FRAG, GROUND_VERT, QUAD_VERT, SIM_FRAG, SKIN_FRAG, SKIN_VERT,
} from "./shaders";
import { GESTURE_OF, Gestures, gestureSimUniforms, gestureSkinUniforms, type Gesture } from "./gestures";
import { fiberGeometry, layerGeometry, packSpheres } from "./geometry";

/** A point of view plus the state of the tissue. */
export interface Pose {
  az: number; // degrees around the block
  el: number; // degrees above the horizon
  dist: number;
  x: number;
  y: number;
  z: number;
  explode: number;
  glow: number;
  repair: number; // collagen, 0 slack to 1 woven
  heal: number; // floor for the surface
  drops: number; // idle drops on/off
  split: number; // surface divided by the before/after slider
  act: number; // room for a treatment to be performed
  sand: number; // colour behind the block, 0 porcelain to 1 sand
}

const pose = (p: Partial<Pose>): Pose => ({ az: 34, el: 24, dist: 10, x: 0, y: -0.7, z: 0, explode: 0, glow: 0, repair: 0, heal: 0, drops: 0, split: 0, act: 0, sand: 0, ...p });

/** Hero: the scroll walks through these keys. */
const HERO: [number, Pose][] = [
  [0.0, pose({ az: 33, el: 24, dist: 12.6, y: -0.95, drops: 1 })],
  [0.1, pose({ az: 30, el: 27, dist: 11.6, y: -0.9, drops: 1 })],
  [0.24, pose({ az: 16, el: 38, dist: 7.3, y: -0.15, x: -0.25, z: 0.2, drops: 1, heal: 0.05 })],
  [0.33, pose({ az: 18, el: 35, dist: 7.4, y: -0.15, x: -0.25, z: 0.2, drops: 1, heal: 0.1 })],
  [0.48, pose({ az: 44, el: 8, dist: 11.4, y: -0.75, explode: 0.9, glow: 0.2, repair: 0.12, heal: 0.25 })],
  [0.58, pose({ az: 56, el: 7, dist: 10.6, y: -0.72, explode: 1, glow: 0.55, repair: 1, heal: 0.4 })],
  [0.7, pose({ az: 74, el: 5, dist: 9.6, y: -1.95, explode: 1, glow: 0.8, repair: 1, heal: 0.6 })],
  [0.78, pose({ az: 82, el: 6, dist: 9.8, y: -1.9, explode: 1, glow: 0.7, repair: 1, heal: 0.8 })],
  [0.92, pose({ az: 124, el: 26, dist: 12.2, y: -0.95, glow: 0.22, repair: 1, heal: 1, drops: 1 })],
  [1.0, pose({ az: 130, el: 26, dist: 12.6, y: -0.95, glow: 0.18, repair: 1, heal: 1, drops: 1 })],
];

export type Focus = "facial" | "corporal" | "signature";
const FOCUS: Record<Focus, Pose> = {
  facial: pose({ az: 150, el: 34, dist: 9.4, y: -0.42, heal: 0.15, repair: 0.6, glow: 0.1, drops: 1 }),
  corporal: pose({ az: 196, el: 9, dist: 11, y: -1.2, explode: 0.62, heal: 0.8, repair: 1, glow: 0.85 }),
  signature: pose({ az: 232, el: 26, dist: 12.4, y: -0.85, explode: 0.12, heal: 1, repair: 1, glow: 0.55, drops: 1 }),
};
/** Where to stand to see each treatment happen. */
const ACTS: Record<Gesture, Pose> = {
  needles: pose({ az: 150, el: 28, dist: 8.7, y: -0.1, heal: 0.04, repair: 0.4, glow: 0.1, act: 1 }),
  heat: pose({ az: 156, el: 19, dist: 10, y: -0.62, repair: 0.02, glow: 0.08, explode: 0.1, act: 1 }),
  glide: pose({ az: 150, el: 29, dist: 9, y: -0.4, heal: 0.22, repair: 0.7, glow: 0.14, act: 1 }),
  blade: pose({ az: 150, el: 34, dist: 9, y: -0.35, repair: 0.6, glow: 0.1, act: 1 }),
  serum: pose({ az: 150, el: 34, dist: 9.2, y: -0.4, repair: 0.7, glow: 0.1, act: 1 }),
  electro: pose({ az: 156, el: 15, dist: 9.6, y: -1.05, heal: 0.45, repair: 1, glow: 0.12, explode: 0.22, act: 1 }),
};
const MANIFESTO = pose({ az: 160, el: 26, dist: 10.4, y: -0.75, heal: 0.75, repair: 1, glow: 0.22, drops: 1 });
const SIGNATURE = pose({ az: 205, el: 25, dist: 11.2, y: -0.85, heal: 1, repair: 1, glow: 0.45, drops: 1, sand: 1 });
const RESULTS = pose({ az: 222, el: 40, dist: 10.8, y: -0.7, repair: 0.7, glow: 0.12, split: 1 });
const CLOSING = pose({ az: 292, el: 22, dist: 7.2, y: -0.45, heal: 1, repair: 1, glow: 0.3, drops: 1 });

const STAGES: Record<string, Pose> = { manifesto: MANIFESTO, signature: SIGNATURE, results: RESULTS, closing: CLOSING };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const KEYS = ["az", "el", "dist", "x", "y", "z", "explode", "glow", "repair", "heal", "drops", "split", "act", "sand"] as const;
function mixPose(a: Pose, b: Pose, t: number): Pose {
  const o = {} as Pose;
  for (const k of KEYS) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
}
function heroPose(p: number): Pose {
  for (let i = 1; i < HERO.length; i++)
    if (p <= HERO[i][0]) return mixPose(HERO[i - 1][1], HERO[i][1], smooth(clamp((p - HERO[i - 1][0]) / (HERO[i][0] - HERO[i - 1][0]))));
  return HERO[HERO.length - 1][1];
}
/** Mirrors swell() in the shader, for landing drops and picking. */
function swell(x: number, z: number, t: number) {
  return 0.13 * Math.sin(x * 1.05 + 0.6) * Math.cos(z * 0.9 - 0.4) + 0.045 * Math.sin(x * 2.1 + z * 1.5 + 1 + t * 0.22) + 0.018 * Math.sin(x * 0.7 - z * 1.3 + t * 0.5);
}

type Box = { x: number; y: number; w: number; h: number };
THREE.ColorManagement.enabled = false; // colours here are the CSS values, untouched
const PORCELAIN = new THREE.Color(0xfaf6f2);
const SAND = new THREE.Color(0xf1e9e2);
const LAYER_LABEL_Y = [-0.12, -0.8, -1.75];

/**
 * One specimen for the whole page. Any element with `data-skin-stage` is a
 * place it can live: the engine reads where those elements are on screen and
 * carries the block from one to the next as the page scrolls.
 */
export class SkinEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private map: THREE.WebGLRenderTarget;
  private sim: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private inside: THREE.WebGLRenderTarget;
  private simMat: THREE.ShaderMaterial;
  private epi = new THREE.Group();
  private derm = new THREE.Group();
  private hypo = new THREE.Group();
  private gels: THREE.Mesh[] = [];
  private drop: THREE.Mesh;
  private ground: THREE.Mesh;
  private shared = { uTime: { value: 0 }, uGlow: { value: 0 }, uRepair: { value: 0 }, uHeat: { value: new THREE.Vector4(0, 0, 0.6, 0) }, uJolt: { value: 0 } };
  private skinU: Record<string, THREE.IUniform>;
  private zoom = { value: 1 };
  private res = { value: new THREE.Vector2() };

  private back = new THREE.Color();
  private raf = 0;
  private last = 0;
  private time = 0;
  private simClock = 0;
  private dabI = 0;
  private dpr: number;
  private slow = 0;
  private frames = 0;
  private W = 0;
  private H = 0;
  private cur: Pose = { ...HERO[0][1] };
  private box: Box | null = null;
  private focus: Focus = "facial";
  private gesture: Gesture | null = null;
  private acts!: Gestures;
  private split = 0;
  private splitTo = 0;
  private pulse = 0;
  private intro = 0;
  private viewAz = 0;

  private pointer = new THREE.Vector2(9, 9);
  private pointerMoved = false;
  private lookX = 0;
  private lookY = 0;
  private hit: THREE.Vector2 | null = null;
  private prevHit: THREE.Vector2 | null = null;
  private brush = 0;
  private hover = 0;
  private ray = new THREE.Raycaster();

  private fall: { x: number; z: number; t: number; size: number; hang: number } | null = null;
  private queue: { x: number; z: number }[] = [];
  private nextDrop = 1.5;
  private rings = Array.from({ length: 4 }, () => ({ x: 0, z: 0, t: 99 }));
  private ringI = 0;
  private spots = [[0.35, 0.75], [-0.75, 0.35], [0.95, -0.35], [-0.2, -0.65], [0.6, 1.2], [-1.05, 1.0]];
  private spotI = 0;

  constructor(private canvas: HTMLCanvasElement, private still: boolean, private onReady: () => void) {
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75);

    const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false };
    const mapSize = small ? 1024 : 2048;
    this.map = new THREE.WebGLRenderTarget(mapSize, mapSize, { ...half, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.map.texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const simOpts = { ...half, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.sim = [new THREE.WebGLRenderTarget(256, 256, simOpts), new THREE.WebGLRenderTarget(256, 256, simOpts)];
    this.inside = new THREE.WebGLRenderTarget(4, 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 });

    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    const bake = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: BAKE_FRAG, depthTest: false });
    this.pass(bake, this.map);
    bake.dispose();

    this.simMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: SIM_FRAG,
      depthTest: false,
      uniforms: {
        uPrev: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 256, 1 / 256) },
        uDt: { value: 1 / 60 },
        uBase: { value: 0 },
        uFade: { value: 0.05 },
        uBrush: { value: new THREE.Vector4() },
        uBrushAmt: { value: 0 },
        uImpact: { value: new THREE.Vector4(0, 0, 0.2, 0) },
        ...gestureSimUniforms(),
        uSplit: { value: new THREE.Vector4(1, 0, 0, 0) },
        uRings: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) },
      },
    });

    // --- epidermis
    this.skinU = {
      ...this.shared,
      uMap: { value: this.map.texture },
      uSim: { value: this.sim[0].texture },
      uTop: { value: 0 }, uBot: { value: -0.24 }, uTopId: { value: 0 }, uBotId: { value: 1 },
      uShadowSteps: { value: small ? 4 : 10 },
      uMapTexel: { value: 1 / mapSize },
      uDrop: { value: new THREE.Vector4(0, 9, 0, 0) },
      uPointer: { value: new THREE.Vector2(9, 9) },
      uPointerOn: { value: 0 },
      ...gestureSkinUniforms(),
    };
    const skin = new THREE.Mesh(
      layerGeometry({ half: 2, corner: 0.3, top: 0, bottom: -0.24, edge: 0.075, segments: small ? 140 : 220 }),
      new THREE.ShaderMaterial({ vertexShader: SKIN_VERT, fragmentShader: SKIN_FRAG, uniforms: this.skinU, side: THREE.DoubleSide })
    );
    this.epi.add(skin);

    // --- dermis: collagen in gel
    this.derm.add(
      new THREE.Mesh(
        fiberGeometry(small ? 44 : 62, small ? 36 : 56, small ? 5 : 7),
        new THREE.ShaderMaterial({ vertexShader: FIBER_VERT, fragmentShader: FIBER_FRAG, uniforms: this.shared, side: THREE.DoubleSide })
      )
    );
    this.derm.add(this.gel({ top: -0.25, bottom: -1.36, topId: 1, botId: 2, absorb: [0.015, 0.13, 0.13], tint: [0.93, 0.66, 0.61], bump: 0.75 }));

    // --- hypodermis: lobules in warmer gel
    const pack = packSpheres(small ? 170 : 250, 1.86, -2.26, -1.5);
    const ico = new THREE.IcosahedronGeometry(1, small ? 3 : 4);
    const seeds = new Float32Array(pack.length * 4);
    const fat = new THREE.InstancedMesh(ico, new THREE.ShaderMaterial({ vertexShader: FAT_VERT, fragmentShader: FAT_FRAG, uniforms: this.shared }), pack.length);
    const m = new THREE.Matrix4();
    pack.forEach((s, i) => {
      m.makeScale(s.r, s.r, s.r).setPosition(s.x, s.y, s.z);
      fat.setMatrixAt(i, m);
      seeds.set([s.a, s.b, s.r, 0], i * 4);
    });
    ico.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
    fat.frustumCulled = false;
    this.hypo.add(fat);
    this.hypo.add(this.gel({ top: -1.39, bottom: -2.34, topId: 2, botId: 3, absorb: [0.01, 0.12, 0.17], tint: [0.96, 0.68, 0.55], bump: 0.5 }));

    // --- drop and ground
    this.drop = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 48),
      new THREE.ShaderMaterial({ vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, uniforms: { uTime: this.shared.uTime, uStretch: { value: 0 }, uSquash: { value: 0 } } })
    );
    this.drop.visible = false;
    this.drop.frustumCulled = false;
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.ShaderMaterial({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, transparent: true, depthWrite: false, uniforms: { uGlow: this.shared.uGlow, uAmount: { value: 1 } } })
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.renderOrder = -1;
    this.scene.add(this.ground, this.epi, this.derm, this.hypo, this.drop);
    this.acts = new Gestures(this.scene, this.simMat.uniforms, this.skinU, this.shared, (x, z) => this.epi.position.y + swell(x, z, this.time));
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.frustumCulled = false; });

    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onMove, { passive: true });
    window.addEventListener("pointerup", this.onUp, { passive: true });
    window.addEventListener("pointercancel", this.onUp, { passive: true });
    window.addEventListener("click", this.onClick);
    document.addEventListener("visibilitychange", this.onVisible);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Which treatment the list is pointing at; some are acted out on the skin. */
  setFocus(f: Focus, id?: string) {
    const g = (!this.still && id && GESTURE_OF[id]) || null;
    if (f !== this.focus || g !== this.gesture) this.pulse = g ? 0.3 : 1;
    this.focus = f;
    this.gesture = g;
    if (g) {
      // a drop already on its way would land in the middle of the gesture
      this.fall = null;
      this.drop.visible = false;
    }
  }
  /** Before/after slider, 0–100: everything to its left is untreated. */
  setSplit(v: number) {
    this.splitTo = v / 50 - 1;
  }
  /** A breath of light through the tissue; the menu uses it on hover. */
  nudge() {
    this.pulse = 1;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onUp);
    window.removeEventListener("click", this.onClick);
    document.removeEventListener("visibilitychange", this.onVisible);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.quad.geometry.dispose();
    this.simMat.dispose();
    [this.map, this.inside, ...this.sim].forEach((t) => t.dispose());
    this.renderer.dispose();
  }

  private gel(o: { top: number; bottom: number; topId: number; botId: number; absorb: number[]; tint: number[]; bump: number }) {
    const mesh = new THREE.Mesh(
      layerGeometry({ half: 1.985, corner: 0.3, top: o.top, bottom: o.bottom, edge: 0.06, segments: 64 }),
      new THREE.ShaderMaterial({
        vertexShader: GEL_VERT,
        fragmentShader: GEL_FRAG,
        side: THREE.DoubleSide,
        uniforms: {
          ...this.shared,
          uScene: { value: this.inside.texture },
          uRes: this.res,
          uZoom: this.zoom,
          uAbsorb: { value: new THREE.Vector3(...o.absorb) },
          uTint: { value: new THREE.Vector3(...o.tint.map((v) => Math.pow(v, 1.4))) },
          uTop: { value: o.top }, uBot: { value: o.bottom }, uTopId: { value: o.topId }, uBotId: { value: o.botId },
          uBump: { value: o.bump },
          uHalf: { value: 1.985 },
        },
      })
    );
    this.gels.push(mesh);
    return mesh;
  }

  private pass(mat: THREE.Material, target: THREE.WebGLRenderTarget) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
    this.renderer.setRenderTarget(null);
  }

  private resize = () => {
    // clientHeight of the canvas (100lvh) stays put when mobile browser bars slide
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    // Safari fires resize as its bars slide; reallocating then would flash
    if (w === this.W && h === this.H && this.dpr === this.renderer.getPixelRatio()) return;
    this.W = w;
    this.H = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.renderer.getDrawingBufferSize(this.res.value);
    this.inside.setSize(Math.max(4, Math.round(this.res.value.x * 0.6)), Math.max(4, Math.round(this.res.value.y * 0.6)));
  };

  private onVisible = () => {
    cancelAnimationFrame(this.raf);
    this.last = 0;
    if (!document.hidden) this.raf = requestAnimationFrame(this.tick);
  };
  private onMove = (e: PointerEvent) => {
    this.pointer.set((e.clientX / this.W) * 2 - 1, -(e.clientY / this.H) * 2 + 1);
    this.pointerMoved = true;
  };
  private onUp = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    this.pointer.set(9, 9); // a lifted finger is not hovering
    this.hit = null;
    this.prevHit = null;
  };
  private onClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement | null;
    if (!t?.closest("[data-skin-touch]") || t.closest("a,button,input")) return;
    this.pointer.set((e.clientX / this.W) * 2 - 1, -(e.clientY / this.H) * 2 + 1);
    const h = this.pick();
    if (h) this.queue = [...this.queue.slice(-2), { x: h.x, z: h.y }];
  };

  private pick(): THREE.Vector2 | null {
    this.ray.setFromCamera(this.pointer, this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    let y = this.epi.position.y;
    let p: THREE.Vector2 | null = null;
    for (let i = 0; i < 3; i++) {
      const k = (y - o.y) / d.y;
      if (!(k > 0) || d.y > -0.02) return null;
      p = new THREE.Vector2(o.x + d.x * k, o.z + d.z * k);
      y = this.epi.position.y + swell(p.x, p.y, this.time);
    }
    return p && Math.abs(p.x) < 1.96 && Math.abs(p.y) < 1.96 ? p : null;
  }

  /** Where should the block be, and in what state, for the current scroll? */
  private direct(): { pose: Pose; box: Box } | null {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-skin-stage]"));
    const vh = window.innerHeight;
    const stages = els
      .map((el) => {
        let r = el.getBoundingClientRect();
        // inside a panel that is opening: grow with the part already uncovered
        const clip = el.closest("[data-skin-clip]")?.getBoundingClientRect();
        if (clip) r = new DOMRect(r.left, r.top, r.width, Math.max(0, Math.min(r.height, clip.bottom - r.top)));
        return { el, name: el.dataset.skinStage!, r };
      })
      .filter((s) => s.r.width > 4 && s.r.height > 4);
    if (!stages.length) return null;
    const toBox = (r: DOMRect): Box => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height });
    const poseOf = (s: (typeof stages)[number]): Pose => {
      if (s.name === "hero") {
        const track = s.el.closest<HTMLElement>("[data-skin-track]")!.getBoundingClientRect();
        return heroPose(clamp(-track.top / Math.max(1, track.height - vh)));
      }
      const turn = clamp((vh - s.r.top) / (vh + s.r.height)) - 0.5;
      const base = s.name === "treatments" ? (this.gesture ? ACTS[this.gesture] : FOCUS[this.focus]) : (STAGES[s.name] ?? MANIFESTO);
      // on phones nothing covers the lower half of the block: stand back so it clears the text
      if (s.el.closest("[data-skin-clip]")) return { ...base, az: base.az + turn * 16, dist: Math.max(base.dist, 12.4), y: -0.85 };
      return { ...base, az: base.az + turn * (s.name === "treatments" || s.name === "results" ? 16 : 42) };
    };
    let i = 0;
    let t = 0;
    for (let k = 1; k < stages.length; k++) {
      const c = stages[k].r.top + stages[k].r.height / 2;
      const start = vh + stages[k].r.height / 2; // entering from below
      // the treatments card must be filled by the time a menu link lands on the
      // section, or the block hangs over the filters above it
      const arrive = stages[k].name === "treatments" ? Math.max(vh * 0.56, Math.min(760, vh)) : vh * 0.56;
      const v = clamp((start - c) / (start - arrive));
      if (v > 0) {
        i = k - 1;
        t = v;
      }
    }
    if (t >= 1) return { pose: poseOf(stages[i + 1]), box: toBox(stages[i + 1].r) };
    const a = toBox(stages[i].r);
    if (t <= 0) return { pose: poseOf(stages[i]), box: a };
    const b = toBox(stages[i + 1].r);
    const e = smooth(t);
    // stages that can never share the screen: leave with one, arrive with the other
    if (b.y - a.y > vh + (a.h + b.h) / 2) return a.y + a.h * 0.75 > 0 ? { pose: poseOf(stages[i]), box: a } : { pose: poseOf(stages[i + 1]), box: b };
    const lerp = (p: number, q: number) => p + (q - p) * e;
    return { pose: mixPose(poseOf(stages[i]), poseOf(stages[i + 1]), e), box: { x: a.x + (b.x - a.x) * smooth(clamp(t * 2)) /* sideways first, clear of headings */, y: lerp(a.y, b.y), w: lerp(a.w, b.w), h: lerp(a.h, b.h) } };
  }

  private updateDrops(dt: number, on: boolean) {
    const im = this.simMat.uniforms.uImpact.value as THREE.Vector4;
    const u = (this.drop.material as THREE.ShaderMaterial).uniforms;
    const shade = this.skinU.uDrop.value as THREE.Vector4;
    if (!this.fall) {
      const q = this.queue.shift();
      if (q) this.fall = { ...q, t: 0, size: 0.115, hang: 0.28 };
      else if (on && (this.nextDrop -= dt) <= 0) {
        const [x, z] = this.spots[this.spotI++ % this.spots.length];
        // turn the spot so it is always on the side facing the camera
        const a = -((this.cur.az - 25) * Math.PI) / 180;
        this.fall = { x: x * Math.cos(a) - z * Math.sin(a), z: x * Math.sin(a) + z * Math.cos(a), t: 0, size: 0.13 + Math.random() * 0.03, hang: 1.25 };
      }
      shade.w *= 0.86;
      if (!this.fall) return;
    }
    const f = this.fall;
    f.t += dt;
    const ground = this.epi.position.y + swell(f.x, f.z, this.time);
    const start = 1.42;
    // swell, lean out, let go
    const grow = smooth(clamp(f.t / f.hang));
    const tf = Math.max(0, f.t - f.hang);
    const drop = 0.5 * 5.6 * tf * tf;
    const y = Math.max(start - grow * 0.12 - drop, f.size * 0.45);
    const near = 1 - clamp((y - f.size * 0.45) / 0.12);
    this.drop.visible = true;
    this.drop.position.set(f.x, ground + y, f.z);
    this.drop.scale.setScalar(f.size * (0.02 + 0.98 * grow));
    u.uStretch.value = 0.42 * grow * (1 - clamp(tf * 1.1) * 0.35) * (1 - near);
    u.uSquash.value = near;
    shade.set(f.x, y, f.z, grow);
    if (y <= f.size * 0.46) {
      this.drop.visible = false;
      im.set(f.x, f.z, f.size * 1.55, 1);
      this.rings[this.ringI++ % 4] = { x: f.x, z: f.z, t: 0 };
      this.pulse = Math.max(this.pulse, 0.55);
      this.fall = null;
      this.nextDrop = 3.4;
    }
  }

  private simulate(dt: number) {
    const u = this.simMat.uniforms;
    u.uBase.value = this.cur.heal;
    this.split += (this.splitTo - this.split) * (1 - Math.exp(-dt * 12));
    const ra = this.viewAz;
    // half the block's width as seen from here, so the edge tracks the slider
    const reach = 1.9 * (Math.abs(Math.cos(ra)) + Math.abs(Math.sin(ra)));
    (u.uSplit.value as THREE.Vector4).set(Math.cos(ra), -Math.sin(ra), this.split * reach, this.cur.split);
    this.rings.forEach((r, i) => {
      r.t += dt;
      const life = clamp(1 - (r.t - 3.2) / 2.2);
      (u.uRings.value[i] as THREE.Vector4).set(r.x, r.z, r.t > 6 ? -9 : 0.12 + 1.35 * (1 - Math.exp(-r.t * 0.75)), r.t > 6 ? 0 : life);
    });
    const br = u.uBrush.value as THREE.Vector4;
    u.uBrushAmt.value = 0;
    if (this.hit && this.prevHit) {
      br.set(this.prevHit.x, this.prevHit.y, this.hit.x, this.hit.y);
      u.uBrushAmt.value = this.brush;
    }
    this.prevHit = this.hit ? this.hit.clone() : null;
    this.brush *= 0.8;
    this.simClock = Math.min(this.simClock + dt, 0.05);
    u.uFade.value = this.acts.fade;
    const dabs = this.acts.dabs;
    let n = 0;
    while (this.simClock >= 1 / 60 && n < 3) {
      this.simClock -= 1 / 60;
      n++;
      const d = dabs[this.dabI++ % Math.max(1, dabs.length)];
      (u.uDab.value as THREE.Vector4).set(d?.x ?? 0, d?.z ?? 0, d?.r ?? 1, (d?.rate ?? 0) * dabs.length);
      u.uPrev.value = this.sim[0].texture;
      this.pass(this.simMat, this.sim[1]);
      this.sim.reverse();
      (u.uImpact.value as THREE.Vector4).w = 0;
    }
    this.skinU.uSim.value = this.sim[0].texture;
  }

  private labels() {
    const v = new THREE.Vector3();
    const groups = [this.epi, this.derm, this.hypo];
    // anchor to whichever vertical edge is furthest right on screen
    let best = 0;
    let bx = -Infinity;
    const corners = [[1.9, 1.9], [-1.9, 1.9], [-1.9, -1.9], [1.9, -1.9]];
    corners.forEach(([x, z], i) => {
      v.set(x, -1, z).project(this.camera);
      if (v.x > bx) { bx = v.x; best = i; }
    });
    document.querySelectorAll<HTMLElement>("[data-skin-label]").forEach((el) => {
      const i = Number(el.dataset.skinLabel);
      v.set(corners[best][0], LAYER_LABEL_Y[i] + groups[i].position.y, corners[best][1]).project(this.camera);
      const x = Math.min((v.x * 0.5 + 0.5) * this.W, this.W - 178);
      el.style.transform = `translate3d(${x.toFixed(1)}px,${((-v.y * 0.5 + 0.5) * this.H).toFixed(1)}px,0)`;
    });
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    const dt = Math.min(raw, 0.05);
    const target = this.direct();
    if (!target) return;
    const { box } = target;
    const vh = window.innerHeight;
    // nothing on screen: no GPU work at all
    if (box.y + box.h * 0.75 < 0 || box.y - box.h * 0.75 > vh) {
      if (this.canvas.style.visibility !== "hidden") this.canvas.style.visibility = "hidden";
      this.box = null;
      return;
    }
    if (this.canvas.style.visibility === "hidden") this.canvas.style.visibility = "";

    this.time += this.still ? 0 : dt;
    const jump = !this.box;
    const ease = jump ? 1 : 1 - Math.exp(-dt * 7);
    this.cur = mixPose(this.cur, target.pose, ease);
    // the box follows the DOM exactly so the block never lags the page
    this.box = box;
    this.intro = Math.min(1, this.intro + dt / 1.9);
    const arrive = 1 - Math.pow(1 - this.intro, 4);
    const c = this.cur;

    // tissue
    this.pulse *= Math.exp(-dt * 1.5);
    this.shared.uTime.value = this.time;
    this.shared.uGlow.value = c.glow + this.pulse * 0.45 + this.acts.glow;
    this.shared.uRepair.value = clamp(c.repair + this.pulse * 0.12 + this.acts.repair);
    this.epi.position.y = c.explode * 0.62;
    this.derm.position.y = 0;
    this.hypo.position.y = -c.explode * 0.6;
    this.ground.position.y = -2.72 - c.explode * 0.6;
    (this.ground.material as THREE.ShaderMaterial).uniforms.uAmount.value = clamp((c.el - 4) / 12) * arrive;

    // camera: authored for the stage box, then placed over it
    const px = clamp(this.pointer.x, -1, 1);
    const py = clamp(this.pointer.y, -1, 1);
    this.lookX += ((this.pointer.x > 5 || this.still ? 0 : px) - this.lookX) * (1 - Math.exp(-dt * 2.6));
    this.lookY += ((this.pointer.x > 5 || this.still ? 0 : py) - this.lookY) * (1 - Math.exp(-dt * 2.6));
    const az = ((c.az + this.lookX * 5 + Math.sin(this.time * 0.23) * 2.2 - (1 - arrive) * 34) * Math.PI) / 180;
    this.viewAz = az;
    const el = ((c.el - this.lookY * 3 + Math.sin(this.time * 0.31) * 0.8 + (1 - arrive) * 14) * Math.PI) / 180;
    const dist = c.dist * (1 + (1 - arrive) * 0.35);
    // target offsets turn with the camera so framing stays put
    const tx = c.x * Math.cos(az) + c.z * Math.sin(az);
    const tz = -c.x * Math.sin(az) + c.z * Math.cos(az);
    this.camera.position.set(tx + Math.sin(az) * Math.cos(el) * dist, c.y + Math.sin(el) * dist, tz + Math.cos(az) * Math.cos(el) * dist);
    this.camera.lookAt(tx, c.y, tz);
    this.camera.aspect = this.W / this.H;
    this.camera.zoom = Math.min(box.h, box.w * 1.02) / this.H;
    this.zoom.value = this.camera.zoom;
    this.camera.setViewOffset(this.W, this.H, this.W / 2 - box.x, this.H / 2 - box.y, this.W, this.H);
    this.camera.updateMatrixWorld();

    // hand
    if (this.pointerMoved) {
      const h = this.pick();
      if (h && this.hit) this.brush = Math.min(1, this.brush + this.hit.distanceTo(h) * 5);
      this.hit = h;
      this.pointerMoved = false;
    }
    this.hover += ((this.hit ? 1 : 0) - this.hover) * (1 - Math.exp(-dt * 6));
    if (this.hit) (this.skinU.uPointer.value as THREE.Vector2).lerp(this.hit, 1 - Math.exp(-dt * 12));
    this.skinU.uPointerOn.value = this.hover;

    if (!this.still) this.updateDrops(dt, c.drops > 0.6 && this.intro >= 1);
    if (!this.still) {
      const g = c.act > 0.55 && this.intro >= 1 ? this.gesture : null;
      this.acts.step(dt, g, g ? ACTS[g].az : 0);
    }
    this.simulate(dt);

    // what lives inside the gel first, then the scene looking through it
    this.gels.forEach((g) => (g.visible = false));
    this.renderer.setRenderTarget(this.inside);
    this.renderer.setClearColor(this.back.copy(PORCELAIN).lerp(SAND, c.sand), 1);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 0);
    this.gels.forEach((g) => (g.visible = true));
    this.renderer.render(this.scene, this.camera);
    this.labels();

    if (++this.frames === 2) this.onReady();
    this.adapt(raw);
  };

  /** Trade resolution for fluidity when the device cannot keep up. */
  private adapt(raw: number) {
    if (this.frames < 40 || raw > 0.2) return;
    this.slow += (raw - this.slow) * 0.04;
    if (this.slow > 0.0225 && this.dpr > 0.8) {
      this.dpr = Math.max(0.8, this.dpr * 0.84);
      this.slow = 0.012;
      this.resize();
    }
  }
}
