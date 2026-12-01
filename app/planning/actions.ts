"use server";
import {
  saveCashInputs,
  saveRecurring,
  nextMonth,
  recurringPayments,
} from "@/lib/planning";
import { euroInput } from "@/lib/vat";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db";
export async function updateCash(form: FormData) {
  try {
    const raw = String(form.get("taxReserve") ?? "").trim();
    if (raw && euroInput(raw) === null)
      throw new Error("Check your tax reserve.");
    saveCashInputs({
      taxReserveCents: raw ? euroInput(raw) : null,
      bufferCents: euroInput(String(form.get("buffer") ?? ""))!,
      note: String(form.get("note") ?? "").trim(),
    });
  } catch (e) {
    redirect(
      "/planning?error=" +
        encodeURIComponent(e instanceof Error ? e.message : "Check your plan."),
    );
  }
  revalidatePath("/", "layout");
  redirect("/planning?saved=1");
}
export async function confirmRecurring(form: FormData) {
  try {
    saveRecurring({
      id: String(form.get("id") || crypto.randomUUID()),
      accountId: String(form.get("accountId")),
      merchant: String(form.get("merchant")),
      name: String(form.get("name")),
      amountCents: euroInput(String(form.get("amount")))!,
      nextDue: String(form.get("nextDue")),
      intervalMonths: Number(form.get("intervalMonths")),
      active: form.get("active") === "0" ? 0 : 1,
    });
  } catch (e) {
    redirect(
      "/planning?error=" +
        encodeURIComponent(
          e instanceof Error ? e.message : "Check the payment.",
        ),
    );
  }
  revalidatePath("/", "layout");
  redirect("/planning?saved=1");
}
export async function advanceRecurring(form: FormData) {
  const r = recurringPayments().find((r) => r.id === form.get("id"));
  if (r)
    getDb()
      .prepare("UPDATE recurring_payments SET next_due=? WHERE id=?")
      .run(nextMonth(r.nextDue, r.intervalMonths), r.id);
  revalidatePath("/", "layout");
  redirect("/planning?saved=1");
}
