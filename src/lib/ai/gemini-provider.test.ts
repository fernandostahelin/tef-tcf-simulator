import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createGeminiProvider, isGeminiCapabilityError } from "./gemini-provider";
import { SCORING_SCHEMA } from "./schema";

const scoringJson = JSON.stringify({
  linguistic: 6,
  pragmatic: 7,
  sociolinguistic: 5,
  estimatedNclc: 7,
  confidence: "medium",
  feedbackText: "Texte clair.",
  strengthsHighlighted: ["message compréhensible"],
  improvementAreas: ["accords"],
});

describe("Gemini scoring provider", () => {
  it("asks for structured JSON with a system instruction on Gemini models", async () => {
    const calls: unknown[] = [];
    const provider = createGeminiProvider({
      apiKey: "test-key",
      modelId: "gemini-flash-latest",
      generateContent: async (params) => {
        calls.push(params);
        return { text: scoringJson };
      },
    });

    const text = await provider.score("rubrique", "réponse");
    assert.equal(text, scoringJson);
    assert.deepEqual(calls[0], {
      model: "gemini-flash-latest",
      contents: "réponse",
      config: {
        systemInstruction: "rubrique",
        responseMimeType: "application/json",
        responseJsonSchema: SCORING_SCHEMA,
      },
    });
  });

  it("falls back to prompt-based JSON when a Gemma model rejects system instructions", async () => {
    const calls: Array<{ contents: unknown; config?: { systemInstruction?: string } }> = [];
    const provider = createGeminiProvider({
      apiKey: "test-key",
      modelId: "gemma-3-27b-it",
      generateContent: async (params) => {
        calls.push(params);
        return { text: "```json\n" + scoringJson + "\n```" };
      },
    });

    const text = await provider.score("rubrique", "réponse");
    assert.equal(text, scoringJson);
    assert.equal(calls.length, 1);
    assert.match(String(calls[0].contents), /rubrique/);
    assert.match(String(calls[0].contents), /réponse/);
    assert.equal(calls[0].config, undefined);
  });

  it("falls back after a capability error on a model that usually supports structured output", async () => {
    const calls: Array<{ contents: unknown; config?: { systemInstruction?: string } }> = [];
    const provider = createGeminiProvider({
      apiKey: "test-key",
      modelId: "gemini-flash-latest",
      generateContent: async (params) => {
        calls.push(params);
        if (params.config?.responseJsonSchema) {
          throw new Error("JSON mode is not enabled for this model");
        }
        if (params.config?.systemInstruction) {
          return { text: scoringJson };
        }
        return { text: scoringJson };
      },
    });

    assert.equal(await provider.score("rubrique", "réponse"), scoringJson);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].config?.systemInstruction, "rubrique");
  });

  it("does not hide authentication failures behind the Gemma fallback", async () => {
    const provider = createGeminiProvider({
      apiKey: "bad-key",
      generateContent: async () => {
        throw new Error("API key not valid");
      },
    });

    await assert.rejects(() => provider.score("rubrique", "texte"), /API key not valid/);
  });

  it("sends multimodal inline audio when scoreWithAudio is used", async () => {
    const calls: Array<{ contents: unknown }> = [];
    const provider = createGeminiProvider({
      apiKey: "test-key",
      modelId: "gemini-flash-latest",
      generateContent: async (params) => {
        calls.push(params);
        return { text: scoringJson };
      },
    });

    assert.ok(provider.scoreWithAudio);
    const text = await provider.scoreWithAudio!("rubrique orale", "transcription", {
      mimeType: "audio/webm",
      base64: "abc123",
    });
    assert.equal(text, scoringJson);
    assert.deepEqual(calls[0], {
      model: "gemini-flash-latest",
      contents: [
        { text: "transcription" },
        { inlineData: { mimeType: "audio/webm", data: "abc123" } },
      ],
      config: {
        systemInstruction: "rubrique orale",
        responseMimeType: "application/json",
        responseJsonSchema: SCORING_SCHEMA,
      },
    });
  });

  it("detects Gemma capability errors", () => {
    assert.equal(
      isGeminiCapabilityError(new Error("JSON mode is not enabled for models/gemma-3-27b-it")),
      true,
    );
    assert.equal(isGeminiCapabilityError(new Error("API key not valid")), false);
  });
});
