import {expect,it} from 'vitest';
import {timedWordCues} from '../../dist/speech-captions.mjs';
import {roughPlan,replaceShotSource} from '../../dist/creative-cuts.mjs';
import {fadeThroughBlack,renderDimensions,supportedFormats} from '../../dist/export-settings.mjs';
import {reviseCut} from '../../dist/cut-review.mjs';
import {shotRate,sourceTime,animatedFraming} from '../../dist/shot-timing.mjs';

it('groups model-aligned words into cues and keeps text when word starts are ambiguous',() => {
  const chunks = [
    {text:' Calm',timestamp:[0,.4]}, {text:' mornings.',timestamp:[.4,.8]},
    {text:' A',timestamp:[1,1.3]}, {text:' quiet',timestamp:[1,1.5]}, {text:' evening',timestamp:[1.5,2.2]}
  ];
  expect(timedWordCues(chunks,2)).toEqual([
    {start:0,end:.8,text:'Calm mornings.',wordTiming:[0,.4],generated:true},
    {start:1,end:2,text:'A quiet evening',generated:true}
  ]);
});
import {transitionDuration} from '../../dist/shot-transitions.mjs';
import {readCaptions,readSrt,subtitleFile,subtitleTiming} from '../../dist/subtitles.mjs';
import {translatedCues} from '../../dist/caption-translation.mjs';

it('round-trips supplied word timing and uses the time from the source cue',() => {
  const {cues} = readCaptions('WEBVTT\n\n00:00.100 --> 00:01.500\nHello <00:00.700>world');
  expect(cues).toEqual([{start:.1,end:1.5,text:'Hello world',wordTiming:[.1,.7]}]);
  expect(subtitleTiming(cues,.6).suppliedWord).toBe(0);
  expect(subtitleTiming(cues,.8).suppliedWord).toBe(1);
  expect(subtitleFile(cues,'vtt',2).content).toContain('<00:00:00.700>world');
  expect(subtitleFile(cues,'srt',2).content).not.toContain('<00:');
});

it('preserves cue boundaries through translation and drops obsolete word timings',async () => {
  const cues = [{start:.1,end:1.5,text:'Hello world',wordTiming:[.1,.7]}];
  const signal = new AbortController().signal;
  expect(await translatedCues(cues,async text => text.toUpperCase(),signal)).toEqual([
    {start:.1,end:1.5,text:'HELLO WORLD'}
  ]);
  await expect(translatedCues(cues,async () => '',signal)).rejects.toThrow(/empty/);
  await expect(translatedCues(cues,async () => '',AbortSignal.abort())).rejects.toMatchObject({name:'AbortError'});
});

it('imports WebVTT cue IDs, labels and safe subtitle text',() => {
  const source = '\uFEFFWEBVTT demo\nKind: captions\n \nNOTE demo\nignored\n\nline-one\n' +
    '00:00.250 --> 00:02.250 align:start\n<v Milo>Hi &amp; welcome &lt;back&gt;</v>\n';
  const {cues,skipped} = readCaptions(source);
  expect(skipped).toBe(0);
  expect(cues).toEqual([{start:.25,end:2.25,text:'Hi & welcome <back>'}]);
  expect(subtitleTiming(cues,1.25)).toEqual({elapsed:1,fraction:.5});
  expect(subtitleTiming(cues,2.25)).toBeUndefined();
});

it('uses correct source time and continuous photo framing when splitting',() => {
  expect(shotRate({})).toBe(1);
  expect(sourceTime({start:2,rate:.5},3)).toBe(3.5);
  const base = {photoMotion:'pan',length:2};
  expect(animatedFraming({...base,length:1,motionEnd:.5},1))
    .toEqual(animatedFraming({...base,length:1,motionStart:.5},0));
});

it('bounds short transitions and caps fades',() => {
  expect(transitionDuration('wipe',{length:.2},{length:.4})).toBe(.1);
  expect(transitionDuration('dissolve',undefined,{length:1})).toBe(0);
  expect(fadeThroughBlack(0,1)).toBe(0);
  expect(fadeThroughBlack(.5,1)).toBe(1);
});

it('sizes ratio-aware exports and skips unsupported codecs',() => {
  expect(renderDimensions('wide',720)).toEqual([1280,720]);
  expect(renderDimensions('tall',720)).toEqual([720,1280]);
  const formats = supportedFormats({isTypeSupported:mime => mime.startsWith('video/webm')});
  expect([...formats.keys()]).toEqual(['webm']);
  expect(supportedFormats({isTypeSupported:() => true},false).get('webm')).toBe('video/webm;codecs=vp8');
});

it('does not remove starred footage while planning and preserves replacement duration',() => {
  const items = Array.from({length:5},(_,i) => ({id:String(i),pinned:i === 0,score:i,file:{lastModified:i},
    duration:8,highlight:4,isPhoto:false}));
  expect(roughPlan(items,{prompt:'highlights',seconds:3}).map(shot => shot.id)).toContain('0');
  expect(replaceShotSource({id:'0',length:2,rate:2,caption:'Title'},items[1]))
    .toMatchObject({id:'1',length:2,rate:2,caption:'Title'});
  expect(() => reviseCut('remove shot 1',[{id:'0',length:2}],new Map([['0',items[0]]])))
    .toThrow(/Unstar/);
});

it('reads SRT and exports cues clipped to film length',() => {
  const {cues} = readSrt('1\n00:00:00,500 --> 00:00:03,000\nHello\n');
  const {content,count} = subtitleFile(cues,'vtt',2);
  expect(count).toBe(1);
  expect(content).toContain('00:00:00.500 --> 00:00:02.000');
});
