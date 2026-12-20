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

export function saveCard(lines: string[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 720;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, 1200, 720);
  ctx.fillStyle = '#ff841b';
  for (let x = -24; x < 1200; x += 50) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 46, 22);
    ctx.lineTo(x + 22, 22);
    ctx.fill();
  }
  ctx.font = 'bold 34px monospace';
  ctx.fillText('EVA ARCHIVE   //   MAGI', 60, 100);
  ctx.fillText('eva.huanxiang.io/quiz', 60, 662);
  ctx.textAlign = 'center';
  const sizes = [46, 130, 54, 38];
  const offsets = [210, 373, 485, 560];
  for (const [i, line] of lines.entries()) {
    ctx.font = 'bold ' + sizes[i] + 'px sans-serif';
    ctx.fillStyle = ['#eee9df', '#ff841b', '#a5ef74', '#eee9df'][i];
    ctx.fillText(line, 600, offsets[i], 1070);
  }
  const anchor = document.createElement('a');
  anchor.download = 'EVA-MAGI.png';
  anchor.href = canvas.toDataURL('image/png');
  anchor.click();
}
