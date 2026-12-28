import {describe,expect,it} from 'vitest';
import {compileGrade,parseGradeLut,validGrade} from '../../dist/project/color-grade.mjs';

describe('color grading',() => {
  it('combines exposure and channel curves without changing alpha',() => {
    const grade = {exposure:-1,curves:{red:[[0,0],[.5,.75],[1,1]]}};
    expect(validGrade(grade)).toBe(true);
    const pixels = new Uint8ClampedArray([255,128,64,128,255,128,64,0]);
    compileGrade(grade)(pixels);
    expect(Array.from(pixels)).toEqual([191,64,32,128,255,128,64,0]);
    expect(validGrade({curves:{red:[[0,0],[0,1],[1,1]]}})).toBe(false);
    expect(validGrade({wheels:{shadows:'red'}})).toBe(false);
  });

  it('validates a bounded .cube LUT and interpolates red-fastest samples',() => {
    const source = 'LUT_3D_SIZE 2\n0 0 0\n0 0 1\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1';
    const lut = parseGradeLut(source);
    const pixels = new Uint8ClampedArray([17,120,210,98]);
    compileGrade({lut})(pixels);
    expect(Array.from(pixels)).toEqual([210,120,17,98]);
    expect(() => parseGradeLut(source.replace('SIZE 2','SIZE 33'))).toThrow(/17/);
    expect(() => parseGradeLut(source+'\n0 0 0')).toThrow(/unsupported/);
  });
});
