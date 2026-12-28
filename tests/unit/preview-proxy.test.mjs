import {describe,expect,it,vi} from 'vitest';
import {createFrameCache,previewResolution,proxyDimensions,proxyFrameIndex,proxyKey,proxySampling} from '../../dist/preview-proxy.mjs';

describe('preview media',() => {
  const asset = {id:'clip',file:{name:'clip.webm',size:42,type:'video/webm',lastModified:17},
    width:1280,height:720,duration:15};

  it('chooses preview quality from the mode, footage and timeline load',() => {
    expect(previewResolution('original',asset,{reverse:true},3,2)).toBe(0);
    expect(previewResolution('balanced',asset,{},3,2)).toBe(540);
    expect(previewResolution('performance',asset,{},1,12)).toBe(360);
    expect(previewResolution('auto',asset,{},2,12)).toBe(360);
    const small = {...asset,width:640,height:360};
    expect(previewResolution('auto',small,{},1,12)).toBe(0);
    expect(previewResolution('auto',small,{speedCurve:{}},1,12)).toBe(540);
    expect(previewResolution('auto',small,{reverse:true},1,12)).toBe(540);
  });

  it('preserves orientation, bounds dimensions and maps exact sample intervals',() => {
    expect(proxyDimensions(1920,1080,360)).toEqual([640,360]);
    expect(proxyDimensions(1080,1920,540)).toEqual([540,960]);
    expect(proxyDimensions(3840,1080,360)).toEqual([720,203]);
    const proxy = {fps:15,frames:Array(30)};
    expect([-.1,0,1/15,1.01,2.1].map(time => proxyFrameIndex(proxy,time))).toEqual([0,0,1,15,29]);
  });

  it('samples longer videos without increasing the profile frame budget',() => {
    expect(proxySampling(2,540)).toEqual({count:48,fps:24});
    expect(proxySampling(300,360)).toEqual({count:900,fps:3});
    expect(proxySampling(180,540)).toEqual({count:1440,fps:8});
    expect(proxyFrameIndex({fps:3,frames:Array(900)},299.8)).toBe(899);
    expect(() => proxySampling(301,360)).toThrow(/five minutes/);
  });

  it('invalidates identity when media changes and isolates projects and quality tiers',() => {
    const key = proxyKey('project',asset,360);
    expect(proxyKey('duplicate',asset,360)).not.toBe(key);
    expect(proxyKey('project',asset,540)).not.toBe(key);
    expect(proxyKey('project',{...asset,file:{...asset.file,lastModified:18}},360)).not.toBe(key);
  });

  it('evicts least recently used frames and releases their resources',() => {
    const canvas = {width:2,height:2};
    const bitmap = {width:2,height:2,close:vi.fn()};
    const last = {width:2,height:2,close:vi.fn()};
    const cache = createFrameCache(32);
    cache.put('canvas',canvas);
    cache.put('bitmap',bitmap);
    expect(cache.get('canvas')).toBe(canvas);
    cache.put('last',last);
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(cache.get('bitmap')).toBeUndefined();
    expect(cache.bytes).toBe(32);
    cache.clear();
    expect(canvas.width).toBe(0);
    expect(last.close).toHaveBeenCalledOnce();
    expect(cache.bytes).toBe(0);
  });
});
