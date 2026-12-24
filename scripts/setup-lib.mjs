export const PLACEHOLDER_KEYS = new Set(["", "...", "sk-...", "sk-ant-...", "your-key-here"]);

export function nodeMajor(version = process.version) {
  return Number.parseInt(String(version).replace(/^v/, "").split(".")[0] ?? "0", 10);
}

export function isNodeSupported(version = process.version) {
  return nodeMajor(version) >= 20;
}

export function hasUsableSecret(value) {
  if (!value) return false;
  const trimmed = String(value).trim().replace(/^["']|["']$/g, "");
  return trimmed.length > 0 && !PLACEHOLDER_KEYS.has(trimmed);
}

export function readEnvValue(contents, name) {
  const match = contents.match(new RegExp(`^(?:export\\s+)?${name}\\s*=\\s*(.*)$`, "m"));
  if (!match) return "";
  let value = match[1].trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return value;
}

export function upsertEnvValue(contents, name, value) {
  const line = `${name}="${value}"`;
  const pattern = new RegExp(`^(?:export\\s+)?${name}\\s*=.*$`, "m");
  if (pattern.test(contents)) return contents.replace(pattern, line);
  const suffix = contents.endsWith("\n") || contents.length === 0 ? "" : "\n";
  return `${contents}${suffix}${line}\n`;
}

export function defaultEnvFromExample(exampleContents) {
  let next = exampleContents;
  next = upsertEnvValue(next, "AI_PROVIDER", "gemini");
  next = upsertEnvValue(next, "GEMINI_SCORING_MODEL", "gemini-flash-latest");
  if (!hasUsableSecret(readEnvValue(next, "GEMINI_API_KEY"))) {
    next = upsertEnvValue(next, "GEMINI_API_KEY", "");
  }
  return next;
}

export function setupSummary({ envCreated, geminiKeyPresent, audioGenerated }) {
  const lines = [
    envCreated ? "Created .env.local with AI_PROVIDER=gemini." : "Kept the existing .env.local.",
    geminiKeyPresent
      ? "Gemini scoring is configured."
      : "Add a free Google AI Studio key to .env.local as GEMINI_API_KEY (https://aistudio.google.com/apikey).",
    audioGenerated
      ? "Listening audio files are ready."
      : "Listening will use the browser's French voice until you run npm run generate:audio.",
    "Start the simulator with: npm run dev",
    "Local Mac option: npm run lmstudio",
  ];
  return lines.join("\n");
}
