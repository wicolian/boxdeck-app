import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  ChevronRightIcon,
  MessagesSquareIcon,
} from "lucide-react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { ReviewActions } from "./ReviewActions";
import { useDeck, useThreadOpener } from "./data";

import { ReadState } from "./Summary";
import { useReviews, type Review, type ReviewIndex } from "./reviewData";
import "./pages.css";
import "./reviews.css";

function Metadata({ row }: { row: Review }) {
  return (
    <small>
      {row.author && (
        <>
          <bdi>{row.author}</bdi>
          {" / "}
        </>
      )}
      <bdi>{row.repo}</bdi> #{row.number}
    </small>
  );
}
function Status({ row, now }: { row: Review; now: number }) {
  const gt = useGT();
  const verdict = row.verdict;
  if (row.state === "needsYou") {
    if (row.reason === "stopped") return gt`Stopped`;
    if (row.reason === "reviewerFailed") return gt`Reviewer failed`;
    if (row.reason === "approve") return gt`Approve?`;
    if (row.reason === "decide") return gt`Decide`;
    return gt`Needs you`;
  }
  if (row.state === "reviewing")
    return row.since
      ? gt`Reviewing ${{ minutes: Math.max(0, Math.floor((now - row.since) / 60000)) }} min`
      : gt`Reviewing`;
  if (row.state === "waiting") return gt`Waiting`;
  if (row.state === "skipped") return gt`Skipped`;
  if (verdict === "failed") return gt`Failed`;
  if (verdict === "approved") return gt`Approved`;
  if (verdict === "changesRequested") return gt`Changes asked`;
  return gt`Reviewed`;
}
function Inbox({ index }: { index: ReviewIndex }) {
  const gt = useGT();
  const [skipped, setSkipped] = useState(false);
  const groups = [
    ["needsYou", gt`Needs you`],
    ["reviewing", gt`Reviewing now`],
    ["waiting", gt`Waiting`],
    ["done", gt`Done today`],
    ["skipped", gt`Skipped`],
  ] as const;
  const needs = index.needsYou;
  const skipCount = index.reviews.filter((row) => row.state === "skipped").length;
  return (
    <>
      <h1>
        {needs == null
          ? gt`Reviews unavailable`
          : needs === 1
            ? gt`1 review needs you`
            : needs
              ? gt`${{ needs }} reviews need you`
              : gt`Nothing needs you`}
      </h1>
      {index.checkedAt != null && !index.reviews.length && (
        <p data-bd-muted="">
          <T>Review requests will appear here.</T>
        </p>
      )}
      {groups.map(([state, label]) => {
        const rows = index.reviews.filter((row) => row.state === state);
        if (!rows.length || (state === "skipped" && !skipped)) return null;
        return (
          <section key={state} data-bd-group={state}>
            <h2>{label}</h2>
            {rows.map((row) => (
              <Link data-bd-review="" key={row.id} to="/reviews" hash={encodeURIComponent(row.id)}>
                <div>
                  <bdi>{row.title || row.repo + " #" + row.number}</bdi>
                  <Metadata row={row} />
                </div>
                <span>
                  <Status row={row} now={index.t} />
                </span>
                {row.state === "waiting" && row.reason ? (
                  <p>{row.reason}</p>
                ) : row.state === "needsYou" || row.verdict === "changesRequested" ? (
                  <p>{row.sentence}</p>
                ) : null}
              </Link>
            ))}
          </section>
        );
      })}
      {skipCount > 0 && (
        <button data-bd-action="" onClick={() => setSkipped(!skipped)}>
          {skipped ? gt`Hide skipped reviews` : gt`Show skipped reviews (${{ skipCount }})`}
        </button>
      )}
    </>
  );
}
function ReviewPage({
  id,
  index,
  refresh,
}: {
  id: string;
  index: ReviewIndex;
  refresh: () => void;
}) {
  const result = useDeck<Review>("mind/reviews/" + encodeURIComponent(id), 30000);
  const row = result.data?.id === id ? result.data : undefined;
  const open = useThreadOpener();
  const url =
    row?.url && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/i.test(row.url)
      ? row.url
      : null;
  const gt = useGT();
  const findings = row?.findings;
  const needsResponse =
    row?.state === "needsYou" && (row.reason === "decide" || row.reason === "stopped");
  const latest = index.reviews.find((item) => item.id === id);
  return (
    <>
      <Link to="/reviews" data-bd-action="">
        <ArrowLeftIcon size={16} aria-hidden />
        <T>Reviews</T>
      </Link>
      <ReadState result={result} />
      {row && (
        <>
          <h1>{row.title ?? row.repo + " #" + row.number}</h1>
          <Metadata row={row} />
          <section data-bd-verdict={row.state}>
            <h2>
              <Status row={row} now={index.t} />
            </h2>
            {row.sentence && <p>{row.sentence}</p>}
            {row.state === "waiting" && row.reason && row.reason !== row.sentence && (
              <p data-bd-muted="">{row.reason}</p>
            )}
          </section>
          {findings?.length ? (
            <section>
              <h2>
                <T>Findings</T>
              </h2>
              {findings.map((f) => (
                <details key={f.number} data-bd-finding="">
                  <summary>
                    <span>
                      {f.severity === "P1"
                        ? gt`Must fix`
                        : f.severity === "P2"
                          ? gt`Should fix`
                          : f.severity}
                    </span>
                    <bdi>{f.text.split("\n")[0]}</bdi>
                    <ChevronRightIcon size={16} />
                  </summary>
                  <code>{[f.severity, f.file].filter(Boolean).join(" / ")}</code>
                  <p>{f.text}</p>
                </details>
              ))}
            </section>
          ) : null}
          <nav data-bd-links="">
            {url && (
              <Link
                to="/pull-requests"
                search={{
                  involvement: "all",
                  state: "all",
                  selectedUrl: url,
                  repository: new URL(url).pathname.split("/").slice(1, 3).join("/"),
                  number: row.number,
                  selectedHost: "github.com",
                }}
              >
                <PullRequestGlyph.pullRequest size={16} />
                <T>View changes</T>
              </Link>
            )}
            {row.threadId && !needsResponse && (
              <button onClick={() => open(row.threadId!)}>
                <MessagesSquareIcon size={16} />
                <T>Open the review thread</T>
              </button>
            )}
            {url && (!needsResponse || row.threadId) && (
              <a href={url} target="_blank" rel="noopener noreferrer">
                <T>Open on GitHub</T>
                <ArrowUpRightIcon size={15} />
              </a>
            )}
          </nav>
          {needsResponse &&
            (row.threadId ? (
              <Button onClick={() => open(row.threadId!)}>
                {row.reason === "decide"
                  ? gt`Answer in the review thread`
                  : gt`Open the review thread`}
              </Button>
            ) : url ? (
              <Button render={<a href={url} target="_blank" rel="noopener noreferrer" />}>
                <T>Open on GitHub</T>
              </Button>
            ) : null)}
          <ReviewActions
            primaryTaken={needsResponse}
            now={index.t}
            row={row}
            waiting={index.reviews.filter((item) => item.state === "waiting")}
            refresh={() => {
              result.retry();
              refresh();
            }}
            stale={
              index.stale ||
              !index.checkedAt ||
              !!result.error ||
              !latest ||
              latest.head !== row.head ||
              !row.actions.every((a) => latest.actions.includes(a))
            }
          />
        </>
      )}
    </>
  );
}
export function Reviews() {
  const gt = useGT();
  const result = useReviews();
  const index = result.data;
  const hash = useLocation({ select: (l) => l.hash });
  const current = index?.reviews.find(
    (item) => encodeURIComponent(item.id) === hash || item.id === hash,
  );
  return (
    <main data-bd-content="">
      <div data-bd-page="" data-bd-inbox="">
        {!result.at && !result.error ? (
          <div role="status">
            <h1>
              <T>Loading reviews…</T>
            </h1>
          </div>
        ) : (
          <ReadState result={result} />
        )}
        {index?.enabled === false && (
          <>
            <h1>
              <T>Reviews</T>
            </h1>
            <p data-bd-muted="">
              <T>Connect a reviewer to see requests on this machine.</T>
            </p>
          </>
        )}
        {index?.enabled && (
          <>
            {index.reviewerRunning === false && (
              <p data-bd-amber="">
                <T>The reviewer is off</T>
              </p>
            )}
            {index.stale && (
              <p data-bd-muted="">
                {index.checkedAt
                  ? gt`GitHub is unreachable. Last checked ${{ minutes: Math.max(0, Math.floor((index.t - index.checkedAt) / 60000)) }} min ago.`
                  : gt`GitHub is unreachable. Try again shortly.`}
              </p>
            )}
            {hash ? (
              <ReviewPage
                key={hash}
                id={current?.id ?? hash}
                index={{ ...index, stale: index.stale || !!result.error }}
                refresh={result.retry}
              />
            ) : (
              <Inbox index={index} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
