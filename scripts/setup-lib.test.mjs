import assert from "node:assert/strict";
import test from "node:test";

import {
  defaultEnvFromExample,
  hasUsableSecret,
  isNodeSupported,
  readEnvValue,
  setupSummary,
  upsertEnvValue,
} from "./setup-lib.mjs";

test("requires Node 20+", () => {
  assert.equal(isNodeSupported("v20.11.0"), true);
  assert.equal(isNodeSupported("v18.19.0"), false);
});

test("treats example placeholders as missing keys", () => {
  assert.equal(hasUsableSecret("..."), false);
  assert.equal(hasUsableSecret("real-key"), true);
});

test("rewrites the example env to Gemini defaults", () => {
  const example = 'AI_PROVIDER="anthropic"\nGEMINI_API_KEY="..."\nGEMINI_SCORING_MODEL="gemini-flash-latest"\n';
  const next = defaultEnvFromExample(example);
  assert.equal(readEnvValue(next, "AI_PROVIDER"), "gemini");
  assert.equal(readEnvValue(next, "GEMINI_API_KEY"), "");
});

test("updates an existing env key in place", () => {
  const next = upsertEnvValue('AI_PROVIDER="lmstudio"\n', "AI_PROVIDER", "gemini");
  assert.equal(readEnvValue(next, "AI_PROVIDER"), "gemini");
});

test("setup summary tells the user how to finish Gemini or local setup", () => {
  const summary = setupSummary({
    envCreated: true,
    geminiKeyPresent: false,
    audioGenerated: false,
  });
  assert.match(summary, /GEMINI_API_KEY/);
  assert.match(summary, /npm run dev/);
  assert.match(summary, /npm run lmstudio/);
});
