class Microphone extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) {
      const samples = Int16Array.from(channel, (v) => Math.max(-32768, Math.min(32767, v * 32768)));
      this.port.postMessage(samples.buffer, [samples.buffer]);
    }
    return true;
  }
}
registerProcessor("boxdeck-mic", Microphone);
