import {expect,it} from 'vitest';
import {proposeMiloOperation,rankBroll} from '../../dist/project/milo-operations.mjs';
import {jpegCapture,memorySequence} from '../../dist/project/memory-sequence.mjs';

it('converts supported phrases into clip-scoped operations only',() => {
  const selection = {track:{id:'row',locked:false},clip:{id:'video',kind:'video'},playhead:3};
  expect(proposeMiloOperation('Move selected clip to 1.5 seconds.',selection)).toEqual({
    type:'move',trackId:'row',clipId:'video',target:'row',start:1.5
  });
  expect(proposeMiloOperation('split selected clip',selection)).toMatchObject({type:'split',time:3});
  expect(proposeMiloOperation('Move it to 2 seconds',selection)).toMatchObject({type:'move',clipId:'video',start:2});
  expect(() => proposeMiloOperation('run a script',selection)).toThrow(/Try/);
  expect(() => proposeMiloOperation('reverse selected clip',{...selection,clip:{kind:'photo'}})).toThrow(/video/);
});

it('ranks B-roll with actual cue overlap and avoids repeating a source',() => {
  const shots = ['garden','train','trees'].map(id => ({id,file:{name:id+'.png'}}));
  expect(rankBroll('The garden train',shots,new Set(['garden'])).map(match => match.asset.id)).toEqual(['train']);
  expect(rankBroll('piano',shots,new Set())).toEqual([]);
  const tags = id => id === 'trees' ? ['a vehicle'] : [];
  expect(rankBroll('A vehicle passing',shots,new Set(),tags)[0]).toMatchObject({asset:{id:'trees'},tagOnly:true});
  expect(rankBroll('The trees beside a vehicle',shots,new Set(),tags)[0]).toMatchObject({asset:{id:'trees'},tagOnly:false});
});

it('reads little-endian JPEG capture metadata and labels chronology estimates',async () => {
  const bytes = new Uint8Array(64);
  const view = new DataView(bytes.buffer);
  view.setUint16(0,0xffd8);
  view.setUint16(2,0xffe1);
  view.setUint16(4,58);
  bytes.set([69,120,105,102,0,0,73,73],6);
  view.setUint16(14,42,true);
  view.setUint32(16,8,true);
  view.setUint16(20,1,true);
  view.setUint16(22,0x0132,true);
  view.setUint16(24,2,true);
  view.setUint32(26,20,true);
  view.setUint32(30,26,true);
  bytes.set(new TextEncoder().encode('2022:01:02 03:04:05'),38);
  const captured = jpegCapture(bytes.buffer);
  expect(captured).toMatchObject({time:Date.UTC(2022,0,2,3,4,5),source:'EXIF file timestamp'});
  const earlier = {id:'first',file:new File(['video'],'video.webm',{lastModified:Date.UTC(2022,0,1)})};
  const later = {id:'photo',isPhoto:true,file:new File([bytes],'photo.jpg',{type:'image/jpeg'})};
  const order = await memorySequence([later,earlier]);
  expect(order.map(item => [item.asset.id,item.chapter,item.source])).toEqual([
    ['first',1,'file modification estimate'],['photo',2,'EXIF file timestamp']
  ]);
});
