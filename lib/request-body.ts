export class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function boundedBody(
  request: Request,
  max: number,
): Promise<Uint8Array> {
  if (Number(request.headers.get("content-length")) > max)
    throw new RequestError("File or request is too large.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError("Request body is empty.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) {
        await reader.cancel();
        throw new RequestError("File or request is too large.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
export async function jsonBody(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw new RequestError("Send JSON.", 415);
  try {
    const value = JSON.parse(
      new TextDecoder().decode(await boundedBody(request, 8192)),
    );
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return value as Record<string, unknown>;
  } catch (e) {
    if (e instanceof RequestError) throw e;
    throw new RequestError("Invalid JSON.");
  }
}
export function errorResponse(error: unknown) {
  return Response.json(
    { error: error instanceof Error ? error.message : "Request failed." },
    { status: error instanceof RequestError ? error.status : 400 },
  );
}
