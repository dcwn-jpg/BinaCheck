import { NextRequest } from "next/server";
import { toFile } from "openai";
import { getIlmuClient } from "@/lib/ilmu";
import { jsonError } from "@/lib/api";

export const runtime = "nodejs";

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
// Domain hint so Malaysian site shorthand transcribes as materials, not generic words.
const ASR_LANGUAGE_HINT =
  "Malaysian construction materials: simen, besi Y12, PVC, elbow, batang, bag, kaki, inci";

export async function POST(request: NextRequest) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Expected multipart/form-data with a 'file' field", 400);
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return jsonError("A 'file' field containing the audio file is required", 400);
  }
  if (file.size === 0) {
    return jsonError("The uploaded audio file is empty", 400);
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return jsonError("Audio file is too large (max 15 MB)", 400);
  }

  try {
    const client = getIlmuClient();
    const model = process.env.ILMU_ASR_MODEL || "ilmu-asr-v1";
    const audio = await toFile(
      new Uint8Array(await file.arrayBuffer()),
      file.name || "voice-note",
      { type: file.type || undefined },
    );
    const transcription = await client.audio.transcriptions.create({
      file: audio,
      model,
      prompt: ASR_LANGUAGE_HINT,
    });
    return Response.json({ text: transcription.text });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Transcription failed", 502);
  }
}
