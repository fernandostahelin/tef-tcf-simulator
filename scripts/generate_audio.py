#!/usr/bin/env python3
"""Generates listening-comprehension audio.

Reads each MCQQuestion's dialogueScript and synthesizes it, one voice per
speaker. Output files are gitignored under public/audio/.

The default backend is auto:
- OmniVoice Q8 when omnivoice-tts and the GGUF weights are already installed
- otherwise edge-tts, a simple French neural TTS that needs network access
  and `pip install edge-tts` (no C++ toolchain)

The app also plays the dialogue with the browser's French voice when no
audio file is present, so a fresh install is never stuck on a broken player.

OmniVoice weights:
    lms import omnivoice-base-Q8_0.gguf --user-repo Serveurperso/OmniVoice-GGUF --copy -y
    lms import omnivoice-tokenizer-Q8_0.gguf --user-repo Serveurperso/OmniVoice-GGUF --copy -y

Usage:
    python3 scripts/generate_audio.py [--exam tef|tcf|all] [--force]
    python3 scripts/generate_audio.py --backend edge|omnivoice|auto
"""

import argparse
import asyncio
import os
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_ROOT = REPO_ROOT / "content"
PUBLIC_ROOT = REPO_ROOT / "public"

SILENCE_SECONDS = 0.45
BASE_NAME = "omnivoice-base-Q8_0.gguf"
CODEC_NAME = "omnivoice-tokenizer-Q8_0.gguf"
# Spoken once per voice, then cloned for every line of that speaker so the
# timbre stays put. The duration is long enough that the reference itself
# is not clipped; later lines inherit its pace.
REFERENCE_TEXT = "Bonjour. Je parle français, calmement et clairement, jusqu'à la fin de la phrase."
REFERENCE_DURATION_SECONDS = 8.0

# One instruct string per dialogue voice id. Categories are mutually
# exclusive inside OmniVoice: gender, age, pitch.
VOICE_INSTRUCT = {
    "estelle": "female, young adult, moderate pitch",
    "cosette": "female, young adult, high pitch",
    "jean": "male, middle-aged, moderate pitch",
    "charles": "male, young adult, low pitch",
    "marius": "male, young adult, high pitch",
    "javert": "male, middle-aged, low pitch",
    "george": "male, elderly, low pitch",
}
VOICE_SEED = {
    "estelle": 22,
    "cosette": 27,
    "jean": 11,
    "charles": 33,
    "marius": 44,
    "javert": 55,
    "george": 66,
}
EDGE_VOICES = {
    "estelle": "fr-FR-DeniseNeural",
    "cosette": "fr-FR-EloiseNeural",
    "jean": "fr-FR-HenriNeural",
    "charles": "fr-CA-AntoineNeural",
    "marius": "fr-FR-HenriNeural",
    "javert": "fr-FR-HenriNeural",
    "george": "fr-CA-AntoineNeural",
}


def load_questions(exam: str) -> list[dict]:
    path = CONTENT_ROOT / exam / "comprehension_orale" / "questions.json"
    if not path.exists():
        return []
    import json

    return json.loads(path.read_text(encoding="utf-8"))


def first_existing(paths: list[Path]) -> Path | None:
    for path in paths:
        if path is not None and path.is_file():
            return path
    return None


def find_named(filename: str) -> Path | None:
    roots = [
        Path.home() / ".lmstudio" / "models",
        Path.home() / ".local" / "share" / "omnivoice" / "models",
    ]
    for root in roots:
        if not root.is_dir():
            continue
        match = next(root.rglob(filename), None)
        if match is not None:
            return match
    return None


def resolve_runtime() -> tuple[Path, Path, Path]:
    binary = first_existing(
        [
            Path(os.environ["OMNIVOICE_BIN"]) if os.environ.get("OMNIVOICE_BIN") else None,
            Path.home() / ".local" / "share" / "omnivoice" / "omnivoice-tts",
        ]
    )
    model = first_existing(
        [Path(os.environ["OMNIVOICE_MODEL"]) if os.environ.get("OMNIVOICE_MODEL") else None]
    ) or find_named(BASE_NAME)
    codec = first_existing(
        [Path(os.environ["OMNIVOICE_CODEC"]) if os.environ.get("OMNIVOICE_CODEC") else None]
    ) or find_named(CODEC_NAME)
    missing = []
    if binary is None:
        missing.append("omnivoice-tts (set OMNIVOICE_BIN, or install it at ~/.local/share/omnivoice/omnivoice-tts)")
    if model is None:
        missing.append(f"{BASE_NAME} (import it into LM Studio, or set OMNIVOICE_MODEL)")
    if codec is None:
        missing.append(f"{CODEC_NAME} (import it into LM Studio, or set OMNIVOICE_CODEC)")
    if missing:
        raise SystemExit(
            "OmniVoice Q8 is not installed:\n- "
            + "\n- ".join(missing)
            + "\nWeights: https://huggingface.co/Serveurperso/OmniVoice-GGUF (CC-BY-NC)."
            + "\nRuntime: https://github.com/ServeurpersoCom/omnivoice.cpp"
        )
    return binary, model, codec


