import { describe, it, expect, vi } from "vitest";
import { NotePerformance } from "./performance";
function setup() {
  const sink = {
    on: vi.fn(() => true),
    off: vi.fn(),
    pedal: vi.fn(),
    panic: vi.fn(),
  };
  return { sink, notes: new NotePerformance(sink) };
}
describe("Polyphonic note ownership and release", () => {
  it("releases each chord voice separately and leaves other keys held", () => {
    const { sink, notes } = setup();
    notes.press("a", 48, 90);
    notes.press("d", 52, 100);
    notes.press("g", 55, 110);
    expect(sink.on.mock.calls).toEqual([
      [48, 90],
      [52, 100],
      [55, 110],
    ]);
    notes.release("d");
    expect(sink.off).toHaveBeenCalledWith(52);
    expect(notes.state.held).toEqual([48, 55]);
    notes.releaseAll();
    expect(sink.off.mock.calls).toEqual([[52], [48], [55]]);
    expect(sink.panic).not.toHaveBeenCalled();
  });
  it("does not release a pitch still held by another touch or physical key", () => {
    const { sink, notes } = setup();
    notes.press("key", 60, 90);
    notes.press("pointer", 60, 90);
    expect(sink.on).toHaveBeenCalledTimes(1);
    notes.release("pointer");
    expect(sink.off).not.toHaveBeenCalled();
    notes.release("key");
    expect(sink.off).toHaveBeenCalledExactlyOnceWith(60);
  });
  it("sends note off normally under sustain and releases the pedal only after all pedal sources lift", () => {
    const { sink, notes } = setup();
    notes.pedal("space", true);
    notes.pedal("latch", true);
    notes.press("a", 60, 90);
    notes.release("a");
    expect(sink.off).toHaveBeenCalledWith(60);
    expect(notes.state.sustained).toEqual([60]);
    notes.pedal("space", false);
    expect(notes.state.pedal).toBe(true);
    notes.pedal("latch", false);
    expect(sink.pedal.mock.calls).toEqual([[true], [false]]);
    expect(notes.state.sustained).toEqual([]);
  });
  it("releases the original note when the source slides to another pitch and ignores duplicate events", () => {
    const { sink, notes } = setup();
    notes.press("pointer:1", 60, 90);
    notes.press("pointer:1", 60, 90);
    notes.press("pointer:1", 64, 80);
    notes.release("pointer:1");
    notes.release("pointer:1");
    expect(sink.on.mock.calls).toEqual([
      [60, 90],
      [64, 80],
    ]);
    expect(sink.off.mock.calls).toEqual([[60], [64]]);
  });
  it("does not show a held key when the output rejected the note", () => {
    const { sink, notes } = setup();
    sink.on.mockReturnValue(false);
    expect(notes.press("a", 60, 90)).toBe(false);
    expect(notes.state.held).toEqual([]);
  });
  it("panic clears held and latched notes and cannot leave stale key releases", () => {
    const { sink, notes } = setup();
    notes.press("a", 60, 90);
    notes.pedal("space", true);
    notes.panic();
    notes.release("a");
    expect(sink.panic).toHaveBeenCalledTimes(1);
    expect(notes.state.held).toEqual([]);
    expect(notes.state.pedal).toBe(false);
    expect(sink.off).not.toHaveBeenCalled();
  });
});
