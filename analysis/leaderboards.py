"""Public leaderboard ratings (LMArena, 8 Nov 2026, recorded in data/models_covariates.json) against the outcomes of this study.
Spearman's rho with exact permutation p-values and pairwise concordance. Standard library only. Run: python leaderboards.py"""
import json, os, itertools
HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = {"openai/gpt-6.1-sol": "GPT-6.1 Sol", "local-opencode-go/deepseek-v4-pro": "DeepSeek V4 Pro", "local-opencode-go/deepseek-v4.1-flash": "DeepSeek V4.1 Flash",
         "local-opencode-go/hy4": "Hy4", "local-opencode-go/mimo-v2.6-flash": "MiMo v2.6 Flash", "local-opencode-go/mimo-v2.6-pro": "MiMo v2.6 Pro",
         "local-opencode-go/minimax-m3": "MiniMax M3", "local-opencode-go/qwen3.8-flash": "Qwen3.8 Flash",
         "local-anthropic/claude-opus-5-5": "Claude Opus 5.5", "local-anthropic/claude-sonnet-5-5": "Claude Sonnet 5.5"}
cov = {NAMES[r["model_id"]]: r for r in json.load(open(os.path.join(HERE, "data", "models_covariates.json"), encoding="utf8"))["rows"] if r["model_id"] in NAMES}
PM = json.load(open(os.path.join(HERE, "data", "verify.json"), encoding="utf8"))["per_model"]
rank = lambda v: [(sum(a < b for a in v) + sum(a <= b for a in v) + 1) / 2 for b in v]
def r(x, y):
    mx, my = sum(x) / len(x), sum(y) / len(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / (sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y)) ** .5
def spear(x, y):
    x, y = rank(x), rank(y); obs = r(x, y)
    return obs, sum(abs(r(x, list(q))) >= abs(obs) - 1e-9 for q in itertools.permutations(y)) / len(list(itertools.permutations(y)))
out = {}
for key, lab in (("lmarena_webdev_rating", "WebDev"), ("lmarena_text_coding_rating", "Text arena, coding"), ("lmarena_agent_score", "Agent")):
    ms = [m for m in cov if cov[m][key] is not None]; x = [cov[m][key] for m in ms]
    row = {"n": len(ms), "models": ms, "matches": sorted({cov[m]["lmarena_match"] for m in ms})}
    for o, ol in (("itt", "compliance"), ("dep_only", "compliance_deployed"), ("dkloc", "defect_density"), ("deploy", "deployment")):
        y = [PM[m][o] for m in ms]
        row[ol] = [round(v, 3) for v in spear(x, y)] if len(set(y)) > 1 else None
    pairs = list(itertools.combinations(range(len(ms)), 2))
    row["concordant_pairs"] = (sum((x[i] - x[j]) * (PM[ms[i]]["itt"] - PM[ms[j]]["itt"]) > 0 for i, j in pairs), len(pairs))
    out[lab] = row; print(lab, row)
# does the WebDev interval separate the models at all?
iv = {m: (cov[m]["lmarena_webdev_rating_lower"], cov[m]["lmarena_webdev_rating_upper"]) for m in cov if cov[m]["lmarena_webdev_rating"]}
ov = [(a, b) for a, b in itertools.combinations(iv, 2) if iv[a][0] <= iv[b][1] and iv[b][0] <= iv[a][1]]
out["webdev_overlapping_intervals"] = ov; print("overlapping WebDev intervals:", ov)
out["unrated"] = [m for m in cov if cov[m]["lmarena_webdev_rating"] is None]; print("unrated:", out["unrated"], [(m, round(PM[m]["itt"] * 100, 1)) for m in out["unrated"]])
json.dump(out, open(os.path.join(HERE, "data", "leaderboards.json"), "w"), indent=1)
