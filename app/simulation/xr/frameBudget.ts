export function xrFrameBudget(rate: number | undefined) {
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? { targetHz: rate, targetMs: 1000 / rate } : null;
}
