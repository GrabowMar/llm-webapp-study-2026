"""Independent re-computation of the statistics reported in the paper.

Uses only the csv module, numpy and scipy (no pandas), so it shares no code path with analysis.py or the notebook.
Input : data/apps.csv, data/checks.csv, data/probes.csv, data/study_constants.json (task endpoints and recorded prices)
Output: data/verify.json and a printed report.   Run: python verify.py
Permutation p-values at model level (n = 10 or 5) are exact: all n! permutations are enumerated.
"""
import csv, json, os, itertools, math
import numpy as np
from scipy import stats

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "data")
rd = lambda f: list(csv.DictReader(open(os.path.join(OUT, f), encoding="utf8")))
B = lambda s: s == "True"
F = lambda s: float(s) if s not in ("", "nan") else float("nan")

apps, checks, probes = rd("apps.csv"), rd("checks.csv"), rd("probes.csv")
RES = json.load(open(os.path.join(OUT, "study_constants.json"), encoding="utf8"))
for a in apps:
    a["dep"], a["an"], a["tr"] = B(a["deployed"]), B(a["analyzed"]), B(a["truncated"])
    for k in ("itt", "pass_rate", "sloc", "tokens", "r_code_unique_model", "r_security_unique_model", "r_unique_issues", "r_raw_findings",
              "r_loc_backend", "r_loc_frontend", "r_lizard_avg_ccn", "r_jscpd_duplication_percentage", "r_test_loc"):
        a[k] = F(a[k])
assert len(apps) == 300
MODELS = sorted({a["model"] for a in apps}, key=lambda m: -np.mean([a["itt"] for a in apps if a["model"] == m]))
TASKS = sorted({a["task"] for a in apps})
cell = {(a["task"], a["model"]): a for a in apps}
assert len(cell) == 300
by_m = {m: [cell[t, m] for t in TASKS] for m in MODELS}
V = {}  # everything verified


def mat(key):
    return np.array([[cell[t, m][key] for m in MODELS] for t in TASKS], float)


def holm(p):
    p = np.asarray(p, float); adj = np.empty_like(p); run = 0.0
    for i, idx in enumerate(np.argsort(p, kind="stable")):
        run = max(run, (len(p) - i) * p[idx]); adj[idx] = min(1.0, run)
    return adj


def spearman(x, y):
    return float(np.corrcoef(stats.rankdata(x), stats.rankdata(y))[0, 1])


def perm_exact(x, y):
    """Exact two-sided permutation p-value of Spearman's rho (all n! orderings of y)."""
    rx, ry = stats.rankdata(x), stats.rankdata(y)
    rx, ry = rx - rx.mean(), ry - ry.mean()
    P = np.array(list(itertools.permutations(range(len(x)))), dtype=np.int8)
    d = ry[P] @ rx
    return float(np.mean(np.abs(d) >= abs(ry @ rx) - 1e-9))


def boot_rho(x, y, draws=20000, seed=20261109):
    r = np.random.default_rng(seed); x, y = np.asarray(x, float), np.asarray(y, float); out = []
    for _ in range(draws):
        i = r.integers(0, len(x), len(x))
        if len(set(x[i])) > 1 and len(set(y[i])) > 1:
            out.append(spearman(x[i], y[i]))
    return float(np.percentile(out, 2.5)), float(np.percentile(out, 97.5))


def wilson(k, n, z=1.959964):
    p = k / n; den = 1 + z * z / n
    c = (p + z * z / (2 * n)) / den; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return c - h, c + h


# ------------------------------------------------------------------ outcomes
dep = [a for a in apps if a["dep"]]; an = [a for a in apps if a["an"]]
V["n_deployed"], V["n_analysed"] = len(dep), len(an)
V["deploy_ci"] = wilson(len(dep), 300)
V["itt_mean"] = np.mean([a["itt"] for a in apps]) * 100
V["deployed_mean"] = np.mean([a["pass_rate"] for a in dep]) * 100
V["strict"] = sum(B(a["strict"]) for a in apps)
V["strict_ci"] = wilson(V["strict"], 300)
V["strict_per_model"] = {m: sum(B(a["strict"]) for a in by_m[m]) for m in MODELS}
V["outcomes"] = {o: sum(a["outcome"] == o for a in apps) for o in sorted({a["outcome"] for a in apps})}
V["lock"] = {k: (sum(a["lock_source"] == k for a in apps), sum(a["lock_source"] == k and a["dep"] for a in apps)) for k in ("model", "platform", "")}
V["loc_total"] = sum(a["sloc"] for a in apps); V["loc_backend"] = np.nansum([a["r_loc_backend"] for a in apps]); V["loc_frontend"] = np.nansum([a["r_loc_frontend"] for a in apps])
V["test_loc"] = np.nansum([a["r_test_loc"] for a in apps])
V["raw"], V["unique"] = sum(a["r_raw_findings"] for a in an), sum(a["r_unique_issues"] for a in an)
V["unique_per_app_mean"], V["unique_per_app_median"] = np.mean([a["r_unique_issues"] for a in an]), np.median([a["r_unique_issues"] for a in an])
V["code_model"] = sum(a["r_code_unique_model"] for a in an); V["code_model_per_kloc"] = V["code_model"] / (sum(a["sloc"] for a in an) / 1000)

