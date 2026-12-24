#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  chooseModel,
  lmsCandidates,
  matchApiModel,
  parseArgs,
  parseLmsList,
  parseModelsResponse,
  resolveLmsBinary,
  serverOrigin,
} from "./lmstudio-cli-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const children = new Set();

function lookup(name) {
  const result = spawnSync("which", [name], { encoding: "utf8" });
  if (result.status !== 0) return null;
  const found = result.stdout.trim().split("\n")[0];
  return found || null;
}

function findLms() {
  return resolveLmsBinary(lmsCandidates(process.platform, os.homedir()), {
    exists: fs.existsSync,
    lookup,
  });
}

function readEnvFile(name) {
  const file = path.join(ROOT, name);
  if (!fs.existsSync(file)) return "";
  return fs.readFileSync(file, "utf8");
}

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const match = readEnvFile(".env.local").match(/^(?:export\s+)?DATABASE_URL\s*=\s*(.*)$/m);
  if (match) {
    let value = match[1].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (value) return value;
  }
  return "file:./dev.db";
}

function lmStudioBaseUrl(lmsPort) {
  return `http://127.0.0.1:${lmsPort}/v1`;
}

function modelsUrl(lmsPort) {
  return `${serverOrigin(lmStudioBaseUrl(lmsPort))}/v1/models`;
}

function printMissingLms() {
  console.error(
    [
      "lms: not found",
      "Install LM Studio from https://lmstudio.ai, run ~/.lmstudio/bin/lms bootstrap, then npm run lmstudio -- --model \"<model>\".",
    ].join("\n"),
  );
}

function usage() {
  console.log(`Usage: npm run lmstudio -- [start|doctor|models|help] [options]

Commands:
  start     Start LM Studio and the simulator (default)
  doctor    Print the Node version, the lms path, and whether /v1/models is up
  models    Run lms ls and print the result
  help      Show this help

Options:
  --model <key>    Model to load (or LMSTUDIO_MODEL / LMSTUDIO_SCORING_MODEL)
  --port <n>       Simulator port (default 3000)
  --lms-port <n>   LM Studio server port (default 1234)
  --no-open        Do not open the browser
  -h, --help       Show this help
`);
}

function track(child) {
  children.add(child);
  child.on("exit", () => children.delete(child));
  return child;
}

function stopChildren(signal) {
  for (const child of children) {
    try {
      child.kill(signal);
    } catch {
      // The child has already exited.
    }
  }
}

function forwardSignals() {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      stopChildren(signal);
      process.exit(1);
    });
  }
}

function run(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = track(
      spawn(command, args, {
        cwd: ROOT,
        env,
        stdio: "inherit",
      }),
    );
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal) reject(new Error(`${command} exited by ${signal}`));
      else if (code) reject(new Error(`${command} exited with status ${code}`));
      else resolve();
    });
  });
}

function capture(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: "utf8" });
  return {
    status: result.status ?? 1,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
  };
}

async function fetchModelIds(lmsPort) {
  const response = await fetch(modelsUrl(lmsPort), { signal: AbortSignal.timeout(2000) });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return parseModelsResponse(await response.json());
}

async function pollModels(lmsPort, timeoutMs) {
  const started = Date.now();
  let lastError = new Error("LM Studio server did not become ready");
  while (Date.now() - started < timeoutMs) {
    try {
      return await fetchModelIds(lmsPort);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw lastError;
}

function isServed(selected, apiIds) {
  const needle = selected.toLowerCase().replace(/\.gguf$/, "");
  return apiIds.some((id) => {
    if (id === selected) return true;
    const haystack = id.toLowerCase();
    return haystack.includes(needle) || needle.includes(haystack);
  });
}

async function openWhenReady(port) {
  const url = `http://127.0.0.1:${port}`;
  const started = Date.now();
  while (Date.now() - started < 120000) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.status < 500) {
        spawn("open", [url], { stdio: "ignore" });
        return;
      }
    } catch {
      // The dev server is still booting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

function ensureEnvLocal(lmsPort) {
  const file = path.join(ROOT, ".env.local");
  if (fs.existsSync(file)) return;
  fs.writeFileSync(
    file,
    [
      "DATABASE_URL=file:./dev.db",
      "AI_PROVIDER=lmstudio",
      `LMSTUDIO_BASE_URL=http://127.0.0.1:${lmsPort}/v1`,
      "",
    ].join("\n"),
  );
  console.log(`Wrote ${file}`);
}

async function doctor(args) {
  console.log(`Node ${process.version}`);
  const lms = findLms();
  console.log(lms ? lms : "lms: not found");
  const url = modelsUrl(args.lmsPort);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) {
      console.log(`GET ${url}: down (${response.status})`);
      process.exitCode = 1;
      return;
    }
    console.log(`GET ${url}: ok`);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.log(`GET ${url}: down (${detail})`);
    process.exitCode = 1;
  }
}

