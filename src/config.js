// Configures the KeshavSoft kschema library.
//   DataPath   -> folder where <Table>.json data files are stored
//   SchemaPath -> folder where <Table>.json schema (validation) files live
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { kschema } from "@keshavsoft/kschema";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// DATA_PATH lets the automated tests use a throw-away folder instead of the real data.
export const DataPath = process.env.DATA_PATH || path.join(root, "data");
export const SchemaPath = path.join(root, "schema");
export const PublicPath = path.join(root, "public");

// kschema writes files but does not create the folder, so we do.
fs.mkdirSync(DataPath, { recursive: true });

kschema.loadConfig({ DataPath, SchemaPath });
