/** Pull a JSON object out of a model reply that may include fences or extra text. */
export function extractJsonObject(text: string): string {
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    JSON.parse(unfenced);
    return unfenced;
  } catch {
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const slice = unfenced.slice(start, end + 1);
      JSON.parse(slice);
      return slice;
    }
    throw new Error("Le modèle n'a pas renvoyé un JSON de correction utilisable.");
  }
}
