/**
 * A very small 3D renderer used to pre-render sprites at run time.
 * Models are bags of ellipsoids and flat-sided solids; each is ray-cast into a depth buffer, lit from the upper left,
 * then reduced to a few dithered shades with a dark outline.
 *
 * Model space: x = forward, y = to the animal's left, z = up, in world pixels. The ground is z = 0.
 */
export type Vec3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];
/** Returns the surface colour at a point in model space. */
export type Paint = (x: number, y: number, z: number) => RGB;

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** Ground contact point inside the canvas, in world pixels. */
  ax: number;
  ay: number;
  /** Size in world pixels. */
  w: number;
  h: number;
}

interface Prim {
  c: Vec3;
  r: Vec3;
  yaw: number;
  pitch: number;
  paint: Paint;
}

/** Convex solid: every point p inside satisfies n . p <= d for all faces. */
interface Solid {
  faces: readonly { n: Vec3; d: number }[];
  /** Corners of a box around it. */
  lo: Vec3;
  hi: Vec3;
  paint: Paint;
}

export const DENSITY = 2;
const SIN = 0.5;
const COS = Math.sqrt(3) / 2;
const LIGHT: Vec3 = [-0.5, 0.36, 0.79];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function rgb(hex: string): RGB {
  if (hex.length !== 7) throw new Error(`Colour ${hex} needs six digits`);
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export const flat = (hex: string): Paint => {
  const c = rgb(hex);
  return () => c;
};

export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const fx = s(x - xi);
  const fy = s(y - yi);
  const fz = s(z - zi);
  const h = (a: number, b: number, c: number) => {
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1440662683);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), fx), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), fx), fy),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), fx), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), fx), fy),
    fz,
  );
}

export class Model {
  readonly prims: Prim[] = [];
  readonly solids: Solid[] = [];

  /** Hides whatever bulges below the ground it stands on. */
  grounded = false;

  /** Upright box between two corners. */
  box(lo: Vec3, hi: Vec3, paint: Paint): this {
    return this.cut(lo, hi, [], paint);
  }

  /** Box with extra slicing planes: what stays is where n . p <= d. */
  cut(lo: Vec3, hi: Vec3, planes: readonly (readonly [Vec3, number])[], paint: Paint): this {
    const faces = [
      { n: [1, 0, 0] as Vec3, d: hi[0] },
      { n: [-1, 0, 0] as Vec3, d: -lo[0] },
      { n: [0, 1, 0] as Vec3, d: hi[1] },
      { n: [0, -1, 0] as Vec3, d: -lo[1] },
      { n: [0, 0, 1] as Vec3, d: hi[2] },
      { n: [0, 0, -1] as Vec3, d: -lo[2] },
      ...planes.map(([n, d]) => {
        const l = Math.hypot(n[0], n[1], n[2]);
        return { n: [n[0] / l, n[1] / l, n[2] / l] as Vec3, d: d / l };
      }),
    ];
    this.solids.push({ faces, lo, hi, paint });
    return this;
  }

  /** Ridged roof. The ridge runs along `axis`; hip slopes the ends in as well (0 = plain gable). */
  roof(lo: Vec3, hi: Vec3, axis: 'x' | 'y', paint: Paint, hip = 0): this {
    const rise = hi[2] - lo[2];
    const [a, b] = axis === 'y' ? [0, 1] : [1, 0];
    const half = (hi[a] - lo[a]) / 2;
    const planes: [Vec3, number][] = [];
    const add = (i: number, sign: number, edge: number, run: number) => {
      const n: [number, number, number] = [0, 0, run];
      n[i] = sign * rise;
      planes.push([n, sign * rise * edge + run * lo[2]]);
    };
    add(a, 1, hi[a], half);
    add(a, -1, lo[a], half);
    if (hip > 0) {
      add(b, 1, hi[b], hip);
      add(b, -1, lo[b], hip);
    }
    return this.cut(lo, hi, planes, paint);
  }

  /** Slab sloping from height zBack at x = lo to zFront at x = hi, such as an awning. */
  slope(x0: number, x1: number, y0: number, y1: number, zBack: number, zFront: number, thick: number, paint: Paint): this {
    const k = (zFront - zBack) / (x1 - x0);
    const base = zBack - k * x0;
    return this.cut(
      [x0, y0, Math.min(zBack, zFront) - thick],
      [x1, y1, Math.max(zBack, zFront)],
      [
        [[-k, 0, 1], base],
        [[k, 0, -1], thick - base],
      ],
      paint,
    );
  }