def synthesize(
    binary: Path,
    model: Path,
    codec: Path,
    text: str,
    voice: str,
    out_path: Path,
    *,
    reference: tuple[Path, Path] | None = None,
    duration_seconds: float | None = None,
) -> None:
    instruct = VOICE_INSTRUCT.get(voice)
    if instruct is None:
        raise SystemExit(f"No OmniVoice instruct for voice {voice!r}. Add it to VOICE_INSTRUCT.")
    command = [
        str(binary),
        "--model",
        str(model),
        "--codec",
        str(codec),
        "--lang",
        "french",
        "--instruct",
        instruct,
        "--seed",
        str(VOICE_SEED[voice]),
        "-o",
        str(out_path),
    ]
    if duration_seconds is not None:
        command.extend(["--duration", str(duration_seconds)])
    if reference is not None:
        ref_wav, ref_text = reference
        command.extend(["--ref-wav", str(ref_wav), "--ref-text", str(ref_text)])
    device = os.environ.get("OMNIVOICE_DEVICE")
    if device:
        command[1:1] = ["--device", device]
    completed = subprocess.run(command, input=text.encode("utf-8"), capture_output=True)
    if completed.returncode != 0:
        detail = completed.stderr.decode("utf-8", errors="replace").strip()
        raise SystemExit(f"omnivoice-tts failed for voice {voice}:\n{detail}")


def voice_cache_dir() -> Path:
    path = Path.home() / ".local" / "share" / "omnivoice" / "voices"
    path.mkdir(parents=True, exist_ok=True)
    return path


def reference_for(binary: Path, model: Path, codec: Path, voice: str) -> tuple[Path, Path]:
    """One finished take per voice. Dialogue lines clone it so the speaker stays the same person."""
    cache = voice_cache_dir()
    ref_wav = cache / f"{voice}.wav"
    ref_text = cache / f"{voice}.txt"
    signature = f"{VOICE_INSTRUCT[voice]}|{VOICE_SEED[voice]}|{REFERENCE_TEXT}|{REFERENCE_DURATION_SECONDS}"
    stamp = cache / f"{voice}.stamp"
    if ref_wav.is_file() and ref_text.is_file() and stamp.is_file() and stamp.read_text(encoding="utf-8") == signature:
        return ref_wav, ref_text
    print(f"recording reference voice: {voice}")
    synthesize(
        binary,
        model,
        codec,
        REFERENCE_TEXT,
        voice,
        ref_wav,
        duration_seconds=REFERENCE_DURATION_SECONDS,
    )
    ref_text.write_text(REFERENCE_TEXT, encoding="utf-8")
    stamp.write_text(signature, encoding="utf-8")
    return ref_wav, ref_text


def read_wav(path: Path) -> tuple[object, bytes]:
    with wave.open(str(path), "rb") as handle:
        return handle.getparams(), handle.readframes(handle.getnframes())


def write_dialogue(turn_paths: list[Path], out_path: Path) -> None:
    params, _ = read_wav(turn_paths[0])
    silence = b"\x00" * (
        int(params.framerate * SILENCE_SECONDS) * params.sampwidth * params.nchannels
    )
    pieces: list[bytes] = []
    for index, path in enumerate(turn_paths):
        turn_params, frames = read_wav(path)
        if (
            turn_params.framerate != params.framerate
            or turn_params.sampwidth != params.sampwidth
            or turn_params.nchannels != params.nchannels
        ):
            raise SystemExit(f"Unexpected WAV format from OmniVoice: {path}")
        if index:
            pieces.append(silence)
        pieces.append(frames)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_path), "wb") as handle:
        handle.setparams(params)
        handle.writeframes(b"".join(pieces))


def sibling_mp3(wav_path: Path) -> Path:
    return wav_path.with_suffix(".mp3")


def audio_exists(wav_path: Path) -> bool:
    return wav_path.exists() or sibling_mp3(wav_path).exists()


def omnivoice_available() -> bool:
    try:
        resolve_runtime()
        return True
    except SystemExit:
        return False


def edge_tts_available() -> bool:
    try:
        import edge_tts  # noqa: F401

        return True
    except ImportError:
        return False


def resolve_backend(requested: str) -> str:
    if requested == "omnivoice":
        resolve_runtime()
        return "omnivoice"
    if requested == "edge":
        if not edge_tts_available():
            raise SystemExit(
                "edge-tts is not installed. Create a local venv and install it:\n"
                "  python3 -m venv .venv-audio\n"
                "  .venv-audio/bin/pip install edge-tts\n"
                "  .venv-audio/bin/python scripts/generate_audio.py --backend edge\n"
                "Or run npm run setup, which tries this automatically."
            )
        return "edge"
    if omnivoice_available():
        return "omnivoice"
    if edge_tts_available():
        return "edge"
    raise SystemExit(
        "No audio backend is ready.\n"
        "- Easy path: pip install edge-tts, then npm run generate:audio\n"
        "- High-quality local path: install OmniVoice, then npm run generate:audio -- --backend omnivoice\n"
        "The simulator still works without this step: listening uses the browser's French voice."
    )


