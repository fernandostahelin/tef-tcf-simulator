import type { DialogueTurn, MCQQuestion } from "./content-types";
import type { SpeechTurn } from "./speech-fallback";

export function toSpeechTurns(script: DialogueTurn[] | undefined): SpeechTurn[] {
  return (script ?? []).map((turn) => ({
    speaker: turn.speaker,
    voice: turn.voice,
    text: turn.text,
  }));
}

export function toPublicMcqQuestion(question: MCQQuestion) {
  return {
    id: question.id,
    taskTemplateId: question.taskTemplateId,
    cecrLevel: question.cecrLevel,
    stimulusType: question.stimulusType,
    stimulusContent: question.stimulusContent,
    questionText: question.questionText,
    choices: question.choices,
    speechTurns: toSpeechTurns(question.dialogueScript),
  };
}
