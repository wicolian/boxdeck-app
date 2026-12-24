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
import { useThreadOpener } from "./data";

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
type Phase = "idle" | "requesting" | "listening" | "thinking" | "speaking" | "confirming" | "error";
interface Voice {
  state: Phase;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  confirm: (id: string, yes: boolean) => Promise<Answer | undefined>;
  ask: (text: string) => Promise<Answer | undefined>;
  dispose: () => void;
}
interface VoiceModule {
  createJarvis: (options: {
    device: string;
    onAnswer: (value: Answer) => void;
    onState: (state: Phase, detail: string) => void;
    onLevel: (volume: number) => void;
  }) => Voice;
}
function loadVoice(): Promise<VoiceModule> {
  const url = new URL("/mind/jarvis.js", window.location.href).href;
  return import(/* @vite-ignore */ url);
}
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
  const [voice, setVoice] = useState<Voice | null>(null);
  const [connection, setConnection] = useState(() => new AbortController());
  const press = useRef(0);
  const expiredNow = pending?.id === expired;
  const busy = !voice || phase === "thinking" || phase === "requesting" || phase === "listening";
  const onAnswer = useEffectEvent((value: Answer) => {
    setAnswer(value);
    if (value.heard) setHeard(value.heard);
    setText("");
    if (
      !value.confirm &&
      value.shape &&
      ["brain", "galaxy", "helix", "blackHole"].includes(value.shape)
    )
      void navigate({ to: "/mind", hash: value.shape });
  });
  const unavailable = useEffectEvent(() => {
    setPhase("error");
    setError(gt`Couldn’t load Jarvis. Reload to try again.`);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- bind recording, device-bound speech and the playback meter to this dialog
  useEffect(() => {
    let gone = false;
    let instance: Voice | undefined;

    void loadVoice()
      .then(({ createJarvis }) => {
        if (gone || connection.signal.aborted) return;
        instance = createJarvis({
          device: deviceId(),
          onAnswer: (value) => onAnswer(value),
          onState: (state, message) => {
            setPhase(state);
            setError(message);
          },
          onLevel: setLevel,
        });
        setVoice(instance);
      })
      .catch(() => {
        if (!gone) unavailable();
      });
    return () => {
      gone = true;
      instance?.dispose();
    };
  }, [connection]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirror the server's single-use deadline even during audio playback
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(
      () => setExpired(pending.id),
      Math.max(0, pending.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [pending]);
  function accept() {
    if (disclose) {
      localStorage.setItem(privacy, "1");
      setDisclose(false);
    }
  }
  function cancel() {
    voice?.dispose();
    setVoice(null);
    setLevel(0);
    setPhase("idle");
    connection.abort();
    setConnection(new AbortController());
  }
  function send(input: string | { id: string; yes: boolean }) {
    if (!voice || busy) return;
    accept();
    setAnswer(undefined);
    if (typeof input === "string") {
      setHeard(input);
      void voice.ask(input);
    } else void voice.confirm(input.id, input.yes);
  }
  function listen() {
    if (!voice) return;
    if (voice.state === "listening") {
      void voice.stop();
      return;
    }
    if (busy) return;
    accept();
    setAnswer(undefined);
    setHeard("");
    void voice.start();
  }
  const state = {
    idle: gt`Ask Jarvis`,
    listening: gt`Listening`,
    requesting: gt`Opening microphone…`,
    thinking: gt`Working out the answer…`,
    speaking: gt`Speaking`,
    confirming: gt`Confirm this action`,
    error: gt`Couldn’t finish`,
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
          <Button variant="ghost" onClick={cancel}>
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
                if (voice?.state === "listening" || voice?.state === "requesting")
                  void voice.stop();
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
