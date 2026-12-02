// Corre en el hilo de audio: no se ralentiza aunque la pestaña esté en segundo plano.
class LevelProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.sum = 0;
    this.peak = 0;
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        const v = ch[i];
        this.sum += v * v;
        const a = v < 0 ? -v : v;
        if (a > this.peak) this.peak = a;
      }
      this.n += ch.length;
      if (this.n >= 1024) { // ~21 ms a 48 kHz
        this.port.postMessage({ rms: Math.sqrt(this.sum / this.n), peak: this.peak });
        this.sum = 0; this.peak = 0; this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('level-processor', LevelProcessor);
