/** A deliberately simple sketch tone; never presented as emulation of TR-Rack PCM. */
class SketchSynth {
  private context: AudioContext | null = null;
  private voices = new Map<number, { osc: OscillatorNode; gain: GainNode }>();
  private pending = new Set<number>();
  private pedal = false;
  private deferred = new Set<number>();
  async on(note: number, velocity: number) {
    if (this.deferred.delete(note)) this.release(note);
    if (this.voices.has(note) || this.pending.has(note)) return;
    this.pending.add(note);
    this.context ??= new AudioContext();
    await this.context.resume();
    if (!this.pending.delete(note)) return;
    const ctx = this.context,
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = 440 * 2 ** ((note - 69) / 12);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(
      (velocity / 127) * 0.07,
      ctx.currentTime + 0.04,
    );
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    this.voices.set(note, { osc, gain });
  }
  off(note: number) {
    this.pending.delete(note);
    if (this.pedal) {
      this.deferred.add(note);
      return;
    }
    this.release(note);
  }
  sustain(down: boolean) {
    this.pedal = down;
    if (!down) {
      for (const note of this.deferred) this.release(note);
      this.deferred.clear();
    }
  }
  private release(note: number) {
    this.pending.delete(note);
    const voice = this.voices.get(note);
    if (!voice || !this.context) return;
    this.voices.delete(note);
    const now = this.context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, 0.06);
    voice.osc.stop(now + 0.4);
  }
  panic() {
    this.pedal = false;
    this.deferred.clear();
    this.pending.clear();
    for (const note of [...this.voices.keys()]) this.off(note);
  }
}
export const sketch = new SketchSynth();
