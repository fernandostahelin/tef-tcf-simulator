import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { candidateAudioUrls, pickFrenchVoice, speechPitch } from "./speech-fallback";

describe("listening audio fallback helpers", () => {
  it("tries the sibling mp3 when the committed path is a wav", () => {
    assert.deepEqual(candidateAudioUrls("/audio/tef/comprehension_orale/tef-co-q1.wav"), [
      "/audio/tef/comprehension_orale/tef-co-q1.wav",
      "/audio/tef/comprehension_orale/tef-co-q1.mp3",
    ]);
  });

  it("prefers a French browser voice and varies pitch by speaker", () => {
    const voices = [
      { lang: "en-US", name: "Samantha", voiceURI: "samantha" },
      { lang: "fr-FR", name: "Thomas", voiceURI: "thomas" },
      { lang: "fr-FR", name: "Amelie", voiceURI: "amelie" },
    ];
    assert.equal(pickFrenchVoice(voices, true)?.voiceURI, "amelie");
    assert.equal(pickFrenchVoice(voices, false)?.voiceURI, "thomas");
    assert.equal(speechPitch("cosette"), 1.2);
    assert.equal(speechPitch("jean"), 1);
  });
});
