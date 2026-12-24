import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getTaskTemplate, getPromptItem } from "@/lib/content";
import { scoreWritingTask, getScoringModel, OFFICIAL_DISCLAIMER } from "@/lib/ai";
import { finishTaskAndAdvance } from "@/lib/attempt-engine";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const {
    sectionAttemptId,
    taskTemplateId,
    promptItemId,
    textResponse,
    wordCount,
    timeSpentSeconds,
  } = body as {
    sectionAttemptId?: string;
    taskTemplateId?: string;
    promptItemId?: string;
    textResponse?: string;
    wordCount?: number;
    timeSpentSeconds?: number;
  };

  if (
    !sectionAttemptId ||
    !taskTemplateId ||
    !promptItemId ||
    typeof textResponse !== "string" ||
    typeof wordCount !== "number" ||
    typeof timeSpentSeconds !== "number"
  ) {
    return NextResponse.json({ error: "Champs manquants ou invalides." }, { status: 400 });
  }

  const taskTemplate = getTaskTemplate(taskTemplateId);
  const promptItem = getPromptItem(promptItemId);
  if (!taskTemplate || !promptItem) {
    return NextResponse.json({ error: "Tâche ou sujet introuvable." }, { status: 404 });
  }

  const sectionAttempt = await prisma.sectionAttempt.findUnique({
    where: { id: sectionAttemptId },
  });
  if (!sectionAttempt) {
    return NextResponse.json({ error: "Tentative de section introuvable." }, { status: 404 });
  }

  const wordCountMet = wordCount >= taskTemplate.minWords;

  const submission = await prisma.taskSubmission.create({
    data: {
      sectionAttemptId,
      taskTemplateId,
      promptItemId,
      textResponse,
      wordCount,
      timeSpentSeconds,
      wordCountMet,
    },
  });

  let scoring;
  try {
    scoring = await scoreWritingTask({
      taskTemplate,
      promptItem,
      textResponse,
      wordCount,
      wordCountMet,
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
