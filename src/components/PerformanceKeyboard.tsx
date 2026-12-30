import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Headphones, Keyboard } from "lucide-react";
import { KEY_CODES, noteName, performance } from "../lib/performance";

type Props = {
  connected: boolean;
  velocity: number;
  onVelocity: (v: number) => void;
  sketchOn: boolean;
  onSketch: () => void;
  beforePlay: () => void;
  onError: (message: string) => void;
  voiceMode: string;
  hold: boolean;
  onVoiceMode: (v: number) => void;
  onHold: () => void;
};
export function PerformanceKeyboard(props: Props) {
  const [octave, setOctave] = useState(3),
    [enabled, setEnabled] = useState(true);
  const [layout, setLayout] = useState(() =>
    navigator.language.startsWith("fr") ? "azerty" : "qwerty",
  );
  const state = useSyncExternalStore(
    performance.subscribe,
    () => performance.state,
  );
  const latest = useRef({ ...props, octave, enabled });
  latest.current = { ...props, octave, enabled };
  const latch = useRef(false);
  const start = (source: string, note: number) => {
    const p = latest.current;
    p.beforePlay();
    try {
      if (!performance.press(source, note, p.velocity))
        p.onError(
          "Connect your rack, or enable Test tone to try the keyboard.",
        );
    } catch (e) {
      p.onError((e as Error).message);
    }
  };
  const startRef = useRef(start);
  startRef.current = start;
  useEffect(() => {
    const editing = (e: KeyboardEvent) =>
      document.querySelector("dialog[open]") ||
      (e.target as HTMLElement)?.closest(
        "input,select,textarea,[contenteditable=true]",
      );
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || editing(e)) return;
      if (e.repeat) {
        if (
          latest.current.enabled &&
          (e.code === "Space" ||
            e.code === "KeyZ" ||
            e.code === "KeyX" ||
            KEY_CODES.includes(e.code))
        )
          e.preventDefault();
        return;
      }
      if (e.code === "Escape") {
        performance.panic();
        latch.current = false;
        latest.current.beforePlay();
        return;
      }
      if (!latest.current.enabled) return;
      if (e.code === "Space") {
        e.preventDefault();
        performance.pedal("space", true);
        return;
      }
      if (e.code === "KeyZ" || e.code === "KeyX") {
        e.preventDefault();
        setOctave((v) =>
          Math.max(0, Math.min(6, v + (e.code === "KeyZ" ? -1 : 1))),
        );
        return;
      }
      const index = KEY_CODES.indexOf(e.code);
      if (index < 0) return;
      e.preventDefault();
      startRef.current(
        `key:${e.code}`,
        12 * (latest.current.octave + 1) + index,
      );
    };
    const up = (e: KeyboardEvent) => {
      // Always release by physical key, even after focus, modifiers or octave changed.
      performance.release(`key:${e.code}`);
      if (e.code === "Space") performance.pedal("space", false);
    };
    const release = () => {
      performance.releaseAll();
      latch.current = false;
      latest.current.beforePlay();
    };
    const hidden = () => {
      if (document.hidden) release();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", release);
    return () => {
      release();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", release);
    };
  }, []);
  useEffect(() => {
    performance.panic();
    latch.current = false;
  }, [props.connected, props.sketchOn]);
  const labels =
    layout === "azerty"
      ? [
          "Q",
          "Z",
          "S",
          "E",
          "D",
          "F",
          "T",
          "G",
          "Y",
          "H",
          "U",
          "J",
          "K",
          "O",
          "L",
          "P",
          "M",
        ]
      : [
          "A",
          "W",
          "S",
          "E",
          "D",
          "F",
          "T",
          "G",
          "Y",
          "H",
          "U",
          "J",
          "K",
          "O",
          "L",
          "P",
          ";",
        ];
  return (
    <>
      <div className="keyboard-toolbar">
        <span>
          <Keyboard size={16} />
          <b>PLAY</b>
          <span className="keyboard-destination">
            {props.connected
              ? `Rack · ${props.voiceMode}${props.hold ? " · Hold on" : ""}`
              : props.sketchOn
                ? "Test tone · not TR-Rack audio"
                : "Connect your rack or try Test tone"}
          </span>
        </span>
        <div className="performance-tools">
          <select
            aria-label="Program voice mode"
            value={props.voiceMode === "Polyphonic" ? "0" : "1"}
            onChange={(e) => props.onVoiceMode(Number(e.target.value))}
          >
            <option value="0">Polyphonic</option>
            <option value="1">Monophonic</option>
          </select>
          {props.hold && (
            <button
              className="performance-toggle on"
              title="Program Hold ignores note releases. Switch off to hear release tails."
              onClick={props.onHold}
            >
              Turn program Hold off
            </button>
          )}
          <button
            className={`performance-toggle ${enabled ? "on" : ""}`}
            aria-pressed={enabled}
            onClick={() => {
              performance.releaseAll();
              latch.current = false;
              setEnabled((v) => !v);
            }}
          >
            Computer keys {enabled ? "on" : "off"}
          </button>
          <select
            aria-label="Computer keyboard layout"
            value={layout}
            onChange={(e) => setLayout(e.target.value)}
          >
            <option value="qwerty">QWERTY</option>
            <option value="azerty">AZERTY</option>
          </select>
          <label>
            Velocity{" "}
            <input
              aria-label="Keyboard velocity"
              type="range"
              min="1"
              max="127"
              value={props.velocity}
              onChange={(e) => props.onVelocity(Number(e.target.value))}
            />
            <b>{props.velocity}</b>
          </label>
          <button
            className={`performance-toggle ${state.pedal ? "on" : ""}`}
            aria-label="Sustain pedal"
            aria-pressed={state.pedal}
            title="Hold Space for momentary sustain, or click to latch"
            onClick={() => {
              latch.current = !latch.current;
              performance.pedal("latch", latch.current);
            }}
          >
            Sustain / Space
          </button>
          <button
            className="text-button"
            onClick={() => {
              props.beforePlay();
              performance.panic();
              latch.current = false;
            }}
          >
            Panic
          </button>
        </div>
      </div>
      <div className="keyboard-main">
        <div className="octave-controls">
          <span>OCTAVE</span>
          <div>
            <button
              aria-label="Octave down"
              disabled={octave <= 0}
              onClick={() => setOctave((v) => v - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <b>{octave}</b>
            <button
              aria-label="Octave up"
              disabled={octave >= 6}
              onClick={() => setOctave((v) => v + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <button
            className={`sketch-toggle ${props.sketchOn ? "on" : ""}`}
            aria-pressed={props.sketchOn}
            disabled={props.connected}
            onClick={props.onSketch}
          >
            <Headphones size={12} />
            {props.sketchOn ? "Test tone on" : "Test tone"}
          </button>
        </div>
        <div className="piano" aria-label="Polyphonic piano">
          {Array.from({ length: 36 }, (_, i) => {
            const semitone = i % 12,
              black = [1, 3, 6, 8, 10].includes(semitone),
              note = 12 * (octave + 1) + i;
            const whiteBefore =
              Math.floor(i / 12) * 7 +
              [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6][semitone];
            return (
              <button
                key={i}
                data-midi-note={note}
                className={`piano-key ${black ? "black" : "white"} ${
                  state.held.includes(note) ? "pressed" : ""
                } ${state.sustained.includes(note) ? "sustained" : ""}`}
                style={
                  black
                    ? { left: `${(whiteBefore / 21) * 100 - 1.35}%` }
                    : undefined
                }
                aria-label={`Note ${
                  [
                    "C",
                    "C sharp",
                    "D",
                    "D sharp",
                    "E",
                    "F",
                    "F sharp",
                    "G",
                    "G sharp",
                    "A",
                    "A sharp",
                    "B",
                  ][semitone]
                }${octave + Math.floor(i / 12)}`}
                aria-pressed={state.held.includes(note)}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  start(`pointer:${e.pointerId}`, note);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const key = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest<HTMLElement>("[data-midi-note]");
                  if (key && e.currentTarget.parentElement?.contains(key))
                    start(
                      `pointer:${e.pointerId}`,
                      Number(key.dataset.midiNote),
                    );
                  else performance.release(`pointer:${e.pointerId}`);
                }}
                onPointerUp={(e) =>
                  performance.release(`pointer:${e.pointerId}`)
                }
                onPointerCancel={(e) =>
                  performance.release(`pointer:${e.pointerId}`)
                }
                onLostPointerCapture={(e) =>
                  performance.release(`pointer:${e.pointerId}`)
                }
                onKeyDown={(e) => {
                  if (
                    !e.repeat &&
                    (e.code === "Enter" || (!enabled && e.code === "Space"))
                  ) {
                    e.preventDefault();
                    start(`button:${e.code}`, note);
                  }
                }}
                onKeyUp={(e) => performance.release(`button:${e.code}`)}
                onBlur={() => {
                  performance.release("button:Space");
                  performance.release("button:Enter");
                }}
              >
                {i < labels.length && <kbd>{labels[i]}</kbd>}
                {!black && semitone === 0 && (
                  <span>C{octave + Math.floor(i / 12)}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="performance-status">
        <span>
          {state.held.length
            ? `${state.held.map(noteName).join(" + ")} · ${
                state.held.length
              } held`
            : state.last}
          {state.sustained.length
            ? ` · ${state.sustained.length} sustained`
            : ""}
        </span>
        <span>
          Hold keys for chords · release to hear the envelope tail ·{" "}
          {layout === "azerty" ? "W/X" : "Z/X"} octave · Esc panic
        </span>
      </div>
    </>
  );
}
