// Gửi micro dưới dạng PCM 16-bit, mỗi gói khoảng 50 ms ở 16 kHz.
class PcmWorklet extends AudioWorkletProcessor {
  buffer = new Int16Array(800);
  size = 0;
  process([input]) {
    for (const sample of input[0] ?? []) {
      this.buffer[this.size++] = Math.max(-1, Math.min(1, sample)) * 32767;
      if (this.size === this.buffer.length) {
        this.port.postMessage(this.buffer.slice().buffer);
        this.size = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm-worklet", PcmWorklet);