  /** Upright column with n flat sides, narrowing to rTop. */
  column(c: Vec3, r: number, height: number, paint: Paint, n = 12, rTop = r): this {
    const planes: [Vec3, number][] = [];
    const lean = (r - rTop) / height;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      planes.push([[nx, ny, lean], r + nx * c[0] + ny * c[1] + lean * c[2]]);
    }
    const R = Math.max(r, rTop) / Math.cos(Math.PI / n);
    return this.cut([c[0] - R, c[1] - R, c[2]], [c[0] + R, c[1] + R, c[2] + height], planes, paint);
  }

  /** Makes everything in it bigger. Rounded parts keep the grain of their texture; `paintToo` stretches that as well. */
  grow(k: number, paintToo = false): this {
    const p2 = (p: Paint): Paint => (paintToo ? (x, y, z) => p(x / k, y / k, z / k) : p);
    const v = (a: Vec3): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
    for (const p of this.prims) {
      p.c = v(p.c);
      p.r = v(p.r);
      p.paint = p2(p.paint);
    }
    for (const s of this.solids) {
      s.faces = s.faces.map((f) => ({ n: f.n, d: f.d * k }));
      s.lo = v(s.lo);
      s.hi = v(s.hi);
      s.paint = p2(s.paint);
    }
    return this;
  }

  /** Copies another model in, scaled and moved, optionally in one material. */
  add(other: Model, at: Vec3, scale: number, paint?: Paint): this {
    const inner = (p: Paint): Paint => paint ?? ((x, y, z) => p((x - at[0]) / scale, (y - at[1]) / scale, (z - at[2]) / scale));
    for (const p of other.prims) {
      this.prims.push({
        ...p,
        c: [p.c[0] * scale + at[0], p.c[1] * scale + at[1], p.c[2] * scale + at[2]],
        r: [p.r[0] * scale, p.r[1] * scale, p.r[2] * scale],
        paint: inner(p.paint),
      });
    }
    return this;
  }

  ball(c: Vec3, r: number | Vec3, paint: Paint, pitch = 0, yaw = 0): this {
    this.prims.push({ c, r: typeof r === 'number' ? [r, r, r] : r, paint, pitch, yaw });
    return this;
  }

  /** Tapered limb from a to b. */
  limb(a: Vec3, b: Vec3, ra: number, rb: number, paint: Paint): this {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(2, Math.ceil(len / Math.max(0.5, Math.min(ra, rb) * 0.4)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.ball(
        [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
        ra + (rb - ra) * t,
        paint,
      );
    }
    return this;
  }

  /** Smooth tube through several points, with a radius at each. */
  tube(points: readonly Vec3[], radii: readonly number[], paint: Paint): this {
    for (let i = 0; i < points.length - 1; i++) this.limb(points[i], points[i + 1], radii[i], radii[i + 1], paint);
    return this;
  }

  /** Mirrors a part onto both sides of the body. */
  pair(draw: (side: 1 | -1) => void): this {
    draw(1);
    draw(-1);
    return this;
  }
}

/** Finished pixels, before they are put on a canvas. Can be passed between threads. */
export interface Raster {
  data: Uint8ClampedArray<ArrayBuffer>;
  W: number;
  H: number;
  ax: number;
  ay: number;
}

/** heading: 0 = right, 90 = towards the viewer (degrees on the ground plane). */
export function renderModel(model: Model, heading: number, scale = 1): Sprite {
  return toSprite(rasterModel(model, heading, scale));
}

export function toSprite(r: Raster): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = r.W;
  canvas.height = r.H;
  canvas.getContext('2d')!.putImageData(new ImageData(r.data, r.W, r.H), 0, 0);
  return { canvas, ax: r.ax, ay: r.ay, w: r.W / DENSITY, h: r.H / DENSITY };
}

