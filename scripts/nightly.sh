#!/bin/zsh
# Nightly run: bank sync, CSV inbox, invoice drafts. Notifies you when something needs attention.
cd "$(dirname "$0")/.." || exit 1
export PATH="__PATH__"
LOG="data/nightly.log"
mkdir -p data
{
  echo "=== $(date '+%Y-%m-%d %H:%M') ==="
  pnpm -s sync
  pnpm -s mydata
  pnpm -s ingest --inbox
  pnpm -s invoices:draft
} >> "$LOG" 2>&1

# Summarise anything that needs you into one macOS notification.
SUMMARY=$(node -e '
const D=require("better-sqlite3"); const db=new D("data/finance.db",{readonly:true});
const n=(q,...a)=>db.prepare(q).get(...a).n;
const out=[];
const r=n("SELECT COUNT(*) n FROM transactions WHERE needs_review=1"); if(r) out.push(r+" to review");
const d=n("SELECT COUNT(*) n FROM invoices WHERE status=\"draft\" AND issue_date<=date(\"now\",\"+3 days\")"); if(d) out.push(d+" invoice(s) to issue");
const o=n("SELECT COUNT(*) n FROM invoices WHERE status=\"issued\" AND due_date<date(\"now\")"); if(o) out.push(o+" overdue");
const e=n("SELECT COUNT(*) n FROM bank_connections WHERE status IN (\"expired\",\"error\") OR (status=\"active\" AND valid_until<datetime(\"now\",\"+14 days\"))"); if(e) out.push(e+" bank link(s) to renew");
console.log(out.join(", "));
' 2>/dev/null)
if [[ -n "$SUMMARY" ]]; then
  osascript -e "display notification \"$SUMMARY\" with title \"Finance tracker\" subtitle \"Open http://127.0.0.1:3456\""
fi
