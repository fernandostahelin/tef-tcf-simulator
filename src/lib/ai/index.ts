import type { TaskTemplate, PromptItem } from "../content-types";
import { OFFICIAL_DISCLAIMER } from "../content-types";
import { anthropicProvider } from "./anthropic-provider";
import { geminiProvider } from "./gemini-provider";
import { extractJsonObject } from "./json";
import { lmstudioProvider } from "./lmstudio-provider";
import { ollamaProvider } from "./ollama-provider";
import { openaiProvider } from "./openai-provider";
import { buildScoringPrompt } from "./prompt";
import { getScoringReadiness, PROVIDER_IDS, resolveProviderId } from "./resolve-provider";
import type { ScoringOutput, ScoringProvider } from "./types";

const PROVIDERS: Record<string, ScoringProvider> = {
  anthropic: anthropicProvider,
  gemini: geminiProvider,
  lmstudio: lmstudioProvider,
  ollama: ollamaProvider,
  openai: openaiProvider,
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function getScoringProvider(): ScoringProvider {
  const readiness = getScoringReadiness();
  if (!readiness.ready && readiness.message) {
    throw new Error(readiness.message);
  }

  const providerId = resolveProviderId();
  const provider = PROVIDERS[providerId];
  if (!provider) {
    throw new Error(
      `AI_PROVIDER invalide: "${providerId}". Options disponibles: ${PROVIDER_IDS.join(", ")}.`,
    );
  }
  return provider;
}

export async function scoreWritingTask(
  params: {
    taskTemplate: TaskTemplate;
    promptItem: PromptItem;
    textResponse: string;
    wordCount: number;
    wordCountMet: boolean;
  },
  provider: ScoringProvider = getScoringProvider(),
): Promise<ScoringOutput> {
  const { system, userContent } = buildScoringPrompt(params);
  const rawText = await provider.score(system, userContent);
  const parsed = JSON.parse(extractJsonObject(rawText)) as ScoringOutput;

  return {
    linguistic: clamp(parsed.linguistic, 0, 10),
    pragmatic: clamp(parsed.pragmatic, 0, 10),
    sociolinguistic:
      parsed.sociolinguistic == null ? null : clamp(parsed.sociolinguistic, 0, 10),
    estimatedNclc: clamp(parsed.estimatedNclc, 1, 10),
    confidence: parsed.confidence,
    feedbackText: parsed.feedbackText,
    strengthsHighlighted: parsed.strengthsHighlighted,
    improvementAreas: parsed.improvementAreas,
  };
}

export function getScoringModel(): string {
  return getScoringProvider().modelId;
}

export { OFFICIAL_DISCLAIMER, getScoringReadiness };
