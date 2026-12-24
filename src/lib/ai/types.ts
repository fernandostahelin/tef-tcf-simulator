// Provider-agnostic scoring types. Every AI provider (Anthropic, Gemini, LM Studio, ...)
// implements ScoringProvider and returns raw JSON text matching SCORING_SCHEMA
// (see ./schema.ts) — parsing/validation/clamping happens once in ./index.ts.

export interface ScoringOutput {
  linguistic: number;
  pragmatic: number;
  sociolinguistic: number | null;
  estimatedNclc: number;
  confidence: "low" | "medium" | "high";
  feedbackText: string;
  strengthsHighlighted: string[];
  improvementAreas: string[];
}

export interface AudioClip {
  mimeType: string;
  base64: string;
}

export interface ScoringProvider {
  id: string;
  modelId: string;
  /** Sends the rubric (system) + submission (userContent) and returns raw JSON text. */
  score(system: string, userContent: string): Promise<string>;
  /** Optional multimodal path used by Gemini when a speaking clip is available. */
  scoreWithAudio?(system: string, userContent: string, audio: AudioClip): Promise<string>;
}
