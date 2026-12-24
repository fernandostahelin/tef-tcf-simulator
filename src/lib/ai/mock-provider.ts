import type { ScoringProvider } from "./types";

const MOCK_SCORING_JSON = JSON.stringify({
  linguistic: 7,
  pragmatic: 7,
  sociolinguistic: 6.5,
  estimatedNclc: 7,
  confidence: "medium",
  feedbackText: "Réponse compréhensible, avec une structure claire et quelques imprécisions.",
  strengthsHighlighted: ["message compréhensible"],
  improvementAreas: ["précision grammaticale"],
});

export const mockProvider: ScoringProvider = {
  id: "mock",
  modelId: "mock-scorer",
  async score() {
    return MOCK_SCORING_JSON;
  },
  async scoreWithAudio() {
    return MOCK_SCORING_JSON;
  },
};
