import { authenticateMobile } from "@/lib/mobile";
import {
  cashPlan,
  recurringPayments,
  recurringSuggestions,
  saveCashInputs,
  saveRecurring,
} from "@/lib/planning";
import { CATEGORIES } from "@/lib/categories";
import { jsonBody, errorResponse } from "@/lib/request-body";
export function GET(request: Request) {
  if (!authenticateMobile(request.headers.get("authorization")))
    return Response.json({ error: "Sign in again." }, { status: 401 });
  return Response.json(
    {
      version: 1,
      plan: cashPlan(),
      recurring: recurringPayments(),
      suggestions: recurringSuggestions(),
      categories: CATEGORIES,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  if (!authenticateMobile(request.headers.get("authorization")))
    return Response.json({ error: "Sign in again." }, { status: 401 });
  try {
    const input = await jsonBody(request);
    if (input.kind === "cash") {
      saveCashInputs(input as unknown as Parameters<typeof saveCashInputs>[0]);
    } else if (input.kind === "recurring") {
      saveRecurring(input as unknown as Parameters<typeof saveRecurring>[0]);
    } else throw new Error("Unknown action.");
    return Response.json({ version: 1, ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
