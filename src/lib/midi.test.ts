import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RackMidi } from "./midi";
import {
  currentDump,
  demoPatches,
  pack7,
  sysex,
  parsePrograms,
  parameters,
  setParameter,
} from "./tr-rack";

describe("Acknowledged TR-Rack transport with a simulated device", () => {
  let client: RackMidi;
  let handler: ((e: { data: Uint8Array }) => void) | null;
  let sent: number[][];
  let fail = false;
  let respond = true;
  let wrongIdentity = false;
  let ignoreLoad = false;
  let buffer: number[];
  beforeEach(() => {
    handler = null;
    sent = [];
    fail = false;
    respond = true;
    wrongIdentity = false;
    ignoreLoad = false;
    buffer = [...demoPatches()[0].data];
    const input = {
      id: "input",
      name: "Simulated MIDI input",
      state: "connected",
      open: async () => {},
      close: async () => {},
      get onmidimessage() {
        return handler;
      },
      set onmidimessage(fn: typeof handler) {
        handler = fn;
      },
    };
    const output = {
      id: "output",
      name: "Simulated MIDI output",
      state: "connected",
      open: async () => {},
      close: async () => {},
      send: (data: number[]) => {
        sent.push(data);
        if (!respond) return;
        let reply: number[];
        if (data[1] === 0x7e)
          reply = [
            0xf0,
            0x7e,
            0,
            6,
            2,
            0x42,
            0x3b,
            0,
            wrongIdentity ? 1 : 0x20,
            0,
            0,
            0,
            0,
            0,
            0xf7,
          ];
        else if (data[4] === 0x10) reply = currentDump(1, buffer);
        else if (data[4] === 0x1c)
          reply = sysex(1, 0x4c, [
            1,
            data[5],
            data[6],
            0,
            ...pack7(demoPatches()[0].data),
          ]);
        else if (fail) reply = sysex(1, 0x24, [2]);
        else {
          if (data[4] === 0x40 && !ignoreLoad)
            buffer = parsePrograms(data)[0].data;
          reply = sysex(1, data[4] === 0x11 ? 0x21 : 0x23);
        }
        queueMicrotask(() => handler?.({ data: Uint8Array.from(reply) }));
      },
    };
    vi.stubGlobal("navigator", {
      requestMIDIAccess: async () => ({
        sysexEnabled: true,
        inputs: new Map([["input", input]]),
        outputs: new Map([["output", output]]),
      }),
    });
    client = new RackMidi();
  });
  afterEach(() => {
    client.disconnect();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  async function connect() {
    await client.enable();
    await client.connect("input", "output", 1);
    sent = [];
  }
  it("identifies the exact TR-Rack before allowing sends", async () => {
    await connect();
    expect(client.state.connected).toBe(true);
    client.disconnect();
    wrongIdentity = true;
    await expect(client.connect("input", "output", 1)).rejects.toThrow(
      /did not identify/,
    );
    expect(client.state.connected).toBe(false);
  });
  it("receives all 433 bytes without sending a mode or write command", async () => {
    await connect();
    const patch = await client.receiveCurrent();
    expect(patch.source).toBe("device");
    expect(patch.data).toHaveLength(433);
    expect(sent.map((m) => m[4])).toEqual([0x10]);
  });
  it("enters edit mode and waits for ACK before loading temporary sound", async () => {
    await connect();
    await client.audition({ ...demoPatches()[0], source: "file" });
    expect(sent.map((m) => m[4])).toEqual([0x4e, 0x40, 0x10]);
    expect(client.state.busy).toBe(false);
  });
  it("checks edited values by readback and reports success only after the entire buffer matches", async () => {
    await connect();
    const level = parameters(0).find((p) => p.key === "level")!;
    const patch = {
      ...demoPatches()[0],
      source: "device" as const,
      data: setParameter(demoPatches()[0].data, level, 30),
    };
    await client.audition(patch);
    expect(buffer).toEqual(patch.data);
    expect(client.logs[0].label).toContain("Verified edit buffer");
  });
  it("rejects an acknowledged but ignored edit and blocks a permanent write", async () => {
    await connect();
    ignoreLoad = true;
    const level = parameters(0).find((p) => p.key === "level")!;
    const patch = {
      ...demoPatches()[0],
      source: "device" as const,
      data: setParameter(demoPatches()[0].data, level, 0),
    };
    await expect(client.audition(patch)).rejects.toThrow(
      /OSC 1 Output level: sent 0, read 105/,
    );
    expect(client.state.busy).toBe(false);
    await expect(client.write(patch, 0, 0, () => {})).rejects.toThrow(
      /buffer differs/,
    );
    expect(sent.some((m) => m[4] === 0x11)).toBe(false);
  });
  it("never transmits synthesized demo program bytes", async () => {
    await connect();
    await expect(client.audition(demoPatches()[0])).rejects.toThrow(/Example/);
    expect(sent).toHaveLength(0);
  });
  it("stops at NAK and does not claim a completed write", async () => {
    await connect();
    fail = true;
    await expect(
      client.audition({ ...demoPatches()[0], source: "file" }),
    ).rejects.toThrow(/wrong mode/);
    expect(sent.map((m) => m[4])).toEqual([0x4e]);
    expect(client.state.busy).toBe(false);
  });
  it("backs up destination before mode change, load, and write", async () => {
    await connect();
    let backedUp = false;
    await client.write({ ...demoPatches()[0], source: "device" }, 2, 9, (p) => {
      expect(sent.map((m) => m[4])).toEqual([0x1c]);
      expect(p.data).toHaveLength(433);
      backedUp = true;
    });
    expect(backedUp).toBe(true);
    expect(sent.map((m) => m[4])).toEqual([0x1c, 0x4e, 0x40, 0x10, 0x11]);
    expect(sent.at(-1)).toEqual(sysex(1, 0x11, [2, 9]));
  });
  it("aborts before changing hardware when backup storage fails", async () => {
    await connect();
    await expect(
      client.write({ ...demoPatches()[0], source: "file" }, 0, 0, () => {
        throw new Error("Storage full");
      }),
    ).rejects.toThrow("Storage full");
    expect(sent.map((m) => m[4])).toEqual([0x1c]);
  });
  it("times out, unlocks transport and rejects concurrent requests", async () => {
    await connect();
    vi.useFakeTimers();
    respond = false;
    const request = client.receiveCurrent();
    const rejected = expect(request).rejects.toThrow(/No reply/);
    await expect(client.receiveCurrent()).rejects.toThrow(/Wait/);
    await vi.advanceTimersByTimeAsync(4001);
    await rejected;
    expect(client.state.busy).toBe(false);
  });
});
