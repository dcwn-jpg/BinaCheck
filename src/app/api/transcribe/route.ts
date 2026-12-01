import { NextRequest } from "next/server";
import { transcribeRequestSchema } from "@/lib/schemas";
import { getIlmuClientConfig, jsonError } from "@/lib/api";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = transcribeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  }

  // TODO: send audio to the ILMU transcription model via the OpenAI SDK
  // (getIlmuClientConfig() throws if ILMU_API_KEY is missing).
  try {
    const config = getIlmuClientConfig();
    return Response.json({
      stub: true,
      model: "ilmu-audio",
      baseURL: config.baseURL ?? "(SDK default)",
      text: "(transcription not implemented yet)",
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Server error", 500);
  }
}
