// `npm run data`: runs the Python exporter with the project's virtual environment, then refreshes the data inside an
// existing production build (dist/) too, so a running `npm run preview` never serves stale results.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dash = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(dash, "..");
const candidates = [join(root, ".venv", "Scripts", "python.exe"), join(root, ".venv", "bin", "python")];
const py = candidates.find(existsSync) ?? "python";
const r = spawnSync(py, [join(dash, "scripts", "export_data.py"), ...process.argv.slice(2)], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);

const built = join(dash, "dist");
if (existsSync(built)) {
  rmSync(join(built, "data"), { recursive: true, force: true });
  cpSync(join(dash, "public", "data"), join(built, "data"), { recursive: true });
  console.log("refreshed the data inside dist/ as well");
}
