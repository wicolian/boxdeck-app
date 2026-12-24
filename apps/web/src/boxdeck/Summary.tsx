import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import type { Account, Machine } from "./data";

export function ReadState({
  result,
}: {
  result: { error?: string; at?: number; retry: () => void };
}) {
  const gt = useGT();
  if (result.error)
    return (
      <div role="status" data-bd-muted="" className="py-3">
        {result.error.includes("403")
          ? gt`Owner access required.`
          : result.at
            ? gt`Last updated at ${{ time: new Date(result.at).toLocaleTimeString() }}.`
            : gt`Couldn’t reach boxdeck.`}{" "}
        <Button variant="ghost" size="sm" onClick={result.retry}>
          <T>Retry</T>
        </Button>
      </div>
    );
  return result.at ? null : (
    <p data-bd-muted="" className="py-3" role="status">
      <T>Loading…</T>
    </p>
  );
}
export function Meter({
  account,
  now,
  compact = false,
}: {
  account: Account;
  now: number;
  compact?: boolean;
}) {
  const gt = useGT();
  const windows = account.windows ?? [];
  const weekly = windows.find((w) => w.id === "weekly") ?? windows[0];
  return (
    <section data-bd-meter="">
      <div className="flex items-baseline justify-between gap-2">
        <b className="truncate font-medium">{account.label}</b>
        <small>{account.plan}</small>
      </div>
      {account.state !== "ok" && (
        <small>
          {account.state === "signedOut"
            ? gt`Sign in to check limits`
            : account.checkedAt
              ? gt`Last checked ${{ time: new Date(account.checkedAt).toLocaleString() }}`
              : gt`Limit unavailable`}
        </small>
      )}
      {(compact && weekly ? [weekly] : windows).map((w) => {
        const used = Math.max(0, Math.min(100, w.usedPct));
        const paced = w.durationMs > 0 && w.resetsAt > now && w.resetsAt - now <= w.durationMs;
        const pace = paced ? 100 * (1 - (w.resetsAt - now) / w.durationMs) : 0;
        const gap = Math.round(used - pace);
        return (
          <div key={w.id} className="mt-2">
            <div className="flex justify-between gap-2">
              <small>{w.label}</small>
              <span>{gt`${{ percent: Math.round(100 - used) }}% left`}</span>
            </div>
            <div data-bd-track="">
              <div style={{ width: used + "%" }} />
              {paced && <i style={{ left: pace + "%" }} />}
            </div>
            <small className="flex flex-wrap justify-between gap-1">
              {w.resetsAt > now
                ? gt`Resets ${{ time: new Date(w.resetsAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }) }}`
                : gt`Reset unknown`}
              {paced && (
                <span data-bd-amber={gap > 0 || undefined}>
                  {gap > 0
                    ? gt`${{ gap }}% over pace`
                    : gap < 0
                      ? gt`${{ gap: -gap }}% under pace`
                      : gt`On pace`}
                </span>
              )}
            </small>
          </div>
        );
      })}
    </section>
  );
}
export function MachineLine({ machine }: { machine: Machine }) {
  const gt = useGT();
  const h = machine.health;
  const mem = h?.memTotal && h.memUsed != null ? (100 * h.memUsed) / h.memTotal : null;
  return (
    <div data-bd-machine="">
      <b className="truncate font-medium">{machine.name}</b>
      {machine.ok ? (
        <>
          <span>{gt`Online`}</span>
          {h?.cpu != null && <span>{gt`CPU ${{ value: Math.round(h.cpu) }}%`}</span>}
          {mem != null && <span>{gt`Memory ${{ value: Math.round(mem) }}%`}</span>}
          {h?.diskPct != null && <span>{gt`Disk ${{ value: Math.round(h.diskPct) }}%`}</span>}
        </>
      ) : (
        <span data-bd-amber="">
          <T>Offline</T>
        </span>
      )}
    </div>
  );
}
