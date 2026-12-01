import { saveReceipt, downloadReceipt } from "@/lib/receipts";
import { errorResponse } from "@/lib/request-body";
export async function GET(request: Request) {
  return downloadReceipt(new URL(request.url).searchParams.get("id") ?? "");
}
export async function POST(request: Request) {
  try {
    return Response.json(
      { receipt: await saveReceipt(request) },
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
