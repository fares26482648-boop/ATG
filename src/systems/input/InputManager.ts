import { CameraMode } from '../../config/EngineConfig';
import { EventBus } from '../events/EventBus';

export type TouchAction =
  | 'throttle'
  | 'brake'
  | 'steer_left'
  | 'steer_right'
  | 'handbrake'
  | 'horn';

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  boost: boolean;
  headlightsToggle: boolean;
  horn: boolean;
  cameraDeltaX: number;
  cameraDeltaY: number;
  wheelDelta: number;
  isDragging: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private activeTouchPointers = new Map<number, TouchAction>();
  private manualTouchState = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false };
  private cameraDeltaX = 0;
  private cameraDeltaY = 0;
  private wheelDelta = 0;
  private isDragging = false;
  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private targetEl: HTMLElement | null = null;
  private eventBus: EventBus;
  private touchListeners = new Set<(actions: Set<TouchAction>) => void>();

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundClearAll: () => void;
  private boundVisibilityChange: () => void;

  constructor(eventBus: EventBus) {
    this.eventBus = eventBus;
    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundKeyUp = this.onKeyUp.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerUp = this.onPointerUp.bind(this);
    this.boundWheel = this.onWheel.bind(this);
    this.boundClearAll = () => {
      this.keys.clear();
      this.activeTouchPointers.clear();
      this.manualTouchState = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false };
      this.isDragging = false;
      this.dragPointerId = null;
      this.notifyTouchChange();
    };
    this.boundVisibilityChange = () => {
      if (document.hidden) this.boundClearAll();
    };
  }

  attach(el: HTMLElement): void {
    this.targetEl = el;
    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundClearAll);
    window.addEventListener('pagehide', this.boundClearAll);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
    el.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    el.addEventListener('wheel', this.boundWheel, { passive: true });
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundClearAll);
    window.removeEventListener('pagehide', this.boundClearAll);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    if (this.targetEl) {
      this.targetEl.removeEventListener('pointerdown', this.boundPointerDown);
      this.targetEl.removeEventListener('wheel', this.boundWheel);
    }
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    this.targetEl = null;
  }

  private onKeyDown(e: KeyboardEvent): void {
    const el = e.target as HTMLElement | null;
    const tag = el?.tagName;
    // Only block driving hotkeys when typing in text inputs/textareas/selects — NEVER block range sliders or buttons!
    if (tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (tag === 'INPUT') {
      const inputType = (el as HTMLInputElement).type;
      if (inputType !== 'range' && inputType !== 'checkbox' && inputType !== 'button') return;
    }

    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (!this.keys.has(code)) {
      if (code === 'Digit1') this.eventBus.emit<CameraMode>('camera:set', 'chase');
      if (code === 'Digit2') this.eventBus.emit<CameraMode>('camera:set', 'hood');
      if (code === 'Digit3') this.eventBus.emit<CameraMode>('camera:set', 'cockpit');
      if (code === 'Digit4') this.eventBus.emit<CameraMode>('camera:set', 'free');
      if (code === 'Digit5') this.eventBus.emit<CameraMode>('camera:set', 'cinematic');
      if (code === 'KeyC') this.eventBus.emit('camera:cycle');
      if (code === 'KeyL') this.eventBus.emit('vehicle:toggleHeadlights');
      if (code === 'KeyQ') this.eventBus.emit('vehicle:toggleBlinker', 'left');
      if (code === 'KeyE') this.eventBus.emit('vehicle:toggleBlinker', 'right');
      if (code === 'KeyR') this.eventBus.emit('vehicle:reset');
      if (code === 'KeyH') this.eventBus.emit('ui:toggleHud');
    }
    this.keys.add(code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Do not hijack pointers already pressed on touch pedals
    if (this.activeTouchPointers.has(e.pointerId)) return;
    this.isDragging = true;
    this.dragPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  }

  private onPointerMove(e: PointerEvent): void {
    if (!this.isDragging || (this.dragPointerId !== null && e.pointerId !== this.dragPointerId)) return;
    this.cameraDeltaX += e.clientX - this.lastPointerX;
    this.cameraDeltaY += e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerId === this.dragPointerId) {
      this.isDragging = false;
      this.dragPointerId = null;
    }
    if (this.activeTouchPointers.has(e.pointerId)) {
      this.activeTouchPointers.delete(e.pointerId);
      this.notifyTouchChange();
    }
  }

  private onWheel(e: WheelEvent): void {
    this.wheelDelta += e.deltaY;
  }

  /** Register a multi-touch or mouse pointer pressing a specific driving control */
  setPointerAction(pointerId: number, action: TouchAction): void {
    this.activeTouchPointers.set(pointerId, action);
    this.notifyTouchChange();
  }

  releasePointerAction(pointerId: number): void {
    if (this.activeTouchPointers.delete(pointerId)) {
      this.notifyTouchChange();
    }
  }

  subscribeTouchState(listener: (actions: Set<TouchAction>) => void): () => void {
    this.touchListeners.add(listener);
    return () => this.touchListeners.delete(listener);
  }

  private notifyTouchChange(): void {
    const set = new Set<TouchAction>(this.activeTouchPointers.values());
    for (const fn of this.touchListeners) fn(set);
  }

  setTouchInput(patch: Partial<typeof this.manualTouchState>): void {
    Object.assign(this.manualTouchState, patch);
  }

  isKeyDown(code: string): boolean {
    return this.keys.has(code);
  }

  sample(): InputState {
    const keyThrottle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const keyBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const keyLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const keyRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;

    let ptrThrottle = 0;
    let ptrBrake = 0;
    let ptrLeft = 0;
    let ptrRight = 0;
    let ptrHandbrake = false;
    let ptrHorn = false;

    for (const action of this.activeTouchPointers.values()) {
      if (action === 'throttle') ptrThrottle = 1;
      else if (action === 'brake') ptrBrake = 1;
      else if (action === 'steer_left') ptrLeft = 1;
      else if (action === 'steer_right') ptrRight = 1;
      else if (action === 'handbrake') ptrHandbrake = true;
      else if (action === 'horn') ptrHorn = true;
    }

    const state: InputState = {
      throttle: Math.max(keyThrottle, ptrThrottle, this.manualTouchState.throttle),
      brake: Math.max(keyBrake, ptrBrake, this.manualTouchState.brake),
      steer: Math.max(-1, Math.min(1, keyRight - keyLeft + (ptrRight - ptrLeft) + this.manualTouchState.steer)),
      handbrake: this.keys.has('Space') || ptrHandbrake || this.manualTouchState.handbrake,
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      headlightsToggle: false,
      horn: this.keys.has('KeyF') || ptrHorn || this.manualTouchState.horn,
      cameraDeltaX: this.cameraDeltaX,
      cameraDeltaY: this.cameraDeltaY,
      wheelDelta: this.wheelDelta,
      isDragging: this.isDragging,
    };
    this.cameraDeltaX = 0;
    this.cameraDeltaY = 0;
    this.wheelDelta = 0;
    return state;
  }
}
