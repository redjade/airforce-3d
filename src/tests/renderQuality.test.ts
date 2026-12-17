import { expect, it } from 'vitest';
import { drawingRatio } from '../engine/renderQuality';

it('태블릿 회전과 화질 변경 시 렌더링 픽셀 예산을 지킨다', () => {
  for (const [w,h] of [[1366,1024],[1024,1366],[1920,1200],[844,390]]) {
    const light = drawingRatio(w,h,3,true,true);
    const high = drawingRatio(w,h,3,true,false);
    expect(light).toBeLessThanOrEqual(1);
    expect(light).toBeLessThan(high);
    expect(Math.floor(w*light)*Math.floor(h*light)).toBeLessThanOrEqual(1_100_000);
    expect(Math.floor(w*high)*Math.floor(h*high)).toBeLessThanOrEqual(2_400_000);
    expect(drawingRatio(h,w,3,true,true)).toBe(light);
  }
});

it('일반 화면과 크기 계산 전에도 유효한 해상도 배율을 사용한다', () => {
  expect(drawingRatio(1920,1080,2,false,false)).toBe(1.5);
  expect(drawingRatio(0,0,0,true,true)).toBe(1);
});
