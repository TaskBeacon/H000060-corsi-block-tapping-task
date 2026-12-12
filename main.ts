import {
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial
} from "psyflow-web";

import { CorsiSpanController } from "./src/controller";
import { runTrial } from "./src/run_trial";
import { buildPlans, directionOrder, summarize, type Direction, type TrialPlan } from "./src/utils";

const TASK_ID = "H000060-corsi-block-tapping-task";
const TASK_NAME = "Corsi Block-Tapping Task";
const TASK_DESCRIPTION = "Browser companion for the canonical T000060 Corsi Block-Tapping Task.";
type SettingsView = TaskSettings & Record<string, unknown>;

async function loadConfig() {
  const response = await fetch(new URL("./config/config.yaml", import.meta.url));
  if (!response.ok) throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
  return parsePsyflowConfig(await response.text(), import.meta.url);
}

function waitTrial(stimBank: StimBank, id: string, stimId: string, trialIndex: number): CompiledTrial {
  const trial = new TrialBuilder({ trial_id: id, block_id: id, trial_index: trialIndex, condition: id });
  const unit = trial.unit(id).addStim(stimBank.get(stimId));
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: id,
    deadline_s: null,
    valid_keys: ["space"],
    block_id: id,
    condition_id: id,
    task_factors: { stage: id },
    stim_id: stimId
  });
  unit.waitAndContinue({ keys: ["space"] });
  trial.excludeFromReduced();
  return trial.build();
}

function planTrial(
  settings: SettingsView,
  stimBank: StimBank,
  plan: TrialPlan,
  controller: CorsiSpanController,
  blockId: string
): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: next_trial_id(),
    block_id: blockId,
    trial_index: plan.plan_index,
    condition: plan.direction
  });
  runTrial(trial, plan, { settings, stimBank, controller: plan.is_practice ? undefined : controller });
  return trial.build();
}

function summaryTrial(
  stimBank: StimBank,
  settings: SettingsView,
  direction: Direction,
  controller: CorsiSpanController,
  trialIndex: number
): CompiledTrial {
  const id = `summary_${direction}`;
  const trial = new TrialBuilder({ trial_id: id, block_id: id, trial_index: trialIndex, condition: id });
  const labels = settings.direction_labels as Record<string, string>;
  const unit = trial.unit(id).addStim(() => stimBank.get_and_format("block_summary", {
    direction_label: labels[direction] ?? direction,
    span: controller.snapshot().span
  }));
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: "block_summary",
    deadline_s: null,
    valid_keys: ["space"],
    block_id: id,
    condition_id: id,
    task_factors: { direction, span: () => controller.snapshot().span },
    stim_id: "block_summary"
  });
  unit.waitAndContinue({ keys: ["space"] });
  trial.excludeFromReduced();
  return trial.build();
}

function goodbye(stimBank: StimBank): CompiledTrial {
  const trial = new TrialBuilder({ trial_id: "good_bye", block_id: "good_bye", trial_index: 9999, condition: "good_bye" });
  const unit = trial.unit("good_bye").addStim((_snapshot, runtime) => {
    const result = summarize(runtime.getReducedRows());
    return stimBank.get_and_format("good_bye", {
      forward_span: result.forward_span,
      backward_span: result.backward_span,
      accuracy: result.accuracy,
      timeouts: result.timeouts
    });
  });
  set_trial_context(unit, {
    trial_id: trial.trial_id,
    phase: "good_bye",
    deadline_s: null,
    valid_keys: ["space"],
    block_id: "good_bye",
    condition_id: "good_bye",
    task_factors: { stage: "good_bye" },
    stim_id: "good_bye"
  });
  unit.waitAndContinue({ keys: ["space"] });
  trial.excludeFromReduced();
  return trial.build();
}

function buildTrials(settings: SettingsView, stimBank: StimBank): CompiledTrial[] {
  reset_trial_counter();
  const trials: CompiledTrial[] = [waitTrial(stimBank, "instruction_general", "instruction_general", -2)];
  const directions = directionOrder(settings.subject_id);
  directions.forEach((direction, directionIndex) => {
    const controller = new CorsiSpanController(
      direction,
      Number(settings.start_length),
      Number(settings.max_length),
      Number(settings.attempts_per_length),
      Number(settings.correct_to_advance)
    );
    trials.push(waitTrial(stimBank, `instruction_${direction}`, `instruction_${direction}`, -1));
    const plans = buildPlans({
      direction,
      seed: Number(settings.sequence_seed),
      start_length: Number(settings.start_length),
      max_length: Number(settings.max_length),
      attempts_per_length: Number(settings.attempts_per_length),
      practice_trials: Number(settings.practice_trials_per_direction),
      practice_length: Number(settings.practice_sequence_length)
    });
    trials.push(...plans.map((plan) => planTrial(settings, stimBank, plan, controller, `block_0${directionIndex+1}_${direction}`)));
    trials.push(summaryTrial(stimBank, settings, direction, controller, 9000 + directionIndex));
  });
  trials.push(goodbye(stimBank));
  return trials;
}

export async function main(root: HTMLElement): Promise<unknown> {
  const parsed = await loadConfig();
  const settings = TaskSettings.from_dict(parsed.task_config) as SettingsView;
  settings.triggers = parsed.trigger_config;
  const subInfo = new SubInfo(parsed.subform_config);
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: TASK_NAME,
    task_description: TASK_DESCRIPTION,
    settings,
    subInfo,
    stimBank,
    buildTrials: () => buildTrials(settings, stimBank)
  });
}

export default main;

