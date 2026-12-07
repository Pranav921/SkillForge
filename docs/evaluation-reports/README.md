# Evaluation reports

Dated reports from the manual evaluation command. They are committed. A report holds no keys, personal data or raw prompts.

## Running it

This is the only path that can spend money on purpose. It is never run by `npm test`, a check or any other script.

1. Configure the provider as for the app (`SKILLFORGE_AI_PROVIDER` and its key and model, plus `SKILLFORGE_AI_PRICES` for that model while the daily spend cap is above 0, the default).
2. Run `npm run evaluate`. It prints its plan (provider, model, maximum calls, estimated cost) and stops, having made no call.
3. To run for real, set `SKILLFORGE_EVAL_CONFIRM=yes` and run it again.
4. Optional: set `SKILLFORGE_EVAL_KEEP_RAW=1` to keep raw provider responses in `evaluation-raw/`, which git ignores.
5. Optional: set `SKILLFORGE_EVAL_SET=full` to run the full set (6 normal and 2 adversarial Goals) instead of the initial set (3 normal and 1 adversarial).

The report keeps automated structural results apart from educational quality. The quality section is filled in by hand on every run. A cancelled run, or one stopped by the daily cap, still writes a report marked INCOMPLETE.
