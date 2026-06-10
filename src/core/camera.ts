import { clamp } from './math';
import { GROUND_STRIP, VIEW_HEIGHT, WORLD_WIDTH } from '../world/constants';

/**
 * Converts world coordinates (x: 0..WORLD_WIDTH, y: altitude above ground)
 * to screen pixels. Vertical scale fits VIEW_HEIGHT logical units to the canvas.
 */
export class Camera {
  x = 0;
  scale = 1;
  viewWidth = 0;
  groundScreenY = 0;

  update(canvasWidth: number, canvasHeight: number, focusX: number): void {
    this.scale = canvasHeight / VIEW_HEIGHT;
    this.viewWidth = canvasWidth / this.scale;
    this.x = clamp(focusX - this.viewWidth / 2, 0, Math.max(0, WORLD_WIDTH - this.viewWidth));
    this.groundScreenY = canvasHeight - GROUND_STRIP * this.scale;
  }

  sx(worldX: number): number {
    return (worldX - this.x) * this.scale;
  }

  sy(altitude: number): number {
    return this.groundScreenY - altitude * this.scale;
  }

  /** Screen pixels → world coordinates (y = altitude). */
  toWorld(screenX: number, screenY: number): { x: number; y: number } {
    return {
      x: this.x + screenX / this.scale,
      y: (this.groundScreenY - screenY) / this.scale,
    };
  }
}
