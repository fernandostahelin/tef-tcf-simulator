export interface SpeechTurn {
  speaker: string;
  voice: string;
  text: string;
}

const FEMALE_VOICES = new Set(["estelle", "cosette"]);

export function candidateAudioUrls(src: string): string[] {
  if (src.endsWith(".wav")) return [src, src.replace(/\.wav$/i, ".mp3")];
  if (src.endsWith(".mp3")) return [src, src.replace(/\.mp3$/i, ".wav")];
  return [src];
}

export function isFemaleVoice(voiceId: string): boolean {
  return FEMALE_VOICES.has(voiceId);
}

export function pickFrenchVoice(
  voices: Array<{ lang: string; name: string; voiceURI: string }>,
  female: boolean,
): { lang: string; name: string; voiceURI: string } | undefined {
  const french = voices.filter((voice) => voice.lang.toLowerCase().startsWith("fr"));
  if (french.length === 0) return undefined;

  const gendered = french.filter((voice) => {
    const name = voice.name.toLowerCase();
    if (female) {
      return /female|femme|woman|denise|hortense|julie|amelie|marie|sylvie|caroline/.test(name);
    }
    return /male|homme|man|henri|thomas|paul|claude|nicolas/.test(name);
  });

  return gendered[0] ?? french[female ? 0 : Math.min(1, french.length - 1)] ?? french[0];
}

export function speechPitch(voiceId: string): number {
  if (voiceId === "cosette" || voiceId === "marius") return 1.2;
  if (voiceId === "javert" || voiceId === "george" || voiceId === "charles") return 0.85;
  return 1;
}
