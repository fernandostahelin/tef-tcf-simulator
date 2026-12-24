import { SCORING_SCHEMA } from "./schema";
import type { ScoringProvider } from "./types";

const DEFAULT_BASE_URL = "http://localhost:1234/v1";

// Local models will write until max_tokens if string fields are unbounded, which
// cuts the JSON mid-string. Keep the shared rubric schema and only add limits here.
const LMSTUDIO_SCHEMA = {
  ...SCORING_SCHEMA,
  properties: {
    ...SCORING_SCHEMA.properties,
    feedbackText: { ...SCORING_SCHEMA.properties.feedbackText, maxLength: 400 },
    strengthsHighlighted: {
      type: "array",
      maxItems: 4,
      items: { type: "string", maxLength: 120 },
    },
    improvementAreas: {
      type: "array",
      maxItems: 4,
      items: { type: "string", maxLength: 120 },
    },
  },
};

function usableScoringText(text: string): string {
  const trimmed = text.trim();
  try {
    JSON.parse(trimmed);
    return trimmed;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const slice = trimmed.slice(start, end + 1);
      try {
        JSON.parse(slice);
        return slice;
      } catch {
        // Fall through to the French error.
      }
    }
    throw new Error("Le modèle local n'a pas renvoyé un JSON de correction utilisable.");
  }
}

export type LmStudioProviderOptions = {
  baseUrl?: string;
  modelId?: string;
  fetchImpl?: typeof fetch;
};

export function createLmStudioProvider(options: LmStudioProviderOptions = {}): ScoringProvider {
  const baseUrl = (options.baseUrl ?? process.env.LMSTUDIO_BASE_URL ?? DEFAULT_BASE_URL).replace(
    /\/+$/,
    "",
  );
  const modelId = options.modelId ?? process.env.LMSTUDIO_SCORING_MODEL ?? "";
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    id: "lmstudio",
    modelId,
    async score(system, userContent) {
      if (!modelId) {
        throw new Error(
          "LMSTUDIO_SCORING_MODEL manquant — indiquez l'identifiant du modèle chargé dans LM Studio (lms ls).",
        );
      }

      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: modelId,
            temperature: 0,
            max_tokens: 500,
            messages: [
              { role: "system", content: system },
              { role: "user", content: userContent },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "scoring_result",
                strict: true,
                schema: LMSTUDIO_SCHEMA,
              },
            },
          }),
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(
          `Impossible de joindre LM Studio à ${baseUrl} — lancez le serveur local (lms server start) et chargez le modèle "${modelId}". ${detail}`,
        );
      }

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(
          `Erreur du serveur LM Studio (${response.status}) à ${baseUrl} — vérifiez que le serveur est lancé et que le modèle "${modelId}" est chargé (lms load ${modelId}). ${detail}`,
        );
      }

      const data = (await response.json()) as {
        choices?: Array<{
          message?: { content?: string | null; reasoning_content?: string | null };
        }>;
      };
      const message = data.choices?.[0]?.message;
      const text = message?.content?.trim() || message?.reasoning_content?.trim();
      if (!text) {
        throw new Error("Aucune réponse de correction reçue (LM Studio).");
      }
      return usableScoringText(text);
    },
  };
}

export const lmstudioProvider = createLmStudioProvider();
