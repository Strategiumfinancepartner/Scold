// Runs on the audio thread, which keeps full speed while the window is covered or hidden.
class ScoldCapture extends AudioWorkletProcessor {
  constructor() { super(); this.frame = new Float32Array(512); this.used = 0; }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.frame[this.used++] = input[i];
      if (this.used === this.frame.length) { this.port.postMessage(this.frame); this.frame = new Float32Array(512); this.used = 0; }
    }
    return true;
  }
}
registerProcessor('scold-capture', ScoldCapture);
