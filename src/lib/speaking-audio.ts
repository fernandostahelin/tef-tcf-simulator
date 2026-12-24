import fs from "node:fs/promises";
import path from "node:path";

const AUDIO_DIR = path.join(process.cwd(), "data", "speaking-audio");
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

const MIME_TO_EXT: Record<string, string> = {
  "audio/webm": "webm",
  "audio/webm;codecs=opus": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "mp4",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};

export function extensionForMime(mimeType: string): string {
  return MIME_TO_EXT[mimeType] ?? MIME_TO_EXT[mimeType.split(";")[0] ?? ""] ?? "webm";
}

export function decodeAudioBase64(base64: string): Buffer {
  const cleaned = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const buffer = Buffer.from(cleaned, "base64");
  if (buffer.length === 0) {
    throw new Error("Enregistrement audio vide.");
  }
  if (buffer.length > MAX_AUDIO_BYTES) {
    throw new Error("L'enregistrement audio est trop volumineux.");
  }
  return buffer;
}

export async function saveSpeakingAudio(
  submissionId: string,
  mimeType: string,
  base64: string,
): Promise<string> {
  const buffer = decodeAudioBase64(base64);
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  const filename = `${submissionId}.${extensionForMime(mimeType)}`;
  const filePath = path.join(AUDIO_DIR, filename);
  await fs.writeFile(filePath, buffer);
  return filePath;
}

export async function readSpeakingAudio(
  submissionId: string,
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  try {
    const files = await fs.readdir(AUDIO_DIR);
    const match = files.find((name) => name.startsWith(`${submissionId}.`));
    if (!match) return null;
    const ext = path.extname(match).slice(1);
    const mimeType =
      Object.entries(MIME_TO_EXT).find(([, value]) => value === ext)?.[0] ?? "audio/webm";
    const buffer = await fs.readFile(path.join(AUDIO_DIR, match));
    return { buffer, mimeType };
  } catch {
    return null;
  }
}
