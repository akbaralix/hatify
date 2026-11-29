import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function applyNonEmptyEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const parsed = dotenv.parse(fs.readFileSync(filePath));
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === "string" && value.trim() !== "") {
      process.env[key] = value;
    }
  }
}

// Load local .env overrides (only non-empty values), then .env.example as non-overriding fallback
applyNonEmptyEnvFile(path.resolve(__dirname, "../../.env"));
applyNonEmptyEnvFile(path.resolve(__dirname, "../.env"));
dotenv.config({ path: path.resolve(__dirname, "../../.env.example") });
