import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, "..");

const inputPath = path.join(packageRoot, "style.css");
const outDir = path.join(packageRoot, "dist");
const outputPath = path.join(outDir, "style.css");

await mkdir(outDir, { recursive: true });
const css = await readFile(inputPath, "utf8");
await writeFile(outputPath, css, "utf8");
