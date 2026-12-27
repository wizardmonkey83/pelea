type Vec = [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => { const n = Math.hypot(...a); return [a[0] / n, a[1] / n, a[2] / n]; };
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The Blender camera a backdrop was rendered with, so that sprites can stand in the same world. z is up. */
export class Lens {
  private f: Vec; private r: Vec; private u: Vec; private zoom: number;
  private from: Vec; private w: number; private h: number; private left: number;
  constructor(from: Vec, target: Vec, mm: number, w: number, h: number, left = 0) {
    this.from = from; this.w = w; this.h = h; this.left = left;
    this.f = unit(sub(target, from)); this.r = unit(cross(this.f, [0, 0, 1])); this.u = cross(this.r, this.f);
    // Blender's 36 mm sensor spans the longer side of the picture.
    this.zoom = (mm / 36) * Math.max(w, h);
  }
  /** Where a point lands on screen, and how many pixels one unit covers there. */
  at = (x: number, y: number, z: number): { x: number; y: number; k: number } => {
    const d = sub([x, y, z], this.from), k = this.zoom / dot(d, this.f);
    return { x: this.left + this.w / 2 + dot(d, this.r) * k, y: this.h / 2 - dot(d, this.u) * k, k };
  };
  /** The point at height z that lies under a screen position. */
  ground(sx: number, sy: number, z: number): { x: number; y: number } {
    const a = (sx - this.left - this.w / 2) / this.zoom, b = (this.h / 2 - sy) / this.zoom;
    const d = [0, 1, 2].map((i) => this.f[i] + this.r[i] * a + this.u[i] * b), t = (z - this.from[2]) / d[2];
    return { x: this.from[0] + d[0] * t, y: this.from[1] + d[1] * t };
  }
}
