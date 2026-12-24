import path from "node:path";

export function lmsCandidates(platform, home) {
  const candidates = [
    "lms",
    path.join(home, ".lmstudio", "bin", "lms"),
    path.join(home, ".cache", "lm-studio", "bin", "lms"),
    "/opt/homebrew/bin/lms",
    "/usr/local/bin/lms",
  ];
  if (platform === "darwin") {
    candidates.push(
      "/Applications/LM Studio.app/Contents/Resources/lms",
      path.join(home, "Applications", "LM Studio.app", "Contents", "Resources", "lms"),
    );
  }
  return candidates;
}

export function resolveLmsBinary(candidates, { exists, lookup }) {
  for (const candidate of candidates) {
    if (candidate === "lms") {
      const found = lookup("lms");
      if (found) return found;
      continue;
    }
    if (exists(candidate)) return candidate;
  }
  return null;
}

function modelKey(row) {
  if (typeof row === "string") return row;
  if (!row || typeof row !== "object") return null;
  return row.key || row.modelKey || row.identifier || row.path || row.id || row.displayName || null;
}

export function parseLmsList(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const data = JSON.parse(trimmed);
      const rows = Array.isArray(data) ? data : data.models ?? data.data ?? data.downloaded ?? [];
      return rows.map(modelKey).filter(Boolean);
    } catch {
      // Fall through to the plain-text list.
    }
  }

  const ids = [];
  for (const line of trimmed.split("\n")) {
    const token = line.trim().split(/\s+/)[0];
    if (!token || token.length < 3) continue;
    if (!/^[A-Za-z0-9][A-Za-z0-9._:+/@-]+$/.test(token)) continue;
    if (!(token.includes("-") || token.includes("/") || token.toLowerCase().endsWith(".gguf"))) continue;
    ids.push(token);
  }
  return ids;
}

export function parseModelsResponse(body) {
  const rows = body?.data ?? [];
  return rows.map((row) => row?.id).filter(Boolean);
}

export function chooseModel({ requested, loaded, downloaded }) {
  if (requested) return requested;
  if (loaded?.length) return loaded[0];
  if (downloaded?.length) return downloaded[0];
  return null;
}

export function matchApiModel(requested, apiIds) {
  if (!apiIds?.length) return requested ?? null;
  if (!requested) return apiIds[0];
  const exact = apiIds.find((id) => id === requested);
  if (exact) return exact;
  const needle = requested.toLowerCase().replace(/\.gguf$/, "");
  const fuzzy = apiIds.find((id) => {
    const haystack = id.toLowerCase();
    return haystack.includes(needle) || needle.includes(haystack);
  });
  return fuzzy ?? apiIds[0];
}

export function serverOrigin(baseUrl) {
  return new URL(baseUrl).origin;
}

export function parseArgs(argv, env = process.env) {
  const args = {
    command: "start",
    model: env.LMSTUDIO_MODEL || env.LMSTUDIO_SCORING_MODEL || "",
    port: Number(env.PORT || 3000),
    lmsPort: Number(env.LMSTUDIO_PORT || 1234),
    open: true,
    help: false,
  };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--help" || token === "-h") args.help = true;
    else if (token === "--no-open") args.open = false;
    else if (token === "--model") args.model = argv[++i] ?? "";
    else if (token === "--port") args.port = Number(argv[++i]);
    else if (token === "--lms-port") args.lmsPort = Number(argv[++i]);
    else if (token.startsWith("-")) throw new Error(`Unknown option: ${token}`);
    else rest.push(token);
  }
  if (rest[0]) args.command = rest[0];
  if (!["start", "doctor", "models", "help"].includes(args.command)) {
    throw new Error(`Unknown command: ${args.command}. Use start, doctor, or models.`);
  }
  if (args.help) args.command = "help";
  return args;
}
