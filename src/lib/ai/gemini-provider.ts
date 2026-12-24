import { GoogleGenAI } from "@google/genai";
import { extractJsonObject } from "./json";
import { SCORING_SCHEMA } from "./schema";
import type { ScoringProvider } from "./types";

export const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";

export type GeminiGenerateContent = (params: {
  model: string;
  contents: string;
  config?: {
    systemInstruction?: string;
    responseMimeType?: string;
    responseJsonSchema?: unknown;
  };
}) => Promise<{ text?: string | null }>;

export type GeminiProviderOptions = {
  apiKey?: string;
  modelId?: string;
  generateContent?: GeminiGenerateContent;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isGeminiCapabilityError(error: unknown): boolean {
  return /developer instruction is not enabled|json mode is not enabled|systeminstruction|system instruction|responsejsonschema|responseschema|unknown name ["']?(systeminstruction|responsejsonschema|responsemimetype)/i.test(
    errorMessage(error),
  );
}

function promptOnlyContents(system: string, userContent: string): string {
  return `${system}

Réponds uniquement avec un objet JSON conforme à ce schéma, sans texte additionnel:
${JSON.stringify(SCORING_SCHEMA)}

${userContent}`;
}

/** Gemma 3 and earlier reject systemInstruction and JSON mode on Google AI Studio. */
export function geminiNeedsPromptJsonFallback(modelId: string): boolean {
  return /(?:^|\/)gemma-[123](?:-|$)/i.test(modelId);
}

export function createGeminiProvider(options: GeminiProviderOptions = {}): ScoringProvider {
  const modelId = options.modelId ?? process.env.GEMINI_SCORING_MODEL ?? DEFAULT_GEMINI_MODEL;
  let client: GoogleGenAI | null = null;

  const generateContent: GeminiGenerateContent =
    options.generateContent ??
    (async (params) => {
      const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "GEMINI_API_KEY manquant — créez une clé gratuite sur https://aistudio.google.com/apikey et ajoutez-la dans .env.local.",
        );
      }
      if (!client) client = new GoogleGenAI({ apiKey });
      return client.models.generateContent(params);
    });

  return {
    id: "gemini",
    modelId,
    async score(system, userContent) {
      const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
      if (!options.generateContent && !apiKey) {
        throw new Error(
          "GEMINI_API_KEY manquant — créez une clé gratuite sur https://aistudio.google.com/apikey et ajoutez-la dans .env.local.",
        );
      }

      const promptOnlyAttempt = {
        contents: promptOnlyContents(system, userContent),
      };
      const attempts: Array<{
        contents: string;
        config?: {
          systemInstruction?: string;
          responseMimeType?: string;
          responseJsonSchema?: unknown;
        };
      }> = geminiNeedsPromptJsonFallback(modelId)
        ? [promptOnlyAttempt]
        : [
            {
              contents: userContent,
              config: {
                systemInstruction: system,
                responseMimeType: "application/json",
                responseJsonSchema: SCORING_SCHEMA,
              },
            },
            {
              contents: userContent,
              config: {
                systemInstruction: system,
                responseMimeType: "application/json",
              },
            },
            promptOnlyAttempt,
          ];

      let lastError: unknown;
      for (const [index, attempt] of attempts.entries()) {
        try {
          const response = await generateContent({
            model: modelId,
            contents: attempt.contents,
            config: attempt.config,
          });
          const text = response.text?.trim();
          if (!text) {
            throw new Error("Aucune réponse de correction reçue (Gemini).");
          }
          return extractJsonObject(text);
        } catch (error) {
          lastError = error;
          const canFallback = index < attempts.length - 1 && isGeminiCapabilityError(error);
          if (!canFallback) {
            throw error instanceof Error ? error : new Error(errorMessage(error));
          }
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new Error("Aucune réponse de correction reçue (Gemini).");
    },
  };
}

export const geminiProvider = createGeminiProvider();
