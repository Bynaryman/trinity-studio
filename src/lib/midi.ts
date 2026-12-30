import {
  currentDump,
  parameterChange,
  parsePrograms,
  programWrite,
  requestBank,
  requestCurrent,
  requestSlot,
  sysex,
  verifyProgram,
  type Parameter,
  type Patch,
} from "./tr-rack";
export type LogEntry = {
  id: number;
  time: string;
  direction: "in" | "out" | "info";
  label: string;
  hex: string;
};
export type MidiState = {
  enabled: boolean;
  inputs: { id: string; name: string }[];
  outputs: { id: string; name: string }[];
  connected: boolean;
  busy: boolean;
  error: string;
  inputId: string;
  outputId: string;
  channel: number;
};
type Pending = {
  matches: (data: number[]) => boolean;
  resolve: (data: number[]) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};
export class RackMidi {
  private access: MIDIAccess | null = null;
  private input: MIDIInput | null = null;
  private output: MIDIOutput | null = null;
  private pending: Pending | null = null;
  private listeners = new Set<() => void>();
  private activeNotes = new Set<number>();
  private sequence = 0;
  state: MidiState = {
    enabled: false,
    inputs: [],
    outputs: [],
    connected: false,
    busy: false,
    error: "",
    inputId: "",
    outputId: "",
    channel: 1,
  };
  logs: LogEntry[] = [];
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private emit() {
    this.state = { ...this.state };
    this.listeners.forEach((fn) => fn());
  }
  private log(
    direction: LogEntry["direction"],
    label: string,
    data: number[] = [],
  ) {
    this.logs = [
      {
        id: ++this.sequence,
        time: new Date().toLocaleTimeString(),
        direction,
        label,
        hex:
          data
            .slice(0, 32)
            .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
            .join(" ") + (data.length > 32 ? ` … (${data.length} bytes)` : ""),
      },
      ...this.logs,
    ].slice(0, 100);
    this.emit();
  }
  async enable() {
    if (!navigator.requestMIDIAccess)
      throw new Error(
        "Web MIDI is unavailable in this browser. Use a browser with MIDI and SysEx support, and open the app at localhost or over HTTPS.",
      );
    this.access = await navigator.requestMIDIAccess({ sysex: true });
    if (!this.access.sysexEnabled)
      throw new Error("Allow MIDI and SysEx access to connect.");
    this.state.enabled = true;
    this.access.onstatechange = () => this.refresh();
    this.refresh();
  }
  private refresh() {
    if (!this.access) return;
    this.state.inputs = [...this.access.inputs.values()]
      .filter((p) => p.state === "connected")
      .map((p) => ({ id: p.id, name: p.name || "MIDI input" }));
    this.state.outputs = [...this.access.outputs.values()]
      .filter((p) => p.state === "connected")
      .map((p) => ({ id: p.id, name: p.name || "MIDI output" }));
    if (
      this.state.connected &&
      (!this.state.inputs.some((p) => p.id === this.state.inputId) ||
        !this.state.outputs.some((p) => p.id === this.state.outputId))
    ) {
      this.disconnect();
      this.state.error = "MIDI device disconnected.";
    }
    this.emit();
  }
  disconnect() {
    this.panic();
    this.failPending(new Error("MIDI connection closed."));
    if (this.input) this.input.onmidimessage = null;
    void this.input?.close();
    void this.output?.close();
    this.input = null;
    this.output = null;
    this.state.connected = false;
    this.state.inputId = "";
    this.state.outputId = "";
    this.emit();
  }
  private failPending(error: Error) {
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(error);
      this.pending = null;
    }
  }
  private receive = (event: MIDIMessageEvent) => {
    const d = Array.from(event.data ?? []);
    if (d[0] === 0xfe || d[0] === 0xf8) return;
    this.log("in", d[0] === 0xf0 ? "SysEx received" : "MIDI received", d);
    const isRack =
      d[0] === 0xf0 &&
      d[1] === 0x42 &&
      d[2] === 0x30 + this.state.channel - 1 &&
      d[3] === 0x3b &&
      d.at(-1) === 0xf7;
    if (isRack && [0x22, 0x24, 0x26].includes(d[4])) {
      const reason =
        d[5] === 0
          ? "Memory is protected or the message length was rejected."
          : d[5] === 1
            ? "The bank or parameter does not exist."
            : d[5] === 2
              ? "The rack is in the wrong mode."
              : "The rack rejected the request.";
      this.failPending(new Error(reason));
      return;
    }
    if (this.pending?.matches(d)) {
      const pending = this.pending;
      this.pending = null;
      clearTimeout(pending.timer);
      pending.resolve(d);
    }
  };
  private send(data: number[], label: string) {
    if (!this.output || this.output.state !== "connected")
      throw new Error("Select a connected MIDI output.");
    this.output.send(data);
    this.log("out", label, data);
  }
  private exchange(
    data: number[],
    matches: (data: number[]) => boolean,
    label: string,
    timeout = 4000,
  ): Promise<number[]> {
    if (this.pending) throw new Error("A MIDI request is already pending.");
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(
          new Error(
            "No reply from the TR-Rack. Check both MIDI cables, global channel, and System Exclusive = ENA.",
          ),
        );
      }, timeout);
      this.pending = { matches, resolve, reject, timer };
      try {
        this.send(data, label);
      } catch (error) {
        this.failPending(error as Error);
      }
    });
  }
  private reply(command: number) {
    return (d: number[]) =>
      d[0] === 0xf0 &&
      d[1] === 0x42 &&
      d[2] === 0x30 + this.state.channel - 1 &&
      d[3] === 0x3b &&
      d[4] === command &&
      d.at(-1) === 0xf7;
  }
  private async transaction<T>(
    fn: () => Promise<T>,
    requiresConnection = true,
  ): Promise<T> {
    if (this.state.busy) throw new Error("Wait for the current MIDI transfer.");
    if (requiresConnection && !this.state.connected)
      throw new Error("Connect and identify your TR-Rack first.");
    this.state.busy = true;
    this.state.error = "";
    this.emit();
    try {
      return await fn();
    } catch (e) {
      this.state.error = (e as Error).message;
      throw e;
    } finally {
      this.state.busy = false;
      this.emit();
    }
  }
  async connect(inputId: string, outputId: string, channel: number) {
    this.disconnect();
    return this.transaction(async () => {
      this.input = this.access?.inputs.get(inputId) ?? null;
      this.output = this.access?.outputs.get(outputId) ?? null;
      if (!this.input || !this.output)
        throw new Error("Choose both MIDI input and output.");
      this.state.channel = channel;
      this.state.inputId = inputId;
      this.state.outputId = outputId;
      await this.input.open();
      await this.output.open();
      this.input.onmidimessage = this.receive;
      const reply = await this.exchange(
        [0xf0, 0x7e, channel - 1, 0x06, 0x01, 0xf7],
        (d) =>
          d.length >= 15 &&
          d[0] === 0xf0 &&
          d[1] === 0x7e &&
          d[2] === channel - 1 &&
          d[3] === 6 &&
          d[4] === 2,
        "Identify instrument",
      );
      if (
        reply[5] !== 0x42 ||
        reply[6] !== 0x3b ||
        reply[7] !== 0 ||
        reply[8] !== 0x20 ||
        reply[9] !== 0
      )
        throw new Error(
          "The selected device did not identify as a Korg TR-Rack.",
        );
      this.state.connected = true;
      this.log("info", "Korg TR-Rack identified");
    }, false).catch((e) => {
      this.disconnect();
      throw e;
    });
  }
  receiveCurrent() {
    return this.transaction(
      async () =>
        parsePrograms(
          await this.exchange(
            requestCurrent(this.state.channel),
            this.reply(0x40),
            "Receive current program",
          ),
          "device",
        )[0],
    );
  }
  receiveBank(bank: number) {
    return this.transaction(async () =>
      parsePrograms(
        await this.exchange(
          requestBank(this.state.channel, bank),
          this.reply(0x4c),
          `Receive bank ${"ABCD"[bank]}`,
          45000,
        ),
        "device",
      ),
    );
  }
  private async editMode() {
    await this.exchange(
      sysex(this.state.channel, 0x4e, [3, 0]),
      this.reply(0x23),
      "Enter Program Edit",
    );
  }
  private async load(patch: Patch) {
    if (patch.source === "demo")
      throw new Error(
        "Example sounds are for interface exploration. Receive or import a real program to send to your rack.",
      );
    const expected = [...patch.data];
    await this.editMode();
    await this.exchange(
      currentDump(this.state.channel, expected),
      this.reply(0x23),
      "Send to edit buffer",
    );
    const actual = parsePrograms(
      await this.exchange(
        requestCurrent(this.state.channel),
        this.reply(0x40),
        "Verify edit buffer",
      ),
      "device",
    )[0];
    verifyProgram(expected, actual.data);
    this.log("info", `Verified edit buffer: ${actual.name}`);
  }
  audition(patch: Patch) {
    return this.transaction(() => this.load(patch));
  }
  change(param: Parameter, value: number) {
    return this.transaction(async () => {
      await this.exchange(
        parameterChange(this.state.channel, param, value),
        this.reply(0x23),
        `Set ${param.label}`,
      );
    });
  }
  async write(
    patch: Patch,
    bank: number,
    slot: number,
    saveBackup: (patch: Patch) => void,
  ) {
    return this.transaction(async () => {
      if (patch.source === "demo")
        throw new Error("Example programs cannot be written to hardware.");
      const backup = parsePrograms(
        await this.exchange(
          requestSlot(this.state.channel, bank, slot),
          this.reply(0x4c),
          "Back up destination",
        ),
        "device",
      )[0];
      saveBackup(backup);
      await this.load(patch);
      await this.exchange(
        programWrite(this.state.channel, bank, slot),
        this.reply(0x21),
        "Write program",
        5000,
      );
    });
  }
  noteOn(note: number, velocity: number) {
    if (!this.state.connected) return false;
    this.send([0x90 + this.state.channel - 1, note, velocity], "Note on");
    this.activeNotes.add(note);
    return true;
  }
  noteOff(note: number) {
    if (!this.activeNotes.has(note)) return;
    this.activeNotes.delete(note);
    try {
      this.send([0x80 + this.state.channel - 1, note, 0], "Note off");
    } catch {
      /* unplugged */
    }
  }
  sustain(down: boolean) {
    if (this.state.connected)
      this.send(
        [0xb0 + this.state.channel - 1, 64, down ? 127 : 0],
        "Sustain pedal",
      );
  }
  panic() {
    for (const note of [...this.activeNotes]) this.noteOff(note);
    if (this.output?.state === "connected") {
      this.output.send([0xb0 + this.state.channel - 1, 64, 0]);
      this.output.send([0xb0 + this.state.channel - 1, 123, 0]);
      this.output.send([0xb0 + this.state.channel - 1, 120, 0]);
    }
  }
}
export const midi = new RackMidi();
