import { build } from "vite";
import { cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const atRoot = process.argv.includes("--root");
const outDir = atRoot ? "dist" : "dist-public";
const base = atRoot ? "/" : "/apps/tr-rack/";
const staging = await mkdtemp(join(tmpdir(), "tr-rack-public-"));
const files = [
  "favicon.svg",
  "fonts/Sora-Regular.ttf",
  "fonts/Sora-Semibold.ttf",
  "fonts/Sora-OFL.txt",
  "fonts/VT323-Regular.woff2",
  "fonts/VT323-OFL.txt",
];
try {
  for (const file of files) {
    const target = join(staging, file);
    await mkdir(dirname(target), { recursive: true });
    await cp(join(root, "public", file), target);
  }
  await build({
    root,
    base,
    publicDir: staging,
    build: { outDir, emptyOutDir: true },
  });
  const output = await readdir(join(root, outDir), { recursive: true });
  if (output.some((file) => /captures|research|\.syx$|\.env/i.test(file)))
    throw new Error("Private content found in public build.");
  console.log(
    `Public build: ${output.length} entries; fonts, app assets and no rack captures.`,
  );
} finally {
  if (
    dirname(staging) !== resolve(tmpdir()) ||
    !staging.startsWith(join(resolve(tmpdir()), "tr-rack-public-"))
  )
    throw new Error("Unexpected staging directory");
  await rm(staging, { recursive: true, force: true });
}
