import { NextRequest } from "next/server";
import { reconcileDoRequestSchema } from "@/lib/schemas";
import { getIlmuClientConfig, jsonError } from "@/lib/api";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = reconcileDoRequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  }

  // TODO: run deterministic quantity matching here (xlsx + zod already
  // validate the shape), and optionally use the ILMU model to fuzzy-match
  // multilingual item descriptions between the Excel rows and the paper DO.
  // Validate the final payload with reconcileDoResponseSchema.
  try {
    const config = getIlmuClientConfig();
    return Response.json({
      stub: true,
      baseURL: config.baseURL ?? "(SDK default)",
      excelRowCount: parsed.data.excelRows.length,
      paperDoPreview: parsed.data.paperDoText.slice(0, 120),
      result: null,
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Server error", 500);
  }
}