export function rasterModel(model: Model, heading: number, scale = 1): Raster {
  const th = (heading * Math.PI) / 180;
  const ct = Math.cos(th);
  const st = Math.sin(th);
  const D = DENSITY * scale;

  let minX = -2;
  let maxX = 2;
  let minY = -2;
  let maxY = 2;
  const placed = model.prims.map((p) => {
    // Forward turns towards the viewer; the animal's left ends up on the far side when it faces right
    const X = p.c[0] * ct + p.c[1] * st;
    const Y = p.c[0] * st - p.c[1] * ct;
    const Z = p.c[2];
    const sx = X;
    const sy = Y * SIN - Z * COS;
    const R = Math.max(p.r[0], p.r[1], p.r[2]);
    minX = Math.min(minX, sx - R);
    maxX = Math.max(maxX, sx + R);
    minY = Math.min(minY, sy - R);
    maxY = Math.max(maxY, sy + R);
    return { p, X, Y, Z, sx, sy, R };
  });
  const project = (x: number, y: number, z: number) => [x * ct + y * st, (x * st - y * ct) * SIN - z * COS] as const;
  const boxes = model.solids.map((s) => {
    let bx0 = 1e9;
    let bx1 = -1e9;
    let by0 = 1e9;
    let by1 = -1e9;
    for (let k = 0; k < 8; k++) {
      const [u, v] = project(k & 1 ? s.hi[0] : s.lo[0], k & 2 ? s.hi[1] : s.lo[1], k & 4 ? s.hi[2] : s.lo[2]);
      bx0 = Math.min(bx0, u);
      bx1 = Math.max(bx1, u);
      by0 = Math.min(by0, v);
      by1 = Math.max(by1, v);
    }
    minX = Math.min(minX, bx0);
    maxX = Math.max(maxX, bx1);
    minY = Math.min(minY, by0);
    maxY = Math.max(maxY, by1);
    return { s, bx0, bx1, by0, by1 };
  });

  const W = Math.ceil((maxX - minX) * D) + 4;
  const H = Math.ceil((maxY - minY) * D) + 4;
  const ox = -minX * D + 2;
  const oy = -minY * D + 2;
  const depth = new Float32Array(W * H).fill(-1e9);
  const shade = new Float32Array(W * H);
  const color = new Float32Array(W * H * 3);
  /** 1 where a flat face shows: those keep crisp edges. */
  const crisp = new Uint8Array(W * H);

  // Direction towards the camera, in model space
  const vx = COS * st;
  const vy = -COS * ct;
  const vz = SIN;
  for (const { s, bx0, bx1, by0, by1 } of boxes) {
    // Along a ray each face is crossed at t = (d - n . o) / (n . view); entering faces bound it from below
    const planes = s.faces.map((f) => {
      const wx = f.n[0] * ct + f.n[1] * st;
      const wy = f.n[0] * st - f.n[1] * ct;
      const lit = Math.max(0, wx * LIGHT[0] + wy * LIGHT[1] + f.n[2] * LIGHT[2]);
      return {
        // n . o as a function of the pixel: o = (u, v * SIN, -v * COS) in world axes
        ku: wx,
        kv: wy * SIN - f.n[2] * COS,
        d: f.d,
        s: f.n[0] * vx + f.n[1] * vy + f.n[2] * vz,
        shade: 0.5 + lit * 0.62 + f.n[2] * 0.05,
      };
    });
    const x0 = Math.max(0, Math.floor(ox + bx0 * D));
    const x1 = Math.min(W - 1, Math.ceil(ox + bx1 * D));
    const y0 = Math.max(0, Math.floor(oy + by0 * D));
    const y1 = Math.min(H - 1, Math.ceil(oy + by1 * D));
    for (let py = y0; py <= y1; py++) {
      const v = (py + 0.5 - oy) / D;
      for (let px = x0; px <= x1; px++) {
        const u = (px + 0.5 - ox) / D;
        let near = 1e9;
        let far = -1e9;
        let hit = 0;
        for (let k = 0; k < planes.length; k++) {
          const f = planes[k];
          const gap = f.d - f.ku * u - f.kv * v;
          if (f.s > 1e-6) {
            const t = gap / f.s;
            if (t < near) {
              near = t;
              hit = k;
            }
          } else if (f.s < -1e-6) {
            const t = gap / f.s;
            if (t > far) far = t;
          } else if (gap < 0) {
            near = -1e9;
            break;
          }
        }
        if (near < far) continue;
        const i = py * W + px;
        if (near <= depth[i]) continue;
        depth[i] = near;
        shade[i] = planes[hit].shade;
        crisp[i] = 1;
        const gx = u;
        const gy = v * SIN + near * COS;
        const gz = -v * COS + near * SIN;
        const c = s.paint(gx * ct + gy * st, gx * st - gy * ct, gz);
        color[i * 3] = c[0];
        color[i * 3 + 1] = c[1];
        color[i * 3 + 2] = c[2];
      }
    }
  }

  for (const { p, X, Y, Z, sx, sy, R } of placed) {
    // Columns of the ellipsoid's rotation, in world axes
    const yaw = p.yaw;
    const cy = Math.cos(yaw);
    const sny = Math.sin(yaw);
    const cp = Math.cos(p.pitch);
    const sp = Math.sin(p.pitch);
    const toWorld = (x: number, y: number, z: number): Vec3 => [x * ct + y * st, x * st - y * ct, z];
    const ax1 = toWorld(cy * cp, sny * cp, sp);
    const ax2 = toWorld(-sny, cy, 0);
    const ax3 = toWorld(-cy * sp, -sny * sp, cp);
    const [r1, r2, r3] = p.r;
    const dx = (ax1[1] * COS + ax1[2] * SIN) / r1;
    const dy = (ax2[1] * COS + ax2[2] * SIN) / r2;
    const dz = (ax3[1] * COS + ax3[2] * SIN) / r3;
    const A = dx * dx + dy * dy + dz * dz;
    const base = Y * COS + Z * SIN;

    const x0 = Math.max(0, Math.floor(ox + (sx - R) * D));
    const x1 = Math.min(W - 1, Math.ceil(ox + (sx + R) * D));
    const y0 = Math.max(0, Math.floor(oy + (sy - R) * D));
    const y1 = Math.min(H - 1, Math.ceil(oy + (sy + R) * D));
    for (let py = y0; py <= y1; py++) {
      const v = (py + 0.5 - oy) / D - sy;
      for (let px = x0; px <= x1; px++) {
        const u = (px + 0.5 - ox) / D - sx;
        // Offset from the centre within the screen plane
        const wx = u;
        const wy = v * SIN;
        const wz = -v * COS;
        const o1 = (wx * ax1[0] + wy * ax1[1] + wz * ax1[2]) / r1;
        const o2 = (wx * ax2[0] + wy * ax2[1] + wz * ax2[2]) / r2;
        const o3 = (wx * ax3[0] + wy * ax3[1] + wz * ax3[2]) / r3;
        const B = o1 * dx + o2 * dy + o3 * dz;
        const C = o1 * o1 + o2 * o2 + o3 * o3 - 1;
        const disc = B * B - A * C;
        if (disc <= 0) continue;
        const t = (-B + Math.sqrt(disc)) / A;
        const i = py * W + px;
        const d = base + t;
        if (d <= depth[i] || (model.grounded && Z + wz + t * SIN < -0.3)) continue;
        depth[i] = d;
        crisp[i] = 0;
        const l1 = (o1 + t * dx) / r1;
        const l2 = (o2 + t * dy) / r2;
        const l3 = (o3 + t * dz) / r3;
        let nx = l1 * ax1[0] + l2 * ax2[0] + l3 * ax3[0];
        let ny = l1 * ax1[1] + l2 * ax2[1] + l3 * ax3[1];
        let nz = l1 * ax1[2] + l2 * ax2[2] + l3 * ax3[2];
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        const lit = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
        shade[i] = 0.5 + lit * 0.66 + nz * 0.07;
        const gx = X + wx;
        const gy = Y + wy + t * COS;
        const gz = Z + wz + t * SIN;
        const c = p.paint(gx * ct + gy * st, gx * st - gy * ct, gz);
        color[i * 3] = c[0];
        color[i * 3 + 1] = c[1];
        color[i * 3 + 2] = c[2];
      }
    }
  }

  // Relax the lighting across touching parts, so joined ellipsoids read as one body
  let soft: Float32Array = shade;
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(soft);
    for (let y = 2; y < H - 2; y++) {
      for (let x = 2; x < W - 2; x++) {
        const i = y * W + x;
        const d = depth[i];
        if (d < -1e8 || crisp[i]) continue;
        let sum = soft[i];
        let n = 1;
        for (const o of [-1, 1, -2, 2, -W, W, -2 * W, 2 * W, -W - 1, W + 1, -W + 1, W - 1]) {
          if (!crisp[i + o] && Math.abs(depth[i + o] - d) < 1.7) {
            sum += soft[i + o];
            n++;
          }
        }
        next[i] = sum / n;
      }
    }
    soft = next;
  }

  const data = new Uint8ClampedArray(W * H * 4);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1e9 : depth[y * W + x]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const d = depth[i];
      if (d < -1e8) continue;
      const steps = 7;
      let s = soft[i] * steps + (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.7;
      s = Math.round(s) / steps;
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const u = at(x, y - 1);
      const b = at(x, y + 1);
      if (l < -1e8 || r < -1e8 || u < -1e8 || b < -1e8) s *= 0.5;
      else if (Math.max(l, r, u, b) - d > 2.6) s *= 0.72;
      // Shadows lean cool, highlights warm
      const cool = Math.max(0, 1 - s);
      data[i * 4] = color[i * 3] * s * (1 - cool * 0.12);
      data[i * 4 + 1] = color[i * 3 + 1] * s * (1 - cool * 0.05);
      data[i * 4 + 2] = color[i * 3 + 2] * s * (1 + cool * 0.1);
      data[i * 4 + 3] = 255;
    }
  }
  return { data, W, H, ax: ox / DENSITY, ay: oy / DENSITY };
}
