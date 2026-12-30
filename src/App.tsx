import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Copy,
  Download,
  FolderOpen,
  Headphones,
  Heart,
  Library,
  Link2,
  LoaderCircle,
  Monitor,
  Music2,
  Radio,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Sun,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Unplug,
  Usb,
  Waves,
  X,
} from "lucide-react";
import {
  BANKS,
  COMMON,
  PITCH_EG,
  LFO_WAVES,
  MOD_SOURCES,
  currentDump,
  demoPatches,
  libraryFile,
  parameters,
  parseSyxFile,
  patchName,
  readParameter,
  renameData,
  setParameter,
  validateLibrary,
  type Parameter,
  type Patch,
} from "./lib/tr-rack";
import { midi } from "./lib/midi";
import { PerformanceKeyboard } from "./components/PerformanceKeyboard";
import {
  WorkspaceLayout,
  ResizeHandle,
  useWorkspaceLayout,
} from "./components/WorkspaceLayout";
import { performance, enableTestTone } from "./lib/performance";
import { sketch } from "./lib/preview";
import { audioMonitor } from "./lib/audio";
import { PatchAuditioner } from "./lib/audition";
import { AudioMonitorBar, AudioSettings } from "./components/AudioMonitor";
import {
  Envelope,
  FilterGraph,
  Knob,
  Panel,
  SelectControl,
  Waveform,
} from "./components/Controls";
import { Advanced } from "./components/Advanced";
import { Effects } from "./components/Effects";

