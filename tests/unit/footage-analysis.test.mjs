import {expect,it} from 'vitest';
import {analysisWidth,analysisHeight,analyzeFrames,hashDistance} from '../../dist/project/footage-analysis.mjs';
import {motionAt,motionSuggestions,validMotionAssist} from '../../dist/project/motion-assist.mjs';

function sample(time,shift) {
  const pixels = new Uint8ClampedArray(analysisWidth*analysisHeight*4);
  for (let y = 0; y < analysisHeight; y++) for (let x = 0; x < analysisWidth; x++) {
    const offset = (x+y*analysisWidth)*4;
    const tone = x >= 33+shift && x < 53+shift && y >= 8 && y < 25 ? ((x+y-shift)%3+1)*80 : 10;
    pixels.set([tone,tone,tone,255],offset);
  }
  return {time,pixels};
}

it('estimates exposure, focus, similar frames and bounded camera displacement',() => {
  const analysis = analyzeFrames([sample(0,0),sample(.125,2),sample(.25,3)]);
  expect(analysis.frames[0].dark).toBeGreaterThan(.8);
  expect(analysis.mood).toEqual(['low light','neutral palette']);
  expect(analysis.frames[0].focus[0]).toBeGreaterThan(.6);
  expect(hashDistance(analysis.frames[0].hash,analysis.frames[1].hash)).toBeLessThan(10);
  expect(analysis.frames[1].motion).toMatchObject({x:2/analysisWidth,y:0,residual:0});
  const assist = motionSuggestions(analysis.frames,'stabilize');
  expect(validMotionAssist(assist,1)).toBe(true);
  expect(motionAt(assist,.1).x).toBeLessThan(0);
});
