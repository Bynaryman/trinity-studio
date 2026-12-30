import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Headphones,
  LoaderCircle,
  Play,
  Settings2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  audioMonitor,
  peakDb,
  preferredInput,
  preferredOutput,
} from "../lib/audio";

function StereoMeters() {
  const [peaks, setPeaks] = useState([0, 0]);
  useEffect(() => {
    const timer = setInterval(() => setPeaks(audioMonitor.peaks()), 60);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="stereo-meters" aria-label="Stereo input meters">
      {[0, 1].map((channel) => {
        const peak = peaks[channel] ?? 0,
          db = peakDb(peak);
        return (
          <div key={channel} className={peak >= 0.98 ? "clipping" : ""}>
            <span>{channel === 0 ? "L" : "R"}</span>
            <div
              className="meter-track"
              role="meter"
              aria-label={`${channel === 0 ? "Left" : "Right"} input level`}
              aria-valuemin={-60}
              aria-valuemax={0}
              aria-valuenow={Math.min(0, Math.round(db))}
            >
              <i style={{ width: `${((db + 60) / 60) * 100}%` }} />
            </div>
            <output>
              {peak >= 0.98 ? "CLIP" : db <= -60 ? "−∞" : `${Math.round(db)}`}
            </output>
          </div>
        );
      })}
    </div>
  );
}

export function AudioMonitorBar({
  onSettings,
  autoPreview,
  onAutoPreview,
  onPreview,
  canPreview,
}: {
  onSettings: () => void;
  autoPreview: boolean;
  onAutoPreview: (enabled: boolean) => void;
  onPreview: () => void;
  canPreview: boolean;
}) {
  const state = useSyncExternalStore(
    audioMonitor.subscribe,
    () => audioMonitor.state,
  );
  const input = state.inputs.find((d) => d.id === state.inputId)?.name ?? "";
  return (
    <div className="audio-monitor-bar">
      <button
        className={`audio-status ${state.active ? "active" : ""}`}
        onClick={onSettings}
        title={input || "Choose your stereo line inputs"}
      >
        <Headphones size={17} />
        <span>
          <b>{state.active ? "AUDIO MONITOR" : "ENABLE AUDIO"}</b>
          <small>
            {state.active
              ? `${/in\s*3\s*[-–/]\s*4/i.test(input) ? "IN 3–4" : "Stereo input"} · ${state.sampleRate / 1000} kHz`
              : state.error
                ? "Audio needs attention"
                : "Stereo line input"}
          </small>
        </span>
        <span className={`status-dot ${state.active ? "" : "off"}`} />
      </button>
      <StereoMeters />
      <div className="monitor-volume">
        <button
          className={`icon-button ${state.muted ? "muted-audio" : ""}`}
          aria-label={
            state.muted ? "Unmute audio monitor" : "Mute audio monitor"
          }
          aria-pressed={state.muted}
          onClick={() => audioMonitor.setMuted(!state.muted)}
        >
          {state.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <input
          aria-label="Audio monitor volume"
          type="range"
          min="0"
          max="100"
          value={Math.round(state.volume * 100)}
          onChange={(e) => audioMonitor.setVolume(Number(e.target.value) / 100)}
        />
        <output>{Math.round(state.volume * 100)}%</output>
      </div>
      <div className="preview-controls">
        <label title="Load the selected program into the temporary buffer and play a short C4 note">
          <input
            type="checkbox"
            checked={autoPreview}
            onChange={(e) => onAutoPreview(e.target.checked)}
          />
          Preview on select
        </label>
        <button
          className="preview-button"
          onClick={onPreview}
          disabled={!canPreview}
        >
          <Play size={13} fill="currentColor" />
          Preview sound
        </button>
        <button
          className="icon-button"
          aria-label="Audio settings"
          onClick={onSettings}
        >
          <Settings2 size={16} />
        </button>
      </div>
    </div>
  );
}

export function AudioSettings({ onStarted }: { onStarted: () => void }) {
  const state = useSyncExternalStore(
    audioMonitor.subscribe,
    () => audioMonitor.state,
  );
  const [input, setInput] = useState(
    state.inputId || preferredInput(state.inputs),
  );
  const [output, setOutput] = useState(
    state.outputId || preferredOutput(state.outputs),
  );
  const [discovering, setDiscovering] = useState(false);
  const discover = async () => {
    setDiscovering(true);
    try {
      await audioMonitor.discover();
      setInput((current) =>
        audioMonitor.state.inputs.some((d) => d.id === current)
          ? current
          : preferredInput(audioMonitor.state.inputs),
      );
      setOutput((current) =>
        audioMonitor.state.outputs.some((d) => d.id === current)
          ? current
          : preferredOutput(audioMonitor.state.outputs),
      );
    } catch {
      /* Display the monitor's error below. */
    } finally {
      setDiscovering(false);
    }
  };
  const start = async () => {
    try {
      await audioMonitor.start(input, output);
      if (audioMonitor.state.active) onStarted();
    } catch {
      /* Display the monitor's error below. */
    }
  };
  return (
    <>
      <div className="audio-route">
        <span>
          TR-RACK<small>L / R outputs</small>
        </span>
        <i>→</i>
        <span>
          AUDIO INTERFACE<small>Stereo line inputs</small>
        </span>
        <i>→</i>
        <span>
          <Headphones size={21} />
          <small>Your listening output</small>
        </span>
      </div>
      <p className="modal-copy">
        Hear the real rack through the app. Select the{" "}
        <strong>stereo line inputs connected to your rack</strong>, then your
        headphones or speakers. For a UMC404HD wired to inputs 3–4, choose IN
        3–4. Browser “microphone” permission also covers line inputs. Audio
        stays live on this computer; nothing is recorded.
      </p>
      <button
        className="button wide"
        onClick={() => {
          void discover();
        }}
        disabled={discovering || state.busy}
      >
        {discovering ? (
          <LoaderCircle className="spin" size={15} />
        ) : (
          <Headphones size={15} />
        )}{" "}
        {state.inputs.length ? "Refresh audio devices" : "Enable audio access"}
      </button>
      {!!state.inputs.length && (
        <>
          <label className="form-field">
            Audio input
            <select
              aria-label="Audio input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={state.busy}
            >
              <option value="">Choose a stereo input…</option>
              {state.inputs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <span>
              Choose a stereo endpoint containing your two connected inputs as
              left and right.
            </span>
          </label>
          <label className="form-field">
            Listening output
            <select
              aria-label="Listening output"
              value={output}
              onChange={(e) => setOutput(e.target.value)}
              disabled={state.busy}
            >
              <option value="">System default output</option>
              {state.outputs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button primary wide"
            disabled={!input || state.busy || discovering}
            onClick={() => {
              void start();
            }}
          >
            {state.busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Headphones size={16} />
            )}{" "}
            {state.busy
              ? "Opening stereo input…"
              : state.active
                ? "Apply audio routing"
                : "Start monitoring"}
          </button>
        </>
      )}
      {(state.active || state.busy) && (
        <button className="button wide" onClick={() => audioMonitor.stop()}>
          Stop monitoring
        </button>
      )}
      {state.error && (
        <p className="notice error" role="alert">
          {state.error}
        </p>
      )}
      <p className="fineprint">
        Use your interface’s playback mix when listening through the app to
        avoid hearing both direct and software monitoring. Meters show the input
        before the app’s volume control.
      </p>
    </>
  );
}
