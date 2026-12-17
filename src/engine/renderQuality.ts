// Keep the HTML controls at native resolution. Limit only the WebGL drawing buffer.
export function drawingRatio(width: number, height: number, dpr: number, touch: boolean, light: boolean) {
  const area = Math.max(1, width * height);
  const budget = light ? 1_100_000 : 2_400_000;
  const cap = light ? 1 : touch ? 1.25 : 1.5;
  return Math.min(dpr || 1, cap, touch ? Math.sqrt(budget / area) : Infinity);
}
