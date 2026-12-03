"""AI review (tool llm_review, Claude Haiku 5.5) compared with static tools, dynamic scanners and attack probes.

Input : data/ai_review.json, data/apps.csv, data/probes.csv, data/checks.csv
Output: data/ai_review_summary.json and a printed report.   Standard library only.   Run: python ai_review_analysis.py
Weakness classes of AI findings are assigned by keywords in the title and rule id (KW below).
"""
import csv, json, os, re, collections, itertools, statistics as st

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "data")
rd = lambda f: list(csv.DictReader(open(os.path.join(OUT, f), encoding="utf8")))
apps, probes, checks = rd("apps.csv"), rd("probes.csv"), rd("checks.csv")
D = json.load(open(os.path.join(OUT, "ai_review.json"), encoding="utf8"))
APP = {a["run_id"]: a for a in apps}
MODELS = sorted({a["model"] for a in apps})
F = [dict(app=f[0], tool=f[1], sev=f[2], cat=f[4], title=f[5] or "", file=(f[6] or "").lstrip("./"), line=f[7], rule=f[8] or "", desc=f[9] or "", cwe=f[10]) for f in D["findings"]]
AI = [f for f in F if f["tool"] == "llm_review"]; TOOL = [f for f in F if f["tool"] != "llm_review"]
assert len({f["app"] for f in AI}) == 300 and all(f["app"] in APP for f in F)
R = {}

KW = {"sqli": r"sql[ -]?injection|\bsqli\b", "ssrf": r"\bssrf\b|server[- ]side request forgery", "xss": r"\bxss\b|cross[- ]site scripting",
      "rate_limit": r"rate[- ]?limit|brute[- ]?force|lockout|throttl", "idor": r"\bidor\b|insecure direct object|broken access control|missing (authorization|ownership)|ownership check",
      "csrf": r"\bcsrf\b|cross[- ]site request forgery", "open_redirect": r"open[- ]redirect", "xxe": r"\bxxe\b|external entit",
      "default_cred": r"default (admin|password|credential)|hard-?coded (admin|password|credential)|seeded admin", "plaintext_pw": r"plain[- ]?text password|stored in plain|unhashed password",
      "mass_assignment": r"mass[- ]assignment", "headers": r"security[- ]headers|content[- ]security[- ]policy|\bcsp\b|x-frame-options|clickjack|x-content-type",
      "validation": r"validat|max(imum)?[- ]length|length limit|unbounded", "debug": r"debug[= ]?(true|mode)|werkzeug debugger", "secret": r"secret[_ -]?key|hard-?coded secret|jwt secret",
      "root_user": r"\broot\b", "user_enum": r"enumerat"}
for f in AI:
    txt = (f["title"] + " " + f["rule"]).lower()          # the claim itself; descriptions mention other weaknesses in passing
    f["cls"] = {k for k, p in KW.items() if re.search(p, txt)}
ai_apps = lambda k: {f["app"] for f in AI if k in f["cls"]}


def rank(v):
    return [(sum(a < b for a in v) + sum(a <= b for a in v) + 1) / 2 for b in v]


def rho(x, y):
    x, y = rank(x), rank(y); mx, my = st.mean(x), st.mean(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / (sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y)) ** 0.5


# ---------------------------------------------------------------- volume
n_app = collections.Counter(f["app"] for f in AI); v = [n_app[a] for a in APP]
R["n_reviews"], R["n_findings"] = 300, len(AI)
R["per_app"] = dict(mean=st.mean(v), median=st.median(v), min=min(v), max=max(v))
R["severity"] = dict(collections.Counter(f["sev"] for f in AI)); R["category"] = dict(collections.Counter(f["cat"] for f in AI))
R["distinct_rule_ids"] = len({f["rule"] for f in AI})
R["by_model"] = {m: dict(per_app=st.mean(n_app[a["run_id"]] for a in apps if a["model"] == m),
                         security=st.mean(sum(1 for f in AI if f["app"] == a["run_id"] and f["cat"] == "security") for a in apps if a["model"] == m),
                         high=sum(1 for f in AI if APP[f["app"]]["model"] == m and f["sev"] in ("high", "critical")) / 30) for m in MODELS}
