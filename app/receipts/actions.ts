"use server";
import { getDb } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
export async function attachReceipt(form: FormData) {
  const id = String(form.get("id")),
    tx = Number(form.get("transactionId"));
  if (
    !Number.isSafeInteger(tx) ||
    tx < 1 ||
    !getDb().prepare("SELECT 1 FROM transactions WHERE id=?").get(tx)
  )
    redirect("/receipts?error=Transaction+not+found");
  getDb()
    .prepare("UPDATE receipts SET transaction_id=? WHERE id=?")
    .run(tx, id);
  revalidatePath("/", "layout");
  redirect("/receipts?saved=1");
}
