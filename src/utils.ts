import { PythonRandom, type ReducedTrialRow, type StimBank, type StimRef, type StimSpec } from "psyflow-web";

export const BLOCK_NAMES = Array.from({ length: 9 }, (_, index) => `block_${index + 1}`);
export type Direction = "forward" | "backward";

export interface TrialPlan {
  direction: Direction;
  sequence_length: number;
  sequence: string[];
  attempt_index: number;
  is_practice: boolean;
  plan_index: number;
  condition_id: string;
}

function stableSeed(base: number, ...parts: Array<string | number>): number {
  let hash = base >>> 0;
  for (const char of parts.join("|") ) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function sequence(seed: number, direction: Direction, kind: string, length: number, index: number): string[] {
  return new PythonRandom(stableSeed(seed, direction, kind, length, index)).shuffle([...BLOCK_NAMES]).slice(0, length);
}

export function buildPlans(options: {
  direction: Direction;
  seed: number;
  start_length: number;
  max_length: number;
  attempts_per_length: number;
  practice_trials: number;
  practice_length: number;
}): TrialPlan[] {
  const plans: TrialPlan[] = [];
  for (let index = 0; index < options.practice_trials; index += 1) {
    plans.push({
      direction: options.direction,
      sequence_length: options.practice_length,
      sequence: sequence(options.seed, options.direction, "practice", options.practice_length, index),
      attempt_index: index + 1,
      is_practice: true,
      plan_index: plans.length,
      condition_id: `${options.direction}_practice_${index + 1}`
    });
  }
  for (let length = options.start_length; length <= options.max_length; length += 1) {
    for (let attempt = 1; attempt <= options.attempts_per_length; attempt += 1) {
      plans.push({
        direction: options.direction,
        sequence_length: length,
        sequence: sequence(options.seed, options.direction, "scored", length, attempt),
        attempt_index: attempt,
        is_practice: false,
        plan_index: plans.length,
        condition_id: `${options.direction}_len${length}_attempt${attempt}`
      });
    }
  }
  return plans;
}

export function expectedResponse(sequenceValue: string[], direction: Direction): string[] {
  return direction === "forward" ? [...sequenceValue] : [...sequenceValue].reverse();
}

export function boardStimuli(stimBank: StimBank, active?: string, ready = false): Array<StimRef | StimSpec> {
  const stimuli: Array<StimRef | StimSpec> = BLOCK_NAMES.map((name) => stimBank.get(name));
  if (active) stimuli.push(stimBank.get(`active_${active}`));
  if (ready) stimuli.push(stimBank.get("ready_marker"));
  return stimuli;
}

export function directionOrder(subjectId: unknown): Direction[] {
  return stableSeed(0, String(subjectId), "corsi_direction_order") % 2 === 0
    ? ["forward", "backward"]
    : ["backward", "forward"];
}

export function summarize(rows: ReducedTrialRow[]) {
  const scored = rows.filter((row) => row.is_practice === false && (row.direction === "forward" || row.direction === "backward"));
  const correct = scored.filter((row) => row.correct === true);
  const spanFor = (direction: Direction) => Math.max(0, ...scored.filter((row) => row.direction === direction).map((row) => Number(row.span_after ?? 0)));
  return {
    forward_span: spanFor("forward"),
    backward_span: spanFor("backward"),
    accuracy: scored.length ? correct.length / scored.length : 0,
    timeouts: scored.filter((row) => row.timed_out === true).length
  };
}

