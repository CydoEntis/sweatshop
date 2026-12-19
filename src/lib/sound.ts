/** The floor's noises, made on the spot so the app ships no audio files. */
export type Sound = "clock" | "stamp" | "shut" | "boil" | "ding" | "trophy";

let context: AudioContext | undefined;

function tone(ctx: AudioContext, type: OscillatorType, from: number, to: number, seconds: number, volume: number, delay = 0) {
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + seconds);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

export function play(sound: Sound) {
  if (typeof AudioContext === "undefined") return;
  try {
    context ??= new AudioContext();
    const ctx = context;
    switch (sound) {
      case "clock":
        return tone(ctx, "square", 1400, 1100, 0.05, 0.03);
      case "stamp":
        tone(ctx, "sine", 120, 45, 0.25, 0.4);
        return tone(ctx, "triangle", 300, 80, 0.08, 0.15);
      case "shut":
        tone(ctx, "sawtooth", 520, 60, 0.35, 0.12);
        return tone(ctx, "sine", 90, 40, 0.3, 0.35);
      case "boil":
        tone(ctx, "sawtooth", 70, 40, 0.9, 0.25);
        return tone(ctx, "sine", 1800, 300, 0.6, 0.05, 0.1);
      case "ding":
        tone(ctx, "sine", 880, 880, 0.12, 0.12);
        return tone(ctx, "sine", 1320, 1320, 0.2, 0.1, 0.1);
      case "trophy":
        // A rising three-note fanfare.
        tone(ctx, "square", 523, 523, 0.1, 0.05);
        tone(ctx, "square", 659, 659, 0.1, 0.05, 0.1);
        return tone(ctx, "square", 1047, 1047, 0.32, 0.06, 0.2);
    }
  } catch (error) {
    // A web view without working audio just stays quiet.
    console.warn("Sweatshop: sound failed", error);
  }
}
