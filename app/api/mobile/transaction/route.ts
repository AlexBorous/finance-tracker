import { authenticateMobile } from "@/lib/mobile";
import { editTransaction } from "@/lib/transaction-edit";
import { jsonBody, errorResponse } from "@/lib/request-body";
export async function PATCH(request: Request) {
  if (!authenticateMobile(request.headers.get("authorization")))
    return Response.json({ error: "Sign in again." }, { status: 401 });
  try {
    return Response.json(editTransaction(await jsonBody(request)));
  } catch (e) {
    return errorResponse(e);
  }
}
