import { useEffect, useMemo } from 'react';
import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three';

export function useWorldText(lines: readonly string[], panel = false) {
  const text = lines.join('\n');
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = panel ? 1536 : 1024;
    canvas.height = panel ? 1024 : text.includes('\n') ? 256 : 160;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#090910';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#e8e4ef';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const rows = text.split('\n');
    rows.forEach((line, index) => {
      const size = panel ? index === 0 ? 64 : 40 : line.length > 40 ? 30 : 48;
      context.font = `${size}px sans-serif`;
      const y = panel ? 110 + index * Math.min(116, 804 / Math.max(1, rows.length - 1)) : canvas.height / 2 + (index - (rows.length - 1) / 2) * 70;
      context.fillText(line, canvas.width / 2, y, canvas.width - 100);
    });
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    result.minFilter = LinearFilter;
    result.generateMipmaps = false;
    return result;
  }, [text, panel]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}
