/** Independently implemented from Korg TR-Rack MIDI Implementation, 1997-12-25.
 * See docs/PROTOCOL.md for sources and supported messages. */
export const PROGRAM_BYTES = 433;
export const BANKS = ["A", "B", "C", "D"] as const;
export type Bank = (typeof BANKS)[number];
export type Patch = {
  id: string;
  name: string;
  data: number[];
  source: "demo" | "device" | "file";
  bank?: Bank;
  slot?: number;
  favorite: boolean;
  savedAt: string;
};
export type Parameter = {
  key: string;
  label: string;
  group: number;
  sub: number;
  offset: number;
  min: number;
  max: number;
  bits?: number;
  shift?: number;
  bytes?: number;
  signed?: boolean;
  options?: string[];
  unit?: string;
};
const p = (
  key: string,
  label: string,
  group: number,
  sub: number,
  offset: number,
  min = 0,
  max = 99,
  extra: Partial<Parameter> = {},
): Parameter => ({ key, label, group, sub, offset, min, max, ...extra });
export const COMMON = [
  p("mode", "Oscillator mode", 0, 2, 17, 0, 2, {
    bits: 2,
    options: ["Single", "Double", "Drum"],
  }),
  p("voice", "Voice mode", 0, 3, 17, 0, 1, {
    bits: 1,
    shift: 3,
    options: ["Polyphonic", "Monophonic"],
  }),
  p("legato", "Legato", 0, 4, 17, 0, 1, {
    bits: 1,
    shift: 2,
    options: ["Off", "On"],
  }),
  p("category", "Category", 0, 0, 16, 0, 15, { bits: 4 }),
  p("priority", "Key priority", 0, 5, 17, 0, 2, {
    bits: 2,
    shift: 5,
    options: ["Low", "High", "Last"],
  }),
  p("polyAssign", "Poly assignment", 0, 6, 17, 0, 1, {
    bits: 1,
    shift: 7,
    options: ["Normal", "Piano"],
  }),
  p("hold", "Hold", 0, 7, 17, 0, 1, {
    bits: 1,
    shift: 4,
    options: ["Off", "On"],
  }),
  p("scaleKey", "Scale key", 0, 9, 19, 0, 11, {
    bits: 4,
    options: ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"],
  }),
  p("scaleType", "Scale type", 0, 8, 19, 0, 11, {
    bits: 4,
    shift: 4,
    options: [
      "Equal temperament",
      "Pure major",
      "Pure minor",
      "Arabic",
      "Pythagoras",
      "Werckmeister",
      "Kirnberger",
      "Slendro",
      "Pelog",
      "User octave",
      "Stretch",
      "User all notes",
    ],
  }),
  p("randomPitch", "Random pitch", 0, 10, 20, 0, 7),
  p("osc2Bottom", "OSC 2 minimum velocity", 1, 0x16, 18, 1, 127),
];
export const PITCH_EG = [
  p("pitchStart", "Start level", 6, 0, 22, -99, 99, { signed: true }),
  p("pitchAttack", "Attack", 6, 1, 23),
  p("pitchPeak", "Peak level", 6, 2, 24, -99, 99, { signed: true }),
  p("pitchDecay", "Decay", 6, 3, 25),
  p("pitchRelease", "Release", 6, 4, 26),
  p("pitchEnd", "Release level", 6, 5, 27, -99, 99, { signed: true }),
  p("pitchTimeVelocity", "Pitch time velocity", 6, 6, 28, -99, 99, {
    signed: true,
  }),
  p("pitchTimeSource", "Pitch time source", 6, 7, 29, 0, 22),
  p("pitchTimeAmount", "Pitch time amount", 6, 8, 30, -99, 99, {
    signed: true,
  }),
];
export const LFO_WAVES = [
  "Triangle 0°",
  "Triangle 90°",
  "Triangle 180°",
  "Triangle 270°",
  "Up saw 0°",
  "Up saw 180°",
  "Down saw 0°",
  "Down saw 180°",
  "Square 0°",
  "Square 180°",
  "Sine 0°",
  "Sine 180°",
  "Guitar",
  "Random 1",
  "Random 2",
  "Random 3",
  "Random 4",
  "Random 5",
  "Random 6",
];
export const EFFECT_GLOBAL = [
  p("master1Pan", "Master 1 pan", 0x18, 5, 410, -1, 100, { signed: true }),
  p("master1Return", "Master 1 return", 0x18, 7, 411, 0, 127),
  p("master2Pan", "Master 2 pan", 0x18, 6, 429, -1, 100, { signed: true }),
  p("master2Return", "Master 2 return", 0x18, 8, 430, 0, 127),
  p("masterLow", "Low EQ (½ dB)", 0x18, 9, 431, -36, 36, { signed: true }),
  p("masterHigh", "High EQ (½ dB)", 0x18, 10, 432, -36, 36, { signed: true }),
];
export const MOD_SOURCES = [
  "Off",
  "Pitch envelope",
  "Filter envelope",
  "Amp envelope",
  "Pitch LFO",
  "Filter LFO",
  "Velocity",
  "Note number",
  "Poly aftertouch",
  "Aftertouch",
  "Pitch bend",
  "Joystick +Y",
  "Joystick −Y",
  "Ribbon X",
  "Ribbon Z",
  "Foot pedal",
  "Value slider",
  "CC 19",
  "Switch 1",
  "Switch 2",
  "Pedal switch",
  "CC 83",
  "Tempo",
  "OSC 1 filter EG",
  "OSC 1 amp EG",
  "OSC 1 pitch LFO",
  "OSC 1 filter LFO",
];
const base = [
  p("sample", "High multisample", 1, 0, 33, 0, 414, { bytes: 2, bits: 15 }),
  p("lowSample", "Low multisample", 1, 3, 31, 0, 414, { bytes: 2, bits: 15 }),
  p("highLevel", "High level", 1, 2, 36, 0, 127),
  p("lowLevel", "Low level", 1, 5, 35, 0, 127),
  p("velocitySplit", "Velocity split", 1, 0x14, 37, 1, 127),
  p("octave", "Octave", 1, 7, 38, 0, 3, {
    bits: 2,
    shift: 6,
    options: ["32′", "16′", "8′", "4′"],
  }),
  p("transpose", "Transpose", 1, 8, 38, -12, 12, {
    bits: 5,
    signed: true,
    unit: "st",
  }),
  p("tune", "Fine tune", 1, 9, 39, -1200, 1200, {
    bytes: 2,
    signed: true,
    unit: "ct",
  }),
  p("pitchLfoWave", "Pitch LFO wave", 3, 0, 54, 0, 18, { bits: 5 }),
  p("pitchLfoRate", "Pitch LFO rate", 3, 1, 56),
  p("routing", "Routing", 7, 0, 67, 0, 3, {
    bits: 2,
    shift: 4,
    options: ["Parallel", "Serial", "Single", "Through"],
  }),
  p("filterType", "Filter A type", 7, 1, 67, 0, 3, {
    bits: 2,
    options: ["Low pass", "High pass", "Band pass", "Band reject"],
  }),
  p("cutoff", "Cutoff", 7, 2, 103),
  p("gain", "Input gain", 7, 3, 104),
  p("resonance", "Resonance", 7, 4, 105, 0, 31),
  p("filterBType", "Filter B type", 7, 6, 67, 0, 3, {
    bits: 2,
    shift: 2,
    options: ["Low pass", "High pass", "Band pass", "Band reject"],
  }),
  p("cutoffB", "Cutoff B", 7, 7, 118),
  p("resonanceB", "Resonance B", 7, 9, 120, 0, 31),
  p("egDepth", "Envelope depth", 8, 0x12, 107, -99, 99, { signed: true }),
  p("lfoDepth", "LFO depth", 8, 0x18, 109, -99, 99, { signed: true }),
  p("modSource", "Modulation source", 8, 6, 116, 0, 22),
  p("modDepth", "Modulation amount", 8, 7, 117, -99, 99, { signed: true }),
  p("filterAttack", "Attack", 0x0b, 1, 69),
  p("filterDecay", "Decay", 0x0b, 3, 71),
  p("filterSustain", "Sustain", 0x0b, 6, 74, -99, 99, { signed: true }),
  p("filterRelease", "Release", 0x0b, 7, 75),
  p("filterStart", "Start level", 0x0b, 0, 68, -99, 99, { signed: true }),
  p("filterPeak", "Peak level", 0x0b, 2, 70, -99, 99, { signed: true }),
  p("filterBreak", "Break level", 0x0b, 4, 72, -99, 99, { signed: true }),
  p("filterSlope", "Slope", 0x0b, 5, 73),
  p("filterEnd", "Release level", 0x0b, 8, 76, -99, 99, { signed: true }),
  p("filterLfoWave", "Filter LFO wave", 0x0c, 0, 92, 0, 18, { bits: 5 }),
  p("filterLfoRate", "Rate", 0x0c, 1, 94),
  p("filterLfoDelay", "Delay", 0x0c, 5, 95),
  p("filterLfoFade", "Fade", 0x0c, 6, 96, -99, 99, { signed: true }),
  p("level", "Output level", 0x0f, 0, 133, 0, 127),
  p("pan", "Pan", 0x0f, 0x0b, 163, -1, 127, { signed: true }),
  p("send1", "Send 1", 0x0f, 9, 166, 0, 127),
  p("send2", "Send 2", 0x0f, 10, 167, 0, 127),
  p("ampStart", "Start level", 0x10, 0, 142),
  p("attack", "Attack", 0x10, 1, 143),
  p("ampPeak", "Peak level", 0x10, 2, 144),
  p("decay", "Decay", 0x10, 3, 145),
  p("ampBreak", "Break level", 0x10, 4, 146),
  p("slope", "Slope", 0x10, 5, 147),
  p("sustain", "Sustain", 0x10, 6, 148),
  p("release", "Release", 0x10, 7, 149),
];
// Remaining PCM synthesis controls from Table 1. Bitfields share the original bytes.
base.push(
  p("delay", "Start delay", 1, 6, 41, 0, 96),
  p("sampleStart", "High sample start", 1, 1, 33, 0, 1, {
    bits: 1,
    shift: 7,
    options: ["Normal", "Offset"],
  }),
  p("lowSampleStart", "Low sample start", 1, 4, 31, 0, 1, {
    bits: 1,
    shift: 7,
    options: ["Normal", "Offset"],
  }),
  p("pitchSlope", "Pitch slope", 2, 0, 42, -10, 20, { signed: true }),
  p("pitchEgDepth", "Pitch EG depth", 2, 8, 43, -115, 115, { signed: true }),
  p("pitchLfoDepth", "Pitch LFO depth", 2, 12, 44, -115, 115, { signed: true }),
  p("ribbonPitch", "Ribbon pitch", 2, 1, 45, -12, 12, { signed: true }),
  p("bendUp", "Bend up", 2, 2, 46, -60, 12, { signed: true }),
  p("bendDown", "Bend down", 2, 4, 47, -60, 12, { signed: true }),
  p("bendUpStep", "Bend up step", 2, 3, 48, 0, 15, { bits: 4 }),
  p("bendDownStep", "Bend down step", 2, 5, 48, 0, 15, { bits: 4, shift: 4 }),
  p("pitchModSource", "Pitch source", 2, 6, 49, 0, 22),
  p("pitchModDepth", "Pitch amount", 2, 7, 50, -115, 115, { signed: true }),
  p("pitchEgVelocity", "Pitch EG velocity", 2, 9, 51, -99, 99, {
    signed: true,
  }),
  p("pitchEgSource", "Pitch EG source", 2, 10, 52, 0, 22),
  p("pitchEgAmount", "Pitch EG amount", 2, 11, 53, -115, 115, { signed: true }),
  p("pitchLfoStart", "Pitch LFO start", 3, 3, 54, 0, 2, {
    bits: 2,
    shift: 5,
    options: ["Note on", "Note off", "Both"],
  }),
  p("pitchLfoSync", "Pitch LFO sync", 3, 4, 54, 0, 1, {
    bits: 1,
    shift: 7,
    options: ["Off", "On"],
  }),
  p("pitchLfoOffset", "Pitch LFO offset", 3, 2, 55, -99, 99, { signed: true }),
  p("pitchLfoDelay", "Pitch LFO delay", 3, 5, 57),
  p("pitchLfoFade", "Pitch LFO fade", 3, 6, 58, -99, 99, { signed: true }),
  p("pitchLfoTrack", "Pitch LFO keytrack", 3, 7, 59, -99, 99, { signed: true }),
  p("pitchLfoJoystick", "Pitch LFO joystick", 3, 8, 60),
  p("pitchLfoSource", "Pitch LFO source", 3, 9, 61, 0, 22),
  p("pitchLfoAmount", "Pitch LFO amount", 3, 10, 62, -99, 99, { signed: true }),
  p("pitchLfoJsIntensity", "Pitch depth joystick", 2, 13, 63),
  p("pitchLfoAtIntensity", "Pitch depth aftertouch", 2, 14, 64),
  p("pitchLfoDepthSource", "Pitch depth source", 2, 15, 65, 0, 22),
  p("pitchLfoDepthAmount", "Pitch depth amount", 2, 16, 66, -115, 115, {
    signed: true,
  }),
  p("filterEgSource", "Filter EG source", 0x0b, 17, 85, 0, 22),
  p("filterEgTimeAmount", "Filter EG time amount", 0x0b, 18, 86, -99, 99, {
    signed: true,
  }),
  p("filterEgDepthSource", "Filter EG depth source", 8, 20, 90, 0, 22),
  p("filterEgDepthAmount", "Filter EG depth amount", 8, 21, 91, -99, 99, {
    signed: true,
  }),
  p("filterLfoStart", "Filter LFO start", 0x0c, 3, 92, 0, 2, {
    bits: 2,
    shift: 5,
    options: ["Note on", "Note off", "Both"],
  }),
  p("filterLfoSync", "Filter LFO sync", 0x0c, 4, 92, 0, 1, {
    bits: 1,
    shift: 7,
    options: ["Off", "On"],
  }),
  p("filterLfoOffset", "Filter LFO offset", 0x0c, 2, 93, -99, 99, {
    signed: true,
  }),
  p("filterLfoSource", "Filter LFO source", 0x0c, 7, 97, 0, 22),
  p("filterLfoAmount", "Filter LFO amount", 0x0c, 8, 98, -99, 99, {
    signed: true,
  }),
  p("filterLfoJoystick", "Filter LFO joystick", 8, 22, 99),
  p("filterLfoAftertouch", "Filter LFO aftertouch", 8, 23, 100),
  p("filterLfoDepthSource", "Filter LFO depth source", 8, 26, 101, 0, 22),
  p("filterLfoDepthAmount", "Filter LFO depth amount", 8, 27, 102, -99, 99, {
    signed: true,
  }),
  p("gainB", "Input gain B", 7, 8, 119),
  p("resVelocity", "Resonance velocity", 7, 5, 106, -99, 99, { signed: true }),
  p("resVelocityB", "Resonance B velocity", 7, 10, 121, -99, 99, {
    signed: true,
  }),
  p("egVelocity", "Filter A EG velocity", 8, 16, 108, -99, 99, {
    signed: true,
  }),
  p("filterJoystick", "Filter A joystick", 8, 4, 110, -99, 99, {
    signed: true,
  }),
  p("filterAftertouch", "Filter A aftertouch", 8, 5, 111),
  p("filterLowKey", "Filter A low key", 8, 0, 112, 0, 127),
  p("filterHighKey", "Filter A high key", 8, 1, 113, 0, 127),
  p("filterLowRamp", "Filter A low ramp", 8, 2, 114, -99, 99, { signed: true }),
  p("filterHighRamp", "Filter A high ramp", 8, 3, 115, -99, 99, {
    signed: true,
  }),
  p("egDepthB", "Filter B EG depth", 8, 19, 122, -99, 99, { signed: true }),
  p("egVelocityB", "Filter B EG velocity", 8, 17, 123, -99, 99, {
    signed: true,
  }),
  p("lfoDepthB", "Filter B LFO depth", 8, 25, 124, -99, 99, { signed: true }),
  p("filterJoystickB", "Filter B joystick", 8, 12, 125, -99, 99, {
    signed: true,
  }),
  p("filterAftertouchB", "Filter B aftertouch", 8, 13, 126),
  p("filterLowKeyB", "Filter B low key", 8, 8, 127, 0, 127),
  p("filterHighKeyB", "Filter B high key", 8, 9, 128, 0, 127),
  p("filterLowRampB", "Filter B low ramp", 8, 10, 129, -99, 99, {
    signed: true,
  }),
  p("filterHighRampB", "Filter B high ramp", 8, 11, 130, -99, 99, {
    signed: true,
  }),
  p("modSourceB", "Filter B source", 8, 14, 131, 0, 22),
  p("modDepthB", "Filter B amount", 8, 15, 132, -99, 99, { signed: true }),
  p("ampLowKey", "Amp low key", 15, 1, 134, 0, 127),
  p("ampHighKey", "Amp high key", 15, 2, 135, 0, 127),
  p("ampLowRamp", "Amp low ramp", 15, 3, 136, -99, 99, { signed: true }),
  p("ampHighRamp", "Amp high ramp", 15, 4, 137, -99, 99, { signed: true }),
  p("ampVelocity", "Amp velocity", 15, 5, 138, -99, 99, { signed: true }),
  p("ampAftertouch", "Amp aftertouch", 15, 6, 139, -99, 99, { signed: true }),
  p("ampSource", "Amp source", 15, 7, 140, 0, 22),
  p("ampAmount", "Amp amount", 15, 8, 141, -99, 99, { signed: true }),
  p("ampEgSource", "Amp EG source", 16, 16, 158, 0, 22),
  p("ampEgAmount", "Amp EG amount", 16, 17, 159, -99, 99, { signed: true }),
  p("panSource", "Pan source", 15, 12, 164, 0, 22),
  p("panAmount", "Pan amount", 15, 13, 165, -99, 99, { signed: true }),
);
for (const [i, stage] of ["Attack", "Decay", "Slope", "Release"].entries()) {
  base.push(
    p(`filter${stage}Track`, `${stage} keytrack`, 11, 9 + i, 77 + i, -99, 99, {
      signed: true,
    }),
    p(
      `filter${stage}Velocity`,
      `${stage} velocity`,
      11,
      13 + i,
      81 + i,
      -99,
      99,
      { signed: true },
    ),
    p(`amp${stage}Track`, `${stage} keytrack`, 16, 8 + i, 150 + i, -99, 99, {
      signed: true,
    }),
    p(
      `amp${stage}Velocity`,
      `${stage} velocity`,
      16,
      12 + i,
      154 + i,
      -99,
      99,
      { signed: true },
    ),
  );
}
for (const [i, stage] of ["Start", "Peak", "Break"].entries())
  base.push(
    p(
      `filter${stage}Velocity`,
      `${stage} velocity`,
      11,
      19 + i,
      87 + i,
      -99,
      99,
      { signed: true },
    ),
    p(
      `amp${stage}Velocity`,
      `${stage} velocity`,
      16,
      18 + i,
      160 + i,
      -99,
      99,
      { signed: true },
    ),
  );