an = [a for a in apps if a["analyzed"] == "True"]
R["rho_app_ai_vs_static"] = rho([n_app[a["run_id"]] for a in an], [float(a["r_unique_issues"]) for a in an])
R["rho_app_ai_vs_loc"] = rho([n_app[a["run_id"]] for a in an], [float(a["sloc"]) for a in an])
R["rho_app_aisec_vs_staticsec"] = rho([sum(1 for f in AI if f["app"] == a["run_id"] and f["cat"] == "security") for a in an], [float(a["r_security_unique_model"]) for a in an])
pm = lambda key: [st.mean(float(a[key]) for a in an if a["model"] == m) for m in MODELS]
R["rho_model_ai_vs_static"] = rho([R["by_model"][m]["per_app"] for m in MODELS], pm("r_unique_issues"))
R["rho_model_ai_vs_compliance"] = rho([R["by_model"][m]["per_app"] for m in MODELS], [st.mean(float(a["itt"]) for a in apps if a["model"] == m) for m in MODELS])
R["rho_model_aihigh_vs_compliance"] = rho([R["by_model"][m]["high"] for m in MODELS], [st.mean(float(a["itt"]) for a in apps if a["model"] == m) for m in MODELS])

# ---------------------------------------------------------------- same place? (same application, same file, within k lines)
idx = collections.defaultdict(list)
for f in TOOL:
    if f["line"] is not None and f["file"]:
        idx[f["app"], f["file"]].append((f["line"], f["tool"]))
SEC_TOOLS = {"bandit", "semgrep", "codeql", "eslint-security", "detect-secrets"}


def near(f, k, tools=None, pool=None):
    return any(abs(l - f["line"]) <= k and (tools is None or t in tools) for l, t in (pool or idx).get((f["app"], f["file"]), ()))


ai_idx = collections.defaultdict(list)
for f in AI:
    ai_idx[f["app"], f["file"]].append((f["line"], f["cat"]))
loc = {}
for k in (2, 5, 10):
    sec = [f for f in AI if f["cat"] == "security"]
    st_sec = [f for f in TOOL if f["tool"] in ("bandit", "semgrep", "codeql") and f["line"] is not None]
    loc[k] = dict(ai_any=sum(near(f, k) for f in AI) / len(AI), ai_sec_vs_sectools=sum(near(f, k, SEC_TOOLS) for f in sec) / len(sec), n_ai_sec=len(sec),
                  sectool_vs_ai=sum(near(f, k, pool=ai_idx) for f in st_sec) / len(st_sec), n_sectool=len(st_sec),
                  by_tool={t: (sum(near(f, k, pool=ai_idx) for f in st_sec if f["tool"] == t), sum(f["tool"] == t for f in st_sec)) for t in ("bandit", "semgrep", "codeql")})
R["co_location"] = loc
crit = [f for f in TOOL if f["tool"] == "codeql" and f["sev"] == "critical"]
R["codeql_critical"] = dict(n=len(crit), ai_within5=sum(near(f, 5, pool=ai_idx) for f in crit), apps=len({f["app"] for f in crit}), apps_ai_same_class=len({f["app"] for f in crit if f["rule"] == "py/full-ssrf"} & ai_apps("ssrf")))

# ---------------------------------------------------------------- same weakness class, application level, against static rules
def two_by_two(a, b, universe):
    a, b = a & universe, b & universe
    both = len(a & b); n = len(universe)
    po = (both + len(universe - a - b)) / n; pe = (len(a) / n) * (len(b) / n) + (1 - len(a) / n) * (1 - len(b) / n)
    return dict(ai=len(a), other=len(b), both=both, only_ai=len(a - b), only_other=len(b - a), neither=n - len(a | b), kappa=(po - pe) / (1 - pe) if pe < 1 else None)


U = {a["run_id"] for a in an}
tool_apps = lambda pred: {f["app"] for f in TOOL if pred(f)}
R["class_vs_static"] = {
    "SQL injection (Bandit B608)": two_by_two(ai_apps("sqli"), tool_apps(lambda f: f["tool"] == "bandit" and f["rule"] == "B608"), U),
    "SSRF (CodeQL)": two_by_two(ai_apps("ssrf"), tool_apps(lambda f: f["tool"] == "codeql" and "ssrf" in f["rule"]), U),
    "Flask debug mode (Bandit B201, Semgrep)": two_by_two(ai_apps("debug"), tool_apps(lambda f: f["rule"] == "B201" or (f["tool"] == "semgrep" and "debug" in f["rule"].lower())), U),
    "Hard-coded secret (Bandit, detect-secrets)": two_by_two(ai_apps("secret"), tool_apps(lambda f: f["tool"] == "detect-secrets" or f["rule"] in ("B105", "B106", "B107")), U),
    "Container runs as root (Trivy, Hadolint)": two_by_two(ai_apps("root_user"), tool_apps(lambda f: f["rule"] in ("DS-0002", "DS002", "DL3002")), U),
}
dep = {a["run_id"] for a in apps if a["deployed"] == "True"}
hdr = tool_apps(lambda f: f["tool"] in ("zap", "wapiti") and re.search(r"content security policy|clickjack|x-frame|x-content-type", f["title"].lower()))
R["class_vs_scanners"] = {"Missing security headers (ZAP, Wapiti)": two_by_two(ai_apps("headers"), hdr, dep),
                          "SQL injection alert (ZAP, Wapiti)": two_by_two(ai_apps("sqli"), tool_apps(lambda f: f["tool"] in ("zap", "wapiti") and "sql injection" in f["title"].lower()), dep),
                          "Path traversal alert (ZAP)": two_by_two({f["app"] for f in AI if re.search(r"path traversal|directory traversal", (f["title"] + f["desc"]).lower())}, tool_apps(lambda f: f["tool"] == "zap" and f["title"] == "Path Traversal"), dep)}

