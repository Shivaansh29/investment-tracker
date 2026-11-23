"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { FileText, ShieldCheck, Type } from "lucide-react";
import { Tabs } from "@base-ui/react/tabs";
import {
  checkDuplicates,
  readStatement,
  saveDrafts,
  type StatementResult,
} from "@/app/investments/actions";
import { DraftReview } from "@/components/import/draft-review";
import { FormMessage, TextAreaField, TextField } from "@/components/investments/fields";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { readSentences } from "@/lib/ingest/text/read-sentences";
import type { Draft } from "@/lib/investments/drafts";
import { cn } from "@/lib/utils";

const EXAMPLE = `I bought 10 Reliance shares at ₹1,450 each on 15 November 2025.
SIP of ₹5,000 in Parag Parikh Flexi Cap Fund on 5 Oct 2025.
Put 1 lakh in an SBI fixed deposit at 7.1% on 1 April 2024.`;

type Done = { count: number };

/**
 * Two ways to add several investments at once: describe them in words, or upload a
 * statement. Both end in the same review, and nothing is saved until it's confirmed.
 */
export function ImportWorkspace({ today }: { today: string }) {
  const [done, setDone] = useState<Done | null>(null);

  if (done) {
    return (
      <div role="status" className="space-y-5">
        <p className="type-condensed text-4xl leading-none font-bold">
          {done.count} {done.count === 1 ? "transaction" : "transactions"} saved
        </p>
        <p className="text-muted-foreground">Your dashboard now includes them.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard" className={buttonVariants({ size: "xl" })}>
            Open the dashboard
          </Link>
          <Button type="button" variant="outline" size="xl" onClick={() => setDone(null)}>
            Import more
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Tabs.Root defaultValue="text" className="space-y-6">
      <Tabs.List aria-label="How to add investments" className="border-line flex gap-1 border-b">
        {[
          { value: "text", label: "Describe in words", Icon: Type },
          { value: "pdf", label: "Upload a statement", Icon: FileText },
        ].map(({ value, label, Icon }) => (
          <Tabs.Tab
            key={value}
            value={value}
            className="text-muted-foreground hover:text-foreground data-[selected]:border-bullion data-[selected]:text-foreground -mb-px inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium"
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      <Tabs.Panel value="text">
        <TextImport today={today} onDone={setDone} />
      </Tabs.Panel>
      <Tabs.Panel value="pdf">
        <StatementImport today={today} onDone={setDone} />
      </Tabs.Panel>
    </Tabs.Root>
  );
}

function TextImport({ today, onDone }: { today: string; onDone: (d: Done) => void }) {
  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [unread, setUnread] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function read() {
    setError(null);
    const results = readSentences(text, today);
    const found = results.flatMap((r) => (r.draft ? [r.draft] : []));
    setUnread(results.filter((r) => !r.draft).map((r) => r.sentence));
    if (found.length === 0) {
      setDrafts(null);
      setError("No investments were found. Try one per line, like the example.");
      return;
    }
    // The sentences were read here in the browser; only the fingerprints are compared with saved ones
    start(async () => setDrafts(await checkDuplicates(found)));
  }

  function save() {
    if (!drafts) return;
    start(async () => {
      const result = await saveDrafts({ source: "text", drafts });
      if (!result.ok) return setError(result.error);
      onDone({ count: drafts.filter((d) => d.include).length });
    });
  }

  return (
    <div className="space-y-6">
      <p className="text-muted-foreground flex items-start gap-2 text-sm">
        <ShieldCheck className="text-gain mt-0.5 size-4 shrink-0" aria-hidden />
        Your words are read on this device. Nothing is sent to an AI service, and nothing is saved
        until you confirm the review below.
      </p>
      <TextAreaField
        label="Describe your investments, one per line"
        value={text}
        onChange={(t) => {
          setText(t);
          setDrafts(null);
        }}
        rows={5}
        placeholder={EXAMPLE}
        hint="Say what you bought or sold, how many, the price or the total, and the date."
      />
      <div className="flex flex-wrap gap-3">
        <Button type="button" size="xl" onClick={read} disabled={!text.trim() || pending}>
          {pending && !drafts ? "Reading…" : "Read my description"}
        </Button>
        {!text && (
          <Button type="button" variant="outline" size="xl" onClick={() => setText(EXAMPLE)}>
            Use the example
          </Button>
        )}
      </div>
      {error && <FormMessage tone="error">{error}</FormMessage>}
      {unread.length > 0 && drafts && (
        <FormMessage tone="note">
          Couldn&apos;t find an investment in: {unread.map((s) => `“${s}”`).join(", ")}. Rephrase
          it, or add it by hand.
        </FormMessage>
      )}
      {drafts && (
        <DraftReview
          drafts={drafts}
          onChange={setDrafts}
          today={today}
          onSave={save}
          saving={pending}
          saveLabel="Save these investments"
        />
      )}
    </div>
  );
}

function StatementImport({ today, onDone }: { today: string; onDone: (d: Done) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [result, setResult] = useState<Extract<StatementResult, { ok: true }> | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function upload(event: React.FormEvent) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Choose a PDF statement first.");
    setError(null);
    const form = new FormData();
    form.set("file", file);
    if (password) form.set("password", password);
    start(async () => {
      const r = await readStatement(form);
      // The password has done its job; don't keep it around
      setPassword("");
      if (!r.ok) {
        setError(r.error);
        setNeedsPassword(Boolean(r.needsPassword));
        setResult(null);
        return;
      }
      setNeedsPassword(false);
      setResult(r);
      setDrafts(r.drafts);
    });
  }

  function save() {
    if (!result) return;
    start(async () => {
      const r = await saveDrafts({
        source: "statement",
        drafts,
        batch: {
          fileName: result.fileName,
          fileSha256: result.fileSha256,
          format: result.format,
          statementDate: result.statementDate,
        },
      });
      if (!r.ok) return setError(r.error);
      onDone({ count: drafts.filter((d) => d.include).length });
    });
  }

  return (
    <div className="space-y-6">
      <div className="text-muted-foreground space-y-2 text-sm">
        <p className="flex items-start gap-2">
          <ShieldCheck className="text-gain mt-0.5 size-4 shrink-0" aria-hidden />
          The PDF is read on this app&apos;s server, in memory, and then discarded. It isn&apos;t
          stored, and it isn&apos;t sent to any AI or other third-party service. Only the rows you
          confirm are saved, with the file&apos;s name and fingerprint so it can&apos;t be imported
          twice.
        </p>
        <p>
          Works with text PDFs of: CAMS or KFintech mutual fund statements (CAS), and broker
          holdings or transaction statements laid out as tables. Scanned statements aren&apos;t
          supported yet.
        </p>
      </div>
      <form
        onSubmit={upload}
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      >
        <div className="space-y-2">
          <label htmlFor="statement-file" className="block text-sm font-medium">
            Statement (PDF, up to 10 MB)
          </label>
          <input
            ref={fileRef}
            id="statement-file"
            type="file"
            accept="application/pdf,.pdf"
            onChange={() => {
              setResult(null);
              setError(null);
            }}
            className="border-input bg-panel file:bg-secondary file:text-foreground block h-12 w-full rounded-md border text-sm file:mr-3 file:h-full file:border-0 file:px-4 file:font-medium"
          />
        </div>
        <TextField
          label={needsPassword ? "Statement password" : "Password (if it has one)"}
          type="password"
          autoComplete="off"
          value={password}
          onChange={setPassword}
          hint="Used once to open the file, never stored."
        />
        <Button
          type="submit"
          size="xl"
          disabled={pending}
          className={cn(needsPassword && "sm:mb-7")}
        >
          {pending && !result ? "Reading…" : "Read statement"}
        </Button>
      </form>
      {error && <FormMessage tone="error">{error}</FormMessage>}

      {result && (
        <div className="space-y-6">
          <div className="border-line bg-panel space-y-2 rounded-lg border p-4 text-sm">
            <p>
              <span className="font-medium">{result.label}</span>
              {result.statementDate && (
                <span className="text-muted-foreground">
                  , as of {formatDate(result.statementDate)}
                </span>
              )}
            </p>
            <p className="text-muted-foreground">
              {result.fileName}: {result.drafts.length}{" "}
              {result.drafts.length === 1 ? "row" : "rows"} found
              {result.drafts.some((d) => d.duplicate) &&
                `, ${result.drafts.filter((d) => d.duplicate).length} unticked as possible duplicates`}
              .
            </p>
            {result.warnings.map((w) => (
              <p key={w} className="text-bullion">
                {w}
              </p>
            ))}
          </div>
          <DraftReview
            drafts={drafts}
            onChange={setDrafts}
            today={today}
            onSave={save}
            saving={pending}
            saveLabel="Import these rows"
          />
        </div>
      )}
    </div>
  );
}
