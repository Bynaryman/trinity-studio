import { useId, useRef, type ReactNode } from "react";
import { Activity } from "lucide-react";
import { ResizablePanel } from "./WorkspaceLayout";
import { LFO_WAVES, readParameter, type Parameter } from "../lib/tr-rack";
type ControlProps = {
  param: Parameter;
  data: number[];
  onChange: (p: Parameter, v: number) => void;
};
export function Knob({ param, data, onChange }: ControlProps) {
  const value = readParameter(data, param),
    fraction = Math.max(
      0,
      Math.min(1, (value - param.min) / (param.max - param.min)),
    ),
    drag = useRef<{ y: number; v: number } | null>(null);
  return (
    <div className="knob-control">
      <div
        className="knob"
        role="slider"
        aria-label={param.label}
        aria-valuemin={param.min}
        aria-valuemax={param.max}
        aria-valuenow={value}
        tabIndex={0}
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, v: value };
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.focus();
        }}
        onPointerMove={(e) => {
          if (drag.current)
            onChange(
              param,
              Math.min(
                param.max,
                Math.max(
                  param.min,
                  Math.round(
                    drag.current.v +
                      ((drag.current.y - e.clientY) * (param.max - param.min)) /
                        (e.shiftKey ? 700 : 150),
                  ),
                ),
              ),
            );
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onKeyDown={(e) => {
          let next = value;
          if (["ArrowUp", "ArrowRight"].includes(e.key))
            next += e.shiftKey ? 10 : 1;
          else if (["ArrowDown", "ArrowLeft"].includes(e.key))
            next -= e.shiftKey ? 10 : 1;
          else if (e.key === "Home") next = param.min;
          else if (e.key === "End") next = param.max;
          else return;
          e.preventDefault();
          onChange(param, Math.max(param.min, Math.min(param.max, next)));
        }}
      >
        <svg viewBox="0 0 76 76" aria-hidden="true">
          <circle
            className="knob-track"
            cx="38"
            cy="38"
            r="32"
            pathLength="100"
            strokeDasharray="75 25"
            transform="rotate(135 38 38)"
          />
          <circle
            className="knob-progress"
            cx="38"
            cy="38"
            r="32"
            pathLength="100"
            strokeDasharray={`${fraction * 75} 100`}
            transform="rotate(135 38 38)"
          />
        </svg>
        <div className="knob-body">
          <i style={{ transform: `rotate(${-135 + fraction * 270}deg)` }} />
        </div>
      </div>
      <span className="knob-label">{param.label}</span>
      <div className="knob-value">
        <input
          aria-label={`${param.label} value`}
          type="number"
          min={param.min}
          max={param.max}
          value={value}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isInteger(n) && n >= param.min && n <= param.max)
              onChange(param, n);
          }}
        />
        {param.unit && <small>{param.unit}</small>}
      </div>
    </div>
  );
}
export function SelectControl({
  param,
  data,
  onChange,
  options,
}: ControlProps & { options?: string[] }) {
  const labels = options ?? param.options;
  return (
    <label className="select-control">
      <span>{param.label}</span>
      <select
        value={readParameter(data, param)}
        onChange={(e) => onChange(param, Number(e.target.value))}
      >
        {Array.from(
          { length: param.max - param.min + 1 },
          (_, i) => i + param.min,
        ).map((v) => (
          <option key={v} value={v}>
            {labels?.[v] ?? `${v.toString().padStart(3, "0")}`}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Panel({
  title,
  kicker,
  children,
  aside,
  className = "",
}: {
  title: string;
  kicker?: string;
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <ResizablePanel title={title} className={className}>
      <header className="panel-heading">
        <div>
          {kicker && <span className="panel-index">{kicker}</span>}
          <h3>{title}</h3>
        </div>
        {aside ?? <Activity size={15} />}
      </header>
      {children}
    </ResizablePanel>
  );
}
export function Waveform({ wave = 0 }: { wave?: number }) {
  // Schematic LFO shapes, never presented as sampled PCM or incoming audio.
  const label = LFO_WAVES[wave] ?? "LFO";
  const d = Array.from({ length: 240 }, (_, i) => {
    const phase = (i / 80 + (wave < 4 ? wave * 0.25 : (wave % 2) * 0.5)) % 1;
    let v = 0;
    if (wave < 4) v = 1 - 4 * Math.abs(phase - 0.5);
    else if (wave < 6) v = phase * 2 - 1;
    else if (wave < 8) v = 1 - phase * 2;
    else if (wave < 10) v = phase < 0.5 ? 1 : -1;
    else if (wave < 12) v = Math.sin(phase * Math.PI * 2);
    else if (wave === 12)
      v = Math.sin(phase * Math.PI * 2) * Math.exp(-phase * 3);
    else v = Math.sin(Math.floor(i / 24) * 73.13) * 0.8;
    return `${i ? "L" : "M"}${i * 2} ${48 - v * 30}`;
  }).join(" ");
  return (
    <svg
      className="waveform"
      viewBox="0 0 480 96"
      preserveAspectRatio="none"
      aria-label={`${label} LFO schematic`}
    >
      <path d="M0 48H480" stroke="currentColor" opacity=".2" />
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
export function FilterGraph({
  cutoff,
  resonance,
  type = 0,
}: {
  cutoff: number;
  resonance: number;
  type?: number;
}) {
  const id = useId().replace(/:/g, "");
  const x = 55 + cutoff * 3.1,
    peak = 55 - resonance * 0.8;
  let d = `M0 60H${x - 35} Q${x - 8} 60 ${x} ${peak} C${x + 15} ${peak} ${
    x + 24
  } 123 ${x + 70} 146 H500`;
  if (type === 1)
    d = `M0 146H${Math.max(0, x - 80)} C${x - 30} 146 ${
      x - 18
    } ${peak} ${x} ${peak} Q${x + 16} 60 ${x + 50} 60H500`;
  if (type === 2)
    d = `M0 146H${x - 70} Q${x - 30} 146 ${x} ${peak} Q${x + 30} 146 ${
      x + 70
    } 146H500`;
  if (type === 3)
    d = `M0 55H${x - 75} Q${x - 30} 55 ${x} 146 Q${x + 30} 55 ${x + 75} 55H500`;
  return (
    <div className="graph">
      <svg
        viewBox="0 0 500 160"
        preserveAspectRatio="none"
        aria-label="Illustrative filter response"
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#78b8ff" stopOpacity=".23" />
            <stop offset="1" stopColor="#78b8ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[40, 80, 120].map((y) => (
          <path key={y} d={`M0 ${y}H500`} className="gridline" />
        ))}
        {[50, 150, 250, 350, 450].map((x) => (
          <path key={x} d={`M${x} 0V160`} className="gridline" />
        ))}
        <path d={`${d}V160H0Z`} fill={`url(#${id})`} />
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx={x} cy={peak} r="4" fill="currentColor" />
      </svg>
      <div className="graph-axis">
        <span>LOW</span>
        <span>FILTER RESPONSE · SCHEMATIC</span>
        <span>HIGH</span>
      </div>
    </div>
  );
}
export function Envelope({
  params,
  data,
  onChange,
  kind = "amp",
}: {
  params: Parameter[];
  data: number[];
  onChange: ControlProps["onChange"];
  kind?: "amp" | "filter" | "pitch";
}) {
  const id = useId().replace(/:/g, "");
  const prefix = kind === "filter" ? "filter" : kind === "pitch" ? "pitch" : "";
  const get = (key: string) => params.find((p) => p.key === key)!;
  const val = (key: string) => readParameter(data, get(key));
  const keys =
    kind === "amp"
      ? [
          "ampStart",
          "attack",
          "ampPeak",
          "decay",
          "ampBreak",
          "slope",
          "sustain",
          "release",
        ]
      : kind === "filter"
        ? [
            "filterStart",
            "filterAttack",
            "filterPeak",
            "filterDecay",
            "filterBreak",
            "filterSlope",
            "filterSustain",
            "filterRelease",
            "filterEnd",
          ]
        : [
            "pitchStart",
            "pitchAttack",
            "pitchPeak",
            "pitchDecay",
            "pitchRelease",
            "pitchEnd",
          ];
  const levelY = (v: number) =>
    kind === "amp" ? 147 - v * 1.22 : 82 - v * 0.64;
  const attack = val(kind === "amp" ? "attack" : `${prefix}Attack`),
    decay = val(kind === "amp" ? "decay" : `${prefix}Decay`),
    release = val(kind === "amp" ? "release" : `${prefix}Release`);
  const start = val(kind === "amp" ? "ampStart" : `${prefix}Start`),
    peak = val(kind === "amp" ? "ampPeak" : `${prefix}Peak`);
  const breakVal =
    kind === "pitch" ? 0 : val(kind === "amp" ? "ampBreak" : "filterBreak");
  const sustain =
    kind === "pitch" ? 0 : val(kind === "amp" ? "sustain" : "filterSustain");
  const slope =
    kind === "pitch" ? 25 : val(kind === "amp" ? "slope" : "filterSlope");
  const points = [
    { x: 18, y: levelY(start), key: keys[0] },
    { x: 70 + attack * 0.7, y: levelY(peak), key: keys[2] },
    {
      x: 185 + decay * 0.6,
      y: levelY(breakVal),
      key:
        kind === "amp" ? "ampBreak" : kind === "filter" ? "filterBreak" : null,
    },
    {
      x: 290 + slope * 0.5,
      y: levelY(sustain),
      key:
        kind === "amp" ? "sustain" : kind === "filter" ? "filterSustain" : null,
    },
    { x: 408, y: levelY(sustain), key: null },
    {
      x: 450 + release * 0.7,
      y: levelY(kind === "amp" ? 0 : val(`${prefix}End`)),
      key: kind === "amp" ? null : `${prefix}End`,
    },
  ];
  const timeHandles = [
    {
      key: kind === "amp" ? "attack" : `${prefix}Attack`,
      base: 70,
      scale: 0.7,
      point: 1,
    },
    {
      key: kind === "amp" ? "decay" : `${prefix}Decay`,
      base: 185,
      scale: 0.6,
      point: 2,
    },
    ...(kind === "pitch"
      ? []
      : [
          {
            key: kind === "amp" ? "slope" : "filterSlope",
            base: 290,
            scale: 0.5,
            point: 3,
          },
        ]),
    {
      key: kind === "amp" ? "release" : `${prefix}Release`,
      base: 450,
      scale: 0.7,
      point: 5,
    },
  ];
  const keyboardValue = (e: React.KeyboardEvent, param: Parameter) => {
    const value = readParameter(data, param),
      step = e.shiftKey ? 10 : 1;
    const next =
      e.key === "Home"
        ? param.min
        : e.key === "End"
          ? param.max
          : ["ArrowUp", "ArrowRight"].includes(e.key)
            ? value + step
            : ["ArrowDown", "ArrowLeft"].includes(e.key)
              ? value - step
              : null;
    if (next === null) return;
    e.preventDefault();
    onChange(param, Math.max(param.min, Math.min(param.max, next)));
  };
  const path = points.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
  return (
    <>
      <div className={`graph envelope ${kind}`}>
        <div className="envelope-label">
          {kind === "amp" ? "AMPLITUDE" : kind.toUpperCase()} / TIME{" "}
          <span>Points: level · squares: time</span>
        </div>
        <svg
          viewBox="0 0 540 175"
          preserveAspectRatio="none"
          aria-label={`${kind} envelope graph`}
        >
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".20" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[30, 65, 100, 135].map((y) => (
            <path key={y} d={`M0 ${y}H540`} className="gridline" />
          ))}
          {[75, 175, 275, 375, 475].map((x) => (
            <path key={x} d={`M${x} 0V175`} className="gridline" />
          ))}
          <path d={`${path}V175H18Z`} fill={`url(#${id})`} />
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M408 0V175"
            stroke="currentColor"
            strokeDasharray="3 4"
            opacity=".35"
          />
          {points
            .filter((p) => p.key)
            .map((point) => (
              <circle
                key={point.key}
                cx={point.x}
                cy={point.y}
                r="5"
                fill="currentColor"
                className="envelope-node"
                role="slider"
                tabIndex={0}
                aria-label={`${kind} ${get(point.key!).label} envelope level`}
                aria-valuemin={get(point.key!).min}
                aria-valuemax={get(point.key!).max}
                aria-valuenow={val(point.key!)}
                onKeyDown={(e) => keyboardValue(e, get(point.key!))}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const rect =
                      e.currentTarget.ownerSVGElement!.getBoundingClientRect(),
                    y = ((e.clientY - rect.top) / rect.height) * 175;
                  const param = get(point.key!);
                  onChange(
                    param,
                    Math.max(
                      param.min,
                      Math.min(
                        param.max,
                        Math.round(
                          kind === "amp" ? (147 - y) / 1.22 : (82 - y) / 0.64,
                        ),
                      ),
                    ),
                  );
                }}
              />
            ))}
          {timeHandles.map((handle) => {
            const param = get(handle.key);
            return (
              <g key={handle.key}>
                <path
                  d={`M${points[handle.point].x} ${points[handle.point].y}V159`}
                  stroke="currentColor"
                  strokeDasharray="2 3"
                  opacity=".3"
                />
                <rect
                  className="envelope-time"
                  x={points[handle.point].x - 5}
                  y="157"
                  width="10"
                  height="10"
                  fill="currentColor"
                  role="slider"
                  tabIndex={0}
                  aria-label={`${kind} ${param.label} envelope time`}
                  aria-valuemin={param.min}
                  aria-valuemax={param.max}
                  aria-valuenow={val(handle.key)}
                  onKeyDown={(e) => keyboardValue(e, param)}
                  onPointerDown={(e) => {
                    e.currentTarget.focus();
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const rect =
                      e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                    const x = ((e.clientX - rect.left) / rect.width) * 540;
                    onChange(
                      param,
                      Math.max(
                        param.min,
                        Math.min(
                          param.max,
                          Math.round((x - handle.base) / handle.scale),
                        ),
                      ),
                    );
                  }}
                >
                  <title>
                    {param.label}: drag left/right or use arrow keys
                  </title>
                </rect>
              </g>
            );
          })}
        </svg>
        <div className="graph-axis">
          <span>NOTE ON</span>
          <span>ATTACK → DECAY → SLOPE → SUSTAIN</span>
          <span>NOTE OFF ↘</span>
        </div>
      </div>
      <div className="envelope-controls">
        {keys.map((key) => (
          <Knob key={key} param={get(key)} data={data} onChange={onChange} />
        ))}
      </div>
    </>
  );
}
