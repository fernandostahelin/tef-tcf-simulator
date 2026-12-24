"use client";

import { useEffect, useRef, useState } from "react";
import {
  candidateAudioUrls,
  isFemaleVoice,
  pickFrenchVoice,
  speechPitch,
  type SpeechTurn,
} from "@/lib/speech-fallback";

async function firstAvailableAudio(src: string): Promise<string | null> {
  for (const candidate of candidateAudioUrls(src)) {
    try {
      const response = await fetch(candidate, { method: "HEAD" });
      if (response.ok) return candidate;
    } catch {
      // Try the next candidate, then the speech fallback.
    }
  }
  return null;
}

function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const handle = () => {
      window.speechSynthesis.removeEventListener("voiceschanged", handle);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", handle);
    window.setTimeout(() => {
      window.speechSynthesis.removeEventListener("voiceschanged", handle);
      resolve(window.speechSynthesis.getVoices());
    }, 750);
  });
}

export function ExamAudio({
  src,
  speechTurns = [],
  className,
}: {
  src: string;
  speechTurns?: SpeechTurn[];
  className?: string;
}) {
  const [fileSrc, setFileSrc] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setChecked(false);
    setFileSrc(null);
    firstAvailableAudio(src).then((available) => {
      if (!cancelled) {
        setFileSrc(available);
        setChecked(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
  }, []);

  async function playSpeechFallback() {
    if (!window.speechSynthesis) {
      setSpeechError("Ce navigateur ne peut pas lire le dialogue à voix haute.");
      return;
    }
    if (speechTurns.length === 0) {
      setSpeechError("Aucun dialogue n'est disponible pour cette question.");
      return;
    }

    window.speechSynthesis.cancel();
    setSpeechError(null);
    setSpeaking(true);
    const voices = await waitForVoices();

    try {
      for (const turn of speechTurns) {
        if (cancelledRef.current) return;
        await new Promise<void>((resolve, reject) => {
          const utterance = new SpeechSynthesisUtterance(turn.text);
          utterance.lang = "fr-FR";
          utterance.pitch = speechPitch(turn.voice);
          const voice = pickFrenchVoice(voices, isFemaleVoice(turn.voice));
          if (voice) utterance.voice = voice as SpeechSynthesisVoice;
          utterance.onend = () => resolve();
          utterance.onerror = () => reject(new Error("speech failed"));
          window.speechSynthesis.speak(utterance);
        });
        await new Promise((resolve) => window.setTimeout(resolve, 350));
      }
    } catch {
      if (!cancelledRef.current) {
        setSpeechError("La lecture du dialogue a été interrompue. Réessayez.");
      }
    } finally {
      if (!cancelledRef.current) setSpeaking(false);
    }
  }

  if (!checked) {
    return <p className="text-sm text-slate-500">Préparation de l&rsquo;audio…</p>;
  }

  if (fileSrc) {
    return (
      <audio controls src={fileSrc} className={className}>
        Votre navigateur ne prend pas en charge la lecture audio.
      </audio>
    );
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void playSpeechFallback()}
        disabled={speaking}
        className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      >
        {speaking ? "Lecture du dialogue…" : "Écouter le dialogue"}
      </button>
      <p className="text-xs text-slate-500">
        Lecture avec la voix française du navigateur. Pour un enregistrement plus naturel, lancez{" "}
        <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.8em]">
          npm run generate:audio
        </code>
        .
      </p>
      {speechError && (
        <p role="alert" className="text-sm text-red-600">
          {speechError}
        </p>
      )}
    </div>
  );
}
