import { Link, useLocation } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../components/ui/dialog";
import { DeckBar } from "./Shell";
import {
  DevicePanel,
  FleetList,
  machineHash,
  bytes,
  duration,
  type Detail,
  type Task,
} from "./Fleet";
import { ReadState } from "./Summary";
import { deck, useDeck, useThreadOpener } from "./data";
import "./pages.css";

type Process = Task & { cwd?: string; user?: string; tags?: string[] };
type Port = {
  port: number;
  pid: number;
  proc: string;
  label: string;
  title: string;
  url: string;
  cwd: string;
  ephemeral: boolean;
};
type Container = { name: string; image: string; ports: string; status: string };
type Service = {
  id: string;
  name: string;
  status: string;
  message?: string;
  tag?: string;
  url?: string;
  docs?: string;
  installHint?: string;
  running: boolean;
  canStart: boolean;
  canStop: boolean;
};
interface Network {
  interfaces: { name: string; ipv4: string[] }[];
  serve: { protocol: string; address: string; path?: string; target: string }[];
  mirrors: number[];
  tailscale: {
    running: boolean;
    peers?: { name: string; os: string; online: boolean; ips: string[] }[];
  };
}
interface Action {
  title: string;
  question: string;
  path: string;
  body?: object;
  term?: string;
}
function External({ url, label }: { url?: string | undefined; label: string }) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return (
    <a data-bd-action="" target="_blank" rel="noopener noreferrer" href={url}>
      {label} ↗
    </a>
  );
}

function ServiceRow({
  service,
  confirm,
  copy,
}: {
  service: Service;
  confirm: (action: Action) => void;
  copy: (text: string) => void;
}) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  const base = "apps/" + encodeURIComponent(service.id) + "/";
  const log = useDeck<{ lines: string[] }>(expanded ? base + "log?lines=200" : "");
  const name = service.name;
  return (
    <div>
      <div data-bd-line="">
        <span>
          {name}
          <small>
            {service.status} {service.message}
          </small>
        </span>
        <div data-bd-actions="">
          {service.url && <External url={service.url} label={gt`Open`} />}
          {service.docs && <External url={service.docs} label={gt`Docs`} />}
          {service.installHint && (
            <Button size="sm" variant="ghost" onClick={() => copy(service.installHint ?? "")}>
              <T>Copy install hint</T>
            </Button>
          )}
          {service.canStart && !service.running && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                confirm({
                  title: gt`Start`,
                  question: gt`Start ${{ name }} on this machine?`,
                  path: base + "start",
                })
              }
            >
              <T>Start</T>
            </Button>
          )}
          {service.canStop && service.running && (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  confirm({
                    title: gt`Restart`,
                    question: gt`Restart ${{ name }}? Active connections will close.`,
                    path: base + "restart",
                  })
                }
              >
                <T>Restart</T>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  confirm({
                    title: gt`Stop`,
                    question: gt`Stop ${{ name }}? Active connections will close.`,
                    path: base + "stop",
                  })
                }
              >
                <T>Stop</T>
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setExpanded(!expanded)}>
            {expanded ? gt`Close log` : gt`Log`}
          </Button>
        </div>
      </div>
      {expanded && (
        <>
          <ReadState result={log} />
          <pre className="max-h-64 overflow-auto py-3 text-xs">
            {log.data?.lines?.join("\n") || gt`No log entries`}
          </pre>
        </>
      )}
    </div>
  );
}

