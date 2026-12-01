import { NextRequest } from "next/server";
import { parseOrderRequestSchema } from "@/lib/schemas";
import { getIlmuClientConfig, jsonError } from "@/lib/api";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = parseOrderRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  }

  // TODO: pass parsed.data.text through the ILMU chat model and validate
  // its structured output against parsedOrderSchema before returning it.
  try {
    const config = getIlmuClientConfig();
    return Response.json({
      stub: true,
      baseURL: config.baseURL ?? "(SDK default)",
      inputPreview: parsed.data.text.slice(0, 120),
      order: null,
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Server error", 500);
  }
}
