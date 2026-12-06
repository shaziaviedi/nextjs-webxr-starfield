import type { WebGLRenderer } from 'three';

export const renderDiagnostics = { shaderErrors: 0, entryError: '' };

export function installRenderDiagnostics(renderer: WebGLRenderer) {
  renderDiagnostics.shaderErrors = 0;
  const previous = renderer.debug.onShaderError;
  renderer.debug.onShaderError = (...args) => { renderDiagnostics.shaderErrors++; previous?.(...args); };
}
