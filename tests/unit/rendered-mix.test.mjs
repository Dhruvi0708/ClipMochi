import {expect,it} from 'vitest';
import {measureRenderedMix} from '../../dist/project/rendered-mix-peaks.mjs';

it('reports post-mix sample peaks and counts full-scale frames across channels once',async () => {
  const channels = [[0,1,.1,0,0,1.1,0],[-.8,-1,0,0,0,-1.25,0]];
  const buffer = {numberOfChannels:2,length:7,sampleRate:10,getChannelData:index => channels[index]};
  expect(await measureRenderedMix(buffer)).toMatchObject({peak:1.25,peakTime:.5,clipped:2,incidents:[.1,.5]});
  await expect(measureRenderedMix(buffer,AbortSignal.abort())).rejects.toMatchObject({name:'AbortError'});
});

it('finds an intersample overload in a signal whose stored samples stay below full scale',async () => {
  const length = 256;
  const samples = Float32Array.from({length},(_,frame) => {
    const fade = Math.min(1,frame/32,(length-1-frame)/32);
    return fade*.8*Math.SQRT2*Math.sin(Math.PI*(.25+frame/2));
  });
  const buffer = {numberOfChannels:2,length,sampleRate:48000,getChannelData:channel => channel ? samples : new Float32Array(length)};
  const result = await measureRenderedMix(buffer);
  expect(result.peak).toBeCloseTo(.8,5);
  expect(result.clipped).toBe(0);
  expect(result.truePeak).toBeCloseTo(.8*Math.SQRT2,2);
  expect(result.truePeakTime*buffer.sampleRate % 1).toBeCloseTo(.5,4);
});
