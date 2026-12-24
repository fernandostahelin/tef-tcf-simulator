import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getTaskTemplate, pickPromptForTask } from "../content";
import { scoreWritingTask } from "./index";
import type { ScoringProvider } from "./types";

const scoringJson = JSON.stringify({
  linguistic: 12,
  pragmatic: 7.4,
  sociolinguistic: 5,
  estimatedNclc: 11,
  confidence: "medium",
  feedbackText: "Texte clair, avec quelques accords à revoir.",
  strengthsHighlighted: ["message compréhensible"],
  improvementAreas: ["accords"],
});

describe("scoreWritingTask", () => {
  it("parses a mocked provider response and clamps scores without calling a live model", async () => {
    const taskTemplate = getTaskTemplate("tcf-ee-task-1");
    const promptItem = pickPromptForTask("tcf-ee-task-1", "B1");
    assert.ok(taskTemplate);
    assert.ok(promptItem);

    const calls: Array<{ system: string; userContent: string }> = [];
    const provider: ScoringProvider = {
      id: "mock",
      modelId: "mock-scorer",
      async score(system, userContent) {
        calls.push({ system, userContent });
        return `Voici le résultat:\n\`\`\`json\n${scoringJson}\n\`\`\``;
      },
    };

    const result = await scoreWritingTask(
      {
        taskTemplate,
        promptItem,
        textResponse: "Bonjour, je confirme notre rendez-vous de demain matin.",
        wordCount: 8,
        wordCountMet: false,
      },
      provider,
    );

    assert.equal(calls.length, 1);
    assert.match(calls[0].system, /correcteur expert/);
    assert.match(calls[0].userContent, /Bonjour, je confirme/);
    assert.equal(result.linguistic, 10);
    assert.equal(result.pragmatic, 7.4);
    assert.equal(result.estimatedNclc, 10);
    assert.equal(result.confidence, "medium");
    assert.deepEqual(result.strengthsHighlighted, ["message compréhensible"]);
  });
});
