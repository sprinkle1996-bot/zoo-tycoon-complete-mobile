/**
 * A very small 3D renderer used to pre-render sprites at run time.
 * Models are bags of ellipsoids; each is ray-cast into a depth buffer, lit from the upper left,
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

export const DENSITY = 2;
const SIN = 0.5;
const COS = Math.sqrt(3) / 2;
const LIGHT: Vec3 = [-0.5, 0.36, 0.79];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function rgb(hex: string): RGB {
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

/** heading: 0 = right, 90 = towards the viewer (degrees on the ground plane). */
export function renderModel(model: Model, heading: number, scale = 1): Sprite {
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

  const W = Math.ceil((maxX - minX) * D) + 4;
  const H = Math.ceil((maxY - minY) * D) + 4;
  const ox = -minX * D + 2;
  const oy = -minY * D + 2;
  const depth = new Float32Array(W * H).fill(-1e9);
  const shade = new Float32Array(W * H);
  const color = new Float32Array(W * H * 3);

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
        if (d <= depth[i]) continue;
        depth[i] = d;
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
        if (d < -1e8) continue;
        let sum = soft[i];
        let n = 1;
        for (const o of [-1, 1, -2, 2, -W, W, -2 * W, 2 * W, -W - 1, W + 1, -W + 1, W - 1]) {
          if (Math.abs(depth[i + o] - d) < 1.7) {
            sum += soft[i + o];
            n++;
          }
        }
        next[i] = sum / n;
      }
    }
    soft = next;
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(W, H);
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
      img.data[i * 4] = color[i * 3] * s * (1 - cool * 0.12);
      img.data[i * 4 + 1] = color[i * 3 + 1] * s * (1 - cool * 0.05);
      img.data[i * 4 + 2] = color[i * 3 + 2] * s * (1 + cool * 0.1);
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, ax: ox / DENSITY, ay: oy / DENSITY, w: W / DENSITY, h: H / DENSITY };
}
