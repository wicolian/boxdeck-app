import { randomUUID } from "../lib/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { MicIcon, AudioLinesIcon, SquareIcon } from "lucide-react";
import { T, useGT } from "gt-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogTitle,
  DialogDescription,
} from "../components/ui/dialog";
import { deck, useThreadOpener } from "./data";
import { record } from "./microphone";

interface Answer {
  id: string;
  heard: string;
  say: string;
  audio?: boolean;
  notice?: string;
  open?: { id: string };
  shape?: string;
  confirm?: { id: string; summary: string; expiresAt: number };
}
type Phase = "idle" | "permission" | "listening" | "working" | "speaking" | "failed";
const privacy = "boxdeck.voice.disclosed";
function deviceId() {
  const saved = localStorage.getItem("boxdeck.device");
  if (saved) return saved;
  const id = randomUUID();
  localStorage.setItem("boxdeck.device", id);
  return id;
}
function Conversation({ close }: { close: () => void }) {
  const gt = useGT();
  const navigate = useNavigate();
  const openThread = useThreadOpener();
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [answer, setAnswer] = useState<Answer>();
  const [error, setError] = useState("");
  const [heard, setHeard] = useState("");
  const [level, setLevel] = useState(0);
  const [disclose, setDisclose] = useState(() => !localStorage.getItem(privacy));
  const [expired, setExpired] = useState("");
  const pending = answer?.confirm;
  const session = useRef<AbortController | null>(null);
  const recording = useRef<(() => Blob) | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const press = useRef(0);
  const stopTimer = useRef(0);
  const expiredNow = pending?.id === expired;
  const busy = phase === "working" || phase === "permission" || phase === "listening";

  function cancel() {
    session.current?.abort();
    audio.current?.pause();
    audio.current = null;
    recording.current = null;
    window.clearTimeout(stopTimer.current);
  }
  const end = useEffectEvent(cancel);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stop recording, playback and pending HTTP work when the dialog leaves
  useEffect(() => () => end(), []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirror the server's single-use deadline
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(
      () => setExpired(pending.id),
      Math.max(0, pending.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [pending]);
  function fail(message: string) {
    setPhase("failed");
    setError(message);
  }
  function accept() {
    if (disclose) {
      localStorage.setItem(privacy, "1");
      setDisclose(false);
    }
  }
  function send(input: string | Blob | { id: string; yes: boolean }) {
    cancel();
    accept();
    const controller = new AbortController();
    session.current = controller;
    setPhase("working");
    setError("");
    setAnswer(undefined);
    const device = deviceId();
    const voice = input instanceof Blob;
    const confirm = typeof input !== "string" && !voice;
    if (!confirm) setHeard(voice ? "" : input);
    const body = voice
      ? input
      : JSON.stringify({
          device,
          reply: confirm ? "text" : "audio",
          ...(confirm ? input : { text: input }),
        });
    void deck<Answer>("jarvis/" + (confirm ? "confirm" : "ask"), {
      method: "POST",
      headers: {
        "Content-Type": voice ? "audio/pcm" : "application/json",
        "X-Jarvis-Device": device,
      },
      body,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    }).then(
      (result) => {
        if (controller.signal.aborted) return;
        setText("");
        setAnswer(result);
        if (result.heard) setHeard(result.heard);
        setPhase("idle");
        if (
          !result.confirm &&
          result.shape &&
          ["brain", "galaxy", "helix", "blackHole"].includes(result.shape)
        )
          void navigate({ to: "/mind", hash: result.shape });
        if (!result.audio) return;
        const player = new Audio("/boxdeck/api/jarvis/say/" + encodeURIComponent(result.id));
        audio.current = player;
        player.onplaying = () => {
          if (!controller.signal.aborted) setPhase("speaking");
        };
        player.onended = () => {
          if (!controller.signal.aborted) setPhase("idle");
        };
        const blocked = () => {
          if (!controller.signal.aborted)
            fail(gt`Couldn’t play the audio. You can read the answer here.`);
        };
        player.onerror = blocked;
        void player.play().catch(blocked);
      },
      (reason: unknown) => {
        if (!controller.signal.aborted)
          fail(
            String(reason).includes("409")
              ? gt`Confirmation expired. Ask again.`
              : confirm
                ? gt`Couldn’t verify the action. Check the thread before trying again.`
                : gt`Jarvis couldn’t answer. Check the connection and try again.`,
          );
      },
    );
  }
  function finish() {
    const stop = recording.current;
    if (!stop) return;
    const data = stop();
    recording.current = null;
    if (data.size < 3200) {
      cancel();
      fail(gt`I couldn’t hear enough. Tap to record a longer question.`);
      return;
    }
    send(data);
  }
  function listen() {
    if (recording.current) {
      finish();
      return;
    }
    if (busy) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      fail(gt`Voice needs HTTPS and microphone access. You can type instead.`);
      return;
    }
    cancel();
    accept();
    setPhase("permission");
    setError("");
    setLevel(0);
    const controller = new AbortController();
    session.current = controller;
    void record(controller.signal, setLevel).then(
      (stop) => {
        if (controller.signal.aborted) return;
        recording.current = stop;
        setPhase("listening");
        stopTimer.current = window.setTimeout(finish, 20000);
      },
      () => {
        if (!controller.signal.aborted) fail(gt`Check microphone access or type your question.`);
      },
    );
  }
  const state = {
    idle: gt`Ask Jarvis`,
    listening: gt`Listening`,
    permission: gt`Opening microphone…`,
    working: gt`Working out the answer…`,
    speaking: gt`Speaking`,
    failed: gt`Couldn’t finish`,
  }[phase];
  return (
    <DialogPanel>
      <DialogTitle>{pending && !expiredNow ? gt`Confirm this action` : state}</DialogTitle>
      <DialogDescription>
        {pending && !expiredNow
          ? gt`Only confirm if this is what you asked for.`
          : disclose
            ? gt`ElevenLabs receives recordings and spoken replies. TypeSafe receives words and candidate labels. boxdeck keeps no recordings on disk.`
            : gt`Type a question or tap the microphone. Hold to talk and release to send.`}
      </DialogDescription>
      <div className="my-4 grid gap-3" aria-live="polite">
        {heard && <p className="text-sm text-muted-foreground">{heard}</p>}
        {answer?.say && <p className="text-lg">{answer.say}</p>}
        {answer?.notice && <p className="text-sm text-muted-foreground">{answer.notice}</p>}
        {error && <p role="alert">{error}</p>}
        {answer?.open?.id.startsWith("thread:") && !pending && (
          <div>
            <Button
              variant="outline"
              onClick={() => {
                openThread(answer.open!.id.slice(7));
                close();
              }}
            >
              <T>Open thread</T>
            </Button>
          </div>
        )}
        {phase === "speaking" && (
          <Button
            variant="ghost"
            onClick={() => {
              cancel();
              setPhase("idle");
            }}
          >
            <T>Stop speaking</T>
          </Button>
        )}
        {pending && expiredNow && (
          <p>
            <T>Confirmation expired. Ask again.</T>
          </p>
        )}
      </div>
      {pending && !expiredNow ? (
        <>
          {pending.summary !== answer?.say && <p>{pending.summary}</p>}
          <div className="mt-4 flex gap-3">
            <Button variant="outline" onClick={() => send({ id: pending.id, yes: false })}>
              <T>Cancel</T>
            </Button>
            <Button
              onClick={() => {
                if (Date.now() < pending.expiresAt) send({ id: pending.id, yes: true });
                else setExpired(pending.id);
              }}
            >
              <T>Yes, proceed</T>
            </Button>
          </div>
        </>
      ) : (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim() && !busy) send(text.trim());
          }}
        >
          <div className="min-w-0 flex-1">
            <Input
              aria-label={gt`Question`}
              placeholder={gt`Who needs me?`}
              value={text}
              disabled={busy}
              maxLength={900}
              onChange={(e) => setText(e.currentTarget.value)}
            />
          </div>
          <Button type="submit" disabled={!text.trim() || busy}>
            <T>Ask</T>
          </Button>
          <button
            type="button"
            data-bd-voice=""
            disabled={busy && phase !== "listening"}
            aria-label={phase === "listening" ? gt`Send recording` : gt`Talk`}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              press.current = performance.now();
              listen();
            }}
            onPointerUp={(e) => {
              if (e.isPrimary && performance.now() - press.current > 350) {
                if (recording.current) finish();
                else if (phase === "permission") {
                  cancel();
                  setPhase("idle");
                }
              }
            }}
            onPointerCancel={() => {
              cancel();
              setPhase("idle");
            }}
            onClick={(e) => {
              if (e.detail === 0) listen();
            }}
          >
            {phase === "listening" ? (
              <>
                <span style={{ transform: "scale(" + (1 + level) + ")" }} />
                <SquareIcon size={15} />
              </>
            ) : (
              <MicIcon size={18} />
            )}
          </button>
        </form>
      )}
    </DialogPanel>
  );
}
export function askJarvis() {
  window.dispatchEvent(new Event("boxdeck:jarvis"));
}
export function JarvisButton() {
  const gt = useGT();
  return (
    <button
      type="button"
      data-bd-glyph=""
      aria-keyshortcuts="Alt+j"
      aria-label={gt`Ask Jarvis`}
      onClick={askJarvis}
    >
      <AudioLinesIcon size={19} />
    </button>
  );
}
export function JarvisHost() {
  const [open, setOpen] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- register a single window shortcut and launcher for the current app shell
  useEffect(() => {
    function show() {
      setOpen(true);
    }
    function key(e: KeyboardEvent) {
      if (
        e.altKey &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        e.code === "KeyJ" &&
        !e.repeat &&
        !e.defaultPrevented
      ) {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener("keydown", key);
    window.addEventListener("boxdeck:jarvis", show);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("boxdeck:jarvis", show);
    };
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogPopup>{open && <Conversation close={() => setOpen(false)} />}</DialogPopup>
    </Dialog>
  );
}
