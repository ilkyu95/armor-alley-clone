/** Tracks keyboard/mouse state. DOM-coupled; game logic only reads the snapshot. */
export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  mouseDown = false;
  private mousePressed = false;

  attach(target: HTMLElement): void {
    window.addEventListener('keydown', (e) => {
      // avoid browser shortcuts stealing game keys (space scroll, ctrl+key combos)
      if (['Space', 'ControlLeft', 'ControlRight'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    target.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    target.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.mouseDown = true;
        this.mousePressed = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(...codes: string[]): boolean {
    return codes.some((c) => this.down.has(c));
  }

  /** True only on the frame the key went down (consumed per update tick). */
  wasPressed(...codes: string[]): boolean {
    return codes.some((c) => this.pressed.has(c));
  }

  wasClicked(): boolean {
    return this.mousePressed;
  }

  /** Call once at the end of each update tick. */
  endTick(): void {
    this.pressed.clear();
    this.mousePressed = false;
  }
}
