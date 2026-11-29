import { readFileSync } from "node:fs";

const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);
const releaseTag = process.env.GITHUB_REF_NAME;

if (typeof version !== "string" || !version) {
  throw new Error("package.json must define a non-empty version.");
}
if (!releaseTag) {
  throw new Error("GITHUB_REF_NAME is required to validate a release tag.");
}

const expectedTag = `v${version}`;
if (releaseTag !== expectedTag) {
  throw new Error(
    `Release tag ${releaseTag} does not match package version ${expectedTag}.`,
  );
}

console.log(`Validated release tag ${releaseTag}`);
