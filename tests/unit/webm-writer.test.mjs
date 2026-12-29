import {expect,it} from 'vitest';
import {createWebmWriter} from '../../dist/webm-writer.mjs';

const options = {width:640,height:360,fps:30,duration:2,maxBytes:6};
const frame = (timestamp,type = 'delta') => ({
  timestamp,type,byteLength:3,copyTo:buffer => buffer.set([1,2,3])
});

it('packs monotonically timestamped frames with a bounded payload',async () => {
  const writer = createWebmWriter(options);
  expect(() => writer.append(frame(0))).toThrow(/invalid/);
  writer.append(frame(0,'key'));
  writer.append(frame(33333));
  const file = writer.finish(2);
  expect(file.type).toBe('video/webm');
  expect(new Uint8Array(await file.arrayBuffer()).slice(0,4)).toEqual(Uint8Array.of(0x1a,0x45,0xdf,0xa3));
  expect(() => createWebmWriter(options).finish(2)).toThrow(/every requested frame/);
  const limited = createWebmWriter(options);
  limited.append(frame(0,'key'));
  limited.append(frame(33333));
  expect(() => limited.append(frame(66667))).toThrow(/memory limit/);
});
