export async function renderAudioMix(shots,media,music,levels) {
  const sampleRate = 44100;
  const duration = shots.reduce((time,shot) => time+shot.length,0);
  const graph = new OfflineAudioContext(2,Math.ceil(duration*sampleRate),sampleRate);
  const assets = new Map(media.map(item => [item.id,item]));
  const buffers = new Map();
  let sources = 0;
  let skipped = 0;
  let at = 0;
  async function decode(file) {
    try { return await graph.decodeAudioData(await file.arrayBuffer()); }
    catch { return null; }
  }
  for (const shot of shots) {
    const start = at;
    at += shot.length;
    const asset = assets.get(shot.id);
    if (asset.isPhoto || !levels.clip) continue;
    if (!buffers.has(asset.id)) buffers.set(asset.id,await decode(asset.file));
    const buffer = buffers.get(asset.id);
    if (!buffer) {
      skipped++;
      continue;
    }
    if (shot.start >= buffer.duration) continue;
    const source = graph.createBufferSource();
    source.buffer = buffer;
    const gain = graph.createGain();
    gain.gain.value = levels.clip;
    source.connect(gain).connect(graph.destination);
    source.start(start,shot.start,Math.min(shot.length,buffer.duration-shot.start));
    sources++;
  }
  if (music && levels.music) {
    const buffer = await decode(music);
    if (!buffer) throw new Error('Could not decode the background music.');
    const source = graph.createBufferSource();
    const gain = graph.createGain();
    source.buffer = buffer;
    source.loop = true;
    if (levels.fade) {
      const edge = Math.min(duration/2,1);
      gain.gain.setValueAtTime(0,0);
      gain.gain.linearRampToValueAtTime(levels.music,edge);
      gain.gain.setValueAtTime(levels.music,duration-edge);
      gain.gain.linearRampToValueAtTime(0,duration);
    } else {
      gain.gain.value = levels.music;
    }
    source.connect(gain).connect(graph.destination);
    source.start(0);
    sources++;
  }
  if (!sources) throw new Error('No readable audio in the cut. Add music or unmute a video clip.');
  return {file:encodeWave(await graph.startRendering()),skipped};
}

export function encodeWave(buffer) {
  const channels = Array.from({length:buffer.numberOfChannels},(_,index) => buffer.getChannelData(index));
  const bytes = buffer.length*channels.length*2;
  const wave = new DataView(new ArrayBuffer(44+bytes));
  const word = (at,text) => Array.from(text).forEach((character,index) => wave.setUint8(at+index,character.charCodeAt(0)));
  word(0,'RIFF');
  wave.setUint32(4,bytes+36,true);
  word(8,'WAVE');
  word(12,'fmt ');
  wave.setUint32(16,16,true);
  wave.setUint16(20,1,true);
  wave.setUint16(22,channels.length,true);
  wave.setUint32(24,buffer.sampleRate,true);
  wave.setUint32(28,buffer.sampleRate*channels.length*2,true);
  wave.setUint16(32,channels.length*2,true);
  wave.setUint16(34,16,true);
  word(36,'data');
  wave.setUint32(40,bytes,true);
  let at = 44;
  for (let sample = 0; sample < buffer.length; sample++) {
    for (const channel of channels) {
      const value = Math.max(-1,Math.min(1,channel[sample]));
      wave.setInt16(at,value*(value < 0 ? 32768 : 32767),true);
      at += 2;
    }
  }
  return new Blob([wave],{type:'audio/wav'});
}
