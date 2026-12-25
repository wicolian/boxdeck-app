import { useState } from "react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { Checkbox } from "../components/ui/checkbox";
import { Switch } from "../components/ui/switch";
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogTitle,
  DialogDescription,
} from "../components/ui/dialog";
import { deck, useDeck } from "./data";
import { ReadState } from "./Summary";

interface Item {
  id: string;
  name: string;
  bytes: number | null;
  why: string;
  tier: number;
  eligible: boolean;
  reason?: string;
  lastUsed: number | null;
}
interface Preview {
  id: string;
  expiresAt: number;
  freeBytes: number | null;
  totalBytes: number | null;
  items: Item[];
}
interface Run {
  id: string;
  at: number;
  source: string;
  dryRun: boolean;
  freedBytes: number | null;
  items: { id: string; name: string; status: string; reason?: string }[];
}
const prefix = "mind/cleanup/";
function amount(value: number) {
  const unit = value >= 1e9 ? "GB" : value >= 1e6 ? "MB" : value >= 1e3 ? "kB" : "B";
  const divisor = unit === "GB" ? 1e9 : unit === "MB" ? 1e6 : unit === "kB" ? 1e3 : 1;
  return Number((value / divisor).toFixed(2)).toLocaleString() + " " + unit;
}
function allowed(item: Item) {
  return item.eligible === true && item.reason?.toLowerCase() !== "in use";
}
function Selection({
  preview,
  busy,
  run,
}: {
  preview: Preview;
  busy: boolean;
  run: (ids: string[], confirmId?: string) => void;
}) {
  const gt = useGT();
  const safe = preview.items.filter((item) => item.tier === 1 || item.tier === 2);
  const manual = preview.items.filter((item) => item.tier === 3);
  const [selected, setSelected] = useState(
    () => new Set(safe.filter(allowed).map((item) => item.id)),
  );
  const [review, setReview] = useState("");
  const chosen = safe.filter((item) => allowed(item) && selected.has(item.id));
  const size = chosen.every((item) => item.bytes != null)
    ? amount(chosen.reduce((sum, item) => sum + (item.bytes ?? 0), 0))
    : null;
  const missing = gt`Not measured`;
  return (
    <>
      {preview.freeBytes != null && (
        <p className="mt-3 text-sm">{gt`${{ free: amount(preview.freeBytes) }} free`}</p>
      )}
      {safe.length === 0 && (
        <p className="my-4 text-sm">
          <T>Nothing available to remove right now.</T>
        </p>
      )}
      {safe.map((item) => (
        <label key={item.id} data-bd-line="">
          <Checkbox
            disabled={busy || !allowed(item)}
            checked={allowed(item) && selected.has(item.id)}
            onCheckedChange={(next) =>
              setSelected((prev) => {
                const items = new Set(prev);
                if (next) items.add(item.id);
                else items.delete(item.id);
                return items;
              })
            }
          />
          <span className="min-w-0 flex-1">
            {item.name}
            <small>{item.reason || item.why}</small>
          </span>
          <span>{item.bytes == null ? missing : amount(item.bytes)}</span>
        </label>
      ))}
      {safe.length > 0 && (
        <div className="mt-4 flex justify-end">
          <Button
            disabled={busy || !!review || !chosen.length}
            onClick={() => run(chosen.map((item) => item.id))}
          >
            {size && chosen.length ? gt`Free ${{ size }}` : gt`Free up space`}
          </Button>
        </div>
      )}
      {manual.length > 0 && (
        <h3 className="mt-6 text-sm font-medium">
          <T>Review separately</T>
        </h3>
      )}
      {manual.map((item) => (
        <div key={item.id} className="py-2">
          <div data-bd-line="">
            <span>
              {item.name}
              <small>{item.reason || item.why}</small>
            </span>
            <span>{item.bytes == null ? missing : amount(item.bytes)}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !allowed(item)}
              onClick={() => setReview(item.id)}
            >
              <T>Review</T>
            </Button>
          </div>
          {review === item.id && (
            <div className="mt-3 grid gap-3">
              <p>{gt`Remove ${{ name: item.name }}? This can’t be undone.`}</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" disabled={busy} onClick={() => setReview("")}>
                  <T>Cancel</T>
                </Button>
                <Button disabled={busy || !allowed(item)} onClick={() => run([item.id], item.id)}>
                  <T>Remove this item</T>
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
    </>
  );
}
function SpaceSheet() {
  const gt = useGT();
  const preview = useDeck<Preview>(prefix + "preview", 300000);
  const history = useDeck<{ runs: Run[] }>(prefix + "history", 60000);
  const automatic = useDeck<{ enabled: boolean }>(prefix + "auto", 60000);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [completed, setCompleted] = useState<Run>();
  const [consumed, setConsumed] = useState("");
  function change(enabled: boolean) {
    setBusy(true);
    void deck<{ enabled: boolean }>(prefix + "auto", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    })
      .then(
        (result) => {
          automatic.retry();
          setNotice(result.enabled ? gt`Automatic cleanup is on.` : gt`Automatic cleanup is off.`);
        },
        () => setNotice(gt`Couldn’t change automatic cleanup. Check the setting again.`),
      )
      .finally(() => setBusy(false));
  }
  function run(itemIds: string[], confirmId?: string) {
    const data = preview.data;
    if (!data || busy || consumed === data.id) return;
    setConsumed(data.id);
    if (Date.now() >= data.expiresAt) {
      setNotice(gt`This preview expired. Review the new list before continuing.`);
      preview.retry();
      return;
    }
    setBusy(true);
    setCompleted(undefined);
    setNotice(gt`Checking the selected items…`);
    void deck<Run>(prefix + "run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ previewId: data.id, itemIds, confirmId }),
    })
      .then(
        (result) => {
          setCompleted(result);
          setNotice(
            result.dryRun
              ? gt`Preview only. No space was freed.`
              : result.freedBytes == null
                ? gt`Finished. Space freed was not measured.`
                : gt`Freed ${{ size: amount(result.freedBytes) }}`,
          );
        },
        (error: unknown) =>
          setNotice(
            String(error).includes("409")
              ? gt`This list changed or a cleanup is running. Review the new list.`
              : gt`Couldn’t confirm cleanup. Check recent runs before trying again.`,
          ),
      )
      .finally(() => {
        preview.retry();
        history.retry();
        setBusy(false);
      });
  }
  return (
    <DialogPanel>
      <DialogTitle>
        <T>Free up space</T>
      </DialogTitle>
      <DialogDescription>
        <T>Only selected items on this machine will be removed. Items in use stay untouched.</T>
      </DialogDescription>
      <div data-bd-cleanup="">
        <p role="status" className="my-2 text-sm font-medium">
          {notice}
        </p>
        {completed?.items
          ?.filter((item) => item.status === "skipped")
          .map((item) => (
            <p key={item.id}>
              {item.name} / {item.reason}
            </p>
          ))}
        <ReadState result={preview} />
        {preview.data && (
          <Selection
            key={preview.data.id}
            preview={preview.data}
            busy={busy || consumed === preview.data.id || !!preview.error}
            run={run}
          />
        )}
        <ReadState result={automatic} />
        {automatic.data && (
          <label data-bd-line="">
            <span>
              <T>Automatic when low</T>
              <small>
                <T>Checks every five minutes. Only removes eligible items, at most once an hour.</T>
              </small>
            </span>
            <Switch
              disabled={busy || !!automatic.error}
              checked={automatic.data.enabled}
              onCheckedChange={change}
            />
          </label>
        )}
        <h3 className="mt-5 font-medium">
          <T>Recent runs</T>
        </h3>
        <ReadState result={history} />
        {history.data?.runs?.slice(0, 4).map((row) => (
          <div key={row.id} data-bd-line="">
            <small>{new Date(row.at).toLocaleString()}</small>
            {row.dryRun
              ? gt`Preview only`
              : row.freedBytes == null
                ? gt`Not measured`
                : gt`Freed ${{ size: amount(row.freedBytes) }}`}
          </div>
        ))}
        {history.data && !history.data.runs?.length && (
          <p className="text-sm text-muted-foreground">
            <T>No previous runs</T>
          </p>
        )}
      </div>
    </DialogPanel>
  );
}
export function Cleanup({ low }: { low: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={low ? "default" : "ghost"} onClick={() => setOpen(true)}>
        <T>Free up space</T>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup>{open && <SpaceSheet />}</DialogPopup>
      </Dialog>
    </>
  );
}
