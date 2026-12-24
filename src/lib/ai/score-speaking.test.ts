import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getTaskTemplate, pickPromptForTask } from "../content";
import { TRANSCRIPT_ONLY_PRONUNCIATION_NOTE } from "../speaking";
import { createGeminiProvider } from "./gemini-provider";
import { scoreSpeakingTask } from "./index";
import type { ScoringProvider } from "./types";

const scoringJson = JSON.stringify({
  linguistic: 7,
  pragmatic: 6.5,
  sociolinguistic: 6,
  estimatedNclc: 7,
  confidence: "medium",
  feedbackText: "Réponse claire et adaptée à la tâche.",
  strengthsHighlighted: ["questions précises"],
  improvementAreas: ["accords"],
});

function speakingFixtures() {
  const taskTemplate = getTaskTemplate("tcf-eo-task-2");
  const promptItem = pickPromptForTask("tcf-eo-task-2", "B1");
  assert.ok(taskTemplate);
  assert.ok(promptItem);
  return { taskTemplate, promptItem };
}

describe("scoreSpeakingTask", () => {
  it("scores a transcript with a mocked text provider and notes that pronunciation was not audio-assessed", async () => {
    const { taskTemplate, promptItem } = speakingFixtures();
    const calls: Array<{ system: string; userContent: string }> = [];
    const provider: ScoringProvider = {
      id: "lmstudio",
      modelId: "mock-local",
      async score(system, userContent) {
        calls.push({ system, userContent });
        return scoringJson;
      },
    };

    const result = await scoreSpeakingTask(
      {
        taskTemplate,
        promptItem,
        transcript: "Bonjour, quels sont les horaires du cours et combien coûte l'inscription ?",
      },
      provider,
    );

    assert.equal(calls.length, 1);
    assert.match(calls[0].system, /expression orale/);
    assert.match(calls[0].system, /PAS reçu d'audio/);
    assert.match(calls[0].userContent, /horaires du cours/);
    assert.equal(result.estimatedNclc, 7);
    assert.match(result.feedbackText, new RegExp(TRANSCRIPT_ONLY_PRONUNCIATION_NOTE));
  });

  it("sends inline audio to Gemini when a clip is present", async () => {
    const { taskTemplate, promptItem } = speakingFixtures();
    const calls: unknown[] = [];
    const gemini = createGeminiProvider({
      apiKey: "test-key",
      modelId: "gemini-flash-latest",
      generateContent: async (params) => {
        calls.push(params);
        return { text: scoringJson };
      },
    });

    const result = await scoreSpeakingTask(
      {
        taskTemplate,
        promptItem,
        transcript: "Je voudrais des informations sur le logement.",
        audio: { mimeType: "audio/webm", base64: "ZmFrZS1hdWRpbw==" },
      },
      gemini,
    );

    assert.equal(result.estimatedNclc, 7);
    assert.equal(result.feedbackText.includes(TRANSCRIPT_ONLY_PRONUNCIATION_NOTE), false);
    const first = calls[0] as {
      contents: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>;
    };
    assert.ok(Array.isArray(first.contents));
    assert.equal(first.contents[1]?.inlineData?.mimeType, "audio/webm");
    assert.equal(first.contents[1]?.inlineData?.data, "ZmFrZS1hdWRpbw==");
  });

  it("falls back to transcript scoring when a Gemma model cannot take audio", async () => {
    const { taskTemplate, promptItem } = speakingFixtures();
    const calls: Array<{ contents: unknown }> = [];
    const gemma = createGeminiProvider({
      apiKey: "test-key",
      modelId: "gemma-3-27b-it",
      generateContent: async (params) => {
        calls.push(params);
        return { text: scoringJson };
      },
    });

    const result = await scoreSpeakingTask(
      {
        taskTemplate,
        promptItem,
        transcript: "Pouvez-vous préciser le loyer et les charges ?",
        audio: { mimeType: "audio/webm", base64: "ZmFrZS1hdWRpbw==" },
      },
      gemma,
    );

    assert.equal(calls.length, 1);
    assert.equal(typeof calls[0].contents, "string");
    assert.match(result.feedbackText, /prononciation n'a pas été évaluée/);
  });
});
