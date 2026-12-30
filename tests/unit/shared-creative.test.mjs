import {expect,it} from 'vitest';
import {editingPreferences} from '../../dist/project/editor-preferences.mjs';
import {referenceStyle} from '../../dist/project/reference-style.mjs';
import {socialCopy} from '../../dist/social-kit.mjs';

it('learns only during opt-in and deletes local preferences when requested',() => {
  const data = new Map();
  const storage = () => ({getItem:key => data.get(key),setItem:(key,value) => data.set(key,value),removeItem:key => data.delete(key)});
  const profile = editingPreferences(storage);
  profile.learn('cinematic','square');
  expect(data.size).toBe(0);
  profile.enable(true);
  profile.learn('cinematic','square');
  expect(editingPreferences(storage).get()).toEqual({enabled:true,style:'cinematic',ratio:'square'});
  profile.reset();
  expect(data.size).toBe(0);
});

it('uses measured reference pacing and generates bounded local copy',() => {
  expect(referenceStyle({frames:[{brightness:.1},{brightness:.4},{brightness:.6}],scenes:[2,4]}))
    .toEqual({pacing:2,brightness:97,contrast:101});
  expect(referenceStyle({frames:[{brightness:.4}],scenes:[]}).pacing).toBeUndefined();
  expect(socialCopy('  Short   film ','reel','First scene')).toMatchObject({
    profile:{ratio:'tall',seconds:30},headline:'Short film',description:'First scene'
  });
});

it('distinguishes a sampled dark dip from repeated abrupt changes and declines sparse estimates',() => {
  const frames = [.55,.5,.2,.04,.05,.22,.5,.4,.3,.4].map((brightness,index) => ({
    time:index/8,brightness,dark:brightness < .06 ? 1 : 0,motion:{residual:[3,5].includes(index) ? .3 : 0}
  }));
  expect(referenceStyle({frames,scenes:[]}).transition).toMatchObject({mode:'fade',count:1});
  const cuts = frames.map((frame,index) => ({...frame,dark:0,motion:{residual:[2,7].includes(index) ? .3 : 0}}));
  expect(referenceStyle({frames:cuts,scenes:[]}).transition).toMatchObject({mode:'cut',count:2});
  expect(referenceStyle({frames:cuts.filter((_,index) => index%2 === 0),scenes:[]}).transition).toBeUndefined();
});
