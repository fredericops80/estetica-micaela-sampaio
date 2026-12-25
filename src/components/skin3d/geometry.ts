import * as THREE from "three";

/** Deterministic random, so the specimen looks the same on every visit. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Point and outward normal where a ray from the centre leaves a rounded square. */
function roundedSquare(dx: number, dz: number, half: number, r: number) {
  const m = Math.max(Math.abs(dx), Math.abs(dz)) || 1;
  const x = (dx / m) * half;
  const z = (dz / m) * half;
  const inner = half - r;
  if (Math.abs(x) <= inner || Math.abs(z) <= inner) {
    const alongX = Math.abs(dx) >= Math.abs(dz);
    return { x, z, nx: alongX ? Math.sign(dx) : 0, nz: alongX ? 0 : Math.sign(dz) };
  }
  const cx = Math.sign(dx) * inner;
  const cz = Math.sign(dz) * inner;
  const l = Math.hypot(dx, dz);
  const ux = dx / l;
  const uz = dz / l;
  const b = ux * cx + uz * cz;
  const k = b + Math.sqrt(Math.max(0, b * b - (cx * cx + cz * cz - r * r)));
  const px = ux * k;
  const pz = uz * k;
  return { x: px, z: pz, nx: (px - cx) / r, nz: (pz - cz) / r };
}

/**
 * One slab as a single continuous sheet: top, rolled edge, side, rolled edge,
 * underside. `aLevel` runs 0 (top) to 1 (bottom) so the shader can bend each
 * face with its own height field.
 */
export function layerGeometry(opts: { half: number; corner: number; top: number; bottom: number; edge: number; segments: number }) {
  const { half, corner, top, bottom, edge, segments } = opts;
  // concentric square rings: [distance from rim inward, y, normal tilt]
  const rings: { inset: number; y: number; ny: number; nr: number; scale: number }[] = [];
  const topRings = Math.round(segments / 2);
  for (let i = 0; i <= topRings; i++) rings.push({ inset: edge, y: top, ny: 1, nr: 0, scale: i / topRings });
  const arc = 7;
  for (let i = 1; i <= arc; i++) {
    const a = (i / arc) * Math.PI * 0.5;
    rings.push({ inset: edge * (1 - Math.sin(a)), y: top - edge * (1 - Math.cos(a)), ny: Math.cos(a), nr: Math.sin(a), scale: 1 });
  }
  const side = 12;
  const y0 = top - edge;
  const y1 = bottom + edge;
  for (let i = 1; i <= side; i++) rings.push({ inset: 0, y: y0 + ((y1 - y0) * i) / side, ny: 0, nr: 1, scale: 1 });
  for (let i = 1; i <= arc; i++) {
    const a = (i / arc) * Math.PI * 0.5;
    rings.push({ inset: edge * (1 - Math.cos(a)), y: y1 - edge * Math.sin(a), ny: -Math.sin(a), nr: Math.cos(a), scale: 1 });
  }
  for (let i = 1; i <= 8; i++) rings.push({ inset: edge, y: bottom, ny: -1, nr: 0, scale: 1 - i / 8 });

  const per = topRings * 8; // vertices around each ring
  const pos: number[] = [];
  const nor: number[] = [];
  const lev: number[] = [];
  for (const ring of rings) {
    for (let j = 0; j <= per; j++) {
      const s = (j / per) * 4;
      const f = Math.floor(s) % 4;
      const t = (s - Math.floor(s)) * 2 - 1;
      const [dx, dz] = f === 0 ? [1, t] : f === 1 ? [-t, 1] : f === 2 ? [-1, -t] : [t, -1];
      const p = roundedSquare(dx, dz, half, corner);
      pos.push((p.x - p.nx * ring.inset) * ring.scale, ring.y, (p.z - p.nz * ring.inset) * ring.scale);
      nor.push(p.nx * ring.nr, ring.ny, p.nz * ring.nr);
      lev.push((top - ring.y) / (top - bottom));
    }
  }
  const idx: number[] = [];
  const w = per + 1;
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < per; j++) {
      const a = i * w + j;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aLevel", new THREE.Float32BufferAttribute(lev, 1));
  g.setIndex(idx);
  return g;
}

type P3 = [number, number, number];

function sweep(path: P3[], radius: (t: number) => number, sides: number) {
  const pos: number[] = [];
  const nor: number[] = [];
  const n = path.length;
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3(0.13, 1, 0.21);
  const bin = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(n - 1, i + 1)];
    tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    normal.addScaledVector(tangent, -normal.dot(tangent)).normalize(); // parallel transport
    bin.crossVectors(tangent, normal);
    const r = radius(i / (n - 1));
    for (let j = 0; j <= sides; j++) {
      const t = (j / sides) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      const nx = normal.x * c + bin.x * s;
      const ny = normal.y * c + bin.y * s;
      const nz = normal.z * c + bin.z * s;
      pos.push(path[i][0] + nx * r, path[i][1] + ny * r, path[i][2] + nz * r);
      nor.push(nx, ny, nz);
    }
  }
  return { pos, nor };
}

