// Mic level from the recorder's "audio-level" events (raw RMS, ~0.005
// whisper-quiet to ~0.3 loud) as the 0..1 the pill and the orb expect.
// Both components smooth it themselves.

export function micLevel(rms: number): number {
  return Math.min(1, Math.max(0, rms * 6));
}

/** Short rolling window of actual input levels. No animation or stored audio. */
export function voiceMeter(bars: HTMLElement[]) {
  const samples = bars.map(() => 0);
  const draw = () => bars.forEach((bar, i) => {
    bar.style.height = (3 + 23 * Math.sqrt(samples[i])) + "px";
  });
  return {
    reset() {
      samples.fill(0);
      draw();
    },
    push(rms: number) {
      samples.shift();
      samples.push(Number.isFinite(rms) ? micLevel(rms) : 0);
      draw();
    },
  };
}
