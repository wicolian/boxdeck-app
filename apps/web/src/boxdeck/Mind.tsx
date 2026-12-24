import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { useReviews, type Review } from "./reviewData";
import { JarvisButton } from "./Jarvis";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  ArrowUpRightIcon,
  CornerDownRightIcon,
  MessagesSquareIcon,
  ServerIcon,
  SettingsIcon,
} from "lucide-react";
import { Dialog, DialogPopup, DialogTitle, DialogPanel } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import {
  useDeck,
  useThreadOpener,
  useVisible,
  type MindData,
  type Live,
  type Limits,
} from "./data";
import { sceneDevice, sceneDevices } from "./sceneDevices";
import { useFleet, DeviceStatus, DevicePanel, machineHash, type Device } from "./Fleet";
import { ReadState } from "./Summary";
import "./pages.css";
import "./mind.css";

interface Scene {
  setMachines?: (machines: ReturnType<typeof sceneDevice>[]) => void;
  setData: (data: MindData) => void;
  setLive: (data: Live) => void;
  setLimits: (data: Limits) => void;
  setShape: (shape: string) => void;
  focus: (id: string | null) => void;
  onPick: (pick: (id: string) => void) => void;
  stats: () => { steps: number; threads: number };
  dispose: () => void;
}
type Module = {
  create: (
    canvas: HTMLCanvasElement,
    options: { quality: string; reducedMotion: boolean },
  ) => Scene;
};

