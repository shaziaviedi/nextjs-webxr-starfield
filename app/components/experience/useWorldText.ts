import { XR_DIALOGUE } from '../../experience/movementDialogue';
import { useEffect, useMemo } from 'react';
import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three';

type WorldTextOptions = { dialogue?: boolean; panel?: boolean; transparent?: boolean; backingOpacity?: number };

export function useWorldText(lines: readonly string[], { panel = false, transparent = false, backingOpacity = 1, dialogue = false }: WorldTextOptions = {}) {
  const text = lines.join('\n');
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = dialogue ? XR_DIALOGUE.canvasWidth : panel ? 1536 : transparent ? 512 : 1024;
    canvas.height = dialogue ? XR_DIALOGUE.canvasHeight : panel ? 1024 : transparent ? 200 : text.includes('\n') ? 256 : 160;
    const context = canvas.getContext('2d')!;
    if (dialogue) {
      context.save();
      context.translate(canvas.width / 2, canvas.height / 2);
      context.scale(canvas.width * 0.49, canvas.height * 0.5);
      const backing = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      backing.addColorStop(0, `rgba(9, 7, 16, ${XR_DIALOGUE.backingOpacity})`);
      backing.addColorStop(0.5, `rgba(9, 7, 16, ${XR_DIALOGUE.backingOpacity * 0.8})`);
      backing.addColorStop(1, 'rgba(9, 7, 16, 0)');
      context.fillStyle = backing;
      context.fillRect(-1, -1, 2, 2);
      const glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
      glow.addColorStop(0, XR_DIALOGUE.glowColor);
      glow.addColorStop(1, `${XR_DIALOGUE.glowColor}00`);
      context.globalAlpha = XR_DIALOGUE.glowOpacity;
      context.fillStyle = glow;
      context.fillRect(-1, -1, 2, 2);
      context.restore();
    } else if (!transparent) {
      context.globalAlpha = backingOpacity;
      context.fillStyle = '#090910';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.globalAlpha = 1;
    }
    context.fillStyle = dialogue ? XR_DIALOGUE.textColor : '#e8e4ef';
    if (dialogue) { context.shadowColor = '#050309'; context.shadowBlur = 10; }
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const rows = text.split('\n');
    rows.forEach((line, index) => {
      const size = dialogue ? XR_DIALOGUE.fontSize : panel ? index === 0 ? 64 : 40 : line.length > 40 ? 30 : 48;
      context.font = `${size}px sans-serif`;
      const y = panel ? 110 + index * Math.min(116, 804 / Math.max(1, rows.length - 1)) : canvas.height / 2 + (index - (rows.length - 1) / 2) * 70;
      context.fillText(line, canvas.width / 2, y, canvas.width - 100);
    });
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    result.minFilter = LinearFilter;
    result.generateMipmaps = false;
    return result;
  }, [text, panel, transparent, backingOpacity, dialogue]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}
