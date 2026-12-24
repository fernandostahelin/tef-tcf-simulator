export const PROVIDER_IDS = ["gemini", "anthropic", "openai", "lmstudio", "ollama", "mock"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];
export type EnvMap = Record<string, string | undefined>;

const PLACEHOLDER_KEYS = new Set(["", "...", "sk-...", "sk-ant-...", "your-key-here"]);

export function hasUsableSecret(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !PLACEHOLDER_KEYS.has(trimmed);
}

export function resolveProviderId(env: EnvMap = process.env): string {
  const explicit = env.AI_PROVIDER?.trim();
  if (explicit) return explicit;
  return "gemini";
}

export function defaultModelId(providerId: string, env: EnvMap = process.env): string {
  switch (providerId) {
    case "gemini":
      return env.GEMINI_SCORING_MODEL?.trim() || "gemini-flash-latest";
    case "anthropic":
      return env.ANTHROPIC_SCORING_MODEL?.trim() || "claude-opus-4-8";
    case "openai":
      return env.OPENAI_SCORING_MODEL?.trim() || "gpt-5";
    case "lmstudio":
      return env.LMSTUDIO_SCORING_MODEL?.trim() || "";
    case "ollama":
      return env.OLLAMA_SCORING_MODEL?.trim() || "llama3.1";
    case "mock":
      return "mock-scorer";
    default:
      return "";
  }
}

export interface ScoringReadiness {
  providerId: string;
  modelId: string;
  ready: boolean;
  message: string | null;
}

export function getScoringReadiness(env: EnvMap = process.env): ScoringReadiness {
  const providerId = resolveProviderId(env);
  const modelId = defaultModelId(providerId, env);

  if (!PROVIDER_IDS.includes(providerId as ProviderId)) {
    return {
      providerId,
      modelId,
      ready: false,
      message: `AI_PROVIDER invalide: "${providerId}". Options: ${PROVIDER_IDS.join(", ")}.`,
    };
  }

  if (providerId === "gemini" && !hasUsableSecret(env.GEMINI_API_KEY)) {
    return {
      providerId,
      modelId,
      ready: false,
      message:
        "GEMINI_API_KEY manquant. Créez une clé gratuite sur https://aistudio.google.com/apikey, collez-la dans .env.local, puis relancez le simulateur. Pour un modèle local, utilisez AI_PROVIDER=lmstudio ou AI_PROVIDER=ollama.",
    };
  }

  if (providerId === "anthropic" && !hasUsableSecret(env.ANTHROPIC_API_KEY)) {
    return {
      providerId,
      modelId,
      ready: false,
      message:
        "ANTHROPIC_API_KEY manquant. Ajoutez la clé dans .env.local, ou passez à AI_PROVIDER=gemini avec une clé Google AI Studio.",
    };
  }

  if (providerId === "openai" && !hasUsableSecret(env.OPENAI_API_KEY)) {
    return {
      providerId,
      modelId,
      ready: false,
      message:
        "OPENAI_API_KEY manquant. Ajoutez la clé dans .env.local, ou passez à AI_PROVIDER=gemini avec une clé Google AI Studio.",
    };
  }

  if (providerId === "lmstudio" && !modelId) {
    return {
      providerId,
      modelId,
      ready: false,
      message:
        "LMSTUDIO_SCORING_MODEL manquant. Chargez un modèle dans LM Studio (lms ls), ou lancez npm run lmstudio.",
    };
  }

  return { providerId, modelId, ready: true, message: null };
}
