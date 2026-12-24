import type { TaskTemplate, PromptItem } from "../content-types";
import { OFFICIAL_DISCLAIMER } from "../content-types";
import { TRANSCRIPT_ONLY_PRONUNCIATION_NOTE } from "../speaking";
import { anthropicProvider } from "./anthropic-provider";
import { geminiNeedsPromptJsonFallback, geminiProvider } from "./gemini-provider";
import { extractJsonObject } from "./json";
import { lmstudioProvider } from "./lmstudio-provider";
import { mockProvider } from "./mock-provider";
import { ollamaProvider } from "./ollama-provider";
import { openaiProvider } from "./openai-provider";
import { buildScoringPrompt } from "./prompt";
import { getScoringReadiness, PROVIDER_IDS, resolveProviderId } from "./resolve-provider";
import { buildSpeakingScoringPrompt } from "./speaking-prompt";
import type { AudioClip, ScoringOutput, ScoringProvider } from "./types";

const PROVIDERS: Record<string, ScoringProvider> = {
  anthropic: anthropicProvider,
  gemini: geminiProvider,
  lmstudio: lmstudioProvider,
  mock: mockProvider,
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

function parseScoringOutput(rawText: string): ScoringOutput {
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

export function canScoreSpeakingAudio(provider: ScoringProvider): boolean {
  if (!provider.scoreWithAudio) return false;
  if (provider.id === "gemini" && geminiNeedsPromptJsonFallback(provider.modelId)) {
    return false;
  }
  return provider.id === "gemini" || provider.id === "mock";
}

export async function scoreSpeakingTask(
  params: {
    taskTemplate: TaskTemplate;
    promptItem: PromptItem;
    transcript: string;
    audio?: AudioClip | null;
  },
  provider: ScoringProvider = getScoringProvider(),
): Promise<ScoringOutput> {
  const audio = params.audio?.base64 ? params.audio : null;
  const useAudio = Boolean(audio) && canScoreSpeakingAudio(provider);

  if (useAudio && audio && provider.scoreWithAudio) {
    try {
      const { system, userContent } = buildSpeakingScoringPrompt({
        taskTemplate: params.taskTemplate,
        promptItem: params.promptItem,
        transcript: params.transcript,
        audioAssessed: true,
      });
      const rawText = await provider.scoreWithAudio(system, userContent, audio);
      return parseScoringOutput(rawText);
    } catch {
      // Fall through to transcript scoring if multimodal audio scoring fails.
    }
  }

  const { system, userContent } = buildSpeakingScoringPrompt({
    taskTemplate: params.taskTemplate,
    promptItem: params.promptItem,
    transcript: params.transcript,
    audioAssessed: false,
  });
  const rawText = await provider.score(system, userContent);
  const scored = parseScoringOutput(rawText);
  if (!scored.feedbackText.includes(TRANSCRIPT_ONLY_PRONUNCIATION_NOTE)) {
    scored.feedbackText = `${scored.feedbackText} ${TRANSCRIPT_ONLY_PRONUNCIATION_NOTE}`.trim();
  }
  return scored;
}

export function getScoringModel(): string {
  return getScoringProvider().modelId;
}

export { OFFICIAL_DISCLAIMER, getScoringReadiness };
