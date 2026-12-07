import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const result = spawnSync(
  process.execPath,
  [
    join(root, "node_modules", "vitest", "vitest.mjs"),
    "run",
    "src/lib/documents",
    ...process.argv.slice(2),
  ],
  { cwd: root, stdio: "inherit" },
);

process.exit(result.status ?? 1);
