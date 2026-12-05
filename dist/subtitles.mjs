const timestamp = /^(?:(\d+):)?([0-5]?\d):([0-5]\d)[,.](\d{1,3})$/;

function seconds(value) {
  const match = value.match(timestamp);
  if (!match) return NaN;
  return Number(match[1] || 0)*3600 + Number(match[2])*60 +
    Number(match[3]) + Number(match[4].padEnd(3,'0'))/1000;
}

export function readSrt(source) {
  const cues = [];
  let skipped = 0;
  for (const block of source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n[ \t]*\n+/)) {
    if (!block.trim()) continue;
    const lines = block.split('\n');
    if (/^\s*\d+\s*$/.test(lines[0])) lines.shift();
    const timing = lines.shift()?.trim().match(/^(\S+)\s+-->\s+(\S+)(?:\s.*)?$/);
    const start = timing ? seconds(timing[1]) : NaN;
    const end = timing ? seconds(timing[2]) : NaN;
    const text = lines.join('\n').replace(/<\/?(?:b|i|u)>/gi,'').trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) {
      skipped++;
      continue;
    }
    cues.push({start,end,text});
  }
  return {cues:cues.sort((a,b) => a.start-b.start),skipped};
}

function clock(time,separator) {
  const ms = Math.round(time*1000);
  const parts = [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60];
  return parts.map(value => String(value).padStart(2,'0')).join(':') + separator + String(ms%1000).padStart(3,'0');
}

export function subtitleFile(cues,format,duration) {
  const limit = duration > 0 ? duration : Infinity;
  const entries = cues.filter(cue => cue.text.trim() && Math.round(cue.start*1000) < Math.round(Math.min(cue.end,limit)*1000))
    .sort((a,b) => a.start-b.start);
  const web = format === 'vtt';
  return {
    count:entries.length,
    content:(web ? 'WEBVTT\n\n' : '') + entries.map((cue,index) => {
      const divider = web ? '.' : ',';
      let text = cue.text.trim().replace(/\n[ \t]*\n+/g,'\n');
      if (web) text = text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      return (web ? '' : (index+1)+'\n') + clock(cue.start,divider) + ' --> ' +
        clock(Math.min(cue.end,limit),divider) + '\n' + text;
    }).join('\n\n') + '\n'
  };
}

export function subtitlesAt(cues,time) {
  return cues.filter(cue => cue.start <= time && time < cue.end && cue.text.trim())
    .sort((a,b) => a.start-b.start).map(cue => cue.text.trim()).join('\n');
}