const auditioner = new PatchAuditioner(midi);
const STORAGE = "trinity-studio-library-v1";
function loadLibrary() {
  try {
    const stored = localStorage.getItem(STORAGE);
    if (stored) {
      const patches = validateLibrary(JSON.parse(stored));
      if (patches.length) return patches;
    }
  } catch {
    /* Keep corrupt storage intact until user explicitly saves. */
  }
  return demoPatches();
}
function download(name: string, content: string | Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const safeName = (name: string) => name.replace(/[^\w -]/g, "_");
const tabs = [
  "Overview",
  "Oscillators",
  "Filters",
  "Amplifier",
  "Modulation",
  "Effects",
] as const;
type Tab = (typeof tabs)[number];
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header>
        <div>
          <span className="eyebrow">TRINITY STUDIO</span>
          <h2>{title}</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export default function App() {
  return (
    <WorkspaceLayout>
      <EditorApp />
    </WorkspaceLayout>
  );
}
function EditorApp() {
  const workspaceLayout = useWorkspaceLayout();
  const [patches, setPatches] = useState<Patch[]>(loadLibrary),
    [selected, setSelected] = useState(() => patches[0].id),
    [tab, setTab] = useState<Tab>("Overview"),
    [view, setView] = useState<"editor" | "library" | "monitor">("editor"),
    [osc, setOsc] = useState(0);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [modal, setModal] = useState<"connect" | "write" | "help" | "audio" | null>(
      null,
    ),
    [toast, setToast] = useState<{ text: string; error?: boolean } | null>(
      null,
    ),
    [saved, setSaved] = useState(true),
    [live, updateLive] = useState(false),
    [liveStarting, setLiveStarting] = useState(false),
    [loadedId, setLoadedId] = useState<string | null>(null);
  const [inputId, setInputId] = useState(""),
    [outputId, setOutputId] = useState(""),
    [channel, setChannel] = useState(1),
    [bank, setBank] = useState(0),
    [slot, setSlot] = useState(0),
    [confirmed, setConfirmed] = useState(false),
    [velocity, setVelocity] = useState(90),
    [sketchOn, setSketchOn] = useState(false);
  const [autoPreview, setAutoPreview] = useState(true);
  const [theme, setTheme] = useState(() =>
    localStorage.getItem("trinity-appearance") === "dark" ? "dark" : "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("trinity-appearance", theme);
    } catch {
      /* Appearance remains usable without storage. */
    }
  }, [theme]);
  const hardware = useSyncExternalStore(midi.subscribe, () => midi.state);
  const patch = patches.find((p) => p.id === selected) ?? patches[0];
  const patchRef = useRef(patch);
  patchRef.current = patch;
  const fileInput = useRef<HTMLInputElement>(null),
    undoRef = useRef<number[][]>([]),
    pendingChanges = useRef(
      new Map<string, { param: Parameter; value: number }>(),
    ),
    lastUndo = useRef(0),
    liveRef = useRef(false),
    liveGeneration = useRef(0);
  const setLive = useCallback((enabled: boolean) => {
    liveRef.current = enabled;
    updateLive(enabled);
    if (!enabled) {
      liveGeneration.current++;
      setLiveStarting(false);
      pendingChanges.current.clear();
    }
  }, []);
  const notify = useCallback(
    (text: string, error = false) => setToast({ text, error }),
    [],
  );
  useEffect(() => {
    let cancelled = false;
    if (
      import.meta.env.DEV &&
      !localStorage.getItem(STORAGE) &&
      !new URLSearchParams(location.search).has("demo")
    ) {
      void fetch(`${import.meta.env.BASE_URL}captures/index.json`)
        .then(async (response) => {
          if (!response.ok) return;
          const files: unknown = await response.json();
          if (
            !Array.isArray(files) ||
            files.some(
              (f) => typeof f !== "string" || !/^[-a-zA-Z0-9]+\.syx$/.test(f),
            )
          )
            return;
          const incoming = (
            await Promise.all(
              files.map(async (file) => {
                const response = await fetch(
                  `${import.meta.env.BASE_URL}captures/${file}`,
                );
                if (!response.ok) throw new Error("Capture unavailable");
                return parseSyxFile(
                  new Uint8Array(await response.arrayBuffer()),
                ).map((p) => ({ ...p, source: "device" as const }));
              }),
            )
          ).flat();
          if (
            !cancelled &&
            patchRef.current.id === "demo-0" &&
            incoming.length
          ) {
            setPatches(incoming);
            setSelected(incoming[0].id);
            setSaved(false);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 10000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!hardware.connected) {
      auditioner.cancel();
      setLive(false);
      setLoadedId(null);
      pendingChanges.current.clear();
    }
  }, [hardware.connected, setLive]);
  const persist = (items: Patch[]) => {
    localStorage.setItem(STORAGE, libraryFile(items));
  };
  const saveLocal = () => {
    try {
      persist(patches);
      setSaved(true);
      notify("Library saved on this computer.");
    } catch {
      notify("Browser storage is full. Export your library to a file.", true);
    }
  };
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      auditioner.cancel();
      midi.panic();
      sketch.panic();
      if (!saved) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [saved]);
  const operation = async (fn: () => Promise<void>) => {
    auditioner.cancel();
    setLive(false);
    pendingChanges.current.clear();
    try {
      await fn();
    } catch (error) {
      notify((error as Error).message, true);
    }
  };
  const addPatches = (incoming: Patch[]) => {
    auditioner.cancel();
    setPatches((prev) => {
      const next = [...incoming, ...prev];
      return next;
    });
    setSelected(incoming[0].id);
    undoRef.current = [];
    setSaved(false);
    setLoadedId(null);
    setLive(false);
  };
  const previewPatch = (p: Patch) => {
    setLive(false);
    setLoadedId(null);
    pendingChanges.current.clear();
    midi.panic();
    sketch.panic();
    performance.panic();
    auditioner.request(
      p,
      velocity,
      (loaded) => {
        if (
          patchRef.current.id === loaded.id &&
          patchRef.current.data === loaded.data
        )
          setLoadedId(loaded.id);
      },
      (message) => notify(message, true),
    );
  };
  const selectPatch = (p: Patch) => {
    auditioner.cancel();
    midi.panic();
    sketch.panic();
    performance.panic();
    patchRef.current = p;
    setSelected(p.id);
    setLoadedId(null);
    setLive(false);
    pendingChanges.current.clear();
    undoRef.current = [];
    if (autoPreview && midi.state.connected && p.source !== "demo")
      previewPatch(p);
  };
  const selectBank = (bank: string) => {
    setFilter(bank);
    setSearch("");
    const next =
      patches.find((p) => p.bank === bank && p.slot === (patch.slot ?? 0)) ??
      patches.find((p) => p.bank === bank);
    if (next) selectPatch(next);
  };
  useEffect(() => {
    const stop = () => {
      auditioner.cancel();
      audioMonitor.stop();
    };
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  const updateData = useCallback((data: number[], displayName?: string) => {
    auditioner.cancel();
    const id = patchRef.current.id;
    if (Date.now() - lastUndo.current > 250) {
      undoRef.current.push([...patchRef.current.data]);
      undoRef.current = undoRef.current.slice(-50);
      lastUndo.current = Date.now();
    }
    setPatches((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, data, name: displayName ?? patchName(data) } : p,
      ),
    );
    setSaved(false);
  }, []);
  const change = useCallback(
    (param: Parameter, value: number) => {
      const data = setParameter(patchRef.current.data, param, value);
      updateData(data);
      patchRef.current = { ...patchRef.current, data };
      if (liveRef.current)
        pendingChanges.current.set(`${param.group}:${param.sub}`, {
          param,
          value,
        });
      else setLoadedId(null);
    },
    [updateData],
  );
  useEffect(() => {
    let stopped = false;
    const timer = setInterval(async () => {
      if (
        stopped ||
        !liveRef.current ||
        midi.state.busy ||
        !pendingChanges.current.size
      )
        return;
      const [key, entry] = pendingChanges.current.entries().next().value!;
      pendingChanges.current.delete(key);
      const generation = liveGeneration.current;
      try {
        await midi.change(entry.param, entry.value);
      } catch (error) {
        if (generation !== liveGeneration.current) return;
        pendingChanges.current.clear();
        setLive(false);
        setLoadedId(null);
        notify((error as Error).message, true);
      }
    }, 100);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [notify, setLive]);
  const undo = () => {
    auditioner.cancel();
    const previous = undoRef.current.pop();
    if (!previous) return;
    lastUndo.current = 0;
    setLive(false);
    setLoadedId(null);
    pendingChanges.current.clear();
    setPatches((prev) =>
      prev.map((p) =>
        p.id === patch.id
          ? { ...p, data: previous, name: patchName(previous) }
          : p,
      ),
    );
    setSaved(false);
  };
  const receive = () =>
    operation(async () => {
      const received = await midi.receiveCurrent();
      addPatches([received]);
      setView("editor");
      notify(`Received “${received.name}” from your TR-Rack.`);
    });
  const send = () =>
    operation(async () => {
      const sent = patchRef.current;
      setLoadedId(null);
      await midi.audition(sent);
      if (
        patchRef.current.id === sent.id &&
        patchRef.current.data === sent.data
      ) {
        setLoadedId(sent.id);
        notify(
          "Program verified on the rack. Play a new note to hear your edits.",
        );
      } else
        notify(
          "The sent version was verified. Newer local edits still need sending.",
        );
    });
  const toggleLive = async () => {
    if (liveRef.current || liveStarting) {
      setLive(false);
      setLoadedId(null);
      return;
    }
    if (!midi.state.connected) {
      setModal("connect");
      return;
    }
    if (patchRef.current.source === "demo") {
      notify(
        "Receive a program from your rack or import a .syx file to use Live edit.",
      );
      return;
    }
    auditioner.cancel();
    pendingChanges.current.clear();
    setLoadedId(null);
    const generation = ++liveGeneration.current;
    setLiveStarting(true);
    try {
      // Finish an existing transfer before starting our own verified load.
      while (midi.state.busy) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        if (generation !== liveGeneration.current) return;
      }
      if (generation !== liveGeneration.current) return;
      const sent = patchRef.current;
      await midi.audition(sent);
      if (generation !== liveGeneration.current) return;
      if (
        patchRef.current.id !== sent.id ||
        patchRef.current.data !== sent.data
      ) {
        notify(
          "Your program changed during synchronization. Switch Live edit on again to send the latest version.",
        );
        return;
      }
      setLoadedId(sent.id);
      setLive(true);
      notify(
        "Live edit on. Synthesis controls now update the rack; play a new note to hear envelope changes.",
      );
    } catch (error) {
      if (generation === liveGeneration.current) {
        setLive(false);
        setLoadedId(null);
        notify((error as Error).message, true);
      }
    } finally {
      if (generation === liveGeneration.current) setLiveStarting(false);
    }
  };
  useEffect(
    () => () => {
      liveGeneration.current++;
      liveRef.current = false;
      pendingChanges.current.clear();
    },
    [],
  );
  const importFile = async (file: File) => {
    try {
      if (file.size > 5_000_000)
        throw new Error("Choose a file smaller than 5 MB.");
      const incoming = file.name.toLowerCase().endsWith(".syx")
        ? parseSyxFile(new Uint8Array(await file.arrayBuffer()))
        : validateLibrary(JSON.parse(await file.text()));
      if (!incoming.length) throw new Error("The file contains no programs.");
      addPatches(incoming);
      setFilter("all");
      notify(
        `Imported ${incoming.length} program${
          incoming.length === 1 ? "" : "s"
        }.`,
      );
    } catch (error) {
      notify((error as Error).message, true);
    }
  };
  const visible = patches.filter(
    (p) =>
      (filter === "all" ||
        (filter === "favorites" && p.favorite) ||
        (filter === "device" && p.source === "device") ||
        filter === p.bank) &&
      `${p.name} ${p.bank ?? ""}${p.slot ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const ps = parameters(osc),
    get = (key: string) => ps.find((p) => p.key === key)!,
    val = (key: string) => readParameter(patch.data, get(key));
  const knobs = (keys: string[]) => (
    <div className="knob-row">
      {keys.map((key) => (
        <Knob key={key} param={get(key)} data={patch.data} onChange={change} />
      ))}
    </div>
  );
  const select = (key: string, options?: string[]) => (
    <SelectControl
      param={get(key)}
      data={patch.data}
      onChange={change}
      options={options}
    />
  );
  const favorite = (id: string) => {
    setPatches((prev) =>
      prev.map((p) => (p.id === id ? { ...p, favorite: !p.favorite } : p)),
    );
    setSaved(false);
  };
  const connectionButton = (
    <button
      className={`connection ${hardware.connected ? "connected" : ""}`}
      onClick={() => setModal("connect")}
    >
      <span className="status-dot" />
      {hardware.connected ? "TR-Rack connected" : "Connect TR-Rack"}
      <ChevronDown size={13} />
    </button>
  );

  return (
    <div
      className="app-shell"
      style={
        {
          "--sidebar-width": `${workspaceLayout.layout.sidebar}px`,
          "--keyboard-height": `${workspaceLayout.layout.keyboard}px`,
        } as CSSProperties
      }
    >
      <aside className="sidebar">
        <div className="brand">
          <strong>
            TR<span>/</span>RACK
          </strong>
          <small>PROGRAM EDITOR</small>
        </div>
        <nav className="main-nav" aria-label="Workspace">
          <button
            className={view === "editor" ? "active" : ""}
            onClick={() => setView("editor")}
          >
            <SlidersHorizontal size={17} />
            Sound editor<span>01</span>
          </button>
          <button
            className={view === "library" ? "active" : ""}
            onClick={() => setView("library")}
          >
            <Library size={17} />
            Sound library<span>{patches.length}</span>
          </button>
          <button
            className={view === "monitor" ? "active" : ""}
            onClick={() => setView("monitor")}
          >
            <Activity size={17} />
            MIDI monitor
          </button>
        </nav>
        <div className="sidebar-divider" />
        <div className="section-label">
          PROGRAMS{" "}
          <button
            title="Import programs"
            aria-label="Import programs"
            onClick={() => fileInput.current?.click()}
          >
            <FolderOpen size={14} />
          </button>
        </div>
        <nav className="collections">
          <button
            className={filter === "all" ? "selected" : ""}
            onClick={() => setFilter("all")}
          >
            <AudioLines size={15} />
            All programs<span>{patches.length}</span>
          </button>
          <button
            className={filter === "favorites" ? "selected" : ""}
            onClick={() => setFilter("favorites")}
          >
            <Heart size={15} />
            Favorites<span>{patches.filter((p) => p.favorite).length}</span>
          </button>
          <button
            className={filter === "device" ? "selected" : ""}
            onClick={() => setFilter("device")}
          >
            <Radio size={15} />
            From my rack
            <span>{patches.filter((p) => p.source === "device").length}</span>
          </button>
        </nav>
        <div className="section-label bank-label">BANK SELECT</div>
        <div className="bank-buttons">
          {BANKS.map((b) => (
            <button
              key={b}
              className={filter === b ? "selected" : ""}
              onClick={() => selectBank(b)}
            >
              BANK <b>{b}</b>
            </button>
          ))}
        </div>
        <div className="sidebar-divider" />
        <label className="search">
          <Search size={15} />
          <input
            placeholder="Find a sound…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Find a sound"
          />
          <kbd>⌕</kbd>
        </label>
        <div className="patch-list">
          {visible.map((p) => (
            <button
              key={p.id}
              className={`patch-item ${p.id === patch.id ? "selected" : ""}`}
              onClick={() => {
                selectPatch(p);
                if (view === "monitor") setView("editor");
              }}
            >
              <span className="patch-number">
                {p.bank ? (
                  `${p.bank}${String(p.slot ?? 0).padStart(3, "0")}`
                ) : (
                  <Music2 size={13} />
                )}
              </span>
              <span>
                {p.name}
                <small>
                  {p.source === "demo"
                    ? "Example · offline"
                    : p.source === "device"
                      ? "TR-Rack capture"
                      : "Imported program"}
                </small>
              </span>
              {p.favorite ? (
                <Heart size={11} fill="currentColor" />
              ) : p.id === patch.id ? (
                <span className="mini-bars">
                  <i />
                  <i />
                  <i />
                </span>
              ) : null}
            </button>
          ))}
          {!visible.length && (
            <p className="empty-small">
              No programs here yet.
              <br />
              Receive a bank or import a .syx file.
            </p>
          )}
        </div>
        <div className="sidebar-bottom">
          <button onClick={() => setModal("help")}>
            <CircleHelp size={16} />
            Connection guide
            <ChevronRight size={14} />
          </button>
          <div>
            <span>TRINITY STUDIO</span>
            <span>0.2</span>
          </div>
        </div>
        <ResizeHandle
          label="Resize program sidebar"
          axis="x"
          className="sidebar-resize"
          begin={() => {
            const start = workspaceLayout.layout.sidebar;
            return (dx) => workspaceLayout.sidebar(start + dx);
          }}
          reset={() => workspaceLayout.sidebar(228)}
        />
      </aside>
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <a
              href={
                import.meta.env.DEV
                  ? "https://bynaryman.github.io/apps/"
                  : "../"
              }
            >
              Apps
            </a>
            <ChevronRight size={13} />
            <span>Korg Trinity / TR-Rack</span>
          </div>
          <div className="top-actions">
            <button
              className="icon-button"
              aria-label="Reset workspace layout"
              title="Reset panel sizes"
              onClick={workspaceLayout.reset}
            >
              <RotateCcw size={15} />
            </button>
            <button
              className="icon-button appearance-button"
              aria-label={`Switch to ${
                theme === "light" ? "dark" : "light"
              } appearance`}
              onClick={() =>
                setTheme((v) => (v === "light" ? "dark" : "light"))
              }
            >
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            <span className="local-state">
              <span className={`status-dot ${saved ? "" : "amber"}`} />
              {saved ? "Local library" : "Unsaved changes"}
            </span>
            {connectionButton}
            <button
              className="icon-button"
              aria-label="Connection settings"
              onClick={() => setModal("connect")}
            >
              <Settings2 size={18} />
            </button>
          </div>
        </header>
        <div className="workspace">
          {view === "editor" && (
            <>
              <section className="program-header">
                <div>
                  <div className="eyebrow">
                    <span>PROGRAM</span>
                    <span className="header-rule" />
                    <span>ACCESS / PCM</span>
                  </div>
                  <div className="program-title">
                    <input
                      aria-label="Program name"
                      maxLength={16}
                      value={patch.name}
                      onChange={(e) => {
                        updateData(
                          renameData(patch.data, e.target.value),
                          e.target.value.replace(/[^\x20-\x7e]/g, " "),
                        );
                        setLive(false);
                        setLoadedId(null);
                      }}
                    />
                    <button
                      className={`icon-button favorite ${
                        patch.favorite ? "on" : ""
                      }`}
                      aria-label="Favorite current program"
                      aria-pressed={patch.favorite}
                      onClick={() => favorite(patch.id)}
                    >
                      <Heart
                        size={19}
                        fill={patch.favorite ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                  <div className="program-meta">
                    <span className="tag">
                      {patch.source === "demo"
                        ? "EXAMPLE PROGRAM"
                        : patch.bank
                          ? `${patch.bank}${String(patch.slot ?? 0).padStart(
                              3,
                              "0",
                            )}`
                          : "CURRENT PROGRAM"}
                    </span>
                    <span>
                      {readParameter(patch.data, COMMON[0]) === 1
                        ? "Double oscillator"
                        : readParameter(patch.data, COMMON[0]) === 2
                          ? "Drum program"
                          : "Single oscillator"}
                    </span>
                    <i />{" "}
                    <span>
                      {patch.source === "demo"
                        ? "Offline example"
                        : live
                          ? "Live synthesis edits"
                          : loadedId === patch.id
                            ? "Loaded in edit buffer · verified"
                            : "Local edit buffer"}
                    </span>
                  </div>
                </div>
                <div className="program-actions">
                  <div className="action-row">
                    <button
                      className="button subtle"
                      onClick={undo}
                      disabled={!undoRef.current.length}
                    >
                      <RotateCcw size={14} />
                      Undo
                    </button>
                    <button
                      className="button subtle"
                      onClick={() => {
                        const copy = {
                          ...patch,
                          id: crypto.randomUUID(),
                          name: patch.name,
                          data: [...patch.data],
                          bank: undefined,
                          slot: undefined,
                        };
                        addPatches([copy]);
                        notify("Created a local copy.");
                      }}
                    >
                      <Copy size={14} />
                      Duplicate
                    </button>
                    <button className="button primary" onClick={saveLocal}>
                      <Save size={15} />
                      Save locally
                    </button>
                  </div>
                  <div className="action-row transfer-row">
                    <button
                      onClick={receive}
                      disabled={!hardware.connected || hardware.busy}
                    >
                      <ArrowDownToLine size={14} />
                      Receive
                    </button>
                    <button
                      onClick={send}
                      disabled={
                        !hardware.connected ||
                        hardware.busy ||
                        patch.source === "demo"
                      }
                    >
                      <ArrowUpFromLine size={14} />
                      Send to buffer
                    </button>
                    <button
                      onClick={() => {
                        setConfirmed(false);
                        setModal("write");
                      }}
                      disabled={
                        !hardware.connected ||
                        hardware.busy ||
                        patch.source === "demo"
                      }
                    >
                      <Save size={13} />
                      Write to rack
                    </button>
                  </div>
                </div>
              </section>
              <div className="editor-toolbar">
                <div className="tabs" role="tablist" aria-label="Sound pages">
                  {tabs.map((t, i) => (
                    <button
                      key={t}
                      role="tab"
                      aria-label={t}
                      aria-selected={tab === t}
                      className={tab === t ? "active" : ""}
                      onClick={() => setTab(t)}
                    >
                      <span className="tab-number">0{i + 1}</span>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div className="live-strip">
                <button
                  role="switch"
                  aria-label="Live edit"
                  aria-describedby="live-edit-status"
                  aria-checked={live}
                  aria-busy={liveStarting}
                  className={`live-toggle ${live ? "on" : ""} ${
                    liveStarting ? "syncing" : ""
                  }`}
                  onClick={() => {
                    void toggleLive();
                  }}
                >
                  <span className="live-led" />
                  {liveStarting
                    ? "SYNCING…"
                    : live
                      ? "LIVE EDIT / ON"
                      : "LIVE EDIT / OFF"}
                  {liveStarting && <LoaderCircle size={14} className="spin" />}
                </button>
                <span id="live-edit-status">
                  {liveStarting
                    ? "Sending & verifying the program. Click again to cancel."
                    : live
                      ? "Synthesis controls → rack edit buffer"
                      : !hardware.connected
                        ? "Connect MIDI to edit your rack."
                        : patch.source === "demo"
                          ? "Receive a rack program to begin."
                          : "Switch on to send this program and edit it live."}
                </span>
                <span className="buffer-status">
                  {live
                    ? "TEMPORARY BUFFER"
                    : loadedId === patch.id
                      ? "BUFFER VERIFIED"
                      : "LOCAL CHANGES"}
                </span>
              </div>
              <div className="osc-toolbar">
                <div className="segment">
                  <button
                    className={osc === 0 ? "active" : ""}
                    onClick={() => setOsc(0)}
                  >
                    OSCILLATOR 1
                  </button>
                  <button
                    className={osc === 1 ? "active" : ""}
                    onClick={() => setOsc(1)}
                  >
                    OSCILLATOR 2
                  </button>
                </div>
                <span>
                  <span className="status-dot" />{" "}
                  {patch.source === "demo"
                    ? "Example data · receive a program to edit your rack"
                    : live
                      ? "Changes are sent to the temporary sound"
                      : "Changes stay local until you send them"}
                </span>
              </div>
              {osc === 1 && readParameter(patch.data, COMMON[0]) === 0 && (
                <div className="notice">
                  <CircleHelp size={16} />
                  Oscillator 2 is inactive in this Single program. Edit
                  Oscillator 1 to hear changes, or select Double in Oscillators
                  → Oscillator mode.
                </div>
              )}
              {readParameter(patch.data, COMMON[0]) === 2 && (
                <div className="notice">
                  <CircleHelp size={16} />
                  Drum programs are preserved, but this editor targets PCM
                  single/double programs. Drum-kit key editing is not included.
                </div>
              )}
              <div
                className={`panel-grid ${
                  tab === "Overview" ? "overview-grid" : ""
                }`}
              >
                {(tab === "Overview" || tab === "Oscillators") && (
                  <Panel
                    title={`Oscillator ${osc + 1}`}
                    kicker="01"
                    aside={<span className="panel-pill">PCM ENGINE</span>}
                  >
                    <div className="oscillator-display">
                      <div className="sample-readout">
                        <span>HIGH / ROM</span>
                        <b>{String(val("sample")).padStart(3, "0")}</b>
                      </div>
                      <div className="sample-readout">
                        <span>LOW / ROM</span>
                        <b>{String(val("lowSample")).padStart(3, "0")}</b>
                      </div>
                      <div className="velocity-readout">
                        <span>VELOCITY SPLIT</span>
                        <b>{val("velocitySplit")}</b>
                        <div className="velocity-track">
                          <i
                            style={{
                              width: `${(val("velocitySplit") / 127) * 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="two-selects">
                      {select("sample")}
                      {select("lowSample")}
                    </div>
                    {knobs(["octave", "transpose", "tune", "highLevel"])}
                  </Panel>
                )}
                {(tab === "Overview" || tab === "Filters") && (
                  <Panel
                    title={`Filter ${osc + 1}A`}
                    kicker="02"
                    aside={<span className="panel-pill">RESONANT</span>}
                  >
                    <div className="two-selects compact">
                      {select("filterType")}
                      {select("routing")}
                    </div>
                    <FilterGraph
                      cutoff={val("cutoff")}
                      resonance={val("resonance")}
                      type={val("filterType")}
                    />
                    {knobs(["cutoff", "resonance", "gain", "egDepth"])}
                  </Panel>
                )}
                {tab === "Oscillators" && (
                  <Panel title="Voice & velocity" kicker="02">
                    <div className="two-selects">
                      {COMMON.slice(0, 3).map((p) => (
                        <SelectControl
                          key={p.key}
                          param={p}
                          data={patch.data}
                          onChange={change}
                        />
                      ))}
                      {select("octave")}
                    </div>
                    {knobs(["lowLevel", "highLevel", "velocitySplit", "level"])}
                    <p className="panel-note">
                      The low and high multisamples switch at the velocity
                      split. Oscillator 2 is audible in Double mode.
                    </p>
                  </Panel>
                )}
                {tab === "Oscillators" && (
                  <Panel
                    title="Pitch envelope"
                    kicker="03"
                    className="full-width"
                    aside={<span className="panel-pill">SHARED OSC 1 + 2</span>}
                  >
                    <Envelope
                      params={PITCH_EG}
                      data={patch.data}
                      onChange={change}
                      kind="pitch"
                    />
                  </Panel>
                )}
                {tab === "Filters" && (
                  <Panel title={`Filter ${osc + 1}B`} kicker="03">
                    <div className="two-selects compact">
                      {select("filterBType")}
                      {select("routing")}
                    </div>
                    <FilterGraph
                      cutoff={val("cutoffB")}
                      resonance={val("resonanceB")}
                      type={val("filterBType")}
                    />
                    {knobs(["cutoffB", "resonanceB", "lfoDepth", "egDepth"])}
                  </Panel>
                )}
                {(tab === "Overview" || tab === "Amplifier") && (
                  <Panel
                    title="Amplitude envelope"
                    kicker="03"
                    className="full-width amp-panel"
                    aside={<span className="panel-pill">MULTI-STAGE EG</span>}
                  >
                    <Envelope params={ps} data={patch.data} onChange={change} />
                  </Panel>
                )}
                {tab === "Filters" && (
                  <Panel
                    title="Filter envelope"
                    kicker="04"
                    className="full-width"
                    aside={<span className="panel-pill">BIPOLAR EG</span>}
                  >
                    <Envelope
                      params={ps}
                      data={patch.data}
                      onChange={change}
                      kind="filter"
                    />
                  </Panel>
                )}
                {tab === "Amplifier" && (
                  <Panel title="Output & positioning" kicker="04">
                    {knobs(["level", "pan", "send1", "send2"])}
                    <p className="panel-note">
                      Pan 64 is the center. Send levels feed the two master
                      effects. These controls edit oscillator {osc + 1}.
                    </p>
                  </Panel>
                )}
                {(tab === "Overview" || tab === "Modulation") && (
                  <Panel title="Filter LFO" kicker="04">
                    <div className="two-selects">
                      {select("filterLfoWave", LFO_WAVES)}
                      <div className="lfo-mini">
                        <Waveform wave={val("filterLfoWave")} />
                      </div>
                    </div>
                    {knobs([
                      "filterLfoRate",
                      "lfoDepth",
                      "filterLfoDelay",
                      "filterLfoFade",
                    ])}
                  </Panel>
                )}
                {(tab === "Overview" || tab === "Modulation") && (
                  <Panel title="Modulation routing" kicker="05">
                    <div className="mod-route">
                      <div>
                        <span>SOURCE</span>
                        {select("modSource", MOD_SOURCES)}
                      </div>
                      <span className="route-arrow">→</span>
                      <div>
                        <span>DESTINATION</span>
                        <strong>Filter {osc + 1}A cutoff</strong>
                        <small>Alternate modulation</small>
                      </div>
                    </div>
                    <div className="mod-bottom">
                      {knobs(["modDepth", "egDepth"])}
                      <p>
                        MOD / FILTER A<span>Source depth + envelope depth</span>
                      </p>
                    </div>
                  </Panel>
                )}
                {tab === "Modulation" && (
                  <Panel title="Pitch LFO" kicker="06">
                    <div className="two-selects">
                      {select("pitchLfoWave", LFO_WAVES)}
                    </div>
                    {knobs(["pitchLfoRate", "tune"])}
                  </Panel>
                )}
                {tab === "Effects" && (
                  <>
                    <Panel
                      title="Master effect sends"
                      kicker="01"
                      className="full-width"
                    >
                      <div className="effects-routing">
                        <div className="routing-node">
                          <AudioLines />
                          <b>OSC {osc + 1}</b>
                          <small>Program signal</small>
                        </div>
                        <span className="signal-line" />
                        <div className="routing-node">
                          <Waves />
                          <b>INSERT FX</b>
                          <small>3 insert slots</small>
                        </div>
                        <span className="signal-line" />
                        <div className="routing-node blue">
                          <Activity />
                          <b>MASTER FX</b>
                          <small>Send 1 + Send 2</small>
                        </div>
                        <span className="signal-line" />
                        <div className="routing-node">
                          <Headphones />
                          <b>OUTPUT</b>
                          <small>Stereo</small>
                        </div>
                      </div>
                      {knobs(["send1", "send2", "level", "pan"])}
                    </Panel>
                    <Effects
                      data={patch.data}
                      onChange={(data) => {
                        updateData(data);
                        setLive(false);
                        setLoadedId(null);
                        pendingChanges.current.clear();
                      }}
                      onError={(message) => notify(message, true)}
                    />
                  </>
                )}
                {tab !== "Effects" && (
                  <Advanced data={patch.data} osc={osc} onChange={change} />
                )}
              </div>
            </>
          )}
          {view === "library" && (
            <>
              <div className="page-title">
                <span className="eyebrow">PROGRAM LIBRARIAN</span>
                <h1>Sound library</h1>
                <p>Browse, import and back up your programs.</p>
              </div>
              <div className="library-actions">
                <button
                  className="button primary"
                  onClick={() => fileInput.current?.click()}
                >
                  <FolderOpen size={16} />
                  Import .syx / library
                </button>
                <button
                  className="button"
                  onClick={() =>
                    download(
                      "trinity-studio-library.json",
                      libraryFile(patches),
                      "application/json",
                    )
                  }
                >
                  <Download size={16} />
                  Export library
                </button>
                <button className="button" onClick={saveLocal}>
                  <Save size={16} />
                  Save locally
                </button>
                <span>{visible.length} programs</span>
              </div>
              <div className="library-table">
                <div className="library-row table-head">
                  <span>PROGRAM</span>
                  <span>SOURCE</span>
                  <span>LOCATION</span>
                  <span>ACTIONS</span>
                </div>
                {visible.map((p) => (
                  <div
                    key={p.id}
                    className={`library-row ${
                      p.id === patch.id ? "selected" : ""
                    }`}
                  >
                    <button
                      className="library-name"
                      onClick={() => {
                        selectPatch(p);
                        setView("editor");
                      }}
                    >
                      <span className="library-art">
                        <AudioLines size={23} />
                      </span>
                      <span>
                        <b>{p.name}</b>
                        <small>PCM program · 433 bytes</small>
                      </span>
                    </button>
                    <span>
                      {p.source === "demo"
                        ? "Example"
                        : p.source === "device"
                          ? "TR-Rack"
                          : "File import"}
                    </span>
                    <span>
                      {p.bank
                        ? `${p.bank}${String(p.slot ?? 0).padStart(3, "0")}`
                        : "Local"}
                    </span>
                    <div>
                      <button
                        className="icon-button"
                        aria-label={`Favorite ${p.name}`}
                        onClick={() => favorite(p.id)}
                      >
                        <Heart
                          size={16}
                          fill={p.favorite ? "currentColor" : "none"}
                        />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Export ${p.name}`}
                        disabled={p.source === "demo"}
                        onClick={() =>
                          download(
                            `${safeName(p.name)}.syx`,
                            Uint8Array.from(currentDump(channel, p.data)),
                            "application/octet-stream",
                          )
                        }
                      >
                        <Download size={16} />
                      </button>
                    </div>
                  </div>
                ))}
                {!visible.length && (
                  <p className="empty">
                    No programs match this collection. Import a file or receive
                    a bank.
                  </p>
                )}
              </div>
              <div className="bank-receive panel">
                <div>
                  <h3>Receive a hardware bank</h3>
                  <p>
                    Read a complete bank without changing anything on the
                    instrument.
                  </p>
                </div>
                <select
                  aria-label="Bank to receive"
                  value={bank}
                  onChange={(e) => setBank(Number(e.target.value))}
                >
                  {BANKS.map((b, i) => (
                    <option key={b} value={i}>
                      Bank {b} · 128 programs
                    </option>
                  ))}
                </select>
                <button
                  className="button"
                  disabled={!hardware.connected || hardware.busy}
                  onClick={() =>
                    operation(async () => {
                      const result = await midi.receiveBank(bank);
                      addPatches(result);
                      notify(
                        `Received ${result.length} programs from bank ${BANKS[bank]}.`,
                      );
                    })
                  }
                >
                  <ArrowDownToLine size={15} />
                  Receive bank
                </button>
              </div>
              <p className="muted">
                A bank takes roughly 21 seconds over standard MIDI. Keep this
                tab open during the transfer.
              </p>
            </>
          )}
          {view === "monitor" && (
            <>
              <div className="page-title">
                <span className="eyebrow">DIAGNOSTICS</span>
                <h1>MIDI monitor</h1>
                <p>
                  Live MIDI traffic between this editor and your TR-Rack. Most
                  recent first.
                </p>
              </div>
              <div className="monitor-summary">
                <span className="tag">
                  {hardware.connected ? "CONNECTED" : "OFFLINE"}
                </span>
                <span>Channel {hardware.channel}</span>
                <span>{midi.logs.length} messages</span>
              </div>
              <div className="monitor">
                {midi.logs.map((log) => (
                  <div className="log-row" key={log.id}>
                    <time>{log.time}</time>
                    <span className={`log-direction ${log.direction}`}>
                      {log.direction.toUpperCase()}
                    </span>
                    <div>
                      <b>{log.label}</b>
                      <code>{log.hex}</code>
                    </div>
                  </div>
                ))}
                {!midi.logs.length && (
                  <div className="empty">
                    <Activity size={40} />
                    <h3>No MIDI messages</h3>
                    <p>Connect your MIDI interface to see messages here.</p>
                    <button
                      className="button"
                      onClick={() => setModal("connect")}
                    >
                      Set up MIDI
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
          <footer className="workspace-footer">
            <span>
              <ShieldCheck size={13} />
              Your programs stay on your computer.
            </span>
            <button onClick={() => setModal("help")}>
              Connection guide <span>↗</span>
            </button>
          </footer>
        </div>
        <section className="keyboard-dock" aria-label="Audition keyboard">
          <ResizeHandle
            label="Resize piano height"
            axis="y"
            className="keyboard-resize"
            begin={() => {
              const start = workspaceLayout.layout.keyboard;
              return (_dx, dy) => workspaceLayout.keyboard(start - dy);
            }}
            reset={() => workspaceLayout.keyboard(66)}
          />
          <AudioMonitorBar
            onSettings={() => setModal("audio")}
            autoPreview={autoPreview}
            onAutoPreview={(enabled) => {
              setAutoPreview(enabled);
              auditioner.cancel();
            }}
            onPreview={() => previewPatch(patch)}
            canPreview={
              hardware.connected && !hardware.busy && patch.source !== "demo"
            }
          />
          <PerformanceKeyboard
            onVoiceMode={(v) => change(COMMON[1], v)}
            onHold={() => change(COMMON.find((p) => p.key === "hold")!, 0)}
            connected={hardware.connected}
            velocity={velocity}
            onVelocity={setVelocity}
            sketchOn={sketchOn}
            onSketch={() => {
              enableTestTone(!sketchOn);
              setSketchOn((v) => !v);
            }}
            beforePlay={() => auditioner.cancel()}
            onError={notify}
            voiceMode={
              readParameter(patch.data, COMMON[1]) === 0
                ? "Polyphonic"
                : "Monophonic"
            }
            hold={
              readParameter(
                patch.data,
                COMMON.find((p) => p.key === "hold")!,
              ) === 1
            }
          />
          <footer className="creator-credit">
            <span>Trinity Studio</span>
            <span aria-hidden="true">·</span>
            <a href="https://bynaryman.github.io/">Binaryman · Louis Ledoux</a>
          </footer>
        </section>
      </main>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".syx,.json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importFile(f);
          e.target.value = "";
        }}
      />
      {hardware.busy && (
        <div className="transfer-indicator" role="status">
          <LoaderCircle className="spin" size={16} />
          Communicating with TR-Rack…
        </div>
      )}
      {toast && (
        <div
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <CircleHelp size={17} /> : <Check size={17} />}
          <span>{toast.text}</span>
          <button
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {modal === "connect" && (
        <Modal title="Connect your TR-Rack" onClose={() => setModal(null)}>
          <div className="connection-diagram">
            <div>
              <Monitor size={26} />
              <b>MIDI interface</b>
              <small>MIDI OUT / IN</small>
            </div>
            <div>
              <span>OUT → IN</span>
              <Link2 size={24} />
              <span>IN ← OUT</span>
            </div>
            <div>
              <Radio size={26} />
              <b>Korg TR-Rack</b>
              <small>MIDI IN / OUT</small>
            </div>
          </div>
          <p className="modal-copy">
            Use both MIDI cables. On the rack, enable System Exclusive and match
            its Global MIDI channel below.
          </p>
          {!hardware.enabled ? (
            <button
              className="button primary wide"
              onClick={() =>
                operation(async () => {
                  await midi.enable();
                  const ins = midi.state.inputs.filter((p) =>
                      /UMC404HD/i.test(p.name),
                    ),
                    outs = midi.state.outputs.filter((p) =>
                      /UMC404HD/i.test(p.name),
                    );
                  if (ins.length === 1) setInputId(ins[0].id);
                  if (outs.length === 1) setOutputId(outs[0].id);
                  notify(
                    "MIDI enabled. Check your input and output, then connect.",
                  );
                })
              }
            >
              <Usb size={17} />
              Enable MIDI access
            </button>
          ) : (
            <>
              <label className="form-field">
                MIDI input <span>Input receiving from the rack</span>
                <select
                  value={inputId}
                  onChange={(e) => setInputId(e.target.value)}
                >
                  <option value="">Choose input…</option>
                  {hardware.inputs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                MIDI output <span>Output sending to the rack</span>
                <select
                  value={outputId}
                  onChange={(e) => setOutputId(e.target.value)}
                >
                  <option value="">Choose output…</option>
                  {hardware.outputs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                Global MIDI channel
                <select
                  value={channel}
                  onChange={(e) => setChannel(Number(e.target.value))}
                >
                  {Array.from({ length: 16 }, (_, i) => (
                    <option key={i + 1}>{i + 1}</option>
                  ))}
                </select>
              </label>
              {(!hardware.inputs.length || !hardware.outputs.length) && (
                <div className="notice">
                  No MIDI ports found. Check your MIDI interface driver and
                  close other apps that may hold its MIDI ports.
                </div>
              )}
              <button
                className="button primary wide"
                disabled={!inputId || !outputId || hardware.busy}
                onClick={() =>
                  operation(async () => {
                    await midi.connect(inputId, outputId, channel);
                    notify("TR-Rack identified. Ready to receive a program.");
                    setModal(null);
                  })
                }
              >
                <Link2 size={16} />
                Connect & identify TR-Rack
              </button>
            </>
          )}
          {hardware.connected && (
            <button
              className="button wide disconnect"
              onClick={() => {
                midi.disconnect();
                setModal(null);
              }}
            >
              <Unplug size={15} />
              Disconnect
            </button>
          )}
          <p className="fineprint">
            Connection only identifies the instrument. No programs are changed.
          </p>
          {hardware.error && (
            <div className="notice error">{hardware.error}</div>
          )}
        </Modal>
      )}
      {modal === "write" && (
        <Modal
          title="Write a program to your rack"
          onClose={() => {
            if (!hardware.busy) setModal(null);
          }}
        >
          <p className="modal-copy">
            Save <strong>{patch.name}</strong> into a permanent program slot.
            The current destination is backed up locally before the write
            begins.
          </p>
          <div className="two-selects">
            <label className="form-field">
              Bank
              <select
                value={bank}
                onChange={(e) => {
                  setBank(Number(e.target.value));
                  setConfirmed(false);
                }}
              >
                {BANKS.map((b, i) => (
                  <option key={b} value={i}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              Program number (000–127)
              <input
                type="number"
                min="0"
                max="127"
                value={slot}
                onChange={(e) => {
                  setSlot(
                    Math.max(
                      0,
                      Math.min(127, Math.floor(Number(e.target.value))),
                    ),
                  );
                  setConfirmed(false);
                }}
              />
            </label>
          </div>
          <label className="confirmation">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            Replace program {BANKS[bank]}
            {String(slot).padStart(3, "0")} with “{patch.name}”.
          </label>
          <button
            className="button primary wide"
            disabled={!confirmed || hardware.busy}
            onClick={() =>
              operation(async () => {
                await midi.write(patch, bank, slot, (backup) => {
                  const backupName = `trinity-backup-${BANKS[bank]}${String(
                    slot,
                  ).padStart(3, "0")}-${Date.now()}`;
                  localStorage.setItem(backupName, libraryFile([backup]));
                  download(
                    `${backupName}.syx`,
                    Uint8Array.from(currentDump(channel, backup.data)),
                    "application/octet-stream",
                  );
                  setPatches((prev) => [backup, ...prev]);
                });
                setModal(null);
                notify(
                  `Rack confirmed: program written to ${BANKS[bank]}${String(
                    slot,
                  ).padStart(3, "0")}.`,
                );
              })
            }
          >
            <Save size={16} />
            Back up destination & write
          </button>
          <p className="fineprint">
            The rack’s Program Memory Protect must be off. Keep both MIDI cables
            connected until confirmation.
          </p>
        </Modal>
      )}
      {modal === "audio" && (
        <Modal title="Listen to your rack" onClose={() => setModal(null)}>
          <AudioSettings
            onStarted={() => {
              sketch.panic();
              setSketchOn(false);
              setModal(null);
              notify(
                "Stereo monitoring is on. Select a sound to preview it, or play the keyboard.",
              );
            }}
          />
        </Modal>
      )}
      {modal === "help" && (
        <Modal title="TR-Rack connection guide" onClose={() => setModal(null)}>
          <div className="help-step">
            <b>01</b>
            <div>
              <h3>Connect the MIDI loop</h3>
              <p>
                Interface MIDI OUT → TR-Rack MIDI IN.
                <br />
                TR-Rack MIDI OUT → Interface MIDI IN.
              </p>
            </div>
          </div>
          <div className="help-step">
            <b>02</b>
            <div>
              <h3>Enable communication</h3>
              <p>
                Allow MIDI and SysEx access in your browser. In the rack’s
                Global settings, set System Exclusive to ENA and match the
                global MIDI channel. Then choose both ports in Connection
                settings.
              </p>
            </div>
          </div>
          <div className="help-step">
            <b>03</b>
            <div>
              <h3>Receive, shape, play</h3>
              <p>
                Select a Program on the rack and press Receive here. Switch on
                Live edit to send and verify the current sound, then change
                synthesis controls in real time. Effects and name changes turn
                Live edit off; use Send to buffer or enable Live edit again to
                apply them. Write to rack only when you want to save
                permanently.
              </p>
            </div>
          </div>
          <div className="help-step">
            <b>04</b>
            <div>
              <h3>Hear every sound you browse</h3>
              <p>
                Connect the rack’s L/R outputs to a stereo pair of line inputs
                on your audio interface. Click Enable audio above the keyboard,
                allow audio access, and select IN 3–4 plus your listening
                output. Start monitoring. With MIDI connected and Preview on
                select enabled, clicking a preset or bank loads its temporary
                buffer and plays a short C4 note.
              </p>
            </div>
          </div>
          <div className="notice">
            This release edits PCM programs. Combination, Multi, drum-kit and
            PCG file editing are not yet included. Unedited bytes are preserved.
            Effects use documented native parameter values.
          </div>
          <div className="source-links">
            <a
              href="https://github.com/dave-billin/Toluene"
              target="_blank"
              rel="noreferrer"
            >
              <BookOpen size={14} />
              Research repository
            </a>
            <a
              href="https://www.korg.com/us/support/download/product/1/213/"
              target="_blank"
              rel="noreferrer"
            >
              Korg documentation ↗
            </a>
          </div>
        </Modal>
      )}
    </div>
  );
}
