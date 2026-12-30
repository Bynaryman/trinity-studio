import { describe, expect, it } from "vitest";
import {
  FX_TABLES,
  fxState,
  readFxField,
  selectFx,
  setFxEnabled,
  setFxField,
} from "./effects";
import { demoPatches } from "./tr-rack";
describe("Packed effect editor", () => {
  it("covers the documented 100 insert and 14 master algorithms", () => {
    expect(Object.values(FX_TABLES).reduce((n, g) => n + g.length, 0)).toBe(
      114,
    );
  });
  it("round-trips each editable field’s boundaries while preserving all unrelated bits", () => {
    for (const family of Object.values(FX_TABLES))
      for (const algorithm of family)
        for (const field of algorithm.fields.filter((f) => f.editable)) {
          for (const value of [field.min, field.max, 0].filter(
            (v) => v >= field.min && v <= field.max,
          )) {
            const raw = Array.from({ length: 433 }, (_, i) => (i * 17) % 256);
            const next = setFxField(raw, 305, field, value);
            expect(
              readFxField(next, 305, field),
              `${algorithm.name}: ${field.label}`,
            ).toBe(value);
            const masks = new Map<number, number>();
            for (const part of field.parts)
              masks.set(
                305 + part.offset,
                (masks.get(305 + part.offset) ?? 0) |
                  ((2 ** part.bits - 1) << part.shift),
              );
            expect(
              next.every((b, i) => ((b ^ raw[i]) & ~(masks.get(i) ?? 0)) === 0),
              `Preserve adjacent bits: ${algorithm.name}: ${field.label}`,
            ).toBe(true);
          }
        }
  });
  it("enforces the four-unit insert capacity and preserves reserved bytes", () => {
    const raw = demoPatches()[0].data;
    let data = selectFx(raw, 0, "4", 0);
    expect(fxState(data, 0).family).toBe("4");
    expect(() => selectFx(data, 1, "1", 0)).toThrow(/four units/);
    data = selectFx(data, 0, "off");
    data = selectFx(data, 1, "1", 12);
    expect(fxState(data, 1).algorithm.name).toBe("Chorus");
    expect(data.slice(371, 393)).toEqual(raw.slice(371, 393));
    expect(data.slice(0, 305)).toEqual(raw.slice(0, 305));
    expect(fxState(setFxEnabled(data, 1, false), 1).enabled).toBe(false);
  });
});
