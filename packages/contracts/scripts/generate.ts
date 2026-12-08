import { mkdir, readFile, writeFile } from "node:fs/promises";
import openapiTS, { astToString } from "openapi-typescript";
import { document } from "./document.ts";

const spec = `${JSON.stringify(document, null, 2)}\n`;
const types = astToString(await openapiTS(spec));
const artifacts = [
  [new URL("../openapi.json", import.meta.url), spec],
  [new URL("../src/generated/api.ts", import.meta.url), types],
] as const;

for (const [file, body] of artifacts) {
  if (process.argv.includes("--check")) {
    if (await readFile(file, "utf8") !== body) throw new Error(`Regenerate ${file.pathname}`);
  } else {
    await mkdir(new URL(".", file), { recursive: true });
    await writeFile(file, body);
  }
}
