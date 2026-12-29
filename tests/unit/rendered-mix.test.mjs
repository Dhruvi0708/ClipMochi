import {expect,it} from 'vitest';
import {measureRenderedMix} from '../../dist/project/rendered-mix-peaks.mjs';

it('reports post-mix sample peaks and counts full-scale frames across channels once',async () => {
  const channels = [[0,1,.1,0,0,1.1,0],[-.8,-1,0,0,0,-1.25,0]];
  const buffer = {numberOfChannels:2,length:7,sampleRate:10,getChannelData:index => channels[index]};
  expect(await measureRenderedMix(buffer)).toEqual({peak:1.25,peakTime:.5,clipped:2,incidents:[.1,.5]});
  await expect(measureRenderedMix(buffer,AbortSignal.abort())).rejects.toMatchObject({name:'AbortError'});
});
