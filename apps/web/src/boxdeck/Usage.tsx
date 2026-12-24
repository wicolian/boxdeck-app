import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useDeck, type Limits } from "./data";
import { Meter, ReadState } from "./Summary";
import { DeckBar } from "./Shell";
import "./pages.css";

interface Cost {
  days: number;
  rows: { machine: string; model: string; usd: number }[];
  unavailable?: string[];
}
const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
export function Usage() {
  const gt = useGT();
  const limits = useDeck<Limits>("limits", 60000);
  const cost = useDeck<Cost>("cost", 300000);
  const events = useDeck<{
    events: { at: number; box: string; severity: string; message: string }[];
  }>("events?limit=50");
  const total = cost.data?.rows.reduce((sum, row) => sum + row.usd, 0);
  return (
    <main data-bd-content="">
      <DeckBar />
      <div data-bd-page="">
        <h1>
          <T>Usage</T>
        </h1>
        <div data-bd-columns="">
          <div>
            <h2>
              <T>Account limits</T>
            </h2>
            <p data-bd-muted="">
              <T>The notch marks an even pace until reset.</T>
            </p>
            <ReadState result={limits} />
            {limits.data?.accounts.map((account) => (
              <Meter key={account.id} account={account} now={limits.data?.t ?? 0} />
            ))}
            {limits.data?.accounts.length === 0 && (
              <p>
                <T>Connect an account to see its limits.</T>
              </p>
            )}
            <Link data-bd-action="" to="/usage">
              <T>View token usage</T> ↗
            </Link>
          </div>
          <div>
            <h2>
              <T>Cost over 30 days</T>
            </h2>
            <ReadState result={cost} />
            {cost.data && (
              <>
                {cost.data.rows.length === 0 ? (
                  <p data-bd-muted="">
                    <T>No costs reported for this period.</T>
                  </p>
                ) : (
                  <strong data-bd-number="">{usd.format(total ?? 0)}</strong>
                )}
                {cost.data.unavailable?.length ? (
                  <p data-bd-muted="">{gt`Missing reports from ${{ names: cost.data.unavailable.join(", ") }}`}</p>
                ) : null}
                {cost.data.rows.map((row) => (
                  <div data-bd-line="" key={row.machine + "-" + row.model}>
                    <span>
                      {row.model}
                      <small>{row.machine}</small>
                    </span>
                    {usd.format(row.usd)}
                  </div>
                ))}
              </>
            )}
            <h2 className="mt-10">
              <T>Machine events</T>
            </h2>
            <ReadState result={events} />
            {events.data?.events.length === 0 && (
              <p data-bd-muted="">
                <T>No recent changes.</T>
              </p>
            )}
            {events.data?.events.map((row) => (
              <Link data-bd-line="" key={row.at + "-" + row.box + "-" + row.message} to="/machines">
                <span>
                  {row.message}
                  <small>{row.box}</small>
                </span>
                <small>{new Date(row.at).toLocaleString()}</small>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