function Records({
  section,
  pid,
  id,
  start,
}: {
  section: string;
  pid: string;
  id: string;
  start: string | null;
}) {
  const open = useThreadOpener();
  const gt = useGT();
  const [query, setQuery] = useState(pid);
  const [sort, setSort] = useState("cpu");
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const scoped = !!id;
  const detail = useDeck<Detail>(
    scoped && !id.startsWith("legacy-") ? "mind/machines/" + encodeURIComponent(id) : "",
    5000,
  );
  const selected = detail.data?.machine.id === id ? detail.data : undefined;
  const local = !scoped || (id === "local" && selected?.machine.id === "local");
  const procs = useDeck<Process[]>(
    !scoped && section === "processes" ? "ui/procs?n=1000&sort=" + sort : "",
    5000,
  );
  const ports = useDeck<Port[]>(!scoped && section === "ports" ? "ports" : "");
  const docker = useDeck<Container[]>(!scoped && section === "docker" ? "docker" : "");
  const apps = useDeck<Service[]>(!scoped && section === "apps" ? "apps" : "");
  const network = useDeck<Network>(!scoped && section === "net" ? "net" : "");
  const resource = scoped
    ? detail
    : section === "processes"
      ? procs
      : section === "ports"
        ? ports
        : section === "docker"
          ? docker
          : section === "apps"
            ? apps
            : network;
  const tasks: Process[] | null | undefined =
    selected && section === "processes" ? selected.processes : procs.data;
  const missing = gt`Not measured`;
  function copy(value: string) {
    void navigator.clipboard.writeText(value).then(
      () => setNotice(gt`Copied`),
      () => setNotice(gt`Couldn’t copy. Select the text instead.`),
    );
  }
  async function apply(target: Action) {
    setBusy(true);
    await deck(target.path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target.body ?? {}),
    }).then(
      () => {
        const key = target.term;
        if (key) setSent((prev) => [...prev, key]);
        setNotice(gt`Request accepted. Refreshing status…`);
        resource.retry();
      },
      () => setNotice(gt`Request failed. Refresh and check the current status.`),
    );
    setBusy(false);
    setAction(null);
  }
  function matches(...values: unknown[]) {
    return values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  }
  const rows: ReactNode[] = [];
  if (tasks)
    for (const p of tasks.toSorted((a, b) =>
      sort === "mem" ? (b.mem ?? -1) - (a.mem ?? -1) : (b.cpu ?? -1) - (a.cpu ?? -1),
    )) {
      if (
        !matches(p.pid, p.name, p.cwd, p.user, p.tags, p.kind, p.folder) ||
        (pid && query === pid && String(p.pid) !== pid)
      )
        continue;
      if (start && query === pid && String(p.startTicks) !== start) continue;
      const key = p.pid + "-" + p.startTicks;
      const force = sent.includes(key);
      const name = (p.name ?? missing) + " (" + p.pid + ")";
      rows.push(
        <div key={key} data-bd-line="">
          <span>
            {name}
            <small>
              {p.user} {p.cwd ?? p.folder} {p.kind ?? p.tags?.join(", ")}{" "}
              {p.age != null ? duration(p.age) : ""}
            </small>
          </span>
          <div data-bd-actions="">
            <span>{p.cpu != null ? gt`${{ cpu: p.cpu.toFixed(1) }}% CPU` : missing}</span>
            <span>{p.mem != null ? bytes(p.mem) : missing}</span>
            {local && p.threadId && (
              <Button variant="ghost" size="sm" onClick={() => open(p.threadId!)}>
                <T>Open thread</T>
              </Button>
            )}
            {local && (
              <Button
                variant="outline"
                size="sm"
                disabled={p.pid <= 1 || !p.startTicks || p.protected === true}
                onClick={() =>
                  setAction({
                    title: force ? gt`Force stop` : gt`Stop`,
                    question: force
                      ? gt`Force stop ${{ name }} immediately? Unsaved work will be lost.`
                      : gt`Ask ${{ name }} to stop? This can interrupt active work.`,
                    path: "proc/kill",
                    body: {
                      pid: p.pid,
                      startTicks: p.startTicks,
                      signal: force ? "SIGKILL" : "SIGTERM",
                    },
                    ...(!force ? { term: key } : {}),
                  })
                }
              >
                {force ? gt`Force stop` : gt`Stop`}
              </Button>
            )}
          </div>
        </div>,
      );
    }
  if (selected && section === "ports")
    for (const p of selected.ports ?? []) {
      if (matches(p.port, p.pid, p.name, p.protocol))
        rows.push(
          <div key={p.protocol + p.port} data-bd-line="">
            <span>
              {p.port} / {p.name ?? missing} {p.protocol}
            </span>
            {p.pid != null && (
              <Link
                data-bd-action=""
                to="/machines"
                hash={machineHash("processes", id, p.pid)}
              >{gt`Process ${{ pid: p.pid }}`}</Link>
            )}
          </div>,
        );
    }
  if (selected && section === "docker")
    for (const c of selected.containers ?? []) {
      if (matches(c.name, c.state))
        rows.push(
          <div key={c.id} data-bd-line="">
            {c.name}
            <small>{c.state}</small>
          </div>,
        );
    }
  if (selected && section === "failures")
    for (const name of selected.failedServices ?? []) {
      if (matches(name))
        rows.push(
          <div key={name} data-bd-line="">
            {name}
          </div>,
        );
    }
  if (ports.data)
    for (const p of ports.data.toSorted((a, b) =>
      sort === "name" ? a.label.localeCompare(b.label) : a.port - b.port,
    )) {
      if (p.ephemeral || !matches(p.pid, p.proc, p.port, p.title, p.label, p.cwd)) continue;
      rows.push(
        <div key={p.port} data-bd-line="">
          <span>
            {p.port} / {p.label || p.title || p.proc}
            <small>{p.cwd}</small>
          </span>
          <div data-bd-actions="">
            {p.pid > 0 && (
              <Link data-bd-action="" to="/machines" hash={"processes?pid=" + p.pid}>
                {p.proc} {p.pid}
              </Link>
            )}
            <External url={p.url} label={gt`Open`} />
          </div>
        </div>,
      );
    }
  if (docker.data)
    for (const c of docker.data.toSorted((a, b) =>
      sort === "status" ? a.status.localeCompare(b.status) : a.name.localeCompare(b.name),
    )) {
      if (matches(c.name, c.image, c.ports, c.status))
        rows.push(
          <div key={c.name} data-bd-line="">
            <span>
              {c.name}
              <small>
                {c.image} {c.ports}
              </small>
            </span>
            {c.status}
          </div>,
        );
    }
  if (apps.data)
    for (const s of apps.data) {
      if (matches(s.name, s.tag, s.status, s.message))
        rows.push(<ServiceRow key={s.id} service={s} confirm={setAction} copy={copy} />);
    }
  if (network.data) {
    const n = network.data;
    for (const x of n.interfaces ?? [])
      for (const ip of x.ipv4 ?? [])
        if (matches(ip, x.name))
          rows.push(
            <div data-bd-line="" key={x.name + ip}>
              {x.name}
              <button data-bd-action="" onClick={() => copy(ip)}>
                {ip} <T>Copy</T>
              </button>
            </div>,
          );
    for (const peer of n.tailscale?.peers ?? [])
      if (matches(peer.name, peer.os, peer.ips))
        rows.push(
          <div data-bd-line="" key={peer.name}>
            <span>
              {peer.name}
              <small>
                {peer.os} {peer.ips?.join(", ")}
              </small>
            </span>
            {peer.online ? gt`Online` : gt`Offline`}
          </div>,
        );
    for (const route of n.serve ?? [])
      if (matches(route.address, route.target))
        rows.push(
          <div data-bd-line="" key={route.address + route.path}>
            {route.protocol} {route.address}
            {route.path} → {route.target}
          </div>,
        );
    for (const port of n.mirrors ?? [])
      if (matches(port))
        rows.push(
          <div
            data-bd-line=""
            key={port}
          >{gt`Port ${{ port }} is mirrored without a password`}</div>,
        );
  }
  const unknown =
    selected &&
    (section === "processes"
      ? selected.processes
      : section === "ports"
        ? selected.ports
        : section === "docker"
          ? selected.containers
          : selected.failedServices) == null;
  if (scoped && !selected)
    return id.startsWith("legacy-") ? <p>{missing}</p> : <ReadState result={detail} />;
  if (selected && section === "device")
    return <DevicePanel machine={selected.machine} section={section} />;
  const options =
    section === "processes"
      ? [
          ["cpu", gt`CPU`],
          ["mem", gt`Memory`],
        ]
      : section === "ports"
        ? [
            ["port", gt`Port`],
            ["name", gt`Name`],
          ]
        : section === "docker"
          ? [
              ["name", gt`Name`],
              ["status", gt`Status`],
            ]
          : [];
  return (
    <>
      {selected && <DevicePanel machine={selected.machine} section={section} />}
      <div data-bd-tools="">
        <div className="min-w-0 flex-1">
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            aria-label={gt`Filter`}
            placeholder={gt`Filter`}
          />
        </div>
        {options.map(([value, label], i) => (
          <Button
            key={value}
            variant={sort === value || (sort === "cpu" && i === 0) ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setSort(value ?? "cpu")}
          >
            {label}
          </Button>
        ))}
        {section === "apps" && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setAction({
                title: gt`Reload`,
                question: gt`Reload service definitions from disk?`,
                path: "apps/reload",
              })
            }
          >
            <T>Reload recipes</T>
          </Button>
        )}
      </div>
      {section === "boxes" ? <FleetList filter={query} /> : <ReadState result={resource} />}
      <p data-bd-muted="" role="status">
        {notice}
      </p>
      {unknown ? (
        <p>{missing}</p>
      ) : resource.at && !rows.length ? (
        <p className="py-6" data-bd-muted="">
          {query
            ? gt`No matches. Clear the filter to see everything.`
            : gt`Nothing reported on this machine.`}
        </p>
      ) : (
        rows
      )}
      <Dialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !busy) setAction(null);
        }}
      >
        <DialogPopup>
          <DialogPanel>
            <DialogTitle>{action?.title}</DialogTitle>
            <DialogDescription>{action?.question}</DialogDescription>
          </DialogPanel>
          <DialogFooter>
            <Button disabled={busy} variant="outline" onClick={() => setAction(null)}>
              <T>Cancel</T>
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                if (action) void apply(action);
              }}
            >
              {action?.title}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
