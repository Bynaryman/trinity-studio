import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  currentDump,
  parameters,
  parsePrograms,
  parseSyxFile,
} from "./tr-rack";
import { FX_SLOTS, fxState, readFxField } from "./effects";
// Optional private fixtures: these are read-only captures, not bundled factory banks.
describe.skipIf(!existsSync("research/hardware-current.syx"))(
  "Real TR-Rack captures",
  () => {
    it("decodes the hardware edit buffer and round-trips every byte", () => {
      const message = Array.from(readFileSync("research/hardware-current.syx"));
      const patch = parsePrograms(message, "device")[0];
      expect(patch.data).toHaveLength(433);
      expect(currentDump(message[2] - 0x30 + 1, patch.data)).toEqual(message);
      expect(parameters(0).length).toBeGreaterThan(130);
    });
    it("decodes all five effect slots within their documented parameter ranges", () => {
      const patch = parseSyxFile(
        readFileSync("research/hardware-current.syx"),
      )[0];
      for (let i = 0; i < FX_SLOTS.length; i++) {
        const state = fxState(patch.data, i);
        expect(state.algorithm).toBeDefined();
        for (const field of state.algorithm.fields.filter((f) => f.editable)) {
          const v = readFxField(patch.data, FX_SLOTS[i].offset, field);
          expect(
            v,
            `${state.algorithm.name}: ${field.label}`,
          ).toBeGreaterThanOrEqual(field.min);
          expect(v).toBeLessThanOrEqual(field.max);
        }
      }
    });
    it.skipIf(
      !["A", "B", "C", "D"].every((bank) =>
        existsSync("research/hardware-bank-" + bank + ".syx"),
      ),
    )("validates all 512 captured programs and A–D locations", () => {
      for (const bank of ["A", "B", "C", "D"]) {
        const patches = parseSyxFile(
          readFileSync(`research/hardware-bank-${bank}.syx`),
        );
        expect(patches).toHaveLength(128);
        for (const [index, patch] of patches.entries()) {
          expect(patch.bank).toBe(bank);
          expect(patch.slot).toBe(index);
          expect(parsePrograms(currentDump(1, patch.data))[0].data).toEqual(
            patch.data,
          );
        }
      }
    });
  },
);
