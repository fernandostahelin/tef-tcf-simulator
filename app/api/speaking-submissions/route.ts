import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPromptItem, getTaskTemplate } from "@/lib/content";
import { isSpeakingTaskType } from "@/lib/content-types";
import { getScoringModel, OFFICIAL_DISCLAIMER, scoreSpeakingTask } from "@/lib/ai";
import { finishTaskAndAdvance } from "@/lib/attempt-engine";
import { countTranscriptWords } from "@/lib/speaking";
import { saveSpeakingAudio } from "@/lib/speaking-audio";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const {
    sectionAttemptId,
    taskTemplateId,
    promptItemId,
    transcript,
    audioBase64,
    audioMimeType,
    timeSpentSeconds,
  } = body as {
    sectionAttemptId?: string;
    taskTemplateId?: string;
    promptItemId?: string;
    transcript?: string;
    audioBase64?: string;
    audioMimeType?: string;
    timeSpentSeconds?: number;
  };

  if (
    !sectionAttemptId ||
    !taskTemplateId ||
    !promptItemId ||
    typeof transcript !== "string" ||
    typeof timeSpentSeconds !== "number"
  ) {
    return NextResponse.json({ error: "Champs manquants ou invalides." }, { status: 400 });
  }

  const taskTemplate = getTaskTemplate(taskTemplateId);
  const promptItem = getPromptItem(promptItemId);
  if (!taskTemplate || !promptItem) {
    return NextResponse.json({ error: "Tâche ou sujet introuvable." }, { status: 404 });
  }
  if (!isSpeakingTaskType(taskTemplate.type)) {
    return NextResponse.json({ error: "Cette tâche n'est pas une tâche d'expression orale." }, { status: 400 });
  }

  const sectionAttempt = await prisma.sectionAttempt.findUnique({
    where: { id: sectionAttemptId },
  });
  if (!sectionAttempt) {
    return NextResponse.json({ error: "Tentative de section introuvable." }, { status: 404 });
  }

  const wordCount = countTranscriptWords(transcript);
  const submission = await prisma.taskSubmission.create({
    data: {
      sectionAttemptId,
      taskTemplateId,
      promptItemId,
      textResponse: transcript,
      wordCount,
      wordCountMet: wordCount > 0,
      timeSpentSeconds,
    },
  });

  let storedAudio: { mimeType: string; base64: string } | null = null;
  if (typeof audioBase64 === "string" && audioBase64.trim() && typeof audioMimeType === "string") {
    try {
      const filePath = await saveSpeakingAudio(submission.id, audioMimeType, audioBase64);
      await prisma.taskSubmission.update({
        where: { id: submission.id },
        data: { audioResponseUrl: filePath },
      });
      storedAudio = { mimeType: audioMimeType, base64: audioBase64 };
    } catch (error) {
      await prisma.taskSubmission.delete({ where: { id: submission.id } }).catch(() => undefined);
      const message = error instanceof Error ? error.message : "Impossible d'enregistrer l'audio.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  let scoring;
  try {
    scoring = await scoreSpeakingTask({
      taskTemplate,
      promptItem,
      transcript,
      audio: storedAudio,
    });
  } catch (error) {
    await prisma.taskSubmission.delete({ where: { id: submission.id } }).catch(() => undefined);
    const message = error instanceof Error ? error.message : "La correction a échoué.";
    return NextResponse.json({ error: message }, { status: 503 });
  }

  const scoringResult = await prisma.scoringResult.create({
    data: {
      taskSubmissionId: submission.id,
      method: "ai_estimate",
      modelUsed: getScoringModel(),
      linguisticScore: scoring.linguistic,
      pragmaticScore: scoring.pragmatic,
      sociolinguisticScore: scoring.sociolinguistic,
      estimatedNclc: scoring.estimatedNclc,
      confidence: scoring.confidence,
      feedbackText: scoring.feedbackText,
      strengthsHighlighted: JSON.stringify(scoring.strengthsHighlighted),
      improvementAreas: JSON.stringify(scoring.improvementAreas),
      officialDisclaimer: OFFICIAL_DISCLAIMER,
    },
  });

  const { sectionFinished, nextSection } = await finishTaskAndAdvance(sectionAttemptId);

  return NextResponse.json({
    submissionId: submission.id,
    scoringResult: {
      linguistic: scoringResult.linguisticScore,
      pragmatic: scoringResult.pragmaticScore,
      sociolinguistic: scoringResult.sociolinguisticScore,
      estimatedNclc: scoringResult.estimatedNclc,
      confidence: scoringResult.confidence,
      feedbackText: scoringResult.feedbackText,
      strengthsHighlighted: scoring.strengthsHighlighted,
      improvementAreas: scoring.improvementAreas,
      officialDisclaimer: OFFICIAL_DISCLAIMER,
    },
    sectionFinished,
    nextSection,
  });
}