# ------------------------------------------------------------------ per model
PM = {}
for m in MODELS:
    g = by_m[m]; a_ = [a for a in g if a["an"]]; d_ = [a for a in g if a["dep"]]
    r = np.random.default_rng(20261109); v = np.array([a["itt"] for a in g])
    bs = v[r.integers(0, 30, (20000, 30))].mean(1)
    PM[m] = dict(deploy=len(d_) / 30, itt=v.mean(), itt_ci=(np.percentile(bs, 2.5), np.percentile(bs, 97.5)), itt_sd=v.std(ddof=1),
                 dep_only=np.mean([a["pass_rate"] for a in d_]), loc=np.mean([a["sloc"] for a in g]),
                 dkloc=sum(a["r_code_unique_model"] for a in a_) / (sum(a["sloc"] for a in a_) / 1000),
                 sec=np.mean([a["r_security_unique_model"] for a in a_]), tokens=np.mean([a["tokens"] for a in g]) / 1e6,
                 capped=sum(a["tr"] for a in g), strict=V["strict_per_model"][m],
                 ccn=np.nanmean([a["r_lizard_avg_ccn"] for a in a_]), dup=np.nanmean([a["r_jscpd_duplication_percentage"] for a in a_]),
                 issues_app=np.mean([a["r_unique_issues"] for a in a_]))
V["per_model"] = PM
col = lambda k: np.array([PM[m][k] for m in MODELS], float)

# ------------------------------------------------------------------ omnibus and pairwise tests
M = mat("itt")
fr = stats.friedmanchisquare(*M.T); V["friedman"] = (fr.statistic, fr.pvalue, fr.statistic / (30 * 9))
fl = stats.friedmanchisquare(*mat("sloc").T); V["friedman_loc"] = (fl.statistic, fl.pvalue)
D = np.array([[cell[t, m]["dep"] for m in MODELS] for t in TASKS], int)
k = 10; cs, rs = D.sum(0), D.sum(1)
q = (k - 1) * (k * (cs ** 2).sum() - cs.sum() ** 2) / (k * rs.sum() - (rs ** 2).sum()); V["cochran"] = (q, stats.chi2.sf(q, k - 1))
pairs = []
for i, j in itertools.combinations(range(10), 2):
    d = M[:, i] - M[:, j]; nz = d[d != 0]
    pairs.append([MODELS[i], MODELS[j], d.mean() * 100, stats.wilcoxon(nz).pvalue if len(nz) else 1.0, int((d > 0).sum()), int((d < 0).sum())])
for p, a in zip(pairs, holm([p[3] for p in pairs])):
    p.append(float(a))
sig = [p for p in pairs if p[6] < 0.05]
V["pairs"] = pairs
V["n_sig"] = len(sig); V["sig_all_anthropic"] = all(p[0].startswith("Claude") or p[1].startswith("Claude") for p in sig)
V["sig_per_model"] = {m: sum(m in p[:2] for p in sig) for m in MODELS if m.startswith("Claude")}
V["sig_delta_range"] = (min(abs(p[2]) for p in sig), max(abs(p[2]) for p in sig))
V["beats"] = {m: sum(1 for p in sig if (p[0] == m and p[2] > 0) or (p[1] == m and p[2] < 0)) for m in MODELS}
g = M.mean(); sst = ((M - g) ** 2).sum()
V["var_template"], V["var_model"] = 10 * ((M.mean(1) - g) ** 2).sum() / sst * 100, 30 * ((M.mean(0) - g) ** 2).sum() / sst * 100

