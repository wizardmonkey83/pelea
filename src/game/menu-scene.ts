import type Phaser from 'phaser';
import { ANIMALS, SKILLS } from '../core/animals.ts';
import { BaseScene, type Action } from './base-scene.ts';
import { isMuted, play, toggleMute } from './sfx.ts';
import type { MatchSetup } from './state.ts';
import { C, H, W, hex, label, panel } from './theme.ts';

const MODES = [
  { name: 'Conquest', about: 'Take every patch of the savanna, one word battle at a time.' },
  { name: 'Blitz vs rival', about: '30 seconds, one set of letters. Each word goes to whoever claims it first.' },
  { name: 'Blitz: 2 players', about: 'The same 30-second scramble against a friend on this screen.' },
];
const choice = { mode: 0, animal: 0, skill: 0 };

const HOW_TO = [
  'Pick one of your patches, then a neighbour. Rival patch: attack. Your own: move animals.',
  'Both sides spell from the same 8 letters, one letter per animal. Highest score wins; ties go to the faster word.',
  'Win and your squad marches in, leaving one behind. Win while outnumbered and you gain recruits.',
  'Keep winning with one squad to build a stampede: bonus animals when you end your turn.',
  'Words fill your basket with berries. A full basket, or an 8-letter word, earns a helper to call into battle.',
  'Each patch grows by one animal when you end your turn, up to 8. Three bad words lose the battle.',
];

export class MenuScene extends BaseScene {
  private row = 0;
  private rows: { box: Phaser.GameObjects.Rectangle; value: Phaser.GameObjects.Text }[] = [];
  private about!: Phaser.GameObjects.Text;
  private you!: Phaser.GameObjects.Image;
  private them!: Phaser.GameObjects.Image;
  constructor() { super('menu'); }

  create(): void {
    this.rows = []; this.row = 0;
    this.setupInput();
    this.add.image(W / 2, H / 2 + 60, 'terrain').setScale(6).setAlpha(0.22);
    this.add.image(W / 2, H / 2 + 40, 'scenery').setScale(6).setAlpha(0.22);
    label(this, W / 2 + 6, 136, 'PELEA', 170, 0x7a2f22);
    label(this, W / 2, 128, 'PELEA', 170, C.gold);
    label(this, W / 2, 246, 'wild words, fierce animals', 36);
    this.you = this.add.image(300, 640, 'lion').setScale(17);
    this.them = this.add.image(W - 300, 640, 'croc').setScale(17).setFlipX(true);
    for (const [img, delay] of [[this.you, 0], [this.them, 350]] as const) this.tweens.add({ targets: img, y: 622, duration: 700, yoyo: true, repeat: -1, delay, ease: 'Stepped', easeParams: [3] });
    this.time.addEvent({ delay: 2600, loop: true, callback: () => { this.paint(true); this.time.delayedCall(140, () => this.paint()); } });

    ['Mode', 'Your animal', 'Rival skill', 'Sound', 'How to play', 'Start'].forEach((name, i) => {
      const y = 372 + i * 92;
      panel(this, W / 2, y, 740, 80);
      const box = this.add.rectangle(W / 2, y, 740, 80, C.gold, 0).setInteractive({ useHandCursor: true });
      const plain = i >= 4;
      const title = label(this, plain ? W / 2 : W / 2 - 340, y - 2, name, plain ? 38 : 32, plain ? C.gold : C.cream, plain ? 0.5 : 0);
      title.setDepth(1);
      const value = label(this, W / 2 + 160, y - 2, '', 34, C.gold).setDepth(1);
      box.on('pointerover', () => { this.row = i; this.paint(); }).on('pointerdown', (p: Phaser.Input.Pointer) => { this.row = i; this.change(!plain && p.x < W / 2 + 60 ? -1 : 1, true); });
      this.rows.push({ box, value });
    });
    this.about = label(this, W / 2, 940, '', 30);
    label(this, W / 2, 1024, 'Arrows + Enter, mouse, or controller', 26, 0xb9a3b5);
    this.paint();
  }

  update(time: number): void { this.pollPads(time); }

  protected onAction(a: Action): void {
    if (a === 'up' || a === 'down') { this.row = (this.row + (a === 'up' ? -1 : 1) + this.rows.length) % this.rows.length; play('tick'); this.paint(); }
    if (a === 'left' || a === 'right') { if (this.row < 4) this.change(a === 'left' ? -1 : 1, false); }
    if (a === 'ok') this.change(1, true);
    if (a === 'menu') this.launch();
  }

  private change(step: number, pressed: boolean): void {
    const turn = (n: number, size: number) => (n + step + size) % size;
    if (this.row === 0) choice.mode = turn(choice.mode, MODES.length);
    if (this.row === 1) choice.animal = turn(choice.animal, ANIMALS.length);
    if (this.row === 2) choice.skill = turn(choice.skill, SKILLS.length);
    if (this.row === 3) toggleMute();
    play('pick');
    if (this.row === 4 && pressed) { this.help(); return; }
    if (this.row === 5 && pressed) { this.launch(); return; }
    this.paint();
  }

  private paint(blink = false): void {
    const mine = ANIMALS[choice.animal], other = ANIMALS[1 - choice.animal];
    const duo = choice.mode === 2;
    const values = [MODES[choice.mode].name, `${mine.name} ${mine.title}`, duo ? '-' : SKILLS[choice.skill].name, isMuted() ? 'Off' : 'On', '', ''];
    this.rows.forEach(({ box, value }, i) => {
      box.setStrokeStyle(i === this.row ? 6 : 0, C.gold).setFillStyle(C.gold, i === this.row ? 0.12 : 0);
      value.setText(values[i] && i < 4 && !(duo && i === 2) ? `< ${values[i]} >` : values[i]);
    });
    this.you.setTexture(mine.id + (blink ? '-shut' : ''));
    this.them.setTexture(other.id + (blink ? '-shut' : ''));
    this.about.setText(this.row === 1 ? mine.blurb : MODES[choice.mode].about).setColor(hex(C.cream));
  }

  private help(): void {
    const wrap = HOW_TO.flatMap((t) => {
      const lines: string[] = [''];
      for (const w of t.split(' ')) {
        if (`${lines[lines.length - 1]} ${w}`.length > 74) lines.push(w);
        else lines[lines.length - 1] = `${lines[lines.length - 1]} ${w}`.trim();
      }
      return lines;
    });
    this.choose('How to play', wrap.join('\n'), ['Got it'], () => undefined);
  }

  private launch(): void {
    const setup: MatchSetup = { human: ANIMALS[choice.animal], rival: ANIMALS[1 - choice.animal], skill: SKILLS[choice.skill] };
    if (choice.mode === 0) this.scene.start('conquest', setup);
    else this.scene.start('blitz', { ...setup, duo: choice.mode === 2 });
  }
}
