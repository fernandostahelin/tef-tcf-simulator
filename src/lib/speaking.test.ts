import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getTaskTemplate } from "./content";
import {
  countTranscriptWords,
  speakingPhaseAt,
  speakingPrepSeconds,
  speakingSecondsLeftInPhase,
} from "./speaking";

describe("speaking task timing", () => {
  it("keeps TCF task 2 in preparation for the first two minutes", () => {
    const task = getTaskTemplate("tcf-eo-task-2");
    assert.ok(task);
    assert.equal(speakingPrepSeconds(task), 120);
    assert.equal(speakingPhaseAt(0, task), "prep");
    assert.equal(speakingPhaseAt(119, task), "prep");
    assert.equal(speakingPhaseAt(120, task), "speak");
    assert.equal(speakingSecondsLeftInPhase(30, task), 90);
    assert.equal(speakingPhaseAt(330, task), "review");
  });

  it("starts TCF task 1 immediately with a two-minute speaking window", () => {
    const task = getTaskTemplate("tcf-eo-task-1");
    assert.ok(task);
    assert.equal(speakingPhaseAt(0, task), "speak");
    assert.equal(speakingSecondsLeftInPhase(0, task), 120);
  });

  it("counts transcript words for fallback submissions", () => {
    assert.equal(countTranscriptWords("  Bonjour, je m'appelle Camille.  "), 4);
    assert.equal(countTranscriptWords("   "), 0);
  });
});
