import tables from "../data/effects.json";
import { validateData } from "./tr-rack";
export type FxField = {
  label: string;
  min: number;
  max: number;
  signed: boolean;
  parts: { offset: number; shift: number; bits: number }[];
  display: string;
  editable: boolean;
};
export type FxAlgorithm = { name: string; fields: FxField[] };
export type FxFamily = "1" | "2" | "4" | "MM" | "MR";
export const FX_TABLES = tables as Record<FxFamily, FxAlgorithm[]>;
export const FX_SLOTS = [
  { name: "Insert 1", offset: 305, family: "1" },
  { name: "Insert 2", offset: 327, family: "1" },
  { name: "Insert 3", offset: 349, family: "1" },
  { name: "Master 1 · Modulation", offset: 393, family: "MM" },
  { name: "Master 2 · Reverb / Delay", offset: 412, family: "MR" },
] as const;
export function fxState(data: number[], index: number) {
  const slot = FX_SLOTS[index];
  if (!slot) throw new Error("Invalid effect slot.");
  const size = index < 3 ? data[slot.offset + 17] & 3 : 1;
  const family: FxFamily =
    index < 3
      ? size === 3
        ? "4"
        : size === 2
          ? "2"
          : "1"
      : (slot.family as FxFamily);
  const type = data[slot.offset + 16] & 63;
  return {
    size,
    family,
    type,
    enabled: !!(data[slot.offset + 16] & 64),
    algorithm: FX_TABLES[family][type],
  };
}
export function readFxField(data: number[], offset: number, field: FxField) {
  let value = 0,
    bits = 0;
  for (const part of field.parts) {
    value =
      value * 2 ** part.bits +
      ((data[offset + part.offset] >> part.shift) & (2 ** part.bits - 1));
    bits += part.bits;
  }
  return field.signed && value >= 2 ** (bits - 1) ? value - 2 ** bits : value;
}
export function setFxField(
  data: number[],
  offset: number,
  field: FxField,
  value: number,
) {
  validateData(data);
  if (
    !field.editable ||
    !Number.isInteger(value) ||
    value < field.min ||
    value > field.max
  )
    throw new Error("Invalid effect parameter.");
  const result = [...data];
  let remaining = value;
  for (const part of [...field.parts].reverse()) {
    const mask = (2 ** part.bits - 1) << part.shift;
    result[offset + part.offset] =
      (result[offset + part.offset] & ~mask) |
      ((remaining << part.shift) & mask);
    remaining >>= part.bits;
  }
  return result;
}
export function setFxEnabled(data: number[], index: number, enabled: boolean) {
  const result = [...data],
    offset = FX_SLOTS[index].offset + 16;
  result[offset] = (result[offset] & ~64) | (enabled ? 64 : 0);
  return result;
}
export function selectFx(
  data: number[],
  index: number,
  family: FxFamily | "off",
  type = 0,
) {
  validateData(data);
  const result = [...data],
    slot = FX_SLOTS[index];
  if (index < 3) {
    const size =
      family === "off"
        ? 0
        : family === "1"
          ? 1
          : family === "2"
            ? 2
            : family === "4"
              ? 3
              : -1;
    if (size < 0) throw new Error("Choose an insert effect.");
    const cost = [0, 1, 2, 4];
    const total = FX_SLOTS.slice(0, 3).reduce(
      (sum, s, i) => sum + cost[i === index ? size : data[s.offset + 17] & 3],
      0,
    );
    if (total > 4)
      throw new Error(
        "Insert effects share four units. Bypass an effect by selecting None before choosing a larger algorithm.",
      );
    result[slot.offset + 17] = (result[slot.offset + 17] & ~3) | size;
    if (size === 0) return result;
  } else if (family !== slot.family)
    throw new Error("Choose a matching master effect.");
  if (family === "off") throw new Error("Invalid master algorithm.");
  const algo = FX_TABLES[family][type];
  if (!algo) throw new Error("Unknown effect algorithm.");
  result[slot.offset + 16] = (result[slot.offset + 16] & 0x80) | 64 | type;
  for (let i = 0; i < 16; i++) result[slot.offset + i] = 0;
  return algo.fields.reduce(
    (d, field) =>
      field.editable
        ? setFxField(
            d,
            slot.offset,
            field,
            Math.max(field.min, Math.min(field.max, 0)),
          )
        : d,
    result,
  );
}
