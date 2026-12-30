import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import { Grip, GripHorizontal, GripVertical } from "lucide-react";

type Size = { width: number; height: number };
type Layout = {
  sidebar: number;
  keyboard: number;
  panels: Record<string, Size>;
};
const STORAGE = "trinity-workspace-layout-v1";
const defaults = (): Layout => ({ sidebar: 228, keyboard: 66, panels: {} });
export const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
function readLayout(): Layout {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE) ?? "null");
    if (!raw || !Number.isFinite(raw.sidebar) || !Number.isFinite(raw.keyboard))
      return defaults();
    const panels: Layout["panels"] = {};
    for (const [key, size] of Object.entries(raw.panels ?? {})) {
      const s = size as Size;
      if (s && Number.isFinite(s.width) && Number.isFinite(s.height)) {
        panels[key] = {
          width: clamp(s.width, 20, 100),
          height: clamp(s.height, 160, 900),
        };
      }
    }
    return {
      sidebar: clamp(raw.sidebar, 180, 400),
      keyboard: clamp(raw.keyboard, 48, 200),
      panels,
    };
  } catch {
    return defaults();
  }
}
type LayoutContext = {
  layout: Layout;
  sidebar: (n: number) => void;
  keyboard: (n: number) => void;
  panel: (key: string, size?: Size) => void;
  reset: () => void;
};
const Context = createContext<LayoutContext | null>(null);
export function WorkspaceLayout({ children }: { children: ReactNode }) {
  const [layout, setLayout] = useState(readLayout);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(layout));
    } catch {
      /* Layout remains usable without storage. */
    }
  }, [layout]);
  return (
    <Context.Provider
      value={{
        layout,
        sidebar: (n) =>
          setLayout((v) => ({ ...v, sidebar: clamp(n, 180, 400) })),
        keyboard: (n) =>
          setLayout((v) => ({ ...v, keyboard: clamp(n, 48, 200) })),
        panel: (key, size) =>
          setLayout((v) => {
            const panels = { ...v.panels };
            if (size) panels[key] = size;
            else delete panels[key];
            return { ...v, panels };
          }),
        reset: () => setLayout(defaults()),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useWorkspaceLayout() {
  const context = useContext(Context);
  if (!context) throw new Error("Workspace layout provider is missing");
  return context;
}
export function ResizeHandle({
  label,
  axis,
  begin,
  reset,
  className = "",
}: {
  label: string;
  axis: "x" | "y" | "both";
  begin: () => (dx: number, dy: number) => void;
  reset: () => void;
  className?: string;
}) {
  const drag = useRef<{
    x: number;
    y: number;
    apply: (dx: number, dy: number) => void;
  } | null>(null);
  return (
    <button
      className={`resize-handle resize-${axis} ${className}`}
      aria-label={label}
      title={`${label} · drag or use arrow keys · double-click to reset`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, apply: begin() };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) d.apply(e.clientX - d.x, e.clientY - d.y);
      }}
      onPointerUp={(e) => {
        drag.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onDoubleClick={reset}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 30 : 10;
        const dx =
          axis !== "y" ? { ArrowLeft: -step, ArrowRight: step }[e.key] ?? 0 : 0;
        const dy =
          axis !== "x" ? { ArrowUp: -step, ArrowDown: step }[e.key] ?? 0 : 0;
        if (dx || dy || e.key === "Home") {
          e.preventDefault();
          e.stopPropagation();
          if (e.key === "Home") reset();
          else begin()(dx, dy);
        }
      }}
    >
      {axis === "x" ? (
        <GripVertical size={14} />
      ) : axis === "y" ? (
        <GripHorizontal size={18} />
      ) : (
        <Grip size={14} />
      )}
    </button>
  );
}

export function ResizablePanel({
  title,
  className,
  children,
}: {
  title: string;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const workspace = useWorkspaceLayout();
  const size = workspace.layout.panels[title];
  return (
    <section
      ref={ref}
      className={`panel ${className} ${size ? "panel-resized" : ""}`}
      style={
        size
          ? ({
              "--panel-width": `${size.width}%`,
              "--panel-height": `${size.height}px`,
              "--panel-graph-height": `${clamp(
                size.height * 0.36,
                110,
                320,
              )}px`,
            } as CSSProperties)
          : undefined
      }
    >
      {children}
      <ResizeHandle
        label={`Resize ${title} panel`}
        axis="both"
        className="panel-resize"
        reset={() => workspace.panel(title)}
        begin={() => {
          const rect = ref.current!.getBoundingClientRect();
          const parentWidth = ref.current!.parentElement!.clientWidth;
          return (dx, dy) =>
            workspace.panel(title, {
              width:
                (clamp(
                  rect.width + dx,
                  Math.min(270, parentWidth),
                  parentWidth,
                ) /
                  parentWidth) *
                100,
              height: clamp(rect.height + dy, 160, 900),
            });
        }}
      />
    </section>
  );
}
