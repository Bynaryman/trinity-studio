export type AudioDevice = { id: string; name: string };
export type AudioState = {
  inputs: AudioDevice[];
  outputs: AudioDevice[];
  inputId: string;
  outputId: string;
  active: boolean;
  busy: boolean;
  error: string;
  volume: number;
  muted: boolean;
  sampleRate: number;
  channels: number;
};

export function preferredInput(devices: AudioDevice[]) {
  return (
    devices.find(
      (d) =>
        /behringer|umc\s?404/i.test(d.name) &&
        /in\s*3\s*[-–/]\s*4/i.test(d.name),
    )?.id ?? ""
  );
}
export function preferredOutput(devices: AudioDevice[]) {
  return (
    devices.find(
      (d) =>
        /behringer|umc\s?404/i.test(d.name) &&
        /out\s*1\s*[-–/]\s*2/i.test(d.name),
    )?.id ?? ""
  );
}
export const peakDb = (peak: number) =>
  Math.max(-60, 20 * Math.log10(Math.max(peak, 0.001)));

/** Routes the explicitly selected stereo endpoint. Nothing is recorded or uploaded. */
export class AudioMonitor {
  state: AudioState = {
    inputs: [],
    outputs: [],
    inputId: "",
    outputId: "",
    active: false,
    busy: false,
    error: "",
    volume: 0.5,
    muted: false,
    sampleRate: 0,
    channels: 0,
  };
  private listeners = new Set<() => void>();
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private gain: GainNode | null = null;
  private meters: AnalyserNode[] = [];
  private samples = new Float32Array(1024);
  private generation = 0;
  private watching = false;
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
  private async enumerate() {
    if (!navigator.mediaDevices)
      throw new Error(
        "Audio input needs a browser with Web Audio support, on HTTPS or localhost.",
      );
    const devices = await navigator.mediaDevices.enumerateDevices();
    this.state.inputs = devices
      .filter(
        (d) =>
          d.kind === "audioinput" &&
          !["default", "communications"].includes(d.deviceId),
      )
      .map((d) => ({ id: d.deviceId, name: d.label || "Audio input" }));
    this.state.outputs = devices
      .filter(
        (d) =>
          d.kind === "audiooutput" &&
          !["default", "communications"].includes(d.deviceId),
      )
      .map((d) => ({ id: d.deviceId, name: d.label || "Audio output" }));
    this.emit();
    return devices;
  }
  async discover() {
    this.state.error = "";
    this.emit();
    try {
      const devices = await this.enumerate();
      if (!devices.some((d) => d.kind === "audioinput" && d.label)) {
        // Browser permission is named “microphone”, including line inputs. Never monitor this temporary stream.
        const permission = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
        permission.getTracks().forEach((t) => t.stop());
        await this.enumerate();
      }
      if (!this.watching) {
        navigator.mediaDevices.addEventListener(
          "devicechange",
          this.deviceChange,
        );
        this.watching = true;
      }
    } catch (e) {
      this.state.error = this.message(e);
      this.emit();
      throw new Error(this.state.error);
    }
  }
  private deviceChange = () => {
    void this.enumerate()
      .then(() => {
        if (
          this.state.active &&
          (!this.state.inputs.some((d) => d.id === this.state.inputId) ||
            (this.state.outputId &&
              !this.state.outputs.some((d) => d.id === this.state.outputId)))
        ) {
          this.stop();
          this.state.error =
            "The selected audio device disconnected. Reconnect it and start monitoring again.";
          this.emit();
        }
      })
      .catch(() => {
        this.stop();
        this.state.error = "Audio devices are unavailable.";
        this.emit();
      });
  };
  private message(e: unknown) {
    const error = e as Error;
    if (error.name === "NotAllowedError")
      return "Allow microphone / audio access for this app in the browser, then try again.";
    if (error.name === "NotReadableError")
      return "The audio interface could not open. Close any application using it exclusively, then try again.";
    if (error.name === "OverconstrainedError")
      return "This input did not provide stereo audio. Choose a stereo line-input endpoint on your audio interface.";
    return error.message || "Audio monitoring could not start.";
  }
  async start(inputId: string, outputId: string) {
    if (!inputId)
      throw new Error("Choose the audio input connected to your rack first.");
    this.stop();
    const generation = ++this.generation;
    this.state = { ...this.state, busy: true, error: "", inputId, outputId };
    this.emit();
    try {
      const ctx = new AudioContext({
        latencyHint: "interactive",
      }) as AudioContext & { setSinkId?: (id: string) => Promise<void> };
      this.context = ctx;
      await ctx.resume();
      if (generation !== this.generation) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          deviceId: { exact: inputId },
          channelCount: { exact: 2 },
          sampleRate: { ideal: 48000 },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      const track = stream.getAudioTracks()[0],
        settings = track.getSettings();
      if (settings.channelCount !== 2)
        throw new Error(
          "The selected endpoint did not return two channels. Select Behringer IN 3–4.",
        );
      if (outputId) {
        if (typeof ctx.setSinkId !== "function")
          throw new Error(
            "This browser cannot select audio outputs. Choose System default output or use current Edge / Chrome.",
          );
        await ctx.setSinkId(outputId);
      }
      // Changing the Windows playback endpoint may suspend the context while it reopens.
      await ctx.resume();
      if (generation !== this.generation) return;
      const source = ctx.createMediaStreamSource(stream),
        splitter = ctx.createChannelSplitter(2),
        merger = ctx.createChannelMerger(2);
      source.connect(splitter);
      this.meters = [0, 1].map((channel) => {
        const meter = ctx.createAnalyser();
        meter.fftSize = 1024;
        splitter.connect(meter, channel);
        meter.connect(merger, 0, channel);
        return meter;
      });
      this.gain = ctx.createGain();
      this.gain.gain.value = this.state.muted ? 0 : this.state.volume;
      merger.connect(this.gain);
      this.gain.connect(ctx.destination);
      if (ctx.state !== "running")
        throw new Error(
          "Audio is paused by the browser. Click Start monitoring to resume.",
        );
      this.state = {
        ...this.state,
        active: true,
        busy: false,
        channels: settings.channelCount,
        sampleRate: settings.sampleRate ?? ctx.sampleRate,
      };
      track.onended = () => {
        if (generation !== this.generation) return;
        this.stop();
        this.state.error =
          "Audio input stopped. Reconnect your interface and start monitoring again.";
        this.emit();
      };
      ctx.onstatechange = () => {
        if (generation === this.generation && ctx.state !== "running") {
          this.stop();
          this.state.error =
            "Audio was interrupted. Start monitoring to resume.";
          this.emit();
        }
      };
      this.emit();
    } catch (e) {
      if (generation !== this.generation) return;
      this.stop();
      this.state.error = this.message(e);
      this.emit();
      throw new Error(this.state.error);
    }
  }
  stop() {
    this.generation++;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      this.stream = null;
    }
    if (this.context) {
      this.context.onstatechange = null;
      void this.context.close().catch(() => {});
      this.context = null;
    }
    this.gain = null;
    this.meters = [];
    this.state = {
      ...this.state,
      active: false,
      busy: false,
      sampleRate: 0,
      channels: 0,
    };
    this.emit();
  }
  setVolume(volume: number) {
    this.state.volume = Math.min(1, Math.max(0, volume));
    this.applyGain();
  }
  setMuted(muted: boolean) {
    this.state.muted = muted;
    this.applyGain();
  }
  private applyGain() {
    if (this.gain && this.context)
      this.gain.gain.setTargetAtTime(
        this.state.muted ? 0 : this.state.volume,
        this.context.currentTime,
        0.015,
      );
    this.emit();
  }
  peaks(): number[] {
    return this.meters.map((meter) => {
      meter.getFloatTimeDomainData(this.samples);
      let peak = 0;
      for (const value of this.samples) peak = Math.max(peak, Math.abs(value));
      return peak;
    });
  }
}
export const audioMonitor = new AudioMonitor();
