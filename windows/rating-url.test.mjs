import assert from "node:assert/strict";
import test from "node:test";

import { parseRatingOrigin } from "./rating-url.mjs";

test("rating URL origin is normalized", () => {
  assert.equal(
    parseRatingOrigin("https://rating.example/path?view=all"),
    "https://rating.example",
  );
});

test("rating URL origin rejects malformed, insecure, and credential-bearing values", () => {
  for (const value of [
    "",
    "not a URL",
    "http://rating.example",
    "ftp://rating.example",
    "https://user:password@rating.example",
  ]) {
    assert.throws(
      () => parseRatingOrigin(value),
      /URL di classifica non valida/,
      value,
    );
  }
});
