import workletUrl from "./boxdeck-mic.js?url&no-inline";
export async function record(signal: AbortSignal, level: (value: number) => void) {
  const context = new AudioContext({ sampleRate: 16000 });
  const parts: ArrayBuffer[] = [];
  let stream: MediaStream | undefined;
  function close() {
    stream?.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") void context.close();
  }
  signal.addEventListener("abort", close, { once: true });
  try {
    await context.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true },
    });
    signal.throwIfAborted();
    await context.audioWorklet.addModule(workletUrl);
    signal.throwIfAborted();
    const capture = new AudioWorkletNode(context, "boxdeck-mic", { numberOfOutputs: 0 });
    let length = 0;
    capture.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      if (signal.aborted || length >= 640000) return;
      const data = event.data.slice(0, 640000 - length);
      length += data.byteLength;
      parts.push(data);
      if (parts.length % 6 === 0) {
        let peak = 0;
        for (const value of new Int16Array(data)) peak = Math.max(peak, Math.abs(value));
        level(peak / 32768);
      }
    };
    context.createMediaStreamSource(stream).connect(capture);
    return () => {
      close();
      return new Blob(parts, { type: "audio/pcm" });
    };
  } catch (error) {
    close();
    throw error;
  }
}
