import { describe, it, expect } from "vitest";
import {
  COMMON,
  PROGRAM_BYTES,
  currentDump,
  demoPatches,
  pack7,
  parameterChange,
  parameters,
  parsePrograms,
  parseSyxFile,
  programWrite,
  readParameter,
  requestBank,
  requestCurrent,
  setParameter,
  sysex,
  unpack7,
  validateLibrary,
} from "./tr-rack";

describe("TR-Rack documented MIDI messages", () => {
  it("builds current-program and bank requests for channels 1–16", () => {
    expect(requestCurrent(1)).toEqual([0xf0, 0x42, 0x30, 0x3b, 0x10, 0, 0xf7]);
    expect(requestBank(16, 3)).toEqual([
      0xf0, 0x42, 0x3f, 0x3b, 0x1c, 0x13, 0, 0, 0xf7,
    ]);
    expect(programWrite(1, 2, 127)).toEqual([
      0xf0, 0x42, 0x30, 0x3b, 0x11, 2, 127, 0xf7,
    ]);
    expect(() => requestCurrent(0)).toThrow();
    expect(() => requestCurrent(17)).toThrow();
    expect(() => requestBank(1, 4)).toThrow();
    expect(() => programWrite(1, 0, 128)).toThrow();
  });
  it("encodes mode 3, padded parameter IDs and signed 14-bit MSB-first values", () => {
    const tune = parameters(0).find((p) => p.key === "tune")!;
    expect(parameterChange(1, tune, -100)).toEqual([
      0xf0, 0x42, 0x30, 0x3b, 0x41, 3, 1, 0, 9, 0, 127, 28, 0xf7,
    ]);
    const cutoff = parameters(1).find((p) => p.key === "cutoff")!;
    expect(parameterChange(4, cutoff, 99)).toEqual([
      0xf0, 0x42, 0x33, 0x3b, 0x41, 3, 9, 0, 2, 0, 0, 99, 0xf7,
    ]);
    expect(() => parameterChange(1, cutoff, 100)).toThrow();
  });
});
describe("Korg 7-bit packing and validation", () => {
  it("places source high bits in ascending bit order before each group", () => {
    expect(pack7([0x80, 1, 0xff, 0, 0x81, 0x7f, 0x80])).toEqual([
      0b1010101, 0, 1, 127, 0, 1, 127, 0,
    ]);
    expect(unpack7([0b1010101, 0, 1, 127, 0, 1, 127, 0])).toEqual([
      0x80, 1, 0xff, 0, 0x81, 0x7f, 0x80,
    ]);
  });
  it("round-trips every byte and partial groups at program and bank boundaries", () => {
    for (const size of [0, 1, 6, 7, 8, 433, 433 * 128]) {
      const data = Array.from({ length: size }, (_, i) => (i * 43 + 131) % 256);
      expect(unpack7(pack7(data))).toEqual(data);
    }
    expect(pack7(new Array(433).fill(0))).toHaveLength(495);
  });
  it("rejects invalid packing and incomplete programs", () => {
    expect(() => unpack7([0])).toThrow();
    expect(() => unpack7([128, 0])).toThrow();
    expect(() => unpack7([2, 0])).toThrow();
    expect(() =>
      parsePrograms(sysex(1, 0x40, [0, ...pack7(new Array(432).fill(0))])),
    ).toThrow(/Incomplete/);
    expect(() =>
      parsePrograms(sysex(1, 0x40, [1, ...pack7(new Array(433).fill(0))])),
    ).toThrow(/Solo/);
  });
});
describe("Patch editing preserves unknown and effect bytes", () => {
  it("preserves shared bitfields, signs and high sample flags", () => {
    let data = new Array(PROGRAM_BYTES).fill(0xaa);
    data[17] = 0b11111100;
    data = setParameter(data, COMMON[0], 1);
    expect(data[17]).toBe(0b11111101);
    const ps = parameters(0),
      transpose = ps.find((p) => p.key === "transpose")!,
      octave = ps.find((p) => p.key === "octave")!,
      sample = ps.find((p) => p.key === "sample")!,
      tune = ps.find((p) => p.key === "tune")!;
    data = setParameter(data, octave, 3);
    data = setParameter(data, transpose, -12);
    expect(readParameter(data, transpose)).toBe(-12);
    expect(readParameter(data, octave)).toBe(3);
    data[33] = 0x80;
    data = setParameter(data, sample, 414);
    expect(data[33]).toBe(0x81);
    expect(data[34]).toBe(158);
    expect(readParameter(data, sample)).toBe(414);
    data = setParameter(data, tune, -1200);
    expect(data[39]).toBe(0xfb);
    expect(data[40]).toBe(0x50);
    expect(readParameter(data, tune)).toBe(-1200);
    expect(data.slice(305)).toEqual(new Array(128).fill(0xaa));
  });
  it("maps oscillator 2 offsets and IDs without affecting oscillator 1", () => {
    let data = new Array(PROGRAM_BYTES).fill(0);
    for (const key of ["sample", "velocitySplit", "cutoff", "attack"]) {
      const a = parameters(0).find((p) => p.key === key)!,
        b = parameters(1).find((p) => p.key === key)!;
      data = setParameter(data, b, 42);
      expect(readParameter(data, b)).toBe(42);
      expect(readParameter(data, a)).toBe(0);
      expect(b.offset - a.offset).toBe(137);
    }
    expect(parameters(1).find((p) => p.key === "sample")!.sub).toBe(10);
    expect(parameters(1).find((p) => p.key === "velocitySplit")!.sub).toBe(
      0x15,
    );
  });
  it("round-trips a current program and bank dump, preserving every byte", () => {
    const patch = demoPatches()[0],
      msg = currentDump(1, patch.data);
    expect(msg).toHaveLength(502);
    expect(parsePrograms(msg)[0].data).toEqual(patch.data);
    const data = Array.from({ length: 433 * 128 }, (_, i) => i % 256);
    const bank = sysex(1, 0x4c, [1, 0x12, 0, 0, ...pack7(data)]);
    const parsed = parsePrograms(bank);
    expect(parsed).toHaveLength(128);
    expect(parsed[0].bank).toBe("C");
    expect(parsed[127].slot).toBe(127);
    expect(parsed.flatMap((p) => p.data)).toEqual(data);
    expect(parseSyxFile(Uint8Array.from([...msg, ...msg]))).toHaveLength(2);
    expect(() => parseSyxFile(Uint8Array.from(msg.slice(0, -1)))).toThrow();
  });
  it("rejects malformed library payloads and keeps demo provenance", () => {
    expect(() =>
      validateLibrary({
        format: "trinity-studio",
        version: 1,
        patches: [{ data: [] }],
      }),
    ).toThrow();
    expect(
      validateLibrary({
        format: "trinity-studio",
        version: 1,
        patches: demoPatches(),
      })[0].source,
    ).toBe("demo");
  });
});
