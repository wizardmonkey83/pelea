import type Phaser from 'phaser';
import type { Item } from './recap.ts';
import { T } from './text.ts';
import { C, H, W, label, panel, tint } from './theme.ts';

/** Clear of the corner icons on both sides. */
const EDGE = 190, WIDE = W - 2 * EDGE, Y = H - 46, TALL = 72;
/** Where the first entry starts, the most room one can take, and the space between two. */
const START = EDGE + 40, ROOM = WIDE - 120, GAP = 90;
/** Pixels per millisecond: between entries, and the most while one is being read. */
const RUSH = 1.3, DRIFT = 0.045;

/** An entry's distance behind the first one, how much longer it needs to be read, and how fast it may drift without its end leaving the panel. */
interface Entry { back: number; left: number; drift: number }

/** One line along the bottom of the map, moving from left to right: words, their points and their meanings. Each entry glides in from the left and drifts slowly while it is read, then the next one follows. */
export class Ticker {
  private root: Phaser.GameObjects.Container;
  private line: Phaser.GameObjects.Container;
  private entries: Entry[] = [];
  private at = 0;
  private speed = 0;
  private scene: Phaser.Scene;
  done = false;

  constructor(scene: Phaser.Scene, items: Item[], depth: number) {
    this.scene = scene;
    const stencil = scene.make.graphics({}, false).fillStyle(0xffffff).fillRect(EDGE + 14, Y - TALL / 2, WIDE - 28, TALL);
    this.line = scene.add.container(START, 0);
    let back = 0;
    items.forEach((item, i) => {
      const { box, wide } = this.write(item);
      if (i) back += wide + GAP;
      this.line.add(box.setX(-back));
      // A moment to find it, then about 17 letters a second.
      const left = 1200 + 60 * (item.word.length + item.meaning.length);
      this.entries.push({ back, left, drift: Math.min(DRIFT, (W - EDGE - 30 - START - wide) / left) });
    });
    this.line.setMask(stencil.createGeometryMask());
    this.root = scene.add.container(0, 0, [panel(scene, W / 2, Y, WIDE, TALL), this.line]).setDepth(depth).setAlpha(0);
    scene.tweens.add({ targets: this.root, alpha: 1, duration: 300 });
    this.root.once('destroy', () => stencil.destroy());
  }

  /** One entry: who, the word, its points and its meaning. */
  private write({ tag, colour, word, points, meaning }: Item): { box: Phaser.GameObjects.Container; wide: number } {
    const box = this.scene.add.container(0, Y); let x = 0;
    const add = (t: Phaser.GameObjects.Text, gap: number) => { box.add(t.setX(x)); x += t.width + gap; };
    if (tag) add(label(this.scene, 0, 0, `${tag}:`, 28, colour === undefined ? C.mist : tint(colour, 0.4), 0), 16);
    if (word) add(label(this.scene, 0, 0, word.toUpperCase(), 36, C.gold, 0).setLetterSpacing(4), 24);
    add(label(this.scene, 0, 0, word ? `${T.points(points)}${meaning ? `:  ${meaning}` : ''}` : T.noWord, 28, C.cream, 0), 0);
    // Anything past the end would drift away unread.
    const fit = Math.min(1, ROOM / x);
    return { box: box.setScale(fit), wide: x * fit };
  }

  tick(delta: number): void {
    if (this.done) return;
    const entry = this.entries[this.at];
    let want = RUSH;
    if (entry) {
      const short = START - (this.line.x - entry.back);
      want = Math.min(RUSH, entry.drift + Math.max(0, short) * 0.008);
      if (short < 3 && (entry.left -= delta) <= 0) this.at++;
    } else if (this.line.x - this.entries.at(-1)!.back > W - EDGE) return this.stop();
    // It gathers speed gently, and slows down as the next entry reaches its place.
    this.speed = Math.min(want, this.speed + delta * 0.005);
    this.line.x += delta * this.speed;
  }
  setVisible(on: boolean): void { if (!this.done) this.root.setVisible(on); }
  stop(): void {
    if (this.done) return;
    this.done = true;
    this.scene.tweens.add({ targets: this.root, alpha: 0, duration: 250, onComplete: () => this.root.destroy() });
  }
}
