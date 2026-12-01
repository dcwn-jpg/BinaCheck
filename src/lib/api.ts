export interface ApiError {
  error: string;
}

const ILMU_BASE_URL = process.env.ILMU_BASE_URL;
const ILMU_API_KEY = process.env.ILMU_API_KEY;

export function getIlmuClientConfig() {
  if (!ILMU_API_KEY) {
    throw new Error("ILMU_API_KEY is not set in the environment");
  }
  return {
    apiKey: ILMU_API_KEY,
    baseURL: ILMU_BASE_URL, // undefined falls back to the OpenAI SDK default
  };
}

export function jsonError(message: string, status = 500): Response {
  return Response.json({ error: message }, { status });
}