# ------------------------------------------------------------------ request budget
tr, fu = [a for a in apps if a["tr"]], [a for a in apps if not a["tr"]]
V["capped_n"] = len(tr); V["capped_itt"], V["finished_itt"] = np.mean([a["itt"] for a in tr]) * 100, np.mean([a["itt"] for a in fu]) * 100
V["capped_subscription"] = sum(a["tr"] for a in apps if a["route"] == "OpenCode Go"), sum(a["route"] == "OpenCode Go" for a in apps)
V["capped_gpt"] = sum(a["tr"] for a in by_m["GPT-6.1 Sol"])
V["anth_vs_other_finished"] = (np.mean([a["itt"] for a in apps if a["model"].startswith("Claude")]) * 100,
                               np.mean([a["itt"] for a in fu if not a["model"].startswith("Claude")]) * 100)
V["failures_capped"] = sum(a["tr"] for a in apps if not a["dep"]), sum(not a["dep"] for a in apps)

# ------------------------------------------------------------------ acceptance checks
ck = [c for c in checks if c["status"] in ("pass", "fail", "skipped")]
V["checks_n"] = len(ck)
V["cat"] = {c: (sum(x["category"] == c for x in ck), 100 * np.mean([x["status"] == "pass" for x in ck if x["category"] == c])) for c in sorted({x["category"] for x in ck})}
V["stated"] = {s: (sum(x["stated"] == s for x in ck), 100 * np.mean([x["status"] == "pass" for x in ck if x["stated"] == s])) for s in ("True", "False")}
kinds = {}
for x in ck:
    kinds.setdefault(x["check"].split(".")[-1], []).append(x["status"] == "pass")
V["check_kinds"] = {k_: (len(v), sum(v), 100 * np.mean(v)) for k_, v in kinds.items() if len(v) >= 40}
V["functional_by_model"] = {m: 100 * np.mean([x["status"] == "pass" for x in ck if x["model"] == m and x["category"] == "functional"]) for m in MODELS}

# ------------------------------------------------------------------ probes
T_ = ("exploited", "not_exploited")
V["probes"] = {k_: (sum(p["kind"] == k_ for p in probes), sum(p["kind"] == k_ and p["status"] in T_ for p in probes), sum(p["kind"] == k_ and p["status"] == "exploited" for p in probes))
               for k_ in sorted({p["kind"] for p in probes})}
V["probes_total"] = (len(probes), sum(p["status"] in T_ for p in probes), sum(p["status"] == "exploited" for p in probes), len({p["run_id"] for p in probes if p["status"] == "exploited"}))
V["probes_by_model"] = {m: sum(p["status"] == "exploited" and p["model"] == m for p in probes) for m in MODELS}

# ------------------------------------------------------------------ multi-criteria ranking
X = np.column_stack([col("deploy"), col("itt"), col("dkloc"), col("sec"), col("tokens")])
W = np.array([0.30, 0.30, 0.15, 0.15, 0.10]); SIGN = np.array([1, 1, -1, -1, -1])


def topsis(X, w):
    Vn = X / np.sqrt((X ** 2).sum(0)) * w
    best, worst = np.where(SIGN > 0, Vn.max(0), Vn.min(0)), np.where(SIGN > 0, Vn.min(0), Vn.max(0))
    dp, dm = np.sqrt(((Vn - best) ** 2).sum(1)), np.sqrt(((Vn - worst) ** 2).sum(1))
    return dm / (dp + dm)


def wsm(X, w):
    Z = (X - X.min(0)) / (X.max(0) - X.min(0)); return np.where(SIGN > 0, Z, 1 - Z) @ w


t0, s0 = topsis(X, W), wsm(X, W)
rk = lambda s: stats.rankdata(-s, method="min").astype(int)
V["topsis"] = {m: (float(t0[i]), int(rk(t0)[i]), float(s0[i]), int(rk(s0)[i])) for i, m in enumerate(MODELS)}
V["rho_topsis_wsm"] = spearman(t0, s0); V["tau_topsis_wsm"] = float(stats.kendalltau(t0, s0).statistic)
V["rho_equal"] = spearman(t0, topsis(X, np.full(5, 0.2)))
oat = {}
for j, name in enumerate(["deploy", "compliance", "dkloc", "sec", "tokens"]):
    for f in (0.5, 1.5):
        w = W.copy(); w[j] *= f; oat[f"{name} x{f}"] = spearman(t0, topsis(X, w / w.sum()))
V["oat"] = oat; V["oat_ge_093"] = sum(v >= 0.925 for v in oat.values())
V["rho_no_tokens"] = spearman(t0, topsis(X, np.array([0.30, 0.30, 0.15, 0.15, 0.0]) / 0.9))
r = np.random.default_rng(20261109); Dn = 100000
rw = np.array([rk(topsis(X, r.dirichlet(20 * W))) for _ in range(Dn)])
V["mc_first"] = {m: float((rw[:, i] == 1).mean()) for i, m in enumerate(MODELS) if (rw[:, i] == 1).mean() > 0.005}
V["mc_rank_interval"] = {m: (int(np.percentile(rw[:, i], 2.5)), int(np.percentile(rw[:, i], 97.5))) for i, m in enumerate(MODELS)}
V["mc_range_ge5"] = sum((hi - lo) >= 4 for lo, hi in V["mc_rank_interval"].values())

