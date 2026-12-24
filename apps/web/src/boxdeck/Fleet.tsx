import { Cleanup } from "./Cleanup";
import { Link } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useDeck, type Machine } from "./data";
import { ReadState } from "./Summary";

export interface Task {
  pid: number;
  startTicks?: number | null;
  name: string;
  kind?: string;
  folder?: string | null;
  age?: number | null;
  cpu: number | null;
  mem: number | null;
  threadId?: string | null;
  protected?: boolean;
}
export interface Device {
  id: string;
  name: string;
  os?: string;
  online: boolean;
  lastSeen?: number | null;
  measured: boolean;
  cpuPct?: number | null;
  memUsed?: number | null;
  memTotal?: number | null;
  diskUsed?: number | null;
  diskTotal?: number | null;
  netRx?: number | null;
  netTx?: number | null;
  uptime?: number | null;
  cores?: number | null;
  counts?: {
    processes?: number | null;
    agents?: number | null;
    ports?: number | null;
    containers?: number | null;
    failedServices?: number | null;
  } | null;
  topCpu?: Task[] | null;
  topMem?: Task[] | null;
  failedServices?: string[] | null;
}
export interface Detail {
  machine: Device;
  processes?: Task[] | null;
  ports?: { port: number; protocol: string; pid: number | null; name: string }[] | null;
  containers?: { id: string; name: string; state: string }[] | null;
  failedServices?: string[] | null;
}
export function machineHash(section: string, id: string, pid?: number) {
  const params = new URLSearchParams({ machine: id });
  if (pid != null) params.set("pid", String(pid));
  return section + "?" + params.toString();
}
export function useFleet(enabled = true) {
  const result = useDeck<{ t: number; machines: Device[] }>(enabled ? "mind/machines" : "", 5000);
  const old = result.error?.includes("404") === true;
  const fallback = useDeck<Machine[]>(enabled && old ? "boxes" : "");
  if (!old) return result;
  const machines = fallback.data?.map<Device>((m, i) => {
    const h = m.ok ? m.health : null;
    return {
      id: m.local ? "local" : "legacy-" + i,
      name: m.name,
      online: m.ok,
      measured: !!h?.memTotal,
      cpuPct: h?.cpu ?? null,
      memUsed: h?.memUsed ?? null,
      memTotal: h?.memTotal ?? null,
      diskUsed: h?.diskUsed ?? null,
      diskTotal: h?.diskTotal ?? null,
      uptime: h?.uptime ?? null,
      counts: h?.memTotal ? { agents: m.agents, ports: m.ports } : null,
    } satisfies Device;
  });
  return { ...fallback, data: machines ? { machines, t: fallback.at ?? 0 } : undefined };
}
function percent(used?: number | null, total?: number | null) {
  return total && used != null ? (100 * used) / total : null;
}
export function bytes(value: number) {
  if (value < 1024) return value + " B";
  const unit = value >= 1073741824 ? 3 : value >= 1048576 ? 2 : 1;
  return (value / 1024 ** unit).toFixed(1) + " " + ["B", "KiB", "MiB", "GiB"][unit];
}
export function duration(seconds: number) {
  if (seconds < 60) return Math.floor(seconds) + "s";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m";
  return Math.floor(seconds / 3600) + "h " + (Math.floor(seconds / 60) % 60) + "m";
}
export function DeviceStatus({ machine: m }: { machine: Device }) {
  const gt = useGT();
  const peak = [
    { name: gt`CPU`, value: m.cpuPct },
    { name: gt`Memory`, value: percent(m.memUsed, m.memTotal) },
    { name: gt`Disk`, value: percent(m.diskUsed, m.diskTotal) },
  ].sort((a, b) => (b.value ?? -1) - (a.value ?? -1))[0];
  const failed = m.counts?.failedServices;
  const value = m.measured ? peak?.value : null;
  return (
    <span
      data-bd-offline={!m.online || undefined}
      data-bd-amber={(m.online && ((value != null && value >= 90) || !!failed)) || undefined}
    >
      <bdi>{m.name}</bdi>{" "}
      {!m.online
        ? m.lastSeen
          ? gt`Offline since ${{ time: new Date(m.lastSeen).toLocaleString() }}`
          : gt`Offline`
        : value != null
          ? peak?.name + " " + Math.round(value) + "%"
          : gt`Not measured`}
      {m.online && failed ? (
        <span> / {failed === 1 ? gt`1 failed service` : gt`${{ failed }} failed services`}</span>
      ) : null}
    </span>
  );
}
export function DevicePanel({ machine: m, section }: { machine: Device; section: string }) {
  const gt = useGT();
  const missing = gt`Not measured`;
  const counts = m.counts;
  const top = m.topCpu;
  const metrics = [
    [gt`Processor`, m.cpuPct != null ? Math.round(m.cpuPct) + "%" : missing],
    [
      gt`Memory`,
      m.memUsed != null && m.memTotal ? bytes(m.memUsed) + " / " + bytes(m.memTotal) : missing,
    ],
    [
      gt`Disk`,
      m.diskUsed != null && m.diskTotal
        ? gt`${{ pct: Math.round((100 * m.diskUsed) / m.diskTotal) }}% used, ${{ free: bytes(m.diskTotal - m.diskUsed) }} free`
        : missing,
    ],
    [
      gt`Network in / out`,
      [m.netRx, m.netTx].map((v) => (v != null ? bytes(v) + "/s" : missing)).join(" / "),
    ],
    [gt`Uptime`, m.uptime != null ? duration(m.uptime) : missing],
  ];
  return (
    <section data-bd-device="">
      <h2>
        <DeviceStatus machine={m} />
      </h2>
      {m.measured && m.online && (
        <>
          <dl>
            {metrics.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {m.id === "local" && section === "device" && (
            <Cleanup low={m.diskUsed != null && !!m.diskTotal && m.diskUsed / m.diskTotal >= 0.9} />
          )}
          <div data-bd-tabs="">
            {(
              [
                ["processes", gt`Processes`, counts?.processes],
                ["ports", gt`Ports`, counts?.ports],
                ["docker", gt`Containers`, counts?.containers],
                ["failures", gt`Failed services`, counts?.failedServices],
              ] as const
            ).map(([id, name, count]) => (
              <Link
                key={id}
                to="/machines"
                hash={machineHash(id, m.id)}
                data-current={section === id || undefined}
              >
                {name} {count ?? missing}
              </Link>
            ))}
          </div>
          {section === "device" && (
            <>
              <h2 className="mt-6">
                <T>Using the most now</T>
              </h2>
              {top == null
                ? missing
                : top.length === 0
                  ? gt`No running processes`
                  : top.slice(0, 5).map((p) => (
                      <Link
                        data-bd-line=""
                        key={p.pid}
                        to="/machines"
                        hash={
                          machineHash("processes", m.id, p.pid) +
                          (p.startTicks ? "&start=" + p.startTicks : "")
                        }
                      >
                        <span>{p.name ?? missing}</span>
                        <span>
                          {p.mem != null ? bytes(p.mem) : missing} /{" "}
                          {p.cpu != null ? gt`${{ cpu: p.cpu.toFixed(1) }}% CPU` : missing}
                        </span>
                      </Link>
                    ))}
            </>
          )}
        </>
      )}
    </section>
  );
}
export function FleetList({ filter }: { filter: string }) {
  const fleet = useFleet();
  const rows = fleet.data?.machines.filter((m) =>
    [m.name, m.os].join(" ").toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <>
      <ReadState result={fleet} />
      {rows?.map((m) => (
        <Link key={m.id} data-bd-line="" to="/machines" hash={machineHash("device", m.id)}>
          <DeviceStatus machine={m} />
          <small>{m.os} ↗</small>
        </Link>
      ))}
      {rows?.length === 0 && (
        <p data-bd-muted="">
          {filter ? (
            <T>No matches. Clear the filter to see everything.</T>
          ) : (
            <T>No machines connected</T>
          )}
        </p>
      )}
    </>
  );
}
