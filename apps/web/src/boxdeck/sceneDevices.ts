import type { Detail, Device } from "./Fleet";
import { deck } from "./data";

export function sceneDevice(m: Device, detail?: Detail) {
  const known = m.measured && m.online;
  return {
    name: m.name,
    ok: m.online,
    ...(m.lastSeen ? { since: new Date(m.lastSeen).toISOString() } : {}),
    health: known
      ? {
          cpu: m.cpuPct ?? undefined,
          memTotal: m.memTotal ?? undefined,
          memUsed: m.memUsed ?? undefined,
          diskTotal: m.diskTotal ?? undefined,
          diskUsed: m.diskUsed ?? undefined,
          uptime: m.uptime ?? undefined,
          diskPct: m.diskTotal && m.diskUsed != null ? (100 * m.diskUsed) / m.diskTotal : undefined,
        }
      : {},
    processes: detail?.processes?.map((p) => ({
      ...p,
      cwd: p.folder,
      tags: p.kind ? [p.kind] : [],
    })),
    listeners: detail?.ports ?? undefined,
  };
}

export async function sceneDevices(machines: Device[], signal: AbortSignal) {
  const rows = machines.map((m) => sceneDevice(m));
  let next = 0;
  async function worker() {
    while (!signal.aborted && next < machines.length) {
      const index = next++;
      const m = machines[index];
      if (!m?.online || !m.measured || m.id.startsWith("legacy-")) continue;
      const detail = await deck<Detail>("mind/machines/" + encodeURIComponent(m.id), {
        signal,
      }).catch(() => null);
      if (detail?.machine.id === m.id) rows[index] = sceneDevice(detail.machine, detail);
    }
  }
  await Promise.all(Array.from({ length: Math.min(machines.length, 3) }, worker));
  return rows;
}
