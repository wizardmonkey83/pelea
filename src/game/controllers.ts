/** Who is holding what. No graphics code, so it can be tested on its own. */
export type Device = 'pad' | 'keys' | 'left' | 'right';

export const pads = (): Gamepad[] => [...navigator.getGamepads()].filter((p): p is Gamepad => !!p?.connected);

/** Remembers each player's controller by its browser index; null means that player is on the keyboard. */
export class PadSeats {
  private holders: (number | null)[] = [];
  private duo = false;
  /** The controller used most recently, or null after a key press. */
  private last: number | null = null;

  /** Hands out controllers for a match. A rematch keeps whatever everyone is already holding. */
  begin(duo: boolean, connected: number[]): void {
    if (this.holders.length && this.duo === duo) return;
    this.duo = duo;
    if (!duo) this.holders = [this.last !== null && connected.includes(this.last) ? this.last : null];
    else this.holders = connected.length >= 2 ? [connected[0], connected[1]] : [null, connected[0] ?? null];
  }
  /** Seats two players on the devices they joined with. The match keeps them there. */
  pair(first: number | null, second: number | null): void { this.duo = true; this.holders = [first, second]; }
  end(): void { this.holders = []; this.duo = false; }
  /** The controller used most recently, or null for the keyboard. */
  get recent(): number | null { return this.last; }

  /** Players whose controller has gone. */
  lost(connected: number[]): number[] {
    return this.holders.flatMap((h, player) => (h !== null && !connected.includes(h) ? [player] : []));
  }
  release(player: number): void { this.holders[player] = null; }
  /** Gives a controller to a player, unless someone else is holding it. */
  claim(player: number, pad: number): boolean {
    if (this.holders.includes(pad) && this.holders[player] !== pad) return false;
    this.holders[player] = pad; this.last = pad;
    return true;
  }
  /** Lets a spare controller join a two-player match in place of the keyboard. */
  join(pad: number): boolean {
    if (!this.duo || this.holders.includes(pad)) return false;
    const player = this.holders[1] === null ? 1 : this.holders[0] === null ? 0 : -1;
    return player >= 0 && this.claim(player, pad);
  }
  /** Notes the device in use. Someone playing alone can swap freely between controller and keyboard. */
  use(pad: number | null): void {
    this.last = pad;
    if (!this.duo && this.holders.length) this.holders[0] = pad;
  }

  /** The player holding a controller, or -1. Alone, every controller is yours. */
  playerOf(pad: number): number { return this.duo ? this.holders.indexOf(pad) : 0; }
  get isDuo(): boolean { return this.duo; }
  /** True when both players share the keyboard. */
  get split(): boolean { return this.duo && this.holders.every((h) => h === null); }
  get bothPads(): boolean { return this.duo && this.holders.every((h) => h !== null); }
  /** Who the letter keys belong to when the keyboard is not shared. */
  get typist(): number { return this.duo && this.holders[0] !== null && this.holders[1] === null ? 1 : 0; }

  /** Whether a device may make a player's choices: their own controller, or the keyboard unless it is the other player's. */
  may(player: number, pad: number): boolean {
    if (!this.duo) return true;
    return pad >= 0 ? this.playerOf(pad) === player : this.split || this.bothPads || this.typist === player;
  }

  device(player: number): Device {
    if (this.holders[player] !== null && this.holders[player] !== undefined) return 'pad';
    return this.split ? (player === 0 ? 'left' : 'right') : 'keys';
  }
}

export const seats = new PadSeats();