function loadScene(): Promise<Module> {
  const url = new URL("/mind/mind-scene.js", window.location.href).href;
  return import(/* @vite-ignore */ url);
}
function Sky({
  reviews,
  machines,
  data,
  live,
  limits,
  shape,
  focus,
}: {
  reviews: Review[] | undefined;
  machines: Device[] | undefined;
  data: MindData;
  live?: Live | undefined;
  limits?: Limits | undefined;
  shape: string;
  focus: string | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [failed, setFailed] = useState(false);
  const [scale, setScale] = useState(1);
  const open = useThreadOpener();
  const navigate = useNavigate();
  const pick = useEffectEvent((id: string) => {
    const review = reviews?.find(
      (r) =>
        r.state === "reviewing" &&
        r.threadId === (shape === "galaxy" && id.startsWith("agent:") ? id.slice(6) : id),
    );
    if (review) {
      void navigate({ to: "/reviews", hash: encodeURIComponent(review.id) });
      return;
    }
    if (shape !== "galaxy") {
      open(id);
      return;
    }
    if (id.startsWith("agent:")) {
      open(id.slice(6));
      return;
    }
    const process = /^process:([^:]+):(\d+):([^:]+)$/.exec(id);
    if (!process && !id.startsWith("machine:")) {
      open(id);
      return;
    }
    const machineId = process ? decodeURIComponent(process[1] ?? "") : id.slice(8);
    const candidates = machines?.filter((m) => m.id === machineId);
    const target = candidates?.length === 1 ? candidates[0] : undefined;
    if (!target) return;
    if (process)
      void navigate({
        to: "/machines",
        hash:
          machineHash("processes", target.id, Number(process[2])) +
          "&start=" +
          encodeURIComponent(process[3] ?? ""),
      });
    else void navigate({ to: "/mind", hash: machineHash("galaxy", target.id) });
  });
  const gt = useGT();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- own the WebGL context and release GPU resources when hidden or unmounted
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const lost = () => setFailed(true);
    node.addEventListener("webglcontextlost", lost);
    let disposed = false;
    let instance: Scene | undefined;
    void loadScene()
      .then(({ create }) => {
        if (disposed) return;
        instance = create(node, {
          quality: matchMedia("(max-width:700px)").matches ? "low" : "high",
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
        instance.onPick((id) => pick(id));
        setScene(instance);
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
      node.removeEventListener("webglcontextlost", lost);
      instance?.dispose();
    };
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- rebuild scene buffers only when the history snapshot changes
  useEffect(() => {
    if (scene) {
      scene.setData(data);
      const { steps } = scene.stats();
      queueMicrotask(() =>
        setScale(steps ? Math.max(1, Math.round(data.counts.steps / steps)) : 1),
      );
    }
  }, [scene, data]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- send the current live signals to the renderer
  useEffect(() => {
    if (live) scene?.setLive(live);
  }, [scene, live]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- update the usage disc
  useEffect(() => {
    if (limits) scene?.setLimits(limits);
  }, [scene, limits]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- update the machine projection when a sampler replies
  useEffect(() => {
    if (!machines || !scene?.setMachines || shape !== "galaxy") return;
    const controller = new AbortController();
    void sceneDevices(
      machines,
      AbortSignal.any([controller.signal, AbortSignal.timeout(4400)]),
    ).then((rows) => {
      if (!controller.signal.aborted) scene.setMachines?.(rows);
    });
    return () => controller.abort();
  }, [scene, machines, shape]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- change the renderer's projection
  useEffect(() => scene?.setShape(shape), [scene, shape]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follow the highlighted search result
  useEffect(() => scene?.focus(focus), [scene, focus]);
  return (
    <>
      <canvas ref={canvas} aria-label={gt`Agent activity`} />
      <small data-bd-caption="">
        {failed
          ? gt`3D unavailable. Open a thread from the list.`
          : !scene
            ? gt`Loading the scene…`
            : data.counts.threads === 1
              ? gt`1 thread`
              : gt`${{ count: data.counts.threads.toLocaleString() }} threads`}
        {!failed && scale > 1 ? " / " + gt`About ${{ scale }} steps per dot` : null}
      </small>
    </>
  );
}
function elapsed(start: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - start) / 60000));
  return minutes < 60 ? minutes + "m" : Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}
export function Mind() {
  const gt = useGT();
  const visible = useVisible();
  const history = useDeck<MindData>("mind", 60000);
  const live = useDeck<Live>("mind/live", 2000);
  const limits = useDeck<Limits>("limits", 60000);
  const machines = useFleet();
  const reviewIndex = useReviews();
  const reviews = reviewIndex.data?.enabled ? reviewIndex.data : undefined;
  const needCount = reviews?.needsYou;
  const [list, setList] = useState(false);
  const [query, setQuery] = useState("");
  const hash = useLocation({ select: (l) => l.hash });
  const shapes = [
    ["brain", gt`Brain`, gt`What do they know?`],
    ["galaxy", gt`Machines`, gt`What is running on each machine?`],
    ["helix", gt`Helix`, gt`What happened when?`],
    ["blackHole", gt`Black hole`, gt`What is left?`],
  ] as const;
  const [view, params] = hash.split("?");
  const shape = shapes.find((item) => item[0] === view) ?? shapes[0];
  const target = new URLSearchParams(params).get("machine");
  const selected =
    view === "galaxy" ? machines.data?.machines.find((m) => m.id === target) : undefined;
  const open = useThreadOpener();
  const current = live.data;
  const waits = current?.needsYou ?? [];
  const running = (current?.agents ?? []).filter(
    (agent) => !waits.some((w) => w.threadId === agent.threadId),
  );
  const projects = new Map(history.data?.projects.map((project) => [project.id, project.name]));
  const term = query.trim().toLowerCase();
  const results = term
    ? history.data?.threads
        .filter((row) =>
          [row.title, projects.get(row.projectId), row.account, row.model, row.id]
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
        .slice(0, 20)
    : null;
  const last = current?.finished[0];
  const now = current?.t ?? 0;
  const data = history.data;
  return (
    <main data-bd-content="" data-bd-mind="">
      <div data-bd-ask="">
        <JarvisButton />
      </div>
      <section data-bd-sky="">
        {data?.threads.length && visible ? (
          <Sky
            reviews={reviews?.reviews}
            machines={machines.data?.machines}
            data={data}
            live={current}
            limits={limits.data}
            shape={shape[0]}
            focus={
              selected ? "machine:" + selected.id : (results?.[0]?.id ?? waits[0]?.threadId ?? null)
            }
          />
        ) : (
          <div data-bd-caption="">
            {data
              ? data.source === "none"
                ? gt`Connect a server to see its threads`
                : gt`Your first thread will appear here`
              : null}
          </div>
        )}
        <div data-bd-shapes="">
          {shapes.map(([id, name, question]) => (
            <Link
              key={id}
              to="/mind"
              hash={id}
              title={question}
              data-selected={shape[0] === id || undefined}
            >
              {name}
            </Link>
          ))}
        </div>
      </section>
      <div data-bd-north="">
        <Link to="/limits" data-bd-left="">
          {limits.data?.accounts.slice(0, 4).map((a) => {
            const window = a.windows?.find((w) => w.id === "weekly") ?? a.windows?.[0];
            const left = window ? Math.round(100 - window.usedPct) : null;
            return (
              <span key={a.id} data-bd-amber={(left !== null && left <= 20) || undefined}>
                {a.label}{" "}
                {a.state === "signedOut"
                  ? gt`Signed out`
                  : left === null
                    ? gt`Unavailable`
                    : gt`${{ left }}% left`}
              </span>
            );
          })}
          {!limits.data?.accounts.length && <T>Usage</T>}
        </Link>
        <nav>
          <button onClick={() => setList(true)}>
            {current ? gt`${{ count: running.length }} working` : gt`Find threads`}
          </button>
          <Link data-bd-glyph="" to="/reviews" aria-label={gt`Reviews`}>
            <PullRequestGlyph.pullRequest size={18} />
          </Link>
          <Link data-bd-glyph="" to="/" hash="work" aria-label={gt`Work`} title={gt`Work`}>
            <MessagesSquareIcon size={18} />
          </Link>
          <Link data-bd-glyph="" to="/machines" aria-label={gt`Machines`} title={gt`Machines`}>
            <ServerIcon size={18} />
          </Link>
          <Link
            data-bd-glyph=""
            to="/settings/general"
            aria-label={gt`Settings`}
            title={gt`Settings`}
          >
            <SettingsIcon size={18} />
          </Link>
        </nav>
      </div>
      <div data-bd-fleet="">
        {machines.data?.machines.map((m) => (
          <Link key={m.id} to="/mind" hash={machineHash("galaxy", m.id)}>
            <DeviceStatus machine={m} />
          </Link>
        ))}
        {machines.error && <ReadState result={machines} />}
      </div>
      {selected && (
        <aside data-bd-side="">
          <Link to="/mind" hash="galaxy" data-bd-action="">
            <T>Close</T>
          </Link>
          <DevicePanel machine={selected} section="device" />
        </aside>
      )}
      <div data-bd-notice="">
        {!selected && needCount != null && needCount > 0 && (
          <Link data-bd-amber="" className="inline-flex min-h-11 items-center" to="/reviews">
            {needCount === 1
              ? gt`1 review needs you`
              : gt`${{ count: needCount }} reviews need you`}{" "}
            ↗
          </Link>
        )}
        {live.error && <ReadState result={live} />}
        {history.error && <ReadState result={history} />}
        {current?.stale && (
          <p>{gt`Last updated ${{ time: new Date(now).toLocaleTimeString() }}`}</p>
        )}
        {!selected && waits[0] && (
          <button data-bd-amber="" onClick={() => open(waits[0]!.threadId)}>
            <span>
              {waits[0].title} {gt`needs you`}
            </span>
            <b>
              <T>Answer</T> ↗
            </b>
          </button>
        )}
      </div>
      <Dialog open={list} onOpenChange={setList}>
        <DialogPopup>
          <DialogPanel>
            <DialogTitle>
              <T>Threads</T>
            </DialogTitle>
            <section data-bd-jobs="">
              <Input
                type="search"
                aria-label={gt`Find a thread`}
                placeholder={gt`Find a thread or project`}
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results?.[0]) open(results[0].id);
                  if (e.key === "Escape") setQuery("");
                }}
              />
              <ReadState result={history} />
              {data?.source === "demo" && (
                <small>
                  <T>Demo data</T>
                </small>
              )}
              {results ? (
                <>
                  {results.length === 0 ? (
                    <p data-bd-muted="" className="mt-4">
                      <T>No matches. Try a shorter name.</T>
                    </p>
                  ) : (
                    results.map((row) => (
                      <button data-bd-job="" key={row.id} onClick={() => open(row.id)}>
                        <span>
                          {row.title}
                          <small>{projects.get(row.projectId)}</small>
                        </span>
                      </button>
                    ))
                  )}
                </>
              ) : (
                <>
                  <ReadState result={live} />
                  {current?.stale && (
                    <p data-bd-amber="">{gt`Last update at ${{ time: new Date(now).toLocaleTimeString() }}`}</p>
                  )}
                  {waits.length > 0 && (
                    <div data-bd-wait="">
                      <h2>
                        <T>Needs you</T>
                      </h2>
                      {waits.map((row) => (
                        <button
                          data-bd-job=""
                          key={row.threadId}
                          onClick={() => open(row.threadId)}
                        >
                          <span>
                            {row.title}
                            <small>{row.reason}</small>
                          </span>
                          <ArrowUpRightIcon size={18} />
                        </button>
                      ))}
                    </div>
                  )}
                  <h2 className="mt-6">
                    <T>Working now</T> <small>{running.length}</small>
                  </h2>
                  {current && !running.length && (
                    <div data-bd-muted="" className="mt-3">
                      <T>No agents working</T>
                      {last && (
                        <button data-bd-job="" onClick={() => open(last.threadId)}>
                          <span>
                            {last.title}
                            <small>{gt`Finished at ${{ time: new Date(last.at).toLocaleTimeString() }}`}</small>
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                  {running.map((row) => (
                    <button data-bd-job="" key={row.threadId} onClick={() => open(row.threadId)}>
                      {row.parentId && <CornerDownRightIcon size={15} />}
                      <span>
                        {row.title}
                        <small>
                          {projects.get(row.projectId)} {projects.has(row.projectId) ? "/" : ""}{" "}
                          {row.activity.label}
                        </small>
                      </span>
                      <small>{elapsed(row.startedAt, now)}</small>
                    </button>
                  ))}
                </>
              )}
            </section>
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </main>
  );
}
