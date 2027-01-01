import { InputManager, InputState } from '../../systems/input/InputManager';
import { AudioEngine } from '../../engine/audio/AudioEngine';

/** Mediates player input sampling and triggers immediate player feedback (e.g. horn) */
export class PlayerController {
  private inputManager: InputManager;
  private audio: AudioEngine;
  private hornCooldown = 0;

  constructor(inputManager: InputManager, audio: AudioEngine) {
    this.inputManager = inputManager;
    this.audio = audio;
  }

  sample(dt: number): InputState {
    const state = this.inputManager.sample();
    if (this.hornCooldown > 0) this.hornCooldown -= dt;
    if (state.horn && this.hornCooldown <= 0) {
      this.audio.playHorn();
      this.hornCooldown = 0.45;
    }
    return state;
  }
}
