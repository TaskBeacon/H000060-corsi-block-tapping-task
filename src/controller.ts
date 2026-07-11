export interface ControllerSnapshot {
  direction: "forward" | "backward";
  current_length: number;
  attempt_index: number;
  correct_at_length: number;
  span: number;
  finished: boolean;
  termination_reason: "running" | "failed_level" | "maximum_span_reached";
}

export class CorsiSpanController {
  private currentLength: number;
  private attemptIndex = 0;
  private correctAtLength = 0;
  private currentSpan = 0;
  private isFinished = false;
  private terminationReason: ControllerSnapshot["termination_reason"] = "running";

  constructor(
    readonly direction: "forward" | "backward",
    readonly startLength: number,
    readonly maxLength: number,
    readonly attemptsPerLength: number,
    readonly correctToAdvance: number
  ) {
    this.currentLength = startLength;
    if (startLength < 1 || maxLength < startLength) throw new Error("Invalid Corsi length bounds.");
    if (attemptsPerLength < 1 || correctToAdvance < 1 || correctToAdvance > attemptsPerLength) {
      throw new Error("Invalid Corsi advancement rule.");
    }
  }

  shouldRun(length: number, attemptIndex: number): boolean {
    return !this.isFinished && length === this.currentLength && attemptIndex === this.attemptIndex + 1;
  }

  record(correct: boolean): void {
    if (this.isFinished) throw new Error("Cannot update a finished Corsi controller.");
    this.attemptIndex += 1;
    this.correctAtLength += Number(correct);
    if (this.attemptIndex < this.attemptsPerLength) return;
    if (this.correctAtLength >= this.correctToAdvance) {
      this.currentSpan = this.currentLength;
      if (this.currentLength >= this.maxLength) {
        this.isFinished = true;
        this.terminationReason = "maximum_span_reached";
        return;
      }
      this.currentLength += 1;
      this.attemptIndex = 0;
      this.correctAtLength = 0;
      return;
    }
    this.isFinished = true;
    this.terminationReason = "failed_level";
  }

  snapshot(): ControllerSnapshot {
    return {
      direction: this.direction,
      current_length: this.currentLength,
      attempt_index: this.attemptIndex,
      correct_at_length: this.correctAtLength,
      span: this.currentSpan,
      finished: this.isFinished,
      termination_reason: this.terminationReason
    };
  }
}

