import assert from "node:assert/strict";
import test from "node:test";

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

test("finds the Mac LM Studio CLI outside PATH", () => {
  const home = "/Users/ada";
  const candidates = lmsCandidates("darwin", home);
  assert.ok(candidates.includes("/Users/ada/.lmstudio/bin/lms"));
  assert.ok(candidates.includes("/Applications/LM Studio.app/Contents/Resources/lms"));

  const resolved = resolveLmsBinary(candidates, {
    exists: (candidate) => candidate === "/Users/ada/.lmstudio/bin/lms",
    lookup: () => null,
  });
  assert.equal(resolved, "/Users/ada/.lmstudio/bin/lms");
});

test("prefers lms on PATH", () => {
  const candidates = lmsCandidates("darwin", "/Users/ada");
  const resolved = resolveLmsBinary(candidates, {
    exists: () => false,
    lookup: (name) => (name === "lms" ? "/opt/homebrew/bin/lms" : null),
  });
  assert.equal(resolved, "/opt/homebrew/bin/lms");
});

test("parseLmsList reads a plain-text list and a JSON models payload", () => {
  const text = [
    "Qwen2.5-7B-Instruct-Q4_K_M.gguf    downloaded",
    "mistral-7b-instruct-v0.3",
  ].join("\n");
  assert.deepEqual(parseLmsList(text), [
    "Qwen2.5-7B-Instruct-Q4_K_M.gguf",
    "mistral-7b-instruct-v0.3",
  ]);
  assert.deepEqual(parseLmsList(JSON.stringify({ models: [{ key: "qwen" }] })), ["qwen"]);
});

test("chooseModel prefers requested, else loaded, else downloaded", () => {
  assert.equal(
    chooseModel({ requested: "asked", loaded: ["loaded"], downloaded: ["downloaded"] }),
    "asked",
  );
  assert.equal(
    chooseModel({ requested: "", loaded: ["loaded"], downloaded: ["downloaded"] }),
    "loaded",
  );
  assert.equal(chooseModel({ requested: "", loaded: [], downloaded: ["downloaded"] }), "downloaded");
  assert.equal(chooseModel({ requested: "", loaded: [], downloaded: [] }), null);
});

test("matchApiModel, parseModelsResponse, and serverOrigin", () => {
  assert.equal(
    matchApiModel("Qwen2.5-7B-Instruct-Q4_K_M.gguf", ["qwen2.5-7b-instruct", "other"]),
    "qwen2.5-7b-instruct",
  );
  assert.equal(matchApiModel("", ["qwen2.5-7b-instruct", "other"]), "qwen2.5-7b-instruct");
  assert.deepEqual(
    parseModelsResponse({ data: [{ id: "qwen2.5-7b-instruct" }, { id: "other" }, {}] }),
    ["qwen2.5-7b-instruct", "other"],
  );
  assert.equal(serverOrigin("http://127.0.0.1:1234/v1"), "http://127.0.0.1:1234");
});

test("parseArgs reads model, port, no-open, and command", () => {
  const args = parseArgs(["--model", "qwen", "--port", "3847", "--no-open", "doctor"], {});
  assert.equal(args.command, "doctor");
  assert.equal(args.model, "qwen");
  assert.equal(args.port, 3847);
  assert.equal(args.open, false);
});
