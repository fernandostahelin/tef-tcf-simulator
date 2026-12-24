import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractJsonObject } from "./json";

describe("extractJsonObject", () => {
  it("returns a clean JSON object unchanged", () => {
    assert.equal(extractJsonObject('{"estimatedNclc":7}'), '{"estimatedNclc":7}');
  });

  it("strips markdown fences and surrounding commentary", () => {
    const raw = 'Voici le résultat:\n```json\n{"estimatedNclc":6,"confidence":"medium"}\n```\nmerci';
    assert.equal(extractJsonObject(raw), '{"estimatedNclc":6,"confidence":"medium"}');
  });

  it("rejects text that does not contain a JSON object", () => {
    assert.throws(() => extractJsonObject("pas de json"), /JSON de correction utilisable/);
  });
});
