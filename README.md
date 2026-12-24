<div align="center">

<img src="./docs/assets/thumbnail.png" alt="TEF/TCF Simulator — Practice. Score. Succeed." width="100%" />

</div>

<div align="center">

**Unofficial simulator for the TEF Canada and TCF Canada French proficiency exams**

[![Next.js](https://img.shields.io/badge/Next.js-000000?logo=next.js&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![AI-assisted scoring](https://img.shields.io/badge/AI--assisted-scoring-6366F1)](#choosing-an-ai-provider)

Timed, no-backtrack practice for listening, reading, writing, and speaking ·
auto-scored MCQ + AI-assisted NCLC/CLB scoring · original content
only, never real exam questions

[Quick Start](#quick-start) · [How It Works](#how-it-works) · [Listening Audio](#listening-comprehension-audio) · [Speaking and the microphone](#speaking-and-the-microphone) · [Choosing an AI Provider](#choosing-an-ai-provider) · [Run on a Mac with LM Studio](#run-on-a-mac-with-lm-studio) · [Contributing](#contributing)

</div>

> This is an **independent, unofficial** project, with no affiliation to CCIP
> (Chambre de Commerce et d'Industrie de Paris Île-de-France), France
> Éducation International, IRCC, or the Canadian government. All practice
> content is original and does not reproduce real exam questions.

Free, realistic practice tools for TEF/TCF are scarce, especially in a
digital format faithful to the real exam. This project aims to fill that gap
in an open, collaborative way — replicating the format, timing, and
structure of the real exams as closely as possible, and estimating a level
(NCLC/CLB) via AI-assisted scoring.

**Status:** all 4 exam sections are shipped — Listening, Reading, Writing, and
Speaking — for unofficial TCF Canada practice, with TEF Canada compatibility.

## Quick Start

Requires Node.js 20+. Python 3.10+ is optional and only used if you want
pre-generated listening files.

```bash
git clone https://github.com/fernandostahelin/tef-tcf-simulator.git
cd tef-tcf-simulator
npm install
npm run setup
```

`npm run setup` creates `.env.local` with **Gemini** as the default provider,
runs `prisma db push`, and tries to generate listening audio with `edge-tts`
(no C++ compiler). If the terminal is interactive, it asks for a free
[Google AI Studio](https://aistudio.google.com/apikey) key.

Then paste that key into `.env.local` if you skipped the prompt:

```bash
GEMINI_API_KEY="your-key"
```

```bash
npm run dev
```

Open **http://localhost:3000**, pick an exam and target level, and complete
the simulation — listening, then reading, then writing, then speaking,
back-to-back, same order as the real exam. First time through, you'll be
offered a short walkthrough explaining how the simulation works — it's
optional and only ever shown once per browser.

If the Gemini key is missing, the home page says so clearly. Listening still
works: when no `.wav`/`.mp3` is present, the player uses the browser's French
voice instead of a broken audio control.

Prefer a local model? See [LM Studio](#run-on-a-mac-with-lm-studio) or the
[provider table](#choosing-an-ai-provider). On a MacBook, `npm run lmstudio`
starts LM Studio and the simulator.

To stop the app, `Ctrl+C` in the terminal running `npm run dev` — that's it,
nothing else to clean up (SQLite is a local file, no background services).

## How it works

- Choose your exam (TEF or TCF) and target level, then take the full
  simulation under exam-like conditions: timed per task, no dictionary, no
  going back once you move forward.
- **Listening comprehension** comes first: 6 short French dialogues (each
  with distinct synthesized voices per speaker), one multiple-choice
  question each, scored automatically.
- **Reading comprehension** comes next: 6 original French passages
  (announcements, emails, workplace and community notices, articles, and
  editorials), one multiple-choice question each, with per-task timing and
  automatic scoring.
- **Writing expression** comes next: an AI model scores your text based on
  the real evaluation criteria (linguistic, pragmatic, sociolinguistic) and
  estimates your NCLC/CLB level.
- **Speaking expression** is last: TCF Canada has 3 tasks (directed interview,
  interaction, opinion); TEF Canada has Section A (obtain information) and
  Section B (convince a friend). You can record with the browser microphone,
  review the clip, and keep a live or typed transcript.
- Results show a score per section (Listening, Reading, Writing, Speaking)
  plus a combined overall estimate.
- **The score is an educational estimate, not an official evaluation.**

## Listening comprehension audio

Listening dialogues are scripted in `content/{tef,tcf}/comprehension_orale/questions.json`
(who says what, in which voice). The audio files themselves are **not**
committed.

On a fresh install the player does **not** show a broken control. If no file
is present, it speaks the dialogue with the browser's French voice.

For pre-generated files, without compiling C++:

```bash
python3 -m venv .venv-audio
.venv-audio/bin/pip install edge-tts
npm run generate:audio
```

`npm run setup` tries that path automatically. `edge-tts` needs network
access and writes `.mp3` files next to the expected `.wav` paths.

OmniVoice Q8 remains the optional high-quality local backend. The weights
are CC-BY-NC and stay on your machine. LM Studio can hold the two GGUF files;
speech itself is synthesized by `omnivoice-tts`, not by LM Studio's chat server.

```bash
# Runtime, once. On Apple Silicon, pass -DGGML_METAL=ON to cmake.
git clone --recurse-submodules https://github.com/ServeurpersoCom/omnivoice.cpp.git
cd omnivoice.cpp && cmake -S . -B build -DGGML_METAL=ON && cmake --build build --config Release
export OMNIVOICE_BIN="$PWD/build/omnivoice-tts"   # or copy the binary and its dylibs together

# Weights, into LM Studio (or set OMNIVOICE_MODEL and OMNIVOICE_CODEC yourself)
lms import omnivoice-base-Q8_0.gguf --user-repo Serveurperso/OmniVoice-GGUF --copy -y
lms import omnivoice-tokenizer-Q8_0.gguf --user-repo Serveurperso/OmniVoice-GGUF --copy -y

npm run generate:audio:omnivoice
```

`npm run generate:audio` uses OmniVoice when that runtime is already
installed, otherwise `edge-tts`. Files land in
`public/audio/{tef,tcf}/comprehension_orale/` (gitignored).

## Speaking and the microphone

Speaking tasks ask for microphone access so the simulator can record your
answer with `MediaRecorder`. The browser may also use speech-to-text
(`SpeechRecognition` / `webkitSpeechRecognition`) to draft a French
transcript. If you refuse the microphone, or the browser has no Web Speech
API, type or paste the transcript and submit — the task can still be scored.

Recordings stay on this machine under `data/speaking-audio/` (gitignored).
They are used for playback on the results page and, when Google AI Studio is
selected, for multimodal scoring.

**Google AI Studio (`gemini`, default):** when a clip is recorded, Gemini
receives the audio directly and scores fluency/pronunciation, lexical range,
morphosyntax, and task fulfillment. If there is no audio, or a text-only
Gemma model is selected, scoring falls back to the transcript.

**Local (`lmstudio` / `ollama`) and other text providers (`anthropic` /
`openai`):** scoring uses the transcript and the same speaking rubric. The
feedback states clearly when pronunciation was not assessed from audio.

## Stack

Next.js (App Router) · TypeScript · Tailwind · Prisma (SQLite in dev,
Postgres in production) · pluggable AI scoring (Gemini by default, including
multimodal speaking audio) · browser French TTS with optional edge-tts /
OmniVoice listening audio · browser microphone recording for speaking

## Choosing an AI provider

Scoring goes through a pluggable provider (`src/lib/ai`), picked via the
`AI_PROVIDER` env var. Only the selected provider's key is required. Gemini
is the default and is the only provider that can score speaking from the
audio clip itself; the others score the transcript.

| `AI_PROVIDER` | Needs | Notes |
| --- | --- | --- |
| `gemini` (default) | `GEMINI_API_KEY` | Free tier via [Google AI Studio](https://aistudio.google.com/apikey). `GEMINI_SCORING_MODEL` optional, defaults to `gemini-flash-latest` (an auto-updating alias). `gemini-2.5-flash` is retired and currently routes to a newer Flash-Lite model. Gemma IDs such as `gemma-3-27b-it` also work: if the model rejects system instructions or JSON schema mode, scoring falls back to prompt-based JSON extraction |
| `anthropic` | `ANTHROPIC_API_KEY` | Get a key at [console.anthropic.com](https://console.anthropic.com/). `ANTHROPIC_SCORING_MODEL` optional, defaults to `claude-opus-4-8` |
| `openai` | `OPENAI_API_KEY` | Get a key at [platform.openai.com](https://platform.openai.com/api-keys). `OPENAI_SCORING_MODEL` optional, defaults to `gpt-5` |
| `lmstudio` | A running [LM Studio](https://lmstudio.ai) local server | No API key, runs fully locally/offline. `npm run lmstudio` finds lms, runs `lms server start`, loads a model, and opens the app. Start the server with `lms server start`, load a model with `lms load <model>` (`lms ls` lists what is already installed). `LMSTUDIO_BASE_URL` optional, defaults to `http://localhost:1234/v1`. `LMSTUDIO_SCORING_MODEL` is the model key from `lms ls` |
| `ollama` | A running [Ollama](https://ollama.com) instance | No API key, runs fully locally/offline. `OLLAMA_BASE_URL` optional, defaults to `http://localhost:11434`. `OLLAMA_SCORING_MODEL` optional, defaults to `llama3.1` — pull it first with `ollama pull llama3.1`. Use a model that supports structured JSON output for reliable scoring |

Local models: use a French-capable **7B–8B instruct** model such as
**Qwen2.5-7B-Instruct** or **Llama-3.1-8B-Instruct** (Q4). Expect about
**4–5 GB** to download and **8 GB RAM** minimum. Tiny models under 3B
produce unreliable NCLC/CLB scores.

Adding another provider means implementing the small `ScoringProvider`
interface in `src/lib/ai/` and registering it in `src/lib/ai/index.ts`.

## Run on a Mac with LM Studio

On a MacBook, `npm run lmstudio` finds `~/.lmstudio/bin/lms`, starts the local server, loads a model, and opens the simulator:

```bash
npm install
npm run lmstudio
```

Choose a model with `--model` or `LMSTUDIO_MODEL`. Prefer Qwen2.5-7B-Instruct
or Llama-3.1-8B-Instruct (Q4, ~4–5 GB, 8 GB RAM). Models under 3B are too
small for reliable scoring. Check the local server with `npm run lmstudio -- doctor`.
If `lms` is missing, run `~/.lmstudio/bin/lms bootstrap`.

## Contributing

The easiest way to contribute is by adding new practice prompts under
`/content` — see `docs/data-schema.md` for the expected `PromptItem` format.
All content must be original (CC-BY-SA license). New speaking prompts belong
in `content/{tcf,tef}/expression_orale/prompts.json` and must start as
`reviewStatus: "draft"` until a maintainer reviews them.

## License

- Code: [MIT](./LICENSE)
- Content (`/content`): CC-BY-SA — see `CONTENT_LICENSE.md`
