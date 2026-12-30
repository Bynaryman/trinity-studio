import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PatchAuditioner } from "./audition";
import { demoPatches, type Patch } from "./tr-rack";
import type { MidiState } from "./midi";

describe("Preset preview scheduling", () => {
  const patches = demoPatches()
    .slice(0, 3)
    .map((p) => ({ ...p, source: "device" as const }));
  const rack = {
    state: { connected: true, busy: false } as MidiState,
    audition: vi.fn<(p: Patch) => Promise<void>>(),
    noteOn: vi.fn(),
    noteOff: vi.fn(),
  };
  let preview: PatchAuditioner;
  const loaded = vi.fn(),
    error = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    rack.state.connected = true;
    rack.state.busy = false;
    rack.audition.mockResolvedValue();
    preview = new PatchAuditioner(rack);
  });
  afterEach(() => {
    preview.cancel();
    vi.useRealTimers();
  });
  it("coalesces rapid clicks, waits for loading, then releases the note", async () => {
    patches.forEach((p) => preview.request(p, 80, loaded, error));
    await vi.advanceTimersByTimeAsync(141);
    expect(rack.audition.mock.calls.map((c) => c[0].id)).toEqual([
      patches[2].id,
    ]);
    expect(loaded).toHaveBeenCalledWith(patches[2]);
    expect(rack.noteOn).toHaveBeenCalledWith(60, 80);
    await vi.advanceTimersByTimeAsync(850);
    expect(rack.noteOff).toHaveBeenCalledWith(60);
    expect(error).not.toHaveBeenCalled();
  });
  it("never plays an obsolete in-flight program and follows it with the latest selection", async () => {
    let complete!: () => void;
    rack.audition.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    preview.request(patches[0], 70, loaded, error);
    await vi.advanceTimersByTimeAsync(141);
    preview.request(patches[1], 85, loaded, error);
    preview.request(patches[2], 90, loaded, error);
    await vi.advanceTimersByTimeAsync(200);
    expect(rack.audition).toHaveBeenCalledTimes(1);
    complete();
    await vi.advanceTimersByTimeAsync(10);
    expect(rack.audition.mock.calls.map((c) => c[0].id)).toEqual([
      patches[0].id,
      patches[2].id,
    ]);
    expect(loaded).toHaveBeenCalledTimes(1);
    expect(loaded).toHaveBeenCalledWith(patches[2]);
    expect(rack.noteOn).toHaveBeenCalledExactlyOnceWith(60, 90);
  });
  it("waits for other MIDI work and cancels queued or held notes on demand", async () => {
    rack.state.busy = true;
    preview.request(patches[0], 80, loaded, error);
    await vi.advanceTimersByTimeAsync(500);
    expect(rack.audition).not.toHaveBeenCalled();
    preview.cancel();
    rack.state.busy = false;
    await vi.advanceTimersByTimeAsync(500);
    expect(rack.audition).not.toHaveBeenCalled();
    preview.request(patches[1], 80, loaded, error);
    await vi.advanceTimersByTimeAsync(141);
    preview.cancel();
    expect(rack.noteOff).toHaveBeenCalledWith(60);
  });
  it("does not play or mark a program loaded when the rack rejects it", async () => {
    rack.audition.mockRejectedValueOnce(new Error("Rack rejected buffer"));
    preview.request(patches[0], 80, loaded, error);
    await vi.advanceTimersByTimeAsync(141);
    expect(error).toHaveBeenCalledWith("Rack rejected buffer");
    expect(loaded).not.toHaveBeenCalled();
    expect(rack.noteOn).not.toHaveBeenCalled();
  });
});