# ------------------------------------------------------------------ correlations, model level (exact permutation p)
price = {m: v for m, v in RES["price_models"].items()}
capped = col("capped") / 30 * 100
par = {"Tokens/App": col("tokens"), "Capped runs (%)": capped}
outc = {"Deploy%": col("deploy"), "LOC/App": col("loc"), "D/kLOC": col("dkloc"), "Compl.%": col("itt")}
corr = []
for pn, pv in par.items():
    for on, ov in outc.items():
        lo, hi = boot_rho(pv, ov)
        corr.append([pn, on, 10, spearman(pv, ov), lo, hi, perm_exact(pv, ov)])
idx = [MODELS.index(m) for m in price]; pv = np.array([price[m] for m in price])
for on, ov in outc.items():
    corr.append(["Out $/Mtok", on, len(idx), spearman(pv, ov[idx]), float("nan"), float("nan"), perm_exact(pv, ov[idx])])
for c, a in zip(corr, holm([c[6] for c in corr])):
    c.append(float(a))
V["correlations"] = corr
V["rho_loc_dkloc"] = (spearman(col("loc"), col("dkloc")), perm_exact(col("loc"), col("dkloc")))
ex = [i for i, m in enumerate(MODELS) if m != "GPT-6.1 Sol"]
V["rho_loc_dkloc_without_gpt"] = (spearman(col("loc")[ex], col("dkloc")[ex]), perm_exact(col("loc")[ex], col("dkloc")[ex]))
V["rho_loc_issues_per_app"] = spearman(col("loc"), np.array([np.mean([a["r_code_unique_model"] for a in by_m[m] if a["an"]]) for m in MODELS]))

# task level (n = 30) and application level (n = deployed and analysed, centred on the task mean)
ep = {t["task"]: t["endpoints"] for t in RES["per_task"]}
x = np.array([ep[t] for t in TASKS], float); y = np.round(M.mean(1), 12)   # rounded so that equal means are ranked as ties whatever the summation order
r2 = np.random.default_rng(20261109); rho = spearman(x, y)
pp = np.array([spearman(x, r2.permutation(y)) for _ in range(20000)])
V["rho_endpoints"] = (rho, float((np.sum(np.abs(pp) >= abs(rho) - 1e-12) + 1) / 20001), boot_rho(x, y, 5000))
f2 = [a for a in apps if a["dep"] and a["an"]]


def centred(key):
    mu = {t: np.mean([a[key] for a in f2 if a["task"] == t]) for t in TASKS}
    return np.array([a[key] - mu[a["task"]] for a in f2])


V["app_level_n"] = len(f2)
V["rho_app_loc_itt"] = spearman(centred("sloc"), centred("itt")); V["rho_app_tokens_itt"] = spearman(centred("tokens"), centred("itt"))

# leaderboard rating (LMArena WebDev, 8 Nov 2026; Table 2) vs outcomes, seven rated models: paper reports rho = 0.14 (p = 0.78) and 0.11 (p = 0.84)
WEBDEV = {"DeepSeek V4 Pro": 1581.01, "DeepSeek V4.1 Flash": 1620.75, "MiMo v2.6 Flash": 1635.91, "MiMo v2.6 Pro": 1624.33, "MiniMax M3": 1484.1, "Qwen3.8 Flash": 1624.18, "GPT-6.1 Sol": 1742.64}   # unrounded; see leaderboards.py for all three ratings
wd = np.array(list(WEBDEV.values()), float)
V["webdev"] = {k_: (spearman(wd, np.array([PM[m][k_] for m in WEBDEV])), perm_exact(wd, np.array([PM[m][k_] for m in WEBDEV]))) for k_ in ("itt", "dkloc")}

json.dump(V, open(os.path.join(OUT, "verify.json"), "w", encoding="utf8"), indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o))

