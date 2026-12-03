import * as THREE from 'three';

export type FoldingAnimationMode = 'idle' | 'opening' | 'closing' | 'scrubbing';

export interface FoldingAnimationStepResult {
  progress: number;
  settled: boolean;
  mode: FoldingAnimationMode;
}

/**
 * Pure, frame-rate independent FoldingAnimation controller.
 * Smoothly transitions packaging fold state between flat (0 = OPEN) and assembled (1 = CLOSED).
 */
export class FoldingAnimationController {
  private currentProgress: number;
  private targetProgress: number;
  private dampingLambda: number;
  private mode: FoldingAnimationMode = 'idle';

  constructor(initialProgress = 0.92, dampingLambda = 7.5) {
    this.currentProgress = THREE.MathUtils.clamp(initialProgress, 0, 1);
    this.targetProgress = this.currentProgress;
    this.dampingLambda = Math.max(1, dampingLambda);
  }

  getCurrentProgress(): number {
    return this.currentProgress;
  }

  getTargetProgress(): number {
    return this.targetProgress;
  }

  getMode(): FoldingAnimationMode {
    return this.mode;
  }

  setSpeed(lambda: number): void {
    this.dampingLambda = Math.max(1, Math.min(25, lambda));
  }

  /** Animates packaging smoothly to flat unfolded state (0). */
  open(): void {
    this.targetProgress = 0;
    this.mode = Math.abs(this.currentProgress - 0) <= 0.0005 ? 'idle' : 'opening';
  }

  /** Animates packaging smoothly to fully assembled closed state (1). */
  close(): void {
    this.targetProgress = 1;
    this.mode = Math.abs(this.currentProgress - 1) <= 0.0005 ? 'idle' : 'closing';
  }

  /** Animates smoothly toward an arbitrary normalized fold progress [0..1]. */
  setTarget(progress: number): void {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    if (Math.abs(clamped - this.currentProgress) <= 0.0005) {
      this.currentProgress = clamped;
      this.targetProgress = clamped;
      this.mode = 'idle';
      return;
    }
    this.mode = clamped < this.currentProgress ? 'opening' : 'closing';
    this.targetProgress = clamped;
  }

  /** Immediately sets progress without damping. */
  snapTo(progress: number): void {
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    this.currentProgress = clamped;
    this.targetProgress = clamped;
    this.mode = 'idle';
  }

  /**
   * Advances animation by elapsed frame delta (seconds) using exponential damping.
   */
  step(deltaSeconds: number): FoldingAnimationStepResult {
    const dt = Math.min(0.1, Math.max(0.001, deltaSeconds));
    const diff = Math.abs(this.targetProgress - this.currentProgress);

    if (diff <= 0.0005) {
      this.currentProgress = this.targetProgress;
      this.mode = 'idle';
      return {
        progress: this.currentProgress,
        settled: true,
        mode: this.mode,
      };
    }

    this.currentProgress = THREE.MathUtils.damp(
      this.currentProgress,
      this.targetProgress,
      this.dampingLambda,
      dt
    );

    if (Math.abs(this.targetProgress - this.currentProgress) <= 0.0005) {
      this.currentProgress = this.targetProgress;
      this.mode = 'idle';
      return {
        progress: this.currentProgress,
        settled: true,
        mode: this.mode,
      };
    }

    return {
      progress: this.currentProgress,
      settled: false,
      mode: this.mode,
    };
  }
}

/**
 * Evaluates normalized phase progression [0..1] for staggered panel folding.
 */
export function computeSequentialPhase(
  startPhase: number,
  endPhase: number,
  foldProgress: number
): number {
  const span = Math.max(1e-5, endPhase - startPhase);
  const t = THREE.MathUtils.clamp((foldProgress - startPhase) / span, 0, 1);
  return t * t * (3 - 2 * t);
}