/** Collagen mesh with two shapes: slack and broken, or taut and interwoven. */
export function fiberGeometry(count: number, segments: number, sides: number) {
  const r = rng(71);
  const pos: number[] = [];
  const nor: number[] = [];
  const posB: number[] = [];
  const norB: number[] = [];
  const info: number[] = [];
  const idx: number[] = [];
  const LIM = 1.88;
  for (let f = 0; f < count; f++) {
    const family = f % 3;
    const ang = (family === 0 ? 0.62 : family === 1 ? -0.7 : 1.45) + (r() - 0.5) * 0.5;
    const cx = Math.cos(ang);
    const cz = Math.sin(ang);
    const offset = (r() * 2 - 1) * 1.85;
    const seed = r();
    const kind = r() > 0.86 ? 1 : 0;
    const base = -0.48 - r() * 0.68;
    const amp = 0.13 + r() * 0.16;
    const waves = 1 + r() * 1.3;
    const phase = r() * 6.28;
    const sag = 0.1 + r() * 0.32;
    const kink = 0.1 + r() * 0.17;
    const p1 = r() * 6.28;
    const p2 = r() * 6.28;
    const from = r() < 0.45 ? r() * 0.32 : 0;
    const to = r() < 0.45 ? 1 - r() * 0.32 : 1;
    // clip the straight chord to the block
    let lo = -9;
    let hi = 9;
    for (const [o, d] of [[-cz * offset, cx], [cx * offset, cz]]) {
      const a = (-LIM - o) / d;
      const b = (LIM - o) / d;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
    if (hi - lo < 1) continue;
    const A: P3[] = [];
    const B: P3[] = [];
    const clampY = (y: number) => Math.min(-0.34, Math.max(-1.26, y));
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const put = (u: number, y: number, side: number): P3 => {
        const k = lo + (hi - lo) * u;
        const lim = (v: number) => Math.max(-1.9, Math.min(1.9, v));
        return [lim(cx * k - cz * (offset + side)), clampY(y), lim(cz * k + cx * (offset + side))];
      };
      B.push(put(t, base + amp * Math.sin(t * waves * 6.28 + phase), 0.07 * Math.sin(t * 5 + p1)));
      const ta = from + (to - from) * t;
      const bell = Math.sin(t * 3.1416);
      A.push(
        put(
          ta,
          base + 0.12 - sag * bell + kink * Math.sin(t * 9 + p1) * bell + kink * 0.45 * Math.sin(t * 21 + p2) * bell,
          kink * 1.7 * Math.sin(t * 7 + p2) * bell
        )
      );
    }
    const rad = (kind ? 0.021 : 0.0125) + r() * 0.008;
    const a = sweep(A, (t) => rad * 0.72 * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.94 + 0.03)))), sides);
    const b = sweep(B, () => rad, sides);
    const start = pos.length / 3;
    pos.push(...a.pos);
    nor.push(...a.nor);
    posB.push(...b.pos);
    norB.push(...b.nor);
    const w = sides + 1;
    for (let i = 0; i <= segments; i++)
      for (let j = 0; j < w; j++) {
        info.push(i / segments, seed, kind);
        if (i < segments && j < sides) {
          const q = start + i * w + j;
          idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
        }
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aPosB", new THREE.Float32BufferAttribute(posB, 3));
  g.setAttribute("aNormB", new THREE.Float32BufferAttribute(norB, 3));
  g.setAttribute("aInfo", new THREE.Float32BufferAttribute(info, 3));
  g.setIndex(idx);
  return g;
}

/** Fat lobules settled against each other: random start, then pushed apart. */
export function packSpheres(count: number, half: number, yMin: number, yMax: number) {
  const r = rng(29);
  const s = Array.from({ length: count }, () => {
    const rad = 0.11 + Math.pow(r(), 1.6) * 0.19;
    return { x: (r() * 2 - 1) * (half - rad), y: yMin + rad + r() * (yMax - yMin - 2 * rad), z: (r() * 2 - 1) * (half - rad), r: rad, a: r(), b: r() };
  });
  for (let it = 0; it < 44; it++) {
    for (let i = 0; i < count; i++)
      for (let j = i + 1; j < count; j++) {
        const A = s[i];
        const B = s[j];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const dz = B.z - A.z;
        const need = (A.r + B.r) * 0.95;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= need * need || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const k = ((need - d) / d) * 0.5;
        A.x -= dx * k; A.y -= dy * k; A.z -= dz * k;
        B.x += dx * k; B.y += dy * k; B.z += dz * k;
      }
    for (const o of s) {
      o.x = Math.max(-half + o.r, Math.min(half - o.r, o.x));
      o.z = Math.max(-half + o.r, Math.min(half - o.r, o.z));
      o.y = Math.max(yMin + o.r, Math.min(yMax - o.r, o.y));
    }
  }
  return s;
}