export function parameters(osc: number): Parameter[] {
  if (osc !== 0 && osc !== 1) throw new Error("Invalid oscillator");
  return base.map((param) => ({
    ...param,
    max: osc === 1 && /Source$/.test(param.key) ? 26 : param.max,
    offset: param.offset + osc * 137,
    group: param.group === 1 ? 1 : param.group + osc * 2,
    sub:
      param.group === 1
        ? param.sub + osc * (param.key === "velocitySplit" ? 1 : 10)
        : param.sub,
  }));
}
export function range(value: number, min: number, max: number, name = "Value") {
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${name} must be ${min}–${max}.`);
  return value;
}
export function validateData(data: unknown): asserts data is number[] {
  if (
    !Array.isArray(data) ||
    data.length !== PROGRAM_BYTES ||
    data.some((v) => !Number.isInteger(v) || v < 0 || v > 255)
  )
    throw new Error("Expected a complete 433-byte TR-Rack PCM program.");
}
export function readParameter(data: number[], param: Parameter) {
  let v =
    param.bytes === 2
      ? data[param.offset] * 256 + data[param.offset + 1]
      : data[param.offset];
  const bits = param.bits ?? (param.bytes === 2 ? 16 : 8);
  v = (v >>> (param.shift ?? 0)) & ((1 << bits) - 1);
  return param.signed && v >= 2 ** (bits - 1) ? v - 2 ** bits : v;
}
export function setParameter(data: number[], param: Parameter, value: number) {
  validateData(data);
  range(value, param.min, param.max, param.label);
  const result = [...data],
    bits = param.bits ?? (param.bytes === 2 ? 16 : 8),
    shift = param.shift ?? 0,
    mask = ((1 << bits) - 1) << shift;
  const old =
    param.bytes === 2
      ? data[param.offset] * 256 + data[param.offset + 1]
      : data[param.offset];
  const next = (old & ~mask) | ((value << shift) & mask);
  if (param.bytes === 2) {
    result[param.offset] = (next >> 8) & 255;
    result[param.offset + 1] = next & 255;
  } else result[param.offset] = next;
  return result;
}
export function patchName(data: number[]) {
  return (
    String.fromCharCode(...data.slice(0, 16))
      .replace(/[^\x20-\x7e]/g, " ")
      .trim() || "Untitled program"
  );
}
export function renameData(data: number[], name: string) {
  const result = [...data];
  const clean = name
    .replace(/[^\x20-\x7e]/g, " ")
    .slice(0, 16)
    .padEnd(16, " ");
  for (let i = 0; i < 16; i++) result[i] = clean.charCodeAt(i);
  return result;
}
export function pack7(data: number[]) {
  const packed: number[] = [];
  for (let i = 0; i < data.length; i += 7) {
    const chunk = data.slice(i, i + 7);
    packed.push(
      chunk.reduce((m, b, j) => m | ((b >> 7) << j), 0),
      ...chunk.map((b) => b & 127),
    );
  }
  return packed;
}
export function unpack7(data: number[]) {
  if (
    data.some((b) => !Number.isInteger(b) || b < 0 || b > 127) ||
    data.length % 8 === 1
  )
    throw new Error("Invalid 7-bit packed data.");
  const out: number[] = [];
  for (let i = 0; i < data.length; i += 8) {
    const count = Math.min(7, data.length - i - 1);
    if (data[i] >> count) throw new Error("Invalid packed high-bit mask.");
    for (let j = 0; j < count; j++)
      out.push(data[i + j + 1] | (((data[i] >> j) & 1) << 7));
  }
  return out;
}
export function sysex(
  channel: number,
  command: number,
  payload: number[] = [],
) {
  range(channel, 1, 16, "Channel");
  if (
    [command, ...payload].some((b) => !Number.isInteger(b) || b < 0 || b > 127)
  )
    throw new Error("Invalid SysEx data.");
  return [0xf0, 0x42, 0x30 + channel - 1, 0x3b, command, ...payload, 0xf7];
}
export const requestCurrent = (channel: number) => sysex(channel, 0x10, [0]);
export const requestBank = (channel: number, bank: number) =>
  sysex(channel, 0x1c, [0x10 | range(bank, 0, 3, "Bank"), 0, 0]);
export const requestSlot = (channel: number, bank: number, slot: number) =>
  sysex(channel, 0x1c, [
    0x20 | range(bank, 0, 3, "Bank"),
    range(slot, 0, 127, "Slot"),
    0,
  ]);
export const programWrite = (channel: number, bank: number, slot: number) =>
  sysex(channel, 0x11, [
    range(bank, 0, 3, "Bank"),
    range(slot, 0, 127, "Slot"),
  ]);
export function parameterChange(
  channel: number,
  param: Parameter,
  value: number,
) {
  range(value, param.min, param.max, param.label);
  return sysex(channel, 0x41, [
    3,
    param.group,
    0,
    param.sub,
    0,
    (value >> 7) & 127,
    value & 127,
  ]);
}
export function currentDump(channel: number, data: number[]) {
  validateData(data);
  return sysex(channel, 0x40, [0, ...pack7(data)]);
}
/** A transport ACK alone does not prove that the intended edit buffer is still loaded. */
export function verifyProgram(expected: number[], received: number[]) {
  validateData(expected);
  validateData(received);
  const differences = expected.flatMap((value, offset) =>
    value === received[offset] ? [] : [offset],
  );
  if (!differences.length) return;
  const fields = [
    ...[...COMMON, ...PITCH_EG, ...EFFECT_GLOBAL].map((param) => ({
      param,
      prefix: "",
    })),
    ...[0, 1].flatMap((osc) =>
      parameters(osc).map((param) => ({ param, prefix: `OSC ${osc + 1} ` })),
    ),
  ].filter(
    ({ param }) =>
      readParameter(expected, param) !== readParameter(received, param),
  );
  const detail = fields.length
    ? fields
        .slice(0, 3)
        .map(
          ({ param, prefix }) =>
            `${prefix}${param.label}: sent ${readParameter(
              expected,
              param,
            )}, read ${readParameter(received, param)}`,
        )
        .join("; ")
    : differences
        .slice(0, 3)
        .map(
          (offset) =>
            `byte ${offset}: sent ${expected[offset]}, read ${received[offset]}`,
        )
        .join("; ");
  throw new Error(
    `The rack acknowledged the transfer, but its buffer differs (${detail}). Your local edits are kept. Disconnect other MIDI editor windows and send again.`,
  );
}
export function parsePrograms(
  message: number[],
  source: "device" | "file" = "file",
): Patch[] {
  if (
    message[0] !== 0xf0 ||
    message[1] !== 0x42 ||
    message[2] < 0x30 ||
    message[2] > 0x3f ||
    message[3] !== 0x3b ||
    message.at(-1) !== 0xf7 ||
    message.slice(1, -1).some((b) => b > 127 || b < 0)
  )
    throw new Error("Not a valid Trinity-family SysEx message.");
  let data: number[],
    count = 1,
    bank: Bank | undefined,
    slot: number | undefined;
  if (message[4] === 0x40) {
    if (message[5] !== 0)
      throw new Error(
        "Only PCM programs are supported; Solo/MOSS is not a TR-Rack program.",
      );
    data = unpack7(message.slice(6, -1));
  } else if (message[4] === 0x4c) {
    if (message[5] !== 0 && message[5] !== 1)
      throw new Error("Expansion/Solo/MOSS bank dumps are not supported.");
    const kind = message[6] >> 4,
      b = message[6] & 15;
    if (kind > 2 || b > 3 || message[6] & 8)
      throw new Error("Unsupported bank structure.");
    count = kind === 0 ? (message[5] === 1 ? 512 : 256) : kind === 1 ? 128 : 1;
    bank = kind === 0 ? undefined : BANKS[b];
    slot = kind === 2 ? message[7] : undefined;
    data = unpack7(message.slice(9, -1));
  } else
    throw new Error(
      "Import a PCM current-program (40) or program-bank (4C) SysEx dump.",
    );
  if (data.length !== count * PROGRAM_BYTES)
    throw new Error(
      `Incomplete program dump: expected ${
        count * PROGRAM_BYTES
      } decoded bytes, got ${data.length}.`,
    );
  return Array.from({ length: count }, (_, i) => {
    const bytes = data.slice(i * PROGRAM_BYTES, (i + 1) * PROGRAM_BYTES);
    return {
      id: crypto.randomUUID(),
      name: patchName(bytes),
      data: bytes,
      source,
      bank: bank ?? (count > 1 ? BANKS[Math.floor(i / 128)] : undefined),
      slot: slot ?? (count > 1 ? i % 128 : undefined),
      favorite: false,
      savedAt: new Date().toISOString(),
    };
  });
}
export function parseSyxFile(bytes: Uint8Array): Patch[] {
  if (bytes.length > 2_000_000)
    throw new Error("File exceeds the 2 MB SysEx limit.");
  const messages: number[][] = [];
  let current: number[] | null = null;
  for (const byte of bytes) {
    if (byte >= 0xf8) continue;
    if (byte === 0xf0) {
      if (current) throw new Error("Unexpected start of SysEx.");
      current = [byte];
    } else if (current) {
      current.push(byte);
      if (byte === 0xf7) {
        messages.push(current);
        current = null;
      }
    } else if (byte !== 0) throw new Error("This is not a raw .syx file.");
  }
  if (current || !messages.length)
    throw new Error("Missing or incomplete SysEx message.");
  return messages.flatMap((m) => parsePrograms(m));
}
export function validateLibrary(value: unknown): Patch[] {
  const v = value as { format?: string; version?: number; patches?: unknown[] };
  if (
    v?.format !== "trinity-studio" ||
    v.version !== 1 ||
    !Array.isArray(v.patches) ||
    v.patches.length > 2048
  )
    throw new Error("Unsupported Trinity Studio library.");
  return v.patches.map((item) => {
    const p = item as Patch;
    validateData(p.data);
    if (
      !["demo", "device", "file"].includes(p.source) ||
      (p.bank !== undefined && !BANKS.includes(p.bank)) ||
      (p.slot !== undefined &&
        (!Number.isInteger(p.slot) || p.slot < 0 || p.slot > 127))
    )
      throw new Error("Invalid patch metadata.");
    return {
      id: crypto.randomUUID(),
      name: patchName(p.data),
      data: [...p.data],
      source: p.source,
      favorite: !!p.favorite,
      bank: p.bank,
      slot: p.slot,
      savedAt: new Date().toISOString(),
    };
  });
}
export const libraryFile = (patches: Patch[]) =>
  JSON.stringify({ format: "trinity-studio", version: 1, patches }, null, 2);
export function demoPatches(): Patch[] {
  const names = [
    "Afterglow",
    "Glass Meridian",
    "Velvet Circuit",
    "Northern Lights",
    "Soft Machine",
    "Night Drive",
    "Slow Bloom",
    "Analog Memory",
    "Silver Current",
    "Warm Satellites",
    "Paper Piano",
    "Low Orbit",
  ];
  return names.map((name, i) => {
    let data = new Array<number>(433).fill(0);
    data = renameData(data, name);
    data = setParameter(data, COMMON[0], 1);
    data[18] = 1;
    for (let osc = 0; osc < 2; osc++) {
      const values: Record<string, number> = {
        sample: 120 + i * 7 + osc * 12,
        lowSample: 120 + i * 7,
        highLevel: 110,
        lowLevel: 100,
        velocitySplit: 64,
        octave: 2,
        tune: osc ? 7 : 0,
        cutoff: 48 + i * 3,
        resonance: 8,
        cutoffB: 75,
        gain: 85,
        routing: 2,
        egDepth: 24,
        level: 105,
        pan: 64,
        attack: 30 + i,
        ampPeak: 99,
        decay: 45,
        ampBreak: 72,
        slope: 40,
        sustain: 65,
        release: 62,
        filterAttack: 20,
        filterDecay: 45,
        filterSustain: 25,
        filterRelease: 50,
        filterLfoRate: 24,
        filterLfoWave: 10,
        send1: 35,
        send2: 20,
      };
      for (const param of parameters(osc))
        if (values[param.key] !== undefined)
          data = setParameter(data, param, values[param.key]);
    }
    return {
      id: `demo-${i}`,
      name,
      data,
      source: "demo",
      favorite: [0, 3, 6].includes(i),
      savedAt: new Date().toISOString(),
    };
  });
}
