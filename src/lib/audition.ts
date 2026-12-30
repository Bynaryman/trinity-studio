import type { RackMidi } from "./midi";
import type { Patch } from "./tr-rack";

type Request = {
  patch: Patch;
  note: number;
  velocity: number;
  generation: number;
  loaded: (patch: Patch) => void;
  error: (message: string) => void;
};
/** Serializes rapid browsing; only the latest selection may play a preview note. */
export class PatchAuditioner {
  private pending: Request | null = null;
  private generation = 0;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private noteTimer: ReturnType<typeof setTimeout> | undefined;
  private note: number | null = null;
  constructor(
    private rack: Pick<RackMidi, "state" | "audition" | "noteOn" | "noteOff">,
  ) {}
  request(
    patch: Patch,
    velocity: number,
    loaded: Request["loaded"],
    error: Request["error"],
  ) {
    this.cancel();
    this.pending = {
      patch,
      note: 60,
      velocity,
      generation: this.generation,
      loaded,
      error,
    };
    this.timer = setTimeout(() => {
      void this.flush();
    }, 140);
  }
  stopNote() {
    clearTimeout(this.noteTimer);
    if (this.note !== null) this.rack.noteOff(this.note);
    this.note = null;
  }
  cancel() {
    this.generation++;
    this.pending = null;
    clearTimeout(this.timer);
    this.stopNote();
  }
  private async flush() {
    if (this.running || !this.pending) return;
    if (this.rack.state.busy) {
      this.timer = setTimeout(() => {
        void this.flush();
      }, 80);
      return;
    }
    const request = this.pending;
    this.pending = null;
    if (!this.rack.state.connected) {
      request.error("Connect your TR-Rack to preview sounds.");
      return;
    }
    this.running = true;
    try {
      await this.rack.audition(request.patch);
      if (request.generation !== this.generation) return;
      request.loaded(request.patch);
      this.rack.noteOn(request.note, request.velocity);
      this.note = request.note;
      this.noteTimer = setTimeout(() => this.stopNote(), 850);
    } catch (e) {
      if (request.generation === this.generation)
        request.error((e as Error).message);
    } finally {
      this.running = false;
      if (this.pending)
        this.timer = setTimeout(() => {
          void this.flush();
        }, 0);
    }
  }
}
