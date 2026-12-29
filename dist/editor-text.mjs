const defaultFont = 'system';
const fonts = {system:'sans-serif',serif:'Georgia, serif',mono:'monospace'};
const common = [
  ['font','Font','select',defaultFont,[['system','Sans serif'],['serif','Serif'],['mono','Monospace']]],
  ['size','Size','select','medium',[['small','Small'],['medium','Medium'],['large','Large']]],
  ['color','Text color','color','#ffffff']
];
const titleFields = [
  ...common,
  ['position','Position','select','auto',[['auto','Automatic'],['top','Top'],['center','Center'],['bottom','Bottom']]],
  ['animation','Animation','select','none',[['none','None'],['fade','Fade in'],['rise','Rise in']]]
];
const subtitleFields = [
  ...common,
  ['background','Background','select','dark',[['dark','Dark box'],['outline','Text outline']]],
  ['animation','Subtitle animation','select','none',[['none','None'],['fade','Fade in'],['rise','Rise in'],
    ['karaoke','Karaoke (file timing or estimate, Latin text)']]],
  ['keywords','Highlight words (Latin text)','text',''],
  ['accent','Highlight color','color','#ffcf71']
];
const scales = {small:.8,medium:1,large:1.25};

export function textStyleControls(style,onChange,isTitle) {
  const section = document.createElement('details');
  section.className = 'shot-appearance';
  const summary = document.createElement('summary');
  summary.textContent = isTitle ? 'Title style' : 'Subtitle style';
  const fields = document.createElement('div');
  fields.className = 'appearance-fields';
  for (const [key,description,type,initial,options] of isTitle ? titleFields : subtitleFields) {
    const label = document.createElement('label');
    label.textContent = description;
    const input = document.createElement(type === 'select' ? 'select' : 'input');
    if (options) {
      for (const [value,text] of options) input.add(new Option(text,value));
    } else {
      input.type = type;
      if (key === 'keywords') input.maxLength = 160;
    }
    input.value = style?.[key] ?? initial;
    input.addEventListener('change',() => onChange(key,input.value));
    label.append(input);
    fields.append(label);
  }
  section.append(summary,fields);
  return section;
}

function fontStyle(style,size) {
  return '600 ' + size + 'px ' + (fonts[style.font] ?? fonts[defaultFont]);
}

function layoutSubtitles(context,text,style,width,height) {
  const max = width*.84;
  let size = Math.round(Math.min(width,height)*.047*(scales[style.size] ?? 1));
  let lines;
  do {
    context.font = fontStyle(style,size);
    lines = text.split('\n').flatMap(paragraph => {
      const result = [];
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        const next = line ? line + ' ' + word : word;
        if (line && context.measureText(next).width > max) {
          result.push(line);
          line = word;
        } else {
          line = next;
        }
      }
      return [...result,line];
    });
    if (lines.length * size * 1.2 <= height*.42 || size <= 9) break;
    size = Math.max(9,Math.floor(size*.87));
  } while (size > 0);
  const contentWidth = lines.reduce((widest,line) => Math.max(widest,Math.min(max,context.measureText(line).width)),0);
  return {text,style,width,height,max,lines,size,contentWidth};
}

let subtitleLayout;
export function drawSubtitles(context,text,style,timing) {
  if (!text) return;
  const {width,height} = context.canvas;
  if (subtitleLayout?.text !== text || subtitleLayout.style !== style ||
      subtitleLayout.width !== width || subtitleLayout.height !== height) {
    subtitleLayout = layoutSubtitles(context,text,style,width,height);
  }
  const {max,lines,size,contentWidth} = subtitleLayout;
  const lineHeight = size*1.24;
  const top = height*.94-lines.length*lineHeight;
  const margin = size*.36;
  context.save();
  const progress = Math.min(1,Math.max(0,(timing?.elapsed ?? 0)/.24));
  if (style.animation === 'rise' || style.animation === 'fade') context.globalAlpha *= progress;
  if (style.animation === 'rise') context.translate(0,(1-progress)*size*.6);
  context.font = fontStyle(style,size);
  if (style.background !== 'outline') {
    context.fillStyle = '#1e172ce8';
    context.fillRect((width-contentWidth)/2-margin,top-margin,contentWidth+margin*2,lineHeight*lines.length+margin*2);
  }
  context.fillStyle = style.color ?? '#fff';
  context.textAlign = 'center';
  context.strokeStyle = '#18131f';
  context.lineWidth = Math.max(2,size*.14);
  context.lineJoin = 'round';
  const keywords = new Set((typeof style.keywords === 'string' ? style.keywords : '').toLowerCase().split(/[,\s]+/).filter(Boolean));
  const karaoke = style.animation === 'karaoke' && timing && /^[\x20-\x7e\n]*$/.test(text);
  const activeWord = karaoke ? timing.suppliedWord ?? Math.floor(timing.fraction*(text.match(/\b[\w'-]+\b/g)?.length ?? 0)) : -1;
  let wordIndex = 0;
  lines.forEach((line,index) => {
    const y = top+size+index*lineHeight;
    if (style.background === 'outline') context.strokeText(line,width/2,y,max);
    context.fillText(line,width/2,y,max);
    if (!(keywords.size || karaoke) || !/^[\x20-\x7e]*$/.test(line)) return;
    const measured = context.measureText(line).width;
    const scale = measured > max ? max/measured : 1;
    context.save();
    context.translate((width-measured*scale)/2,y);
    context.scale(scale,1);
    context.textAlign = 'left';
    context.fillStyle = style.accent ?? '#ffcf71';
    for (const match of line.matchAll(/\b[\w'-]+\b/g)) {
      if (keywords.has(match[0].toLowerCase()) || wordIndex === activeWord) {
        context.fillText(match[0],context.measureText(line.slice(0,match.index)).width,0);
      }
      wordIndex++;
    }
    context.restore();
  });
  context.restore();
}

export function drawTitle(context,shot,offset,hasSubtitle,opacity) {
  if (!shot.caption) return;
  const {width,height} = context.canvas;
  const style = shot.titleStyle ?? {};
  const size = Math.round(Math.min(width,height)*.055*(scales[style.size] ?? 1));
  const position = {top:.20,center:.50,bottom:hasSubtitle ? .67 : .84}[style.position] ?? (hasSubtitle ? .20 : .84);
  const progress = style.animation && style.animation !== 'none' ?
    Math.max(0,Math.min(1,offset/Math.min(.45,shot.length/2))) : 1;
  const y = height*position + (style.animation === 'rise' ? (1-progress)*size*.8 : 0);
  context.save();
  context.globalAlpha = opacity*progress;
  context.font = fontStyle(style,size);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const textWidth = Math.min(width*.9,context.measureText(shot.caption).width);
  const padding = size*.38;
  context.fillStyle = '#201a2cde';
  context.fillRect((width-textWidth)/2-padding,y-size*.72,textWidth+2*padding,size*1.44);
  context.fillStyle = style.color ?? '#fff';
  context.fillText(shot.caption,width/2,y,width*.9);
  context.restore();
}
