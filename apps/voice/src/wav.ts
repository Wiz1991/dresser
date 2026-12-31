export const SAMPLE_RATE = 44_100;
const MOST_GAIN = 4;
const LOUDEST = 0.9;
const WEIGHTS = [-0.032, 0, 0.284, 0.496, 0.284, 0, -0.032];

export function toWav(sound: Float32Array): Buffer {
  const count = sound.length >> 1;
  const peak = sound.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  const gain = Math.min(MOST_GAIN, LOUDEST / (peak || 1));
  const wav = Buffer.alloc(44 + count * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + count * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE / 2, 24);
  wav.writeUInt32LE(SAMPLE_RATE, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(count * 2, 40);

  for (let i = 0; i < count; i++) {
    const value = WEIGHTS.reduce(
      (sum, weight, k) => sum + weight * (sound[i * 2 + k - (WEIGHTS.length >> 1)] ?? 0),
      0,
    );

    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value * gain)) * 32_767), 44 + i * 2);
  }

  return wav;
}
