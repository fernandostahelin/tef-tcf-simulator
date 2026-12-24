import { NextResponse } from "next/server";
import { getScoringReadiness } from "@/lib/ai";

export async function GET() {
  return NextResponse.json(getScoringReadiness());
}