function models() {
  const lms = findLms();
  if (!lms) {
    printMissingLms();
    process.exit(1);
  }
  const result = spawnSync(lms, ["ls"], { cwd: ROOT, stdio: "inherit" });
  process.exit(result.status ?? 1);
}

async function start(args) {
  const lms = findLms();
  if (!lms) {
    printMissingLms();
    process.exit(1);
  }

  forwardSignals();
  ensureEnvLocal(args.lmsPort);
  const dbUrl = databaseUrl();

  if (!fs.existsSync(path.join(ROOT, "node_modules", "next"))) {
    await run("npm", ["install"]);
  }

  await run("npx", ["prisma", "db", "push"], { ...process.env, DATABASE_URL: dbUrl });

  let apiIds = [];
  try {
    apiIds = await fetchModelIds(args.lmsPort);
  } catch {
    console.log(`Starting LM Studio on port ${args.lmsPort}`);
    track(
      spawn(lms, ["server", "start", "--port", String(args.lmsPort)], {
        cwd: ROOT,
        stdio: "inherit",
      }),
    );
    try {
      apiIds = await pollModels(args.lmsPort, 30000);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error(`LM Studio did not answer ${modelsUrl(args.lmsPort)} within 30s. ${detail}`);
      stopChildren("SIGTERM");
      process.exit(1);
    }
  }

  const listed = capture(lms, ["ls"]);
  const selected = chooseModel({
    requested: args.model,
    loaded: apiIds,
    downloaded: parseLmsList(listed.stdout),
  });
  if (!selected) {
    console.error(
      [
        'No LM Studio model is available. Run `lms get <model>`, then `npm run lmstudio -- --model "<model>"`.',
        "Recommended: Qwen2.5-7B-Instruct or Llama-3.1-8B-Instruct (Q4, about 4-5 GB download, 8 GB RAM minimum).",
        "Tiny models under 3B produce unreliable NCLC/CLB scores.",
      ].join("\n"),
    );
    stopChildren("SIGTERM");
    process.exit(1);
  }

  if (!isServed(selected, apiIds)) {
    console.log(`Loading ${selected}`);
    await run(lms, ["load", selected]);
    try {
      apiIds = await pollModels(args.lmsPort, 30000);
    } catch {
      // Keep the ids from before the load if the refresh fails.
    }
  }

  const scoringModel = matchApiModel(selected, apiIds);
  const appUrl = `http://127.0.0.1:${args.port}`;
  console.log(`Scoring model: ${scoringModel}`);
  console.log(
    "Use a French-capable 7B-8B instruct model (Qwen2.5-7B-Instruct or Llama-3.1-8B-Instruct). Models under 3B score unreliably.",
  );
  console.log(`Simulator: ${appUrl}`);

  const dev = track(
    spawn("npm", ["run", "dev", "--", "-p", String(args.port), "-H", "127.0.0.1"], {
      cwd: ROOT,
      stdio: "inherit",
      env: {
        ...process.env,
        AI_PROVIDER: "lmstudio",
        LMSTUDIO_BASE_URL: lmStudioBaseUrl(args.lmsPort),
        LMSTUDIO_SCORING_MODEL: scoringModel ?? "",
        DATABASE_URL: dbUrl,
      },
    }),
  );

  if (process.platform === "darwin" && !process.env.CI && args.open) {
    void openWhenReady(args.port);
  }

  const exitCode = await new Promise((resolve) => {
    dev.on("error", (error) => {
      console.error(error.message);
      resolve(1);
    });
    dev.on("exit", (code) => resolve(code ?? 1));
  });
  stopChildren("SIGTERM");
  process.exit(exitCode);
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    usage();
    process.exit(1);
  }

  if (args.command === "help") {
    usage();
    return;
  }
  if (args.command === "doctor") {
    await doctor(args);
    return;
  }
  if (args.command === "models") {
    models();
    return;
  }
  await start(args);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  stopChildren("SIGTERM");
  process.exit(1);
});