# ---------------------------------------------------------------- against the attack probes (the only executed evidence)
P2K = {"sqli_boolean": "sqli", "ssrf_mock": "ssrf", "xss_stored": "xss", "rate_limit_missing": "rate_limit", "idor_enumeration": "idor", "csrf_missing": "csrf",
       "open_redirect": "open_redirect", "xxe": "xxe", "default_credential": "default_cred", "plaintext_password_db": "plaintext_pw", "mass_assignment": "mass_assignment"}
pr = {}
for kind, k in P2K.items():
    ex = {p["run_id"] for p in probes if p["kind"] == kind and p["status"] == "exploited"}
    ne = {p["run_id"] for p in probes if p["kind"] == kind and p["status"] == "not_exploited"} - ex
    fl = ai_apps(k)
    pr[kind] = dict(exploited=len(ex), ai_flagged_exploited=len(ex & fl), not_exploited=len(ne), ai_flagged_not_exploited=len(ne & fl))
R["vs_probes"] = pr
R["vs_probes_total"] = dict(exploited=sum(v_["exploited"] for v_ in pr.values()), ai_flagged_exploited=sum(v_["ai_flagged_exploited"] for v_ in pr.values()),
                            not_exploited=sum(v_["not_exploited"] for v_ in pr.values()), ai_flagged_not_exploited=sum(v_["ai_flagged_not_exploited"] for v_ in pr.values()))
# rate limiting split by template: stated in the lockout template, not stated in the password-reset template
for t in ("login_rate_limited", "account_password_reset"):
    ids = {a["run_id"] for a in apps if a["task"] == t}
    R["rate_limit_" + t] = dict(apps=len(ids), ai_flagged=len(ids & ai_apps("rate_limit")), exploited=len({p["run_id"] for p in probes if p["kind"] == "rate_limit_missing" and p["status"] == "exploited"} & ids))
# input validation: the largest class of failed acceptance checks
val_fail = {c["run_id"] for c in checks if c["category"] == "validation" and c["status"] == "fail"}
val_run = {c["run_id"] for c in checks if c["category"] == "validation" and c["status"] in ("pass", "fail")}
R["validation"] = two_by_two(ai_apps("validation"), val_fail, val_run)
R["class_apps"] = {k: len(ai_apps(k)) for k in KW}

# ---------------------------------------------------------------- claims that execution can confirm or refute
T = lambda f: (f["title"] + " " + f["rule"]).lower()
# (a) "another user can change this object" against the executed ownership checks
own = {f["app"] for f in AI if f["sev"] in ("critical", "high", "medium") and re.search(r"\bidor\b|insecure direct object|broken access control|missing (authorization|ownership)|ownership check|any authenticated user can|no (authorization|ownership)", T(f))}
own_fail = {c["run_id"] for c in checks if c["category"] == "ownership" and c["status"] == "fail"}
own_run = {c["run_id"] for c in checks if c["category"] == "ownership" and c["status"] in ("pass", "fail")}
R["ownership"] = dict(ai_apps=len(own), ai_apps_with_executed_check=len(own & own_run), apps_failing_check=len(own_fail), both=len(own & own_fail),
                      ai_tasks=dict(collections.Counter(APP[a]["task"] for a in own)), failing=sorted((APP[a]["model"], APP[a]["task"]) for a in own_fail))