export function Machines() {
  const gt = useGT();
  const hash = useLocation({ select: (l) => l.hash });
  const [name, params] = hash.split("?");
  const tabs = [
    ["boxes", gt`Overview`],
    ["processes", gt`Processes`],
    ["ports", gt`Ports`],
    ["docker", gt`Docker`],
    ["apps", gt`Services`],
    ["net", gt`Network`],
  ] as const;
  const machine = new URLSearchParams(params).get("machine") ?? "";
  const section =
    machine && (name === "device" || name === "failures")
      ? name
      : (tabs.find((t) => t[0] === name)?.[0] ?? "boxes");
  return (
    <main data-bd-content="">
      <DeckBar />
      <div data-bd-page="">
        <h1>
          <T>Machines</T>
        </h1>
        {machine ? (
          <Link to="/machines" data-bd-action="">
            ← <T>All machines</T>
          </Link>
        ) : (
          <nav data-bd-tabs="">
            {tabs.map(([id, label]) => (
              <Link key={id} to="/machines" hash={id} data-current={section === id || undefined}>
                {label}
              </Link>
            ))}
          </nav>
        )}
        <Records
          id={machine}
          start={new URLSearchParams(params).get("start")}
          section={section}
          key={hash}
          pid={new URLSearchParams(params).get("pid") ?? ""}
        />
      </div>
    </main>
  );
}
