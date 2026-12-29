import {expect,it} from 'vitest';
import {profileClipAudio} from '../../dist/project/quiet-audio.mjs';

it('maps sustained quiet across channels and trims to the clip source interval',async () => {
  const left = new Float32Array(2400).fill(.1);
  const right = left.slice();
  left.fill(0,400,2000);
  right.fill(0,600,1800);
  const buffer = {sampleRate:1000,numberOfChannels:2,getChannelData:index => [left,right][index]};
  const {ranges:[[start,end]],peaks,volume} = await profileClipAudio(buffer,{sourceStart:.2,length:1,rate:2});
  expect(start).toBeCloseTo(.28);
  expect(end).toBeCloseTo(.72);
  expect(Math.max(...peaks)).toBeCloseTo(.1);
  expect(volume).toBeGreaterThan(100);
  await expect(profileClipAudio(buffer,{sourceStart:.2,length:1,rate:2,signal:AbortSignal.abort()}))
    .rejects.toMatchObject({name:'AbortError'});
});
