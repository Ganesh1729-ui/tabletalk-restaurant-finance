// Upload only the app's runtime variables, never the whole .env file.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import dotenv from "dotenv";
const envFile = await fs.readFile(".env", "utf8");
const values = dotenv.parse(envFile);
if (!values.ANSWER_SIGNING_KEY) {
  values.ANSWER_SIGNING_KEY = randomBytes(32).toString("hex");
  await fs.appendFile(
    ".env",
    `\nANSWER_SIGNING_KEY=${values.ANSWER_SIGNING_KEY}\n`,
  );
}
const cli =
  process.env.VERCEL_CLI_PATH ||
  path.join(
    os.homedir(),
    "AppData",
    "Roaming",
    "npm",
    "node_modules",
    "vercel",
    "dist",
    "vc.js",
  );
for (const name of [
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "ANSWER_SIGNING_KEY",
]) {
  if (!values[name]) continue;
  try {
    execFileSync(
      process.execPath,
      [
        cli,
        "env",
        "add",
        name,
        "production",
        "--sensitive",
        "--force",
        "--yes",
      ],
      { input: values[name], stdio: ["pipe", "pipe", "pipe"], timeout: 45000 },
    );
    console.log(`Configured ${name} (value hidden)`);
  } catch {
    console.error(
      `Could not configure ${name}. Run vercel env add ${name} production manually.`,
    );
    process.exit(1);
  }
}
for (const [name, value] of Object.entries({
  AI_PROVIDER: "auto",
  GEMINI_MODEL: "gemini-3.5-flash-lite",
  GROQ_MODEL: "openai/gpt-oss-120b",
  OPENROUTER_MODEL: "openrouter/free",
  AI_DAILY_REQUEST_LIMIT: "100",
})) {
  try {
    execFileSync(
      process.execPath,
      [cli, "env", "add", name, "production", "--yes", "--force"],
      { input: value, stdio: ["pipe", "pipe", "pipe"], timeout: 45000 },
    );
    console.log(`Configured ${name}`);
  } catch {
    console.error(`Could not configure ${name}`);
    process.exit(1);
  }
}
