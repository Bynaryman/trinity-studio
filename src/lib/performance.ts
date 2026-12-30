import { midi } from "./midi";
import { sketch } from "./preview";

export type NoteSink = {
  on: (note: number, velocity: number) => boolean;
  off: (note: number) => void;
  pedal: (down: boolean) => void;
  panic: () => void;
};
export type PlayingState = {
  held: number[];
  sustained: number[];
  pedal: boolean;
  last: string;
};
export const noteName = (note: number) =>
  `${
    ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][note % 12]
  }${Math.floor(note / 12) - 1}`;
export const KEY_CODES = [
  "KeyA",
  "KeyW",
  "KeyS",
  "KeyE",
  "KeyD",
  "KeyF",
  "KeyT",
  "KeyG",
  "KeyY",
  "KeyH",
  "KeyU",
  "KeyJ",
  "KeyK",
  "KeyO",
  "KeyL",
  "KeyP",
  "Semicolon",
];

/** Track each key/touch independently: one source cannot release another's note. */
export class NotePerformance {
  private sources = new Map<string, number>();
  private pedals = new Set<string>();
  private sustained = new Set<number>();
  private listeners = new Set<() => void>();
  state: PlayingState = {
    held: [],
    sustained: [],
    pedal: false,
    last: "Ready",
  };
  constructor(private sink: NoteSink) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private emit(last = this.state.last) {
    this.state = {
      held: [...new Set(this.sources.values())],
      sustained: [...this.sustained],
      pedal: this.pedals.size > 0,
      last,
    };
    this.listeners.forEach((fn) => fn());
  }
  press(source: string, note: number, velocity: number) {
    if (
      !Number.isInteger(note) ||
      note < 0 ||
      note > 127 ||
      velocity < 1 ||
      velocity > 127
    )
      return false;
    if (this.sources.get(source) === note) return true;
    this.release(source);
    if (
      ![...this.sources.values()].includes(note) &&
      !this.sink.on(note, velocity)
    )
      return false;
    this.sources.set(source, note);
    this.sustained.delete(note);
    this.emit(`Note on · ${noteName(note)}`);
    return true;
  }
  release(source: string) {
    const note = this.sources.get(source);
    if (note === undefined) return;
    this.sources.delete(source);
    if (![...this.sources.values()].includes(note)) {
      this.sink.off(note);
      if (this.pedals.size) this.sustained.add(note);
    }
    this.emit(
      `${this.pedals.size ? "Sustained" : "Note off / release"} · ${noteName(
        note,
      )}`,
    );
  }
  pedal(source: string, down: boolean) {
    const previous = this.pedals.size > 0;
    if (down) this.pedals.add(source);
    else this.pedals.delete(source);
    const next = this.pedals.size > 0;
    if (previous === next) return;
    this.sink.pedal(next);
    if (!next) this.sustained.clear();
    this.emit(next ? "Sustain pedal down" : "Pedal up / release");
  }
  releaseAll() {
    for (const source of [...this.sources.keys()]) this.release(source);
    for (const source of [...this.pedals]) this.pedal(source, false);
  }
  panic() {
    this.sources.clear();
    this.pedals.clear();
    this.sustained.clear();
    this.sink.panic();
    this.emit("All notes stopped");
  }
}

let testTone = false;
export const performance = new NotePerformance({
  on: (note, velocity) => {
    if (midi.state.connected) return midi.noteOn(note, velocity);
    if (testTone) {
      void sketch.on(note, velocity);
      return true;
    }
    return false;
  },
  off: (note) => {
    midi.noteOff(note);
    sketch.off(note);
  },
  pedal: (down) => {
    midi.sustain(down);
    sketch.sustain(down);
  },
  panic: () => {
    midi.panic();
    sketch.panic();
  },
});
export function enableTestTone(enabled: boolean) {
  performance.panic();
  testTone = enabled;
}
