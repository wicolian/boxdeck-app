import { useRef, useState } from "react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { Textarea } from "../components/ui/textarea";
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogPopup,
  DialogFooter,
} from "../components/ui/dialog";
import type { Review } from "./reviewData";
import { deck } from "./data";

export function ReviewActions({
  primaryTaken,
  row,
  now,
  waiting,
  refresh,
  stale,
}: {
  primaryTaken: boolean;
  row: Review;
  now: number;
  waiting: Review[];
  refresh: () => void;
  stale: boolean;
}) {
  const gt = useGT();
  const lock = useRef(false);
  const [pending, setPending] = useState<Review | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState("");
  const permitted = row.prState === "open" && !stale;
  const canApprove =
    permitted &&
    row.actions.includes("approve") &&
    !row.draft &&
    !!row.author &&
    !!row.head &&
    /^[a-f0-9]{40}$/i.test(row.head) &&
    submitted !== row.head;
  const subject = encodeURIComponent(row.id);
  const valid = canApprove && pending?.id === row.id && pending.head === row.head;
  const order = waiting
    .filter((item) => item.actions.includes("order") && item.prState === "open")
    .map((item) => item.id);
  const position = order.indexOf(row.id);
  async function send(path: string, body: object) {
    if (lock.current || !permitted) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    await deck<{ ok: boolean; warning?: string }>("mind/reviews/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(
      (value) => {
        setMessage(
          value.warning ||
            (value.ok ? gt`Review updated.` : gt`Couldn’t confirm the change. Check GitHub.`),
        );
      },
      (reason: unknown) => {
        setMessage(
          String(reason).includes("409")
            ? gt`This review changed. Check the latest version.`
            : gt`Couldn’t confirm the change. Check GitHub before trying again.`,
        );
      },
    );
    lock.current = false;
    setBusy(false);
    setPending(null);
    refresh();
  }
  function move(delta: number) {
    const ids = order.slice();
    ids.splice(position, 1);
    ids.splice(position + delta, 0, row.id);
    void send("order", { ids });
  }
  return (
    <>
      {stale && row.approvalEligible && (
        <p data-bd-muted="">
          <T>Approval is disabled until GitHub confirms the latest commit.</T>
        </p>
      )}
      <div data-bd-actions="">
        {!primaryTaken && (canApprove || (stale && row.approvalEligible)) && (
          <Button
            disabled={busy || !canApprove}
            onClick={() => {
              setNote("LGTM");
              setPending(row);
            }}
          >
            <T>Approve</T>
          </Button>
        )}
        {row.actions.includes("next") && (
          <Button
            variant="outline"
            disabled={!permitted || busy}
            onClick={() => void send(subject + "/next", {})}
          >
            <T>Review next</T>
          </Button>
        )}
        {row.actions.includes("skip") && (
          <Button
            variant="ghost"
            disabled={!permitted || busy}
            onClick={() => void send(subject + "/skip", {})}
          >
            <T>Skip</T>
          </Button>
        )}
        {row.actions.includes("resume") && (
          <Button
            variant="outline"
            disabled={!permitted || busy}
            onClick={() => void send(subject + "/resume", {})}
          >
            <T>Resume</T>
          </Button>
        )}
        {position >= 0 && order.length > 1 && order.length <= 35 && (
          <>
            <Button
              variant="ghost"
              disabled={!permitted || busy || position === 0}
              onClick={() => move(-1)}
            >
              <T>Move up</T>
            </Button>
            <Button
              variant="ghost"
              disabled={!permitted || busy || position === order.length - 1}
              onClick={() => move(1)}
            >
              <T>Move down</T>
            </Button>
          </>
        )}
      </div>
      <div role="status">{message}</div>
      <Dialog
        open={!!pending}
        onOpenChange={(value) => {
          if (!value && !busy) setPending(null);
        }}
      >
        <DialogPopup initialFocus={false}>
          <DialogPanel>
            <DialogTitle>
              <T>Approve this version?</T>
            </DialogTitle>
            <DialogDescription>{pending?.title}</DialogDescription>
            {pending && (
              <>
                <p className="mt-1 text-sm text-muted-foreground">
                  {pending.repo} #{pending.number} / <code>{pending.head?.slice(0, 10)}</code>
                </p>
                <p className="my-4 text-sm">
                  {pending.headPushedAt
                    ? gt`This approves the version pushed ${{ minutes: Math.max(0, Math.floor((now - pending.headPushedAt) / 60000)) }} min ago. If the author has pushed again, nothing is approved.`
                    : gt`If the author has pushed again, nothing is approved.`}
                </p>
                <label className="grid gap-2 text-sm">
                  <T>Approval message</T>
                  <Textarea
                    value={note}
                    maxLength={1500}
                    onChange={(e) => setNote(e.currentTarget.value)}
                    rows={3}
                    disabled={busy}
                  />
                </label>
                {!valid && !busy && (
                  <p role="alert">
                    <T>Approval is unavailable. Check the latest commit.</T>
                  </p>
                )}
              </>
            )}
          </DialogPanel>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>
              <T>Cancel</T>
            </Button>
            <Button
              disabled={!valid || !note.trim() || busy}
              onClick={() => {
                if (!valid || !note.trim() || !pending?.head) return;
                setSubmitted(pending.head);
                void send(subject + "/approve", {
                  head: pending.head,
                  confirm: true,
                  note: note.trim(),
                });
              }}
            >
              <T>Approve on GitHub</T>
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