async def synthesize_edge_turn(text: str, voice: str, out_path: Path) -> None:
    import edge_tts

    edge_voice = EDGE_VOICES.get(voice)
    if edge_voice is None:
        raise SystemExit(f"No edge-tts voice for {voice!r}. Add it to EDGE_VOICES.")
    communicate = edge_tts.Communicate(text, edge_voice)
    await communicate.save(str(out_path))


def concat_mp3(turn_paths: list[Path], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as handle:
            for path in turn_paths:
                handle.write(f"file '{path}'\n")
            list_path = handle.name
        try:
            completed = subprocess.run(
                [ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", list_path, "-c", "copy", str(out_path)],
                capture_output=True,
            )
        finally:
            os.unlink(list_path)
        if completed.returncode != 0:
            detail = completed.stderr.decode("utf-8", errors="replace").strip()
            raise SystemExit(f"ffmpeg failed to join dialogue turns:\n{detail}")
        return

    with out_path.open("wb") as dest:
        for path in turn_paths:
            dest.write(path.read_bytes())


def generate_with_omnivoice(pending: list[tuple[dict, Path]]) -> None:
    binary, model, codec = resolve_runtime()
    print(f"OmniVoice Q8 via {binary}")
    print(f"model: {model}")
    print(f"codec: {codec}")

    with tempfile.TemporaryDirectory(prefix="omnivoice-") as tmp:
        tmp_dir = Path(tmp)
        for question, out_path in pending:
            print(f"generating {question['id']} -> {out_path.relative_to(REPO_ROOT)}")
            references = {
                turn["voice"]: reference_for(binary, model, codec, turn["voice"])
                for turn in question["dialogueScript"]
            }
            turn_paths = []
            for index, turn in enumerate(question["dialogueScript"]):
                turn_path = tmp_dir / f"{question['id']}-{index}.wav"
                synthesize(
                    binary,
                    model,
                    codec,
                    turn["text"],
                    turn["voice"],
                    turn_path,
                    reference=references[turn["voice"]],
                )
                turn_paths.append(turn_path)
            write_dialogue(turn_paths, out_path)


def generate_with_edge(pending: list[tuple[dict, Path]]) -> None:
    print("edge-tts French neural voices (network required, no C++ toolchain)")
    with tempfile.TemporaryDirectory(prefix="edge-tts-") as tmp:
        tmp_dir = Path(tmp)
        for question, wav_path in pending:
            out_path = sibling_mp3(wav_path)
            print(f"generating {question['id']} -> {out_path.relative_to(REPO_ROOT)}")
            turn_paths = []
            for index, turn in enumerate(question["dialogueScript"]):
                turn_path = tmp_dir / f"{question['id']}-{index}.mp3"
                asyncio.run(synthesize_edge_turn(turn["text"], turn["voice"], turn_path))
                turn_paths.append(turn_path)
            concat_mp3(turn_paths, out_path)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--exam", choices=["tef", "tcf", "all"], default="all")
    parser.add_argument("--force", action="store_true", help="Regenerate even if the audio file already exists")
    parser.add_argument("--backend", choices=["auto", "edge", "omnivoice"], default="auto")
    args = parser.parse_args()

    exams = ["tef", "tcf"] if args.exam == "all" else [args.exam]
    pending = []
    for exam in exams:
        for question in load_questions(exam):
            if question.get("stimulusType") != "audio" or not question.get("dialogueScript"):
                continue
            out_path = PUBLIC_ROOT / question["stimulusContent"].lstrip("/")
            if audio_exists(out_path) and not args.force:
                print(f"skip (exists): {question['id']}")
                continue
            pending.append((question, out_path))

    if not pending:
        print("Nothing to generate.")
        return

    backend = resolve_backend(args.backend)
    if backend == "omnivoice":
        generate_with_omnivoice(pending)
    else:
        generate_with_edge(pending)

    print(f"Done. Generated {len(pending)} file(s).")


def reexec_audio_venv() -> None:
    venv_root = REPO_ROOT / ".venv-audio"
    venv_python = venv_root / "bin" / "python"
    if not venv_python.is_file():
        return
    # Compare prefixes, not resolved binaries: a venv python is often a symlink
    # to the same interpreter, but only the venv process sees edge-tts.
    if Path(sys.prefix).resolve() == venv_root.resolve():
        return
    os.execv(str(venv_python), [str(venv_python), str(Path(__file__).resolve()), *sys.argv[1:]])


if __name__ == "__main__":
    reexec_audio_venv()
    main()
