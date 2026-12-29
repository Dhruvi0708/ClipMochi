const windowSeconds = .025;
const minimumRange = .4;
const edgePadding = .08;

export async function profileClipAudio(buffer,{sourceStart,length,rate,signal,threshold = -48}) {
  const {sampleRate,numberOfChannels} = buffer;
  const channels = Array.from({length:numberOfChannels},(_,index) => buffer.getChannelData(index));
  const first = Math.floor(sourceStart*sampleRate);
  const step = Math.max(1,Math.round(windowSeconds*rate*sampleRate));
  const end = Math.min(channels[0].length,Math.floor((sourceStart+length*rate)*sampleRate));
  const maxPower = 10**(threshold/10);
  const timeAt = sample => (sample-first)/(sampleRate*rate);
  const ranges = [];
  const peaks = new Float32Array(96);
  let totalEnergy = 0;
  let peak = 0;
  let peakTime = 0;
  let quietStart;
  function close(at) {
    if (quietStart === undefined) return;
    const start = timeAt(quietStart)+(quietStart === first ? 0 : edgePadding);
    const stop = timeAt(at)-(at === end ? 0 : edgePadding);
    if (stop-start >= minimumRange) ranges.push([start,stop]);
    quietStart = undefined;
  }
  for (let offset = first,window = 0; offset < end; offset += step,window++) {
    if (window % 300 === 0) {
      signal?.throwIfAborted();
      if (window) await new Promise(resolve => setTimeout(resolve,0));
    }
    const limit = Math.min(end,offset+step);
    let windowEnergy = 0, windowPeak = 0;
    for (const samples of channels) {
      let energy = 0;
      for (let index = offset; index < limit; index++) {
        const value = samples[index];
        energy += value*value;
        const amplitude = Math.abs(value);
        windowPeak = Math.max(windowPeak,amplitude);
        if (amplitude > peak) {
          peak = amplitude;
          peakTime = timeAt(index);
        }
      }
      windowEnergy = Math.max(windowEnergy,energy);
    }
    totalEnergy += windowEnergy;
    const bin = Math.min(peaks.length-1,Math.floor(peaks.length*timeAt(offset)/length));
    peaks[bin] = Math.max(peaks[bin],windowPeak);
    if (windowEnergy/(limit-offset) <= maxPower) quietStart ??= offset;
    else close(offset);
  }
  close(end);
  signal?.throwIfAborted();
  const rms = Math.sqrt(totalEnergy/Math.max(1,end-first));
  const volume = rms > .004 ? Math.max(1,Math.round(100*Math.min(2,.1/rms,.95/peak))) : undefined;
  return {ranges,peaks,volume,rms,peak,peakTime};
}
