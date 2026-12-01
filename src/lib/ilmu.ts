import OpenAI from "openai";

const ILMU_BASE_URL = process.env.ILMU_BASE_URL;
const ILMU_API_KEY = process.env.ILMU_API_KEY;

export function getIlmuClient(): OpenAI {
  if (!ILMU_API_KEY) {
    throw new Error("ILMU_API_KEY is not set in the environment");
  }
  return new OpenAI({
    apiKey: ILMU_API_KEY,
    // undefined falls back to the SDK default base URL
    baseURL: ILMU_BASE_URL,
  });
}

export function requireModel(envVar: string): string {
  const value = process.env[envVar];
  if (!value) {
    throw new Error(`${envVar} is not set in the environment`);
  }
  return value;
}

export const CHAT_MODEL_ENV = "ILMU_CHAT_MODEL";
export const VISION_MODEL_ENV = "ILMU_VISION_MODEL";
