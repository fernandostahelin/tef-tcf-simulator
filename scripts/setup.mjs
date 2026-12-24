#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { fileURLToPath } from "node:url";

import {
  defaultEnvFromExample,
  hasUsableSecret,
  isNodeSupported,
  readEnvValue,
  setupSummary,
  upsertEnvValue,
} from "./setup-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  if (result.status) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

function pythonForAudio() {
  const venvPython = path.join(ROOT, ".venv-audio", "bin", "python");
  if (fs.existsSync(venvPython)) return venvPython;
  return "python3";
}

async function maybeAskForGeminiKey(envPath) {
  if (!stdin.isTTY) return;
  const contents = fs.readFileSync(envPath, "utf8");
  if (hasUsableSecret(readEnvValue(contents, "GEMINI_API_KEY"))) return;
  if (readEnvValue(contents, "AI_PROVIDER") && readEnvValue(contents, "AI_PROVIDER") !== "gemini") {
    return;
  }

  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const answer = (
      await rl.question(
        "Paste a free Google AI Studio key (https://aistudio.google.com/apikey), or press Enter to skip: ",
      )
    ).trim();
    if (answer) {
      fs.writeFileSync(envPath, upsertEnvValue(contents, "GEMINI_API_KEY", answer));
    }
  } finally {
    rl.close();
  }
}

function tryGenerateAudio() {
  const python = pythonForAudio();
  const probe = spawnSync(python, ["-c", "import edge_tts"], { cwd: ROOT, encoding: "utf8" });
  if (probe.status !== 0) {
    const venv = path.join(ROOT, ".venv-audio");
    const created = spawnSync("python3", ["-m", "venv", venv], { cwd: ROOT, stdio: "inherit" });
    if (created.status) return false;
    const pip = spawnSync(path.join(venv, "bin", "pip"), ["install", "edge-tts"], {
      cwd: ROOT,
      stdio: "inherit",
    });
    if (pip.status) return false;
  }

  const generated = spawnSync(pythonForAudio(), ["scripts/generate_audio.py", "--backend", "edge"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  return generated.status === 0;
}

async function main() {
  if (!isNodeSupported()) {
    console.error(`Node.js 20+ is required (found ${process.version}).`);
    process.exit(1);
  }

  if (!fs.existsSync(path.join(ROOT, "node_modules", "next"))) {
    run("npm", ["install"]);
  }

  const envPath = path.join(ROOT, ".env.local");
  const examplePath = path.join(ROOT, ".env.example");
  let envCreated = false;
  if (!fs.existsSync(envPath)) {
    fs.writeFileSync(envPath, defaultEnvFromExample(fs.readFileSync(examplePath, "utf8")));
    envCreated = true;
    console.log(`Wrote ${envPath}`);
  }

  await maybeAskForGeminiKey(envPath);

  const envContents = fs.readFileSync(envPath, "utf8");
  const databaseUrl = process.env.DATABASE_URL || readEnvValue(envContents, "DATABASE_URL") || "file:./dev.db";
  run("npx", ["prisma", "db", "push"], { DATABASE_URL: databaseUrl });

  const audioGenerated = tryGenerateAudio();
  console.log(
    setupSummary({
      envCreated,
      geminiKeyPresent: hasUsableSecret(readEnvValue(fs.readFileSync(envPath, "utf8"), "GEMINI_API_KEY")),
      audioGenerated,
    }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