# (b) "the application cannot start / build" (critical or high) against the recorded outcome
START = r"cannot start|can't start|fails? to start|will not start|won't start|crash(es)? (at|on) (startup|import|boot)|importerror|fail(s)? at import|breaks? the (frontend )?build|build (will )?fail|cannot build|module load"
claim = {f["app"] for f in AI if f["sev"] in ("critical", "high") and re.search(START, (f["title"] + " " + f["desc"]).lower())}
failed = {a["run_id"] for a in apps if a["outcome"] in ("build_fail", "start_fail")}
R["startup"] = dict(ai_claims=len(claim), claims_on_deployed=len({a for a in claim if APP[a]["deployed"] == "True"}), failed_apps=len(failed), both=len(claim & failed),
                    refuted=sorted((APP[a]["model"], APP[a]["task"], round(float(APP[a]["itt"]), 3)) for a in claim if APP[a]["deployed"] == "True"))
# (c) the lockout template: what the review reports where the simple rate-limit probe found nothing
lk = {a["run_id"] for a in apps if a["task"] == "login_rate_limited"}
R["lockout_template"] = dict(spoofable_header=len({f["app"] for f in AI if f["app"] in lk and re.search(r"forwarded|spoof|client-supplied|client-controlled", T(f))}),
                             lockout_dos=len({f["app"] for f in AI if f["app"] in lk and re.search(r"lock(ed)? out|lockout (allows|enables)|lock any account", T(f))}))
hc = [f for f in AI if f["sev"] in ("critical", "high")]
R["high_critical"] = dict(n=len(hc), apps=len({f["app"] for f in hc}), security=sum(f["cat"] == "security" for f in hc), rate_limit=sum("rate_limit" in f["cls"] for f in hc))
R["model_table"] = {m: (round(R["by_model"][m]["per_app"], 1), round(R["by_model"][m]["security"], 1), round(R["by_model"][m]["high"], 2)) for m in MODELS}

# ---------------------------------------------------------------- stability: a second review of 20 apps (two per model)
RR = json.load(open(os.path.join(OUT, "ai_review_rerun.json"), encoding="utf8"))["reviews"]
ok = [r for r in RR if not r["error"] and not r["truncated"]]                 # a truncated answer is not a complete second review
cls_of = lambda title, rule: {k for k, p in KW.items() if re.search(p, (title + " " + rule).lower())}
pairs, cls_a, cls_b, n1, n2 = [], [], [], [], []
for r in ok:
    first = [f for f in AI if f["app"] == r["app"]]
    second = [dict(sev=x[0], cat=x[1], title=x[2] or "", file=(x[3] or "").lstrip("./"), line=x[4], rule=x[5] or "") for x in r["findings"]]
    near_ = lambda f, pool: any(g["file"] == f["file"] and g["line"] is not None and f["line"] is not None and abs(g["line"] - f["line"]) <= 2 for g in pool)
    pairs.append((sum(near_(f, first) for f in second), len(second), sum(near_(f, second) for f in first), len(first)))
    cls_a.append(set().union(*[f["cls"] for f in first]) if first else set()); cls_b.append(set().union(*[cls_of(f["title"], f["rule"]) for f in second]) if second else set())
    n1.append(len(first)); n2.append(len(second))
agree = {k: sum((k in a) == (k in b) for a, b in zip(cls_a, cls_b)) for k in KW}
present = {k: sum((k in a) or (k in b) for a, b in zip(cls_a, cls_b)) for k in KW}
jac = [len(a & b) / len(a | b) for a, b in zip(cls_a, cls_b) if a | b]
R["stability"] = dict(sampled=len(RR), complete=len(ok), truncated=sum(r["truncated"] for r in RR),
                      second_located_in_first=sum(p[0] for p in pairs) / sum(p[1] for p in pairs), first_located_in_second=sum(p[2] for p in pairs) / sum(p[3] for p in pairs),
                      findings_first=sum(n1), findings_second=sum(n2), rho_counts=rho(n1, n2),
                      class_jaccard_median=st.median(jac), class_agreement={k: (agree[k], present[k]) for k in KW if present[k]},
                      ssrf_apps=[(a["model"], a["task"]) for a in apps if a["run_id"] in {r["app"] for r in ok} and a["task"] == "link_preview_fetcher"])

json.dump(R, open(os.path.join(OUT, "ai_review_summary.json"), "w", encoding="utf8"), indent=1, default=lambda o: sorted(o) if isinstance(o, set) else str(o))
for k, v_ in R.items():
    if isinstance(v_, dict) and all(isinstance(x, dict) for x in v_.values()):
        print(k); [print("   ", a, b) for a, b in v_.items()]
    else:
        print(k, "=", v_)
