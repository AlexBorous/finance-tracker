import { getDb } from "@/lib/db";
import { addAuditItem, answerAuditItem, discardAuditItem, markAuditSent, restoreAuditItem } from "../actions";
import { PageHeader, SectionLinks, EmptyState } from "../ui";
import { CopyButton, SubmitButton } from "../feedback";

interface Item { id: number; created_at: string; topic: string; question: string; context: string | null; status: string; answer: string | null; answered_at: string | null; discarded_at: string | null }
const TOPICS = ["einvoicing", "vat", "income-tax", "efka", "categorisation", "other"];
const TOPIC_LABEL: Record<string, string> = { einvoicing: "Invoicing", vat: "VAT", "income-tax": "Income tax", efka: "ΕΦΚΑ", categorisation: "Categories", other: "Other" };

export default async function Audit({ searchParams }: { searchParams: Promise<{ q?: string; topic?: string; focus?: string; discarded?: string }> }) {
  const sp = await searchParams;
  const all = getDb().prepare("SELECT * FROM audit_items ORDER BY status = 'answered', id").all() as Item[];
  const items = all.filter((i) => !i.discarded_at);
  const discarded = all.filter((i) => i.discarded_at).sort((a, b) => b.discarded_at!.localeCompare(a.discarded_at!));
  const justDiscarded = discarded.find((i) => String(i.id) === sp.discarded);
  const pending = items.filter((i) => i.status !== "answered");
  const query = (sp.q ?? "").trim().slice(0,160);
  const topic = TOPICS.includes(sp.topic ?? "") ? sp.topic : "";
  const matches = (i: Item) => (!topic || i.topic === topic) && `${i.question} ${i.answer ?? ""} ${i.context ?? ""}`.toLocaleLowerCase().includes(query.toLocaleLowerCase());
  const visiblePending = pending.filter(matches);
  const answered = items.filter((i) => i.status === "answered" && matches(i));
  const message = ["Γεια σας,", "", "Έχω μερικές ερωτήσεις για τα βιβλία μου:", "",
    ...pending.map((i,n) => `${n+1}. ${i.question}${i.context ? `\n   (${i.context})` : ""}`), "", "Ευχαριστώ!"].join("\n");
  return <>
    <PageHeader title="Ask your accountant" description="Keep questions together, copy one message, and save the answers for next time." actions={<a className="button-link" href="#add-question">Add a question</a>} />
    <SectionLinks links={[{ href: "#open-questions", label: `Open (${pending.length})` }, { href: "#accountant-message", label: "Message to copy" }, { href: "#answered-questions", label: "Saved answers" }]} />
    <form method="get" role="search" className="row list-search">
      <input type="search" name="q" aria-label="Search questions and answers" placeholder="Search a question, answer or note" defaultValue={query} />
      <select name="topic" aria-label="Question topic" defaultValue={topic}><option value="">All topics</option>{TOPICS.map((t) => <option key={t} value={t}>{TOPIC_LABEL[t]}</option>)}</select>
      <button>Find question</button>{(query || topic) && <a href="/audit">Clear filters</a>}
    </form>
    <section id="open-questions"><h2>Open questions <span className="tiny muted">{visiblePending.length}</span></h2>
      {justDiscarded && <div role="status" className="notice row" style={{ alignItems: "center" }}><span>Question discarded. It&apos;s no longer in your message to copy.</span><span className="spacer" />
        <form action={restoreAuditItem}><input type="hidden" name="id" value={justDiscarded.id} /><SubmitButton pendingLabel="Restoring…">Undo</SubmitButton></form></div>}
      {visiblePending.length === 0 && <EmptyState title={pending.length ? "No questions match" : "No open questions"} description={pending.length ? "Try a different topic or clear your search." : "Add anything you need clarified. It will appear in your message to copy."} href={pending.length ? "/audit" : "#add-question"} action={pending.length ? "Clear filters" : "Add a question"} />}
      {visiblePending.map((i) => <article className="card question-card accountant-record" id={`question-${i.id}`} key={i.id}>
        <div className="row"><span className="pill">{TOPIC_LABEL[i.topic] ?? i.topic}</span><span className={`pill ${i.status === "sent" ? "business" : "warn"}`}>{i.status === "sent" ? "Sent · awaiting answer" : "Not sent yet"}</span><span className="spacer" /><time className="tiny muted">{i.created_at.slice(0,10)}</time>
          <form action={discardAuditItem} className="discard-form"><input type="hidden" name="id" value={i.id} /><SubmitButton className="ghost discard-btn" pendingLabel="Discarding…">Discard</SubmitButton></form></div>
        <h3>{i.question}</h3>{i.context && <details><summary className="tiny">Supporting context</summary><p className="muted">{i.context}</p></details>}
        <form action={answerAuditItem} className="row answer-form" style={{ marginTop: 12 }}><input type="hidden" name="id" value={i.id} /><textarea name="answer" aria-label={`Answer to question ${i.id}`} placeholder="Record the accountant’s answer" className="grow-input answer-input" rows={3} required /><SubmitButton pendingLabel="Saving answer…">Save answer</SubmitButton></form>
      </article>)}
    </section>
    <section id="accountant-message"><h2>Message to copy</h2>{pending.length > 0 ? <div className="panel">
      <p className="tiny muted">Includes all {pending.length} open questions, regardless of the filters above. Copy it to your email or messaging app.</p>
      <CopyButton text={message} />
      <label className="sr-only" htmlFor="accountant-message-text">Message for your accountant</label>
      <textarea id="accountant-message-text" readOnly value={message} rows={Math.min(16, message.split("\n").length + 1)} className="message-preview" />
      <form action={markAuditSent} style={{ marginTop: 10 }}><SubmitButton pendingLabel="Updating questions…">I sent this · mark open questions as sent</SubmitButton></form>
    </div> : <p className="muted">Your message appears here when you add an open question.</p>}</section>
    <section id="add-question"><h2>Add a question</h2><form action={addAuditItem} className="panel form-stack">
      <label>Topic<select name="topic" defaultValue="other">{TOPICS.map((t) => <option key={t} value={t}>{TOPIC_LABEL[t]}</option>)}</select></label>
      <label>Ερώτηση προς τον λογιστή<textarea name="question" lang="el" placeholder="Γράψτε την ερώτησή σας στα ελληνικά" required /></label>
      <label>Supporting context <span className="muted">(optional)</span><input name="context" placeholder="Tax year, transaction or document reference" /></label>
      <div><SubmitButton className="primary" pendingLabel="Adding question…">Add to accountant queue</SubmitButton></div>
    </form></section>
    <section id="answered-questions"><h2>Saved answers <span className="tiny muted">{answered.length}</span></h2>{answered.length ? answered.map((i) => <details key={i.id} id={`question-${i.id}`} className="task-details" open={Boolean(query || topic || sp.focus === String(i.id))}><summary>{i.question}</summary><p>{i.answer}</p><p className="tiny muted">{TOPIC_LABEL[i.topic] ?? i.topic} · answered {i.answered_at?.slice(0,10)}</p></details>) : <p className="muted">{query || topic ? "No saved answers match these filters." : "Answers you save will appear here."}</p>}</section>
    {discarded.length > 0 && <details className="task-details" id="discarded-questions"><summary>Discarded questions · {discarded.length}</summary>
      {discarded.map((i) => <div key={i.id} className="discarded-row"><span><b>{i.question}</b><small>{TOPIC_LABEL[i.topic] ?? i.topic} · discarded {i.discarded_at!.slice(0,10)}</small></span>
        <form action={restoreAuditItem}><input type="hidden" name="id" value={i.id} /><SubmitButton className="ghost" pendingLabel="Restoring…">Restore</SubmitButton></form></div>)}
    </details>}
  </>;
}
