import { authenticateMobile } from "@/lib/mobile";
import { receipts, saveReceipt, downloadReceipt } from "@/lib/receipts";
import { errorResponse } from "@/lib/request-body";
export async function GET(request: Request) {
  if (!authenticateMobile(request.headers.get("authorization")))
    return Response.json({ error: "Sign in again." }, { status: 401 });
  const p = new URL(request.url).searchParams,
    id = p.get("id");
  if (id) return downloadReceipt(id);
  const tx = p.get("transactionId");
  if (tx !== null && (!Number.isSafeInteger(Number(tx)) || Number(tx) < 1))
    return Response.json({ error: "Invalid transaction." }, { status: 400 });
  return Response.json({
    version: 1,
    receipts: receipts(tx === null ? undefined : Number(tx)),
  });
}
export async function POST(request: Request) {
  if (!authenticateMobile(request.headers.get("authorization")))
    return Response.json({ error: "Sign in again." }, { status: 401 });
  try {
    return Response.json(
      { version: 1, receipt: await saveReceipt(request) },
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
