import {
  TrialBuilder,
  set_trial_context,
  type StimBank,
  type StimUnit,
  type TaskSettings,
  type TrialSnapshot
} from "psyflow-web";

import { CorsiSpanController } from "./controller";
import { BLOCK_NAMES, boardStimuli, expectedResponse, type TrialPlan } from "./utils";

type SettingsView = TaskSettings & Record<string, unknown>;

function numeric(settings: SettingsView, key: string, fallback: number): number {
  const value = Number(settings[key]);
  return Number.isFinite(value) ? value : fallback;
}

function triggers(settings: SettingsView): Record<string, number> {
  const configured = settings.triggers as Record<string, unknown> | undefined;
  const map = configured?.map;
  return (map && typeof map === "object" ? map : configured ?? {}) as Record<string, number>;
}

function applyExecutionGuard(unit: StimUnit, shouldExecute: () => boolean): StimUnit {
  return unit.when(() => shouldExecute());
}

function context(
  trial: TrialBuilder,
  plan: TrialPlan,
  phase: string,
  deadline: number | null,
  validKeys: string[],
  factors: Record<string, unknown>,
  stimId: string
) {
  return {
    trial_id: trial.trial_id,
    phase,
    deadline_s: deadline,
    valid_keys: validKeys,
    block_id: trial.block_id,
    condition_id: plan.condition_id,
    task_factors: {
      direction: plan.direction,
      sequence_length: plan.sequence_length,
      attempt_index: plan.attempt_index,
      is_practice: plan.is_practice,
      ...factors
    },
    stim_id: stimId
  };
}

function selectedSequence(snapshot: TrialSnapshot): string[] {
  const value = snapshot.units.recall?.responses;
  return Array.isArray(value) ? value.map(String) : [];
}

