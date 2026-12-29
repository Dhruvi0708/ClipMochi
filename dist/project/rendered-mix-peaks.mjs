export async function measureRenderedMix(buffer,signal) {
  let peak = 0, peakTime = 0, clipped = 0;
  const incidents = [];
  const channels = Array.from({length:buffer.numberOfChannels},(_,index) => buffer.getChannelData(index));
  let lastIncident = -Infinity;
  for (let frame = 0; frame < buffer.length; frame++) {
    if (frame % 262144 === 0) {
      if (frame) await new Promise(resolve => setTimeout(resolve,0));
      signal?.throwIfAborted();
    }
    let amplitude = 0;
    for (const samples of channels) amplitude = Math.max(amplitude,Math.abs(samples[frame]));
    if (amplitude > peak) {
      peak = amplitude;
      peakTime = frame/buffer.sampleRate;
    }
    if (amplitude < 1) continue;
    clipped++;
    const time = frame/buffer.sampleRate;
    if (time-lastIncident >= .25 && incidents.length < 8) {
      incidents.push(time);
      lastIncident = time;
    }
  }
  return {peak,peakTime,clipped,incidents};
}
