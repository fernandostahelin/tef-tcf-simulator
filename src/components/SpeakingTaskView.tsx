"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { PromptItem, TaskTemplate } from "@/lib/content-types";
import { type AttemptState, saveAttemptState } from "@/lib/client-state";
import {
  speakingPhaseAt,
  speakingPrepSeconds,
  speakingSecondsLeftInPhase,
  speakingTotalSeconds,
} from "@/lib/speaking";
import type { SubmitResult, TaskViewHandle } from "./task-view-types";

interface SpeakingTaskViewProps {
  state: AttemptState;
  taskTemplate: TaskTemplate;
  onCacheUpdate: (state: AttemptState) => void;
  onSubmitted: (result: SubmitResult) => void;
}

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult:
    | ((event: {
        results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean; length: number }>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | undefined {
  if (typeof window === "undefined") return undefined;
  const speechWindow = window as Window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export const SpeakingTaskView = forwardRef<TaskViewHandle, SpeakingTaskViewProps>(
  function SpeakingTaskView({ state, taskTemplate, onCacheUpdate, onSubmitted }, ref) {
    const [prompt, setPrompt] = useState<PromptItem | null>(state.prompts[taskTemplate.id] ?? null);
    const [transcript, setTranscript] = useState("");
    const [notes, setNotes] = useState("");
    const [phase, setPhase] = useState<"prep" | "speak" | "review">(
      (taskTemplate.prepMin ?? 0) > 0 ? "prep" : "speak",
    );
    const [prepSkipped, setPrepSkipped] = useState(false);
    const [phaseSecondsLeft, setPhaseSecondsLeft] = useState(0);
    const [recording, setRecording] = useState(false);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [micError, setMicError] = useState<string | null>(null);
    const [speechSupported, setSpeechSupported] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submittedRef = useRef(false);
    const transcriptRef = useRef(transcript);
    transcriptRef.current = transcript;
    const recorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const streamRef = useRef<MediaStream | null>(null);
    const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
    const audioBlobRef = useRef<Blob | null>(null);
    const mimeTypeRef = useRef<string>("audio/webm");
    const startedSpeakingRef = useRef(false);

    useEffect(() => {
      setSpeechSupported(Boolean(getSpeechRecognitionCtor()));
    }, []);

    useEffect(() => {
      if (prompt) return;
      let cancelled = false;
      fetch(`/api/prompt?taskTemplateId=${taskTemplate.id}&targetLevel=${state.targetLevel}`)
        .then(async (res) => {
          if (!res.ok) throw new Error();
          return res.json();
        })
        .then((p: PromptItem) => {
          if (cancelled) return;
          setPrompt(p);
          const updated = { ...state, prompts: { ...state.prompts, [taskTemplate.id]: p } };
          saveAttemptState(updated);
          onCacheUpdate(updated);
        })
        .catch(() => {
          if (!cancelled) setError("Impossible de charger le sujet de cette tâche.");
        });
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [taskTemplate.id]);

    useEffect(() => {
      const startedAt = state.taskStartedAt[taskTemplate.id] ?? Date.now();
      const tick = () => {
        const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
        const timedPhase = speakingPhaseAt(elapsed, taskTemplate);
        const nextPhase = prepSkipped && timedPhase === "prep" ? "speak" : timedPhase;
        setPhase(nextPhase);
        setPhaseSecondsLeft(
          nextPhase === "speak" && timedPhase === "prep"
            ? speakingTotalSeconds(taskTemplate) - speakingPrepSeconds(taskTemplate)
            : speakingSecondsLeftInPhase(elapsed, taskTemplate),
        );
        if (nextPhase !== "prep" && !startedSpeakingRef.current) {
          startedSpeakingRef.current = true;
          void startCapture();
        }
        if (nextPhase === "review") {
          stopCapture();
        }
      };
      tick();
      const id = setInterval(tick, 250);
      return () => clearInterval(id);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [taskTemplate.id, prepSkipped]);

    useEffect(() => {
      return () => {
        stopCapture();
        if (audioUrl) URL.revokeObjectURL(audioUrl);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function startCapture() {
      setMicError(null);
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setMicError(
          "L'enregistrement audio n'est pas disponible dans ce navigateur. Vous pouvez quand même saisir ou coller une transcription.",
        );
        startSpeechRecognition();
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mimeType = pickRecorderMimeType();
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        mimeTypeRef.current = recorder.mimeType || mimeType || "audio/webm";
        chunksRef.current = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: mimeTypeRef.current });
          audioBlobRef.current = blob.size > 0 ? blob : null;
          if (audioUrl) URL.revokeObjectURL(audioUrl);
          setAudioUrl(blob.size > 0 ? URL.createObjectURL(blob) : null);
          setRecording(false);
        };
        recorder.start();
        recorderRef.current = recorder;
        setRecording(true);
      } catch {
        setMicError(
          "Le microphone n'a pas pu être utilisé. Autorisez l'accès au micro, ou continuez avec la transcription.",
        );
      }

      startSpeechRecognition();
    }

    function startSpeechRecognition() {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) return;
      try {
        const recognition = new Ctor();
        recognition.lang = "fr-FR";
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event) => {
          let finalText = "";
          let interim = "";
          for (let i = 0; i < event.results.length; i += 1) {
            const piece = event.results[i][0]?.transcript ?? "";
            if (event.results[i].isFinal) finalText += `${piece} `;
            else interim += piece;
          }
          const combined = `${finalText}${interim}`.trim();
          if (combined) setTranscript(combined);
        };
        recognition.onerror = () => undefined;
        recognition.onend = () => {
          if (recorderRef.current && recorderRef.current.state === "recording") {
            try {
              recognition.start();
            } catch {
              // Recognition already stopped with the speaking window.
            }
          }
        };
        recognition.start();
        recognitionRef.current = recognition;
      } catch {
        // Transcript fallback remains available.
      }
    }

    function stopCapture() {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop races.
      }
      recognitionRef.current = null;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      recorderRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setRecording(false);
    }

    async function submitTask() {
      if (submittedRef.current || !prompt) return;
      submittedRef.current = true;
      setSubmitting(true);
      setError(null);
      stopCapture();

      await new Promise((resolve) => setTimeout(resolve, 150));

      const startedAt = state.taskStartedAt[taskTemplate.id] ?? Date.now();
      const timeSpentSeconds = Math.floor((Date.now() - startedAt) / 1000);
      const blob = audioBlobRef.current;
      let audioBase64: string | undefined;
      if (blob) {
        audioBase64 = await blobToBase64(blob);
      }

      try {
        const res = await fetch("/api/speaking-submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sectionAttemptId: state.sectionAttemptId,
            taskTemplateId: taskTemplate.id,
            promptItemId: prompt.id,
            transcript: transcriptRef.current,
            audioBase64,
            audioMimeType: blob ? mimeTypeRef.current : undefined,
            timeSpentSeconds,
          }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? "Échec de la soumission.");
        }
        const data = await res.json();
        onSubmitted({ sectionFinished: data.sectionFinished, nextSection: data.nextSection ?? null });
      } catch (e) {
        submittedRef.current = false;
        setSubmitting(false);
        setError(e instanceof Error ? e.message : "Erreur inconnue.");
      }
    }

    useImperativeHandle(ref, () => ({ submit: submitTask }));

    if (!prompt) {
      return <p className="text-sm text-slate-500">Chargement du sujet…</p>;
    }

    const prepSeconds = speakingPrepSeconds(taskTemplate);
    const totalSeconds = speakingTotalSeconds(taskTemplate);

    return (
      <>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-medium text-slate-900">{prompt.title}</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{prompt.promptText}</p>
          <p className="mt-3 text-xs text-slate-500">{taskTemplate.instructionsTemplate}</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-900" data-testid="speaking-phase">
              {phase === "prep"
                ? "Préparation"
                : phase === "speak"
                  ? recording
                    ? "Enregistrement en cours"
                    : "Expression orale"
                  : "Temps de parole terminé"}
            </p>
            <p className="font-mono text-sm text-slate-700">{formatClock(phaseSecondsLeft)}</p>
          </div>
          <p className="text-xs text-slate-500">
            {prepSeconds > 0
              ? `Préparation : ${formatClock(prepSeconds)} · Durée totale de la tâche : ${formatClock(totalSeconds)}`
              : `Durée de parole : ${formatClock(totalSeconds)}`}
          </p>
          <p className="text-xs text-slate-500">
            Le microphone sert uniquement à enregistrer votre réponse pour la correction. Vous
            pouvez aussi terminer la tâche avec la transcription si le micro n&rsquo;est pas
            disponible.
          </p>
          {micError && (
            <p role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {micError}
            </p>
          )}
          {!speechSupported && (
            <p className="text-xs text-slate-500">
              La dictée automatique n&rsquo;est pas disponible ici. Relisez et complétez la
              transcription ci-dessous avant de soumettre.
            </p>
          )}
          {phase === "prep" && (
            <>
              <label className="block text-sm text-slate-700">
                Notes de préparation (non notées)
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={4}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-slate-500 focus:outline-none"
                />
              </label>
              <button
                type="button"
                data-testid="speaking-skip-prep"
                onClick={() => setPrepSkipped(true)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-500"
              >
                Commencer l&rsquo;épreuve orale
              </button>
            </>
          )}
          {audioUrl && (
            <audio controls src={audioUrl} className="w-full">
              Votre navigateur ne peut pas lire cet enregistrement.
            </audio>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor="speaking-transcript" className="text-sm font-medium text-slate-700">
            Transcription de votre réponse
          </label>
          <textarea
            id="speaking-transcript"
            data-testid="speaking-transcript"
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            disabled={submitting}
            rows={8}
            placeholder="La transcription apparaît ici si la dictée est disponible. Sinon, saisissez ce que vous avez dit."
            className="w-full rounded-lg border border-slate-300 p-4 text-sm leading-relaxed focus:border-slate-500 focus:outline-none disabled:bg-slate-50"
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <button
          type="button"
          data-testid="speaking-submit"
          onClick={submitTask}
          disabled={submitting}
          className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {submitting ? "Correction en cours…" : "Soumettre et continuer"}
        </button>
      </>
    );
  },
);
