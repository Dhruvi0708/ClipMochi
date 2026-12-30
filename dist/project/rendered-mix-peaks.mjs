const oversample = 4;
const radius = 12;
const phases = Array.from({length:oversample-1},(_,phase) => {
  const fraction = (phase+1)/oversample;
  const taps = Array.from({length:radius*2},(_,tap) => {
    const offset = tap-radius+1-fraction;
    const angle = Math.PI*offset/radius;
    const window = .42+.5*Math.cos(angle)+.08*Math.cos(2*angle);
    return Math.sin(Math.PI*offset)/(Math.PI*offset)*window;
  });
  const sum = taps.reduce((total,tap) => total+tap,0);
  return Float64Array.from(taps,tap => tap/sum);
});

export async function measureRenderedMix(buffer,signal) {
  let peak = 0, peakTime = 0, clipped = 0;
  let intersamplePeak = 0, intersampleTime = 0;
  const incidents = [];
  const channels = Array.from({length:buffer.numberOfChannels},(_,index) => buffer.getChannelData(index));
  let lastIncident = -Infinity;
  for (let frame = 0; frame < buffer.length; frame++) {
    if (frame % 16384 === 0) {
      if (frame) await new Promise(resolve => setTimeout(resolve,0));
      signal?.throwIfAborted();
    }
    let amplitude = 0;
    const start = frame-radius+1;
    const first = Math.max(0,-start);
    const end = Math.min(radius*2,buffer.length-start);
    for (const samples of channels) {
      amplitude = Math.max(amplitude,Math.abs(samples[frame]));
      for (let phase = 0; phase < phases.length; phase++) {
        const taps = phases[phase];
        let value = 0;
        for (let tap = first; tap < end; tap++) value += samples[start+tap]*taps[tap];
        const magnitude = Math.abs(value);
        if (magnitude > intersamplePeak) {
          intersamplePeak = magnitude;
          intersampleTime = (frame+(phase+1)/oversample)/buffer.sampleRate;
        }
      }
    }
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
  const interpolated = intersamplePeak > peak;
  return {peak,peakTime,clipped,incidents,truePeak:interpolated ? intersamplePeak : peak,
    truePeakTime:interpolated ? intersampleTime : peakTime};
}
