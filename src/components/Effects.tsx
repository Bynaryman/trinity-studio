import { useState } from "react";
import { Activity, ChevronRight, Waves } from "lucide-react";
import {
  FX_SLOTS,
  FX_TABLES,
  fxState,
  readFxField,
  selectFx,
  setFxEnabled,
  setFxField,
  type FxFamily,
} from "../lib/effects";
import { Panel, Knob } from "./Controls";
import { EFFECT_GLOBAL, setParameter } from "../lib/tr-rack";
export function Effects({
  data,
  onChange,
  onError,
}: {
  data: number[];
  onChange: (data: number[]) => void;
  onError: (message: string) => void;
}) {
  const [index, setIndex] = useState(0),
    state = fxState(data, index),
    slot = FX_SLOTS[index];
  return (
    <Panel
      title="Effect processors"
      kicker="02"
      className="full-width"
      aside={<span className="panel-pill">INSERT + MASTER</span>}
    >
      <div className="fx-chain">
        {FX_SLOTS.map((s, i) => {
          const st = fxState(data, i);
          return (
            <button
              key={i}
              className={`fx-slot ${i === index ? "active" : ""}`}
              onClick={() => setIndex(i)}
            >
              <span>{s.name.toUpperCase()}</span>
              {i < 3 ? <Waves size={21} /> : <Activity size={21} />}
              <b>
                {i < 3 && st.size === 0
                  ? "No effect"
                  : (st.algorithm?.name ?? "Unknown algorithm")}
              </b>
              <small>
                {i < 3 ? `SIZE ${[0, 1, 2, 4][st.size]}` : "MASTER"}
                <i className={st.enabled ? "enabled" : ""} />
              </small>
            </button>
          );
        })}
      </div>
      <div className="fx-editor">
        <div className="fx-title">
          <div>
            <span className="eyebrow">{slot.name.toUpperCase()}</span>
            <h3>
              {index < 3 && state.size === 0
                ? "No effect selected"
                : (state.algorithm?.name ?? "Unrecognized effect")}
            </h3>
          </div>
          <label className="fx-bypass">
            Enabled
            <button
              className={`switch ${state.enabled ? "on" : ""}`}
              role="switch"
              aria-label="Enable selected effect"
              aria-checked={state.enabled}
              disabled={index < 3 && state.size === 0}
              onClick={() =>
                onChange(setFxEnabled(data, index, !state.enabled))
              }
            >
              <span />
            </button>
          </label>
        </div>
        <label className="form-field">
          Algorithm
          <select
            aria-label="Effect algorithm"
            value={
              index < 3 && state.size === 0
                ? "off"
                : `${state.family}:${state.type}`
            }
            onChange={(e) => {
              try {
                const [family, type] = e.target.value.split(":");
                onChange(
                  selectFx(
                    data,
                    index,
                    family as FxFamily | "off",
                    Number(type ?? 0),
                  ),
                );
              } catch (error) {
                onError((error as Error).message);
              }
            }}
          >
            {index < 3 ? (
              <>
                <option value="off">None / bypass</option>
                {(["1", "2", "4"] as const).map((family) => (
                  <optgroup key={family} label={`Size ${family} effects`}>
                    {FX_TABLES[family].map((a, i) => (
                      <option key={`${family}:${i}`} value={`${family}:${i}`}>
                        {String(i).padStart(2, "0")} · {a.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </>
            ) : (
              FX_TABLES[state.family].map((a, i) => (
                <option key={i} value={`${state.family}:${i}`}>
                  {String(i).padStart(2, "0")} · {a.name}
                </option>
              ))
            )}
          </select>
        </label>
        {(index >= 3 || state.size > 0) && state.algorithm && (
          <>
            <div className="fx-parameters">
              {state.algorithm.fields
                .filter((f) => f.editable)
                .map((field) => {
                  const value = readFxField(data, slot.offset, field);
                  return (
                    <label className="fx-parameter" key={field.label}>
                      <span>
                        {field.label}
                        <small>
                          Native {field.min} … {field.max}
                        </small>
                      </span>
                      <input
                        type="range"
                        aria-label={`${field.label} effect slider`}
                        min={field.min}
                        max={field.max}
                        value={Math.max(field.min, Math.min(field.max, value))}
                        onChange={(e) =>
                          onChange(
                            setFxField(
                              data,
                              slot.offset,
                              field,
                              Number(e.target.value),
                            ),
                          )
                        }
                      />
                      <input
                        type="number"
                        aria-label={`${field.label} effect value`}
                        min={field.min}
                        max={field.max}
                        value={value}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (
                            Number.isInteger(n) &&
                            n >= field.min &&
                            n <= field.max
                          )
                            onChange(setFxField(data, slot.offset, field, n));
                        }}
                      />
                    </label>
                  );
                })}
            </div>
            {state.algorithm.fields.some((f) => !f.editable) && (
              <p className="fx-footnote">
                Some fields have inconsistent definitions in Korg’s published
                table. Their bytes are preserved and these fields are not
                exposed.
              </p>
            )}
          </>
        )}
        <div className="fx-footnote">
          <ChevronRight size={13} />
          <span>
            Effect edits are local until Send to buffer. Values use Korg’s
            encoded scale; physical units may differ. New algorithms start with
            neutral values—adjust wet/dry and output level to hear them.
          </span>
        </div>
      </div>
      <div className="panel-heading">
        <h3>Master returns & equalizer</h3>
      </div>
      <div className="knob-row">
        {EFFECT_GLOBAL.map((param) => (
          <Knob
            key={param.key}
            param={param}
            data={data}
            onChange={(p, v) => onChange(setParameter(data, p, v))}
          />
        ))}
      </div>
      <p className="panel-note">
        Master pan −1 is off. Equalizer values are half-decibel steps.
      </p>
    </Panel>
  );
}