export function runTrial(
  trial: TrialBuilder,
  plan: TrialPlan,
  options: { settings: SettingsView; stimBank: StimBank; controller?: CorsiSpanController }
): TrialBuilder {
  const { settings, stimBank, controller } = options;
  const trigger = triggers(settings);
  const expected = expectedResponse(plan.sequence, plan.direction);
  const readyDuration = numeric(settings, "sequence_ready_duration", 0.5);
  const flashDuration = numeric(settings, "flash_duration", 0.5);
  const flashIoi = numeric(settings, "flash_ioi", 1.0);
  const gapDuration = Math.max(0, flashIoi - flashDuration);
  const recallTimeout = numeric(settings, "recall_timeout", 30);
  const feedbackDuration = numeric(settings, "feedback_duration", 0.75);
  const itiDuration = numeric(settings, "iti_duration", 0.5);
  const shouldExecute = () => plan.is_practice || Boolean(controller?.shouldRun(plan.sequence_length, plan.attempt_index));

  Object.entries({
    subject_id: settings.subject_id,
    run_mode: settings.preview_mode==="demo" ? "demo" : "human",
    sequence_seed: settings.sequence_seed,
    block_idx: Number(String(trial.block_id).split("_")[1])-1,
    condition_id: plan.condition_id,
    direction: plan.direction,
    sequence_length: plan.sequence_length,
    attempt_index: plan.attempt_index,
    is_practice: plan.is_practice,
    presented_sequence: [...plan.sequence],
    expected_response: expected
  }).forEach(([key, value]) => trial.setTrialState(key, value));
  trial.omitIfEmpty();

  const ready = applyExecutionGuard(trial.unit("sequence_ready").addStim(...boardStimuli(stimBank)), shouldExecute);
  set_trial_context(ready, context(trial, plan, "sequence_ready", readyDuration, [], {}, "corsi_board_idle"));
  ready.show({ duration: readyDuration, onset_trigger: trigger.sequence_ready }).to_dict();

  plan.sequence.forEach((blockName, index) => {
    const finalFlash = index === plan.sequence.length - 1;
    const flash = applyExecutionGuard(
      trial.unit(`sequence_flash_${String(index + 1).padStart(2, "0")}`).addStim(...boardStimuli(stimBank, blockName, finalFlash)),
      shouldExecute
    );
    set_trial_context(flash, context(trial, plan, "sequence_flash", flashDuration, [], {
      serial_position: index + 1,
      block_name: blockName
    }, `active_${blockName}`));
    flash.show({ duration: flashDuration, onset_trigger: trigger.sequence_flash }).to_dict();

    if (!finalFlash && gapDuration > 0) {
      const gap = applyExecutionGuard(
        trial.unit(`sequence_gap_${String(index + 1).padStart(2, "0")}`).addStim(...boardStimuli(stimBank)),
        shouldExecute
      );
      set_trial_context(gap, context(trial, plan, "sequence_gap", gapDuration, [], { after_serial_position: index + 1 }, "corsi_board_idle"));
      gap.show({ duration: gapDuration }).to_dict();
    }
  });

  const recall = applyExecutionGuard(trial.unit("recall").addStim(stimBank.get("ready_marker")), shouldExecute);
  set_trial_context(recall, context(trial, plan, "recall", recallTimeout, [...BLOCK_NAMES], {
    expected_response: expected
  }, "corsi_board_recall"));
  recall.capturePointerSequence({
    targets: Object.fromEntries(BLOCK_NAMES.map((name) => [name, stimBank.get(name)])),
    max_selections: plan.sequence_length,
    duration: recallTimeout,
    onset_trigger: trigger.recall_onset,
    selection_trigger: trigger.block_select,
    complete_trigger: trigger.recall_complete,
    timeout_trigger: trigger.recall_timeout,
    highlight_color: "yellow",
    highlight_duration_s: 0.15
  }).to_dict();

  if (plan.is_practice) {
    const feedback = applyExecutionGuard(trial.unit("practice_feedback").addStim((snapshot) => {
      const selected = selectedSequence(snapshot);
      const correct = selected.length === expected.length && selected.every((value, index) => value === expected[index]);
      return stimBank.get(correct ? "feedback_correct" : "feedback_incorrect");
    }), shouldExecute);
    set_trial_context(feedback, context(trial, plan, "practice_feedback", feedbackDuration, [], {}, "practice_feedback"));
    feedback.show({ duration: feedbackDuration, onset_trigger: trigger.feedback_onset }).to_dict();
  }

  const iti = applyExecutionGuard(trial.unit("trial_iti").addStim(stimBank.get("blank")), shouldExecute);
  set_trial_context(iti, context(trial, plan, "trial_iti", itiDuration, [], {}, "blank"));
  iti.show({ duration: itiDuration, onset_trigger: trigger.trial_iti }).to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    if (!snapshot.units.recall) return;
    helpers.setTrialState("presentation_index", _runtime.getReducedRows().length+1);
    const selected = selectedSequence(snapshot);
    const completed = snapshot.units.recall.completed === true;
    const correct = completed && selected.length === expected.length && selected.every((value, index) => value === expected[index]);
    const before = controller?.snapshot();
    if (!plan.is_practice && controller) controller.record(correct);
    const after = controller?.snapshot();
    helpers.setTrialState("selected_sequence", selected);
    helpers.setTrialState("response_times", snapshot.units.recall.response_times ?? []);
    helpers.setTrialState("response_positions", snapshot.units.recall.response_positions ?? []);
    helpers.setTrialState("first_tap_latency", snapshot.units.recall.first_rt ?? null);
    helpers.setTrialState("completion_latency", completed ? snapshot.units.recall.rt ?? null : null);
    helpers.setTrialState("timed_out", !completed);
    helpers.setTrialState("correct", correct);
    helpers.setTrialState("response_correct", correct);
    helpers.setTrialState("outcome", correct ? "correct" : completed ? "incorrect" : "timeout");
    helpers.setTrialState("span_before", before?.span ?? 0);
    helpers.setTrialState("span_after", after?.span ?? 0);
    helpers.setTrialState("controller_state", after ?? null);
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;

