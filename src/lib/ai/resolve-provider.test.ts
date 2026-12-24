import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getScoringReadiness, resolveProviderId } from "./resolve-provider";

describe("resolveProviderId", () => {
  it("defaults to Gemini when AI_PROVIDER is unset", () => {
    assert.equal(resolveProviderId({}), "gemini");
  });

  it("keeps an explicit local provider", () => {
    assert.equal(resolveProviderId({ AI_PROVIDER: "lmstudio" }), "lmstudio");
    assert.equal(resolveProviderId({ AI_PROVIDER: "ollama" }), "ollama");
  });
});

describe("getScoringReadiness", () => {
  it("asks for a Google AI Studio key when Gemini is the default and no key is set", () => {
    const status = getScoringReadiness({ AI_PROVIDER: "gemini" });
    assert.equal(status.ready, false);
    assert.match(status.message ?? "", /GEMINI_API_KEY/);
    assert.match(status.message ?? "", /aistudio.google.com/);
  });

  it("treats placeholder keys as missing", () => {
    const status = getScoringReadiness({
      AI_PROVIDER: "gemini",
      GEMINI_API_KEY: "...",
    });
    assert.equal(status.ready, false);
  });

  it("is ready when a Gemini key is present", () => {
    const status = getScoringReadiness({
      GEMINI_API_KEY: "test-key",
    });
    assert.equal(status.providerId, "gemini");
    assert.equal(status.modelId, "gemini-flash-latest");
    assert.equal(status.ready, true);
  });

  it("treats the mock provider as ready without a live model", () => {
    const status = getScoringReadiness({ AI_PROVIDER: "mock" });
    assert.equal(status.providerId, "mock");
    assert.equal(status.ready, true);
  });

  it("requires a loaded LM Studio model id", () => {
    const status = getScoringReadiness({ AI_PROVIDER: "lmstudio" });
    assert.equal(status.ready, false);
    assert.match(status.message ?? "", /LMSTUDIO_SCORING_MODEL/);
  });
});
