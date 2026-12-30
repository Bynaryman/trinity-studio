import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioMonitor, preferredInput, preferredOutput } from "./audio";

describe("Stereo audio capture and cleanup", () => {
  let monitor: AudioMonitor;
  const track = {
    stop: vi.fn(),
    onended: null as (() => void) | null,
    getSettings: () => ({ channelCount: 2, sampleRate: 48000 }),
  };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const media = {
    getUserMedia: vi.fn(),
    enumerateDevices: vi.fn(),
    addEventListener: vi.fn(),
  };
  const close = vi.fn(async () => {}),
    sink = vi.fn(async () => {}),
    connect = vi.fn();
  class Context {
    state = "running";
    currentTime = 1;
    sampleRate = 48000;
    destination = {};
    onstatechange = null;
    resume = async () => {};
    close = close;
    setSinkId = sink;
    createMediaStreamSource = () => ({ connect });
    createChannelSplitter = () => ({ connect });
    createChannelMerger = () => ({ connect });
    createAnalyser = () => ({
      connect,
      fftSize: 1024,
      getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.2),
    });
    createGain = () => ({
      connect,
      gain: { value: 0, setTargetAtTime: vi.fn() },
    });
  }
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { mediaDevices: media });
    vi.stubGlobal("AudioContext", Context);
    media.getUserMedia.mockResolvedValue(stream);
    monitor = new AudioMonitor();
  });
  afterEach(() => {
    monitor.stop();
    vi.unstubAllGlobals();
  });
  it("prefers physical Behringer 3–4 input and 1–2 output, never guesses another input", () => {
    const devices = [
      { id: "mic", name: "Microphone" },
      { id: "one", name: "IN 1-2 (BEHRINGER UMC 404HD)" },
      { id: "three", name: "IN 3-4 (BEHRINGER UMC 404HD)" },
      { id: "out", name: "OUT 1-2 (BEHRINGER UMC 404HD)" },
    ];
    expect(preferredInput(devices)).toBe("three");
    expect(preferredOutput(devices)).toBe("out");
    expect(preferredInput(devices.slice(0, 2))).toBe("");
  });
  it("opens only the selected stereo endpoint with voice processing off and closes capture on stop", async () => {
    await monitor.start("three", "out");
    expect(media.getUserMedia).toHaveBeenCalledWith({
      video: false,
      audio: {
        deviceId: { exact: "three" },
        channelCount: { exact: 2 },
        sampleRate: { ideal: 48000 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    expect(sink).toHaveBeenCalledWith("out");
    expect(monitor.state.active).toBe(true);
    expect(monitor.peaks()[0]).toBeCloseTo(0.2);
    monitor.stop();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(monitor.state.active).toBe(false);
    expect(monitor.peaks()).toEqual([]);
  });
  it("releases a late permission result after the user cancels", async () => {
    let complete!: (value: typeof stream) => void;
    media.getUserMedia.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const starting = monitor.start("three", "out");
    await Promise.resolve();
    monitor.stop();
    complete(stream);
    await starting;
    expect(track.stop).toHaveBeenCalledOnce();
    expect(monitor.state.active).toBe(false);
    expect(sink).not.toHaveBeenCalled();
  });
  it("releases input and reports failure instead of silently using another output", async () => {
    sink.mockRejectedValueOnce(new Error("Output unavailable"));
    await expect(monitor.start("three", "out")).rejects.toThrow(
      "Output unavailable",
    );
    expect(monitor.state.active).toBe(false);
    expect(track.stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });
});
