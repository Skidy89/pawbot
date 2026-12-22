import { generateTypescriptDefs } from "@skidy89/ssl.js";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const langsDir = path.join(root, "src", "lang");
const defsFile = path.join(root, "src", "types.d.ts");

generateTypescriptDefs("./languages", defsFile, true);
