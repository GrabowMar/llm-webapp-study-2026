# LLM web-app generation study, November 2026 — data

Data from a study in which ten large language models each built small full-stack web applications
from the same 30 task specifications, under one agent harness and one resource budget. Every
generated app was built, started, tested against its task's acceptance checks, and scanned by 34
static and dynamic analyzers.

The platform that generated and analyzed the apps is
[AutoLLM_Code_Analyzer_rework](https://github.com/GrabowMar/AutoLLM_Code_Analyzer_rework)
(commit `900cc95`; `findings.csv` and `tables/` use the counting corrections of its pull request #145).
This repository holds the data only.

## Design

| | |
|---|---|
| Apps | 300 in the study (10 models x 30 tasks, one per model and task), each with a run folder under `runs/`. `analysis/data/` covers all 300; the top-level CSV files other than `index.csv`, and `tables/`, describe the 285 apps of the 13 November snapshot |
| Tasks | 30, each with a written specification, an API contract and acceptance checks (`task.json` in every run folder) |
| Stack | Flask backend + React frontend, from the starter `flask-react-minimal@1` |
| Harness | `opencode/1.18.35`, agentic, behind a recording gateway |
| Budget | 60 model requests per run, identical for every model |
| Generated | 2026-11-09 to 2026-11-17 (snapshot at the top level: 2026-11-09 to 2026-11-11) |

| Model | Route | Apps | Tested | Build fail | Start fail | Cut off at the request cap |
|---|---|---|---|---|---|---|
| Claude Opus 5.5 | Anthropic API | 30 | 30 | 0 | 0 | 0 |
| Claude Sonnet 5.5 | Anthropic API | 30 | 30 | 0 | 0 | 0 |
| DeepSeek v4 Pro | OpenCode Go | 30 | 29 | 0 | 1 | 9 |
| DeepSeek v4.1 Flash | OpenCode Go | 30 | 30 | 0 | 0 | 19 |
| HY4 | OpenCode Go | 29 | 26 | 3 | 0 | 28 |
| MiMo v2.6 Flash | OpenCode Go | 30 | 30 | 0 | 0 | 21 |
| MiMo v2.6 Pro | OpenCode Go | 29 | 28 | 1 | 0 | 8 |
| MiniMax M3 | OpenCode Go | 30 | 30 | 0 | 0 | 30 |
| Qwen 3.8 Flash | OpenCode Go | 30 | 28 | 2 | 0 | 21 |
| GPT-6.1 Sol | OpenRouter | 17 | 17 | 0 | 0 | 5 |

These counts describe the snapshot of 285 apps and can be recomputed from `evaluations.csv` (`outcome`,
`truncated`). After the snapshot the GPT-6.1 Sol arm was completed (13 more apps, 17 November) and two
workspaces without usable output were added to the cohort, which gives the 300 apps analysed in the paper:
291 tested, 6 build failures, 1 start failure, 2 without usable output. One row per app of the complete
cohort is in `analysis/data/apps.csv`; its acceptance checks, attack probes, scanner alerts and tool
findings are in the other files of `analysis/data/`. Run folders exist for all 300 apps. The 15 added after the snapshot
have no `transcript/` folder (their transcripts were not exported) and appear in `index.csv` but not in the other top-level CSV files.

## Read this before comparing models

- **The request cap binds unevenly.** No Claude run reached the 60-request cap; most runs of five
  other models did. For those models the data describes what was delivered within 60 requests, not
  finished work. `truncated` marks the affected runs; report them separately.
- **One app per model and task.** Run-to-run variation cannot be separated from model differences.
  Task explains more of the variance in pass rate than model does.
- **GPT-6.1 Sol covers 17 of the 30 tasks in the snapshot.** That arm was stopped for cost and completed on
  17 November; all 30 tasks are in `analysis/data/`.
- **Model and route are confounded.** The three routes do not support the same request options.
- **Security findings are unverified tool output.** No injection vulnerability was confirmed by
  hand in any app. The ZAP SQL injection alerts that were checked were false positives. Wapiti rows
  with rule `internal-server-error` are plain HTTP 500 responses an attack payload provoked: a
  robustness signal, not a vulnerability. Several high-volume static rules (for example bandit `B608`) were false
  positives in every sample inspected. Treat counts as analyzer output, not as vulnerabilities.
- **Dynamic scans cover only apps that started** (278 of 285), over plain HTTP in a test
  deployment, so "HTTP only" and missing-header findings describe the deployment as much as the app.

## Layout

```
runs.csv            one row per app: model, task, stack, harness, outcome, tokens, timing
evaluations.csv     one row per app: outcome, acceptance pass rates, security probe counts
index.csv           run id -> folder
findings.csv        every analyzer finding counted by the study tables (13,923 rows)
tool_results.csv    every analyzer execution: status, duration, skip reason, scan scope
excluded_dirs.csv   directories left out of code/ (see Curation)
tables/
  common_tools/     study tables over the analyzers that measured every app
  all_tools/        the same tables including analyzers that measured only some apps (dynamic scanners)
runs/<model>/<task>__<run id prefix>/
  code/             the app as delivered
  files.csv         every path of the app tree: origin (starter / authored / modified), blob hash, source lines
  manifest.json     the frozen run manifest: model, sampling, budget, starter, prompts, evaluation plan
  task.json         the task specification the model was given
  resolved_lock.json  the dependency lock used for the build
  run.json          run record
  evaluation.json   build / start / test stages and per-check results of the evaluation in effect
  transcript/       (the 285 snapshot apps only)
    trajectory.json       parsed agent steps, tool calls, edits and shell commands
    calls.jsonl.zst       every model request and response through the gateway (zstd-compressed JSON lines)
    gateway_events.jsonl  gateway lifecycle and budget events
    harness.out           raw harness output
    changes.patch         diff of the delivered app against the starter
    exit.json, state.json, name_status.txt
```

### Tables

Each folder under `tables/` holds `issues_per_app.csv`, `issues_by_model.csv`, `issues_by_task.csv`,
`issues_by_model_task.csv`, `issues_by_tool.csv`, `issues_by_tool_rule.csv`, `tool_overlap.csv`,
`issue_clusters.csv` and `summary.json` (parameters, totals, tool coverage).

Findings from different tools about the same defect are merged into one issue. Counts are split by
where the issue sits: the model's own code, code inherited from the starter, tests, agent scratch
scripts, dependencies and the running app. Formatting-only rules and findings the tools raised at
their lowest confidence are counted in separate columns so they can be included or left out.
Severity columns named `*_normalized_*` are a heuristic mapping; `tool_severity` in `findings.csv`
is the label the tool itself printed.

## Curation

- **Installed third-party trees are not included in `code/`.** Some agents left Python virtual
  environments and, in one case, a browser cache inside the app folder (53 directories, about
  790 MB). They are listed in `excluded_dirs.csv`, and every one of their files still appears in the
  run's `files.csv` with its hash. The analyzers did not report findings in them.
- **Transcripts are from the attempt that produced the app.** 14 runs were repeated after a provider error;
  `index.csv` gives the attempt count and which attempt is included. Eleven runs were restarted after an
  infrastructure error on 9-10 November; their first attempt left no record, and `index.csv` counts it for one of them
  (MiniMax M3, `crud_todo_list`).
- **Findings are the latest result of each tool for each app**, which is what the tables count.
  Earlier pilot and superseded analysis runs are not included.
- **Evaluations are the one in effect** for each run (suite `eval-v2@2`).
- **Revision of 2026-11-13.** Two counting rules were corrected after the first publication and
  `findings.csv` and `tables/` were regenerated; nothing else changed. (1) The 13 Wapiti server-error
  rows carried the attack module (`sql`, `file`, `exec`) as their rule id and are now
  `internal-server-error`, which merges them into one runtime issue class per app (5 apps, 1–2 fewer
  runtime issues each; the module of each row is in the previous revision of `findings.csv`). (2) Seven duplicated blocks that exist only between app code and a test or
  scratch script were counted as app-code issues and are now counted with the test code (3 apps).
- **One third-party email address** printed by a package tool in one transcript was replaced with
  `redacted@example.com`. Nothing else was altered.

## Reading the compressed call logs

```
zstd -dc runs/<model>/<task>__<id>/transcript/calls.jsonl.zst | head -1 | python3 -m json.tool
```

## License

MIT, see `LICENSE`. It covers the data, tables and documentation in this repository, including the
generated application code. Third-party material quoted in the transcripts (package manager output,
library source excerpts) remains under its own terms.

## Analysis notebook

`analysis/study_analysis.ipynb` reproduces the tables and figures of the paper (code composition,
findings by severity and by tool, scanner alerts, attack probes, response times, acceptance-check
results with the Friedman and pairwise Wilcoxon tests, the TOPSIS/WSM ranking, correlations, the
deployment matrix and the aggregate figures). Its last cell checks the main numbers against the
values reported in the paper.

```
pip install -r analysis/requirements.txt
cd analysis && jupyter notebook study_analysis.ipynb
```

The notebook reads the tables in `analysis/data/`, which cover the complete final cohort of
**300 applications** (10 models x 30 templates, generated 2026-11-09 to 2026-11-17). The files at
the top level of this repository are the earlier snapshot of 285 applications described above.

## Independent check, AI review and benchmark ratings

Three scripts in `analysis/` re-compute what the paper reports without sharing code with the notebook:

| Script | Needs | What it does | Writes |
|---|---|---|---|
| `verify.py` | numpy, scipy | Re-computes every reported statistic from `data/apps.csv`, `checks.csv` and `probes.csv` and compares it with the paper; permutation p-values over the ten models are exact | `data/verify.json` |
| `ai_review_analysis.py` | standard library | Compares the LLM-based review of all 300 apps (Claude Haiku 5.5, one request per app, 2-3 December 2026) with the static tools, the scanners, the acceptance checks and the attack probes, and measures its stability on a second review of 20 apps | `data/ai_review_summary.json` |
| `leaderboards.py` | standard library | Relates three LMArena ratings of 8 November 2026 to the outcomes (run `verify.py` first) | `data/leaderboards.json` |

```
cd analysis && python verify.py && python ai_review_analysis.py && python leaderboards.py
```

`data/ai_review.json` holds, for each of the 300 apps, the latest completed result of every tool: the
findings of the AI review (severity, category, title, file, line, rule label, first 400 characters of
the description) and the located findings of the 34 other tools. `data/models_covariates.json` holds
the model metadata and ratings as recorded by the platform, and `data/study_constants.json` the number
of endpoints per task and the per-token prices recorded for five models. Weakness classes of AI-review
findings are assigned by keywords in the title and rule label. `data/ai_review_rerun.json` holds a
second review of 20 apps (two per model, seeded sample, same model, prompt and configuration, 3 December
2026); one of the 20 answers was truncated and is left out of the comparison.
