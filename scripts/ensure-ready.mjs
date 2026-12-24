#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { defaultEnvFromExample, isNodeSupported, readEnvValue } from "./setup-lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!isNodeSupported()) {
  fail(`Node.js 20+ is required (found ${process.version}).`);
}

const envPath = path.join(ROOT, ".env.local");
const examplePath = path.join(ROOT, ".env.example");
if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
  fs.writeFileSync(envPath, defaultEnvFromExample(fs.readFileSync(examplePath, "utf8")));
  console.log("Created .env.local from .env.example (AI_PROVIDER=gemini).");
}

const envContents = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
const databaseUrl = process.env.DATABASE_URL || readEnvValue(envContents, "DATABASE_URL") || "file:./dev.db";
if (databaseUrl.startsWith("file:")) {
  const dbFile = databaseUrl.replace(/^file:/, "");
  const dbPath = path.isAbsolute(dbFile) ? dbFile : path.join(ROOT, "prisma", dbFile.replace(/^\.\//, ""));
  if (!fs.existsSync(dbPath) && !fs.existsSync(path.join(ROOT, "prisma", "dev.db"))) {
    const result = spawnSync("npx", ["prisma", "db", "push"], {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });
    if (result.status) fail("prisma db push failed. Run npm run setup.");
  }
}
