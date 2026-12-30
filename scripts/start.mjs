import { spawn } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout } from "node:timers/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const url = "http://127.0.0.1:5173/";
const vite = resolve(root, "node_modules/vite/bin/vite.js");
if (!existsSync(vite))
  throw new Error("Run npm install before starting Trinity Studio.");
async function running() {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return (await r.text()).includes("Trinity Studio");
  } catch {
    return false;
  }
}
if (!(await running())) {
  const out = openSync(resolve(root, "studio-server.log"), "a");
  const err = openSync(resolve(root, "studio-server-error.log"), "a");
  const server = spawn(process.execPath, [vite, "--host", "127.0.0.1"], {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", out, err],
  });
  server.unref();
  for (let attempt = 0; attempt < 20; attempt++) {
    await setTimeout(500);
    if (await running()) break;
  }
}
if (!(await running()))
  throw new Error(
    "Studio could not start. Check studio-server-error.log and port 5173.",
  );
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
if (process.platform === "win32" && existsSync(edge)) {
  // The foreground app is the interactive instrument window requested by this launcher.
  const app = spawn(edge, [`--app=${url}`], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  app.unref();
  console.log(`Trinity Studio opened in Edge: ${url}`);
} else console.log(`Open Trinity Studio in Chrome or Edge: ${url}`);
