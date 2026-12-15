import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8" },
)
  .trim()
  .split(/\r?\n/)
  .filter(Boolean);
const patterns = [
  /AIza[0-9A-Za-z_-]{30,}/,
  /sk-or-v1-[0-9a-f]{30,}/,
  /gsk_[A-Za-z0-9]{30,}/,
  /xai-[A-Za-z0-9_-]{30,}/,
  /tgp_v1_[A-Za-z0-9_-]{20,}/,
  /fw_[A-Za-z0-9]{15,}/,
];
const leaked = [];
for (const file of files) {
  if (!/\.(ts|tsx|js|mjs|json|md|yml|yaml|html|css|example)$/.test(file))
    continue;
  const text = await fs.readFile(file, "utf8");
  if (patterns.some((p) => p.test(text))) leaked.push(file);
}
if (files.includes(".env")) leaked.push(".env");
if (leaked.length) {
  console.error("FAIL: Possible credential in files:", leaked.join(", "));
  process.exitCode = 1;
} else
  console.log(
    `PASS: ${files.length} publishable files scanned; no credential patterns found. .env is excluded.`,
  );
