const windowSeconds = .025;
const minimumRange = .4;
const edgePadding = .08;

export async function quietAudioRanges(buffer,{sourceStart,length,rate,signal,threshold = -48}) {
  const {sampleRate,numberOfChannels} = buffer;
  const channels = Array.from({length:numberOfChannels},(_,index) => buffer.getChannelData(index));
  const first = Math.floor(sourceStart*sampleRate);
  const step = Math.max(1,Math.round(windowSeconds*rate*sampleRate));
  const end = Math.min(channels[0].length,Math.floor((sourceStart+length*rate)*sampleRate));
  const maxPower = 10**(threshold/10);
  const timeAt = sample => (sample-first)/(sampleRate*rate);
  const ranges = [];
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
    let quiet = true;
    for (const samples of channels) {
      let energy = 0;
      for (let index = offset; index < limit; index++) energy += samples[index]**2;
      if (energy/(limit-offset) > maxPower) {
        quiet = false;
        break;
      }
    }
    if (quiet) quietStart ??= offset;
    else close(offset);
  }
  close(end);
  signal?.throwIfAborted();
  return ranges;
}
