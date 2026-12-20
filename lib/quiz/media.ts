/** Play a short monophonic arrangement without downloading a recording. */
export function playMelody(notes: number[]) {
  const context = new AudioContext();
  const step = notes[0] === 43 ? 0.19 : 0.34;
  let cursor = context.currentTime + 0.05;
  for (const [i, midi] of notes.entries()) {
    const duration = notes.length === 15 && i >= 12 ? [1.5, 0.5, 2][i - 12] * step : step;
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.type = 'triangle';
    tone.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    envelope.gain.setValueAtTime(0, cursor);
    envelope.gain.linearRampToValueAtTime(0.16, cursor + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.001, cursor + duration);
    tone.connect(envelope).connect(context.destination);
    tone.start(cursor);
    tone.stop(cursor + duration);
    cursor += duration;
  }
  return context;
}
