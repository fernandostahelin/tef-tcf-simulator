import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readSpeakingAudio } from "@/lib/speaking-audio";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ submissionId: string }> },
) {
  const { submissionId } = await params;
  const submission = await prisma.taskSubmission.findUnique({
    where: { id: submissionId },
  });
  if (!submission?.audioResponseUrl) {
    return NextResponse.json({ error: "Enregistrement introuvable." }, { status: 404 });
  }

  const audio = await readSpeakingAudio(submissionId);
  if (!audio) {
    return NextResponse.json({ error: "Enregistrement introuvable." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(audio.buffer), {
    headers: {
      "Content-Type": audio.mimeType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
