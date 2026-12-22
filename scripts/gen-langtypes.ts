import { generateTypescriptDefs } from "@skidy89/ssl.js";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const langsDir = path.join(root, "src", "lang");
const defsFile = path.join(langsDir, "types.d.ts");

generateTypescriptDefs("./lang", defsFile, true);
