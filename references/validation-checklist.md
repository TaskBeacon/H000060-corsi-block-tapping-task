# Validation Checklist

- [x] Source identity, title, slug, and T/H pairing match T000060.
- [x] Nine-block geometry and ready-marker timing align.
- [x] Forward/backward response meaning and subject-based order align.
- [x] Practice count, scored length range, attempts, advancement, and stopping rules align.
- [x] Ready, flash, gap, recall, feedback, and ITI timing align.
- [x] Ordered hit, miss, and timeout scoring semantics align.
- [x] Reduced output preserves one logical executed trial per row; skipped adaptive preplans are omitted.
- [x] `run_trial.ts` is phase-oriented TrialBuilder orchestration.
- [x] Task-specific sequence generation and adaptive state are isolated in `utils.ts` and `controller.ts`.
- [x] Generic pointer capture, hit testing, timing, and export live in `psyflow-web`.
- [x] No direct `jsPsych` import or task-local app shell exists.
- [x] Shared runner typecheck, unit suite, build, and browser hit/miss/export paths verified.
- [x] `notify-psyflow-web.yml` targets `TaskBeacon/psyflow-web` with `html-task-updated`.