# ------------------------------------------------------------------ report against the paper
EXP = [("deployed", V["n_deployed"], 291), ("analysed", V["n_analysed"], 298), ("compliance all %", V["itt_mean"], 82.7), ("compliance deployed %", V["deployed_mean"], 85.3),
       ("pass every check", V["strict"], 25), ("LOC total", V["loc_total"], 370515), ("LOC backend", V["loc_backend"], 120144), ("LOC frontend", V["loc_frontend"], 250371),
       ("test LOC", V["test_loc"], 24748), ("raw findings", V["raw"], 12084), ("unique issues", V["unique"], 11018), ("unique/app mean", V["unique_per_app_mean"], 37.0),
       ("unique/app median", V["unique_per_app_median"], 27), ("issues in model code", V["code_model"], 5669), ("per kLOC", V["code_model_per_kloc"], 15.3),
       ("Friedman chi2", V["friedman"][0], 89.3), ("Friedman LOC chi2", V["friedman_loc"][0], 163.8), ("Cochran Q", V["cochran"][0], 18.8), ("Cochran p", V["cochran"][1], 0.027),
       ("significant pairs", V["n_sig"], 15), ("variation template %", V["var_template"], 19.5), ("variation model %", V["var_model"], 9.7),
       ("capped compliance %", V["capped_itt"], 78.8), ("finished compliance %", V["finished_itt"], 86.4), ("Anthropic %", V["anth_vs_other_finished"][0], 90.0),
       ("others finished %", V["anth_vs_other_finished"][1], 84.1), ("capped subscription", V["capped_subscription"][0], 137), ("capped GPT", V["capped_gpt"], 8),
       ("checks stated n", V["stated"]["True"][0], 2988), ("stated %", V["stated"]["True"][1], 97.5), ("unstated n", V["stated"]["False"][0], 2715), ("unstated %", V["stated"]["False"][1], 71.6),
       ("functional %", V["cat"]["functional"][1], 92.2), ("auth %", V["cat"]["auth"][1], 98.8), ("ownership %", V["cat"]["ownership"][1], 97.6), ("validation %", V["cat"]["validation"][1], 49.4),
       ("probes planned", V["probes_total"][0], 553), ("probes tested", V["probes_total"][1], 396), ("probes exploited", V["probes_total"][2], 19),
       ("TOPSIS best", max(t0), 0.831), ("rho TOPSIS-WSM", V["rho_topsis_wsm"], 0.59), ("rho equal weights", V["rho_equal"], 0.98), ("rho without tokens", V["rho_no_tokens"], 0.31),
       ("one-at-a-time >= 0.93", V["oat_ge_093"], 8), ("rho LOC-D/kLOC", V["rho_loc_dkloc"][0], -0.73), ("rho endpoints", V["rho_endpoints"][0], -0.37),
       ("rho app LOC", V["rho_app_loc_itt"], -0.22), ("rho app tokens", V["rho_app_tokens_itt"], -0.32)]
bad = 0
for name, got, want in EXP:
    tol = 0.5 * 10 ** -(len(str(want).split(".")[1]) if "." in str(want) else 0) + 1e-9
    ok = abs(got - want) <= tol; bad += not ok
    print(f"{'ok ' if ok else 'DIFF'} {name:28s} computed {got:.4f}  paper {want}")
print("differences:", bad)
print("\nper model:"); [print(f"  {m:20s} dep {PM[m]['deploy']*100:5.1f} itt {PM[m]['itt']*100:5.1f} [{PM[m]['itt_ci'][0]*100:.1f}, {PM[m]['itt_ci'][1]*100:.1f}] sd {PM[m]['itt_sd']*100:.1f} dep-only {PM[m]['dep_only']*100:.1f} strict {PM[m]['strict']} loc {PM[m]['loc']:.0f} dkloc {PM[m]['dkloc']:.2f} sec {PM[m]['sec']:.2f} tok {PM[m]['tokens']:.2f} cap {PM[m]['capped']} ccn {PM[m]['ccn']:.2f} dup {PM[m]['dup']:.1f} iss {PM[m]['issues_app']:.1f} beats {V['beats'][m]}") for m in MODELS]
print("\ncorrelations (rho, CI, exact p, Holm):"); [print(f"  {c[0]:16s} {c[1]:8s} n={c[2]:2d} {c[3]:+.2f} [{c[4]:+.2f}, {c[5]:+.2f}] p={c[6]:.3f} holm={c[7]:.3f}") for c in corr]
for k_ in ("deploy_ci", "strict_ci", "outcomes", "lock", "friedman", "cochran", "sig_per_model", "sig_all_anthropic", "sig_delta_range", "capped_n", "failures_capped", "check_kinds", "functional_by_model",
           "probes", "probes_by_model", "topsis", "tau_topsis_wsm", "oat", "mc_first", "mc_rank_interval", "mc_range_ge5", "rho_loc_dkloc", "rho_loc_dkloc_without_gpt", "rho_loc_issues_per_app",
           "rho_endpoints", "app_level_n", "cat"):
    print(k_, "=", V[k_])
