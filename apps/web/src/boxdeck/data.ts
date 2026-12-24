import { useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate } from "@tanstack/react-router";
import { usePrimaryEnvironmentId } from "../state/environments";

export interface Thread {
  id: string;
  title: string;
  projectId: string;
  createdAt: number;
  runs: number;
  steps: number;
  account: string;
  model: string;
  parentId?: string;
}
export interface MindData {
  t: number;
  source: "demo" | "none" | "t3";
  threads: Thread[];
  projects: { id: string; name: string }[];
  counts: { threads: number; runs: number; steps: number };
}
export interface Live {
  t: number;
  stale: boolean;
  agents: {
    threadId: string;
    parentId: string;
    title: string;
    projectId: string;
    activity: { label: string };
    startedAt: number;
  }[];
  needsYou: { threadId: string; title: string; reason: string; since: number }[];
  finished: { threadId: string; title: string; at: number }[];
}
export interface Account {
  id: string;
  label: string;
  provider: string;
  plan?: string;
  state: string;
  checkedAt: number;
  windows:
    | { id: string; label: string; usedPct: number; resetsAt: number; durationMs: number }[]
    | null;
}
export interface Limits {
  t: number;
  accounts: Account[];
}
export interface Machine {
  name: string;
  ok: boolean;
  local: boolean;
  url: string;
  agents: number;
  ports: number;
  health?: {
    cpu?: number;
    memUsed?: number;
    memTotal?: number;
    diskUsed?: number;
    diskTotal?: number;
    uptime?: number;
    diskPct?: number;
  };
}
export function useThreadOpener() {
  const environmentId = usePrimaryEnvironmentId();
  const navigate = useNavigate();
  return (threadId: string) => {
    if (environmentId && threadId)
      void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  };
}
function subscribe(update: () => void) {
  document.addEventListener("visibilitychange", update);
  return () => document.removeEventListener("visibilitychange", update);
}
export function useVisible() {
  return useSyncExternalStore(subscribe, () => !document.hidden);
}
export async function deck<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/boxdeck/api/" + path, {
    ...init,
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
interface Snapshot<T> {
  path: string;
  data?: T;
  at?: number;
  error?: string;
}
export function useDeck<T>(path: string, interval = 15000) {
  const visible = useVisible();
  const [result, setResult] = useState<Snapshot<T>>({ path });
  const [attempt, setAttempt] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribe to the Go API only while visible, without overlapping requests
  useEffect(() => {
    if (!visible || !path) return;
    const retryDelay = attempt ? 1000 : interval;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      const { signal } = controller;
      const response = await deck<T>(path, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      }).then(
        (data) => ({ data, at: Date.now() }),
        (error: unknown) => ({ error: String(error) }),
      );
      if (signal.aborted) return;
      setResult((previous) =>
        "error" in response && previous.path === path && !/40[13]/.test(response.error)
          ? { ...previous, ...response }
          : { path, ...response },
      );
      timer = window.setTimeout(
        () => void poll(),
        "error" in response ? Math.min(interval, retryDelay * 5) : interval,
      );
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [attempt, interval, path, visible]);
  return {
    ...(result.path === path ? result : { path }),
    retry: () => setAttempt((value) => value + 1),
  };
}
