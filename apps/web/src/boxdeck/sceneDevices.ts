import type { Detail, Device } from "./Fleet";
import { deck } from "./data";

export function sceneDevice(m: Device, detail?: Detail) {
  return {
    ...m,
    processes: detail?.processes,
    ports: detail?.ports,
    containers: detail?.containers,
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
