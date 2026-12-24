import { isSpeakingTaskType, type TaskTemplate } from "./content-types";

export type SpeakingPhase = "prep" | "speak" | "review";

export function speakingPrepSeconds(task: Pick<TaskTemplate, "prepMin">): number {
  return Math.max(0, Math.round((task.prepMin ?? 0) * 60));
}

export function speakingTotalSeconds(task: Pick<TaskTemplate, "durationMin">): number {
  return Math.max(0, Math.round(task.durationMin * 60));
}

export function speakingPhaseAt(
  elapsedSeconds: number,
  task: Pick<TaskTemplate, "durationMin" | "prepMin" | "type">,
): SpeakingPhase {
  if (!isSpeakingTaskType(task.type)) return "speak";
  const prep = speakingPrepSeconds(task);
  if (elapsedSeconds < prep) return "prep";
  if (elapsedSeconds < speakingTotalSeconds(task)) return "speak";
  return "review";
}

export function speakingSecondsLeftInPhase(
  elapsedSeconds: number,
  task: Pick<TaskTemplate, "durationMin" | "prepMin" | "type">,
): number {
  const phase = speakingPhaseAt(elapsedSeconds, task);
  if (phase === "prep") {
    return Math.max(0, speakingPrepSeconds(task) - elapsedSeconds);
  }
  return Math.max(0, speakingTotalSeconds(task) - elapsedSeconds);
}

export const TRANSCRIPT_ONLY_PRONUNCIATION_NOTE =
  "La prononciation n'a pas été évaluée directement à partir de l'audio ; l'estimation repose sur la transcription.";

export function countTranscriptWords(text: string): number {
  const trimmed = text.trim();
  return trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
}
