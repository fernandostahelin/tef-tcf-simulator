import { NextRequest, NextResponse } from "next/server";
import { pickMcqQuestionForTask } from "@/lib/content";
import { toPublicMcqQuestion } from "@/lib/listening-public";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const taskTemplateId = searchParams.get("taskTemplateId");
  const targetLevel = searchParams.get("targetLevel");

  if (!taskTemplateId || !targetLevel) {
    return NextResponse.json(
      { error: "taskTemplateId et targetLevel sont requis." },
      { status: 400 },
    );
  }

  const question = pickMcqQuestionForTask(taskTemplateId, targetLevel);
  if (!question) {
    return NextResponse.json(
      { error: "Aucune question approuvée disponible pour cette tâche." },
      { status: 404 },
    );
  }

  // Never send the answer key to the client before submission.
  // speechTurns stay off-screen and are used only when no audio file is available.
  return NextResponse.json(toPublicMcqQuestion(question));
}
