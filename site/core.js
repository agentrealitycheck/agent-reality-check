/* ===========================================================================
   Agent Reality Check: data core                                 site/core.js
   ---------------------------------------------------------------------------
   The single source of truth for every number the site shows. This file turns
   window.ARC_DATA into one computed object, window.ARC. site/app.js renders
   window.ARC and never derives a pass, a delta, a rate, a count, a rank or a
   link from ARC_DATA itself, so no two parts of the page can disagree.
   Tests: tests/core.html (open it through a local web server; its title
   reads "PASS n/n" when every test passes).

   ES5, no DOM access, no dependencies. Load order in site/index.html:
     <script src="data.js"></script>   window.ARC_DATA: runner/run.py rewrites it after each run
     <script src="core.js"></script>   this file: window.ARC_CORE and window.ARC
     <script src="app.js"></script>    renders window.ARC into the page

   API SUMMARY (field-by-field reference below)
     ARC_CORE.compute(data) -> ARC     pure: never throws, never mutates data
     ARC_CORE.isPass, deltaOf, fmt*, pct, usd, esc, verdict: static helpers
     ARC  run metadata (day, date, sample, THR, GT, UNIT, SLOT, task), models,
          today's results and counts, fails, traces, history (series, days,
          rateAt, outcomeAt, latestRate), standings, roadmap, repo and
          evidence links, form helpers (issueUrl, validateSubmission),
          formatters, and facts for headlines and the share card.

   RULES (same as runner/run.py and METHODOLOGY.md)
     THR    = config.passThresholdPct (default 1)                    today 0.1
     delta  = (answer - GT) / GT * 100, in percent; null without an answer or GT
     pass   = delta != null && delta <= 1e-9 && delta >= -THR - 1e-9
              so an answer above the ground truth fails, and no answer fails.
              The 1e-9 is a rounding margin in percent (a relative 1e-11). For a
              ground truth of 100 SOL or more it is wider than one lamport, so an
              answer one lamport above such a ground truth passes, in run.py too.
     void   = result.void === true && answer == null  (the provider API failed
              while the model still had tool calls left): never counted as a
              pass or a fail. A provider error on the final submit-only turn,
              after all tool calls are used, is not void: the runner records
              it as a fail with no answer.
     Unknown model ids are dropped everywhere. Every known model gets a result
     row (an empty one, counted as a fail, when the runner sent none).
     Log marks: "1" pass, "0" fail, "-" void or not run (not an attempt; the
     cumulative rate carries over). History series are right-aligned to today.

   How site/app.js shows some fields (the values here are unchanged):
     exact  printed only when the answer equals the ground truth to the last
            digit, since the flag below also accepts the rounding margin
     note   for an above-ground-truth fail, "hallucinated route" names a cause
            the scorer cannot know; the page prints "no frozen route offered
            this output" instead (and flags a likely decimals mistake)
     void   prints "-" for answer and delta, as METHODOLOGY.md says
     roadmap  in practice, a run whose category names a phase that does not
            cover today's day shows that phase as the one running

   Example values ("today") are from site/data.js of 2026-11-26: day 11, practice.

   window.ARC_CORE  (static, data-independent)
     version  "1.0.0"     EPS  1e-9
     compute(data)        -> ARC object below. Pure: never throws, never mutates data.
     isNum(v)             -> bool
     deltaOf(answer, gt)  -> number|null
     isPass(delta, thr)   -> bool
     fmtDelta, fmtBps, fmtAnswer, fmtSeconds, usd, pct, esc, verdict: as on ARC below

   window.ARC = ARC_CORE.compute(window.ARC_DATA || {})
   field                type                 today
   ---------------------------------------------------------------------------
   version              string               "1.0.0"
   hasData              bool                 true  (false when there are no models)
   raw                  object               the ARC_DATA object passed in ({} for non-object input; read-only)
   error                string|undefined     set only if compute threw while loading (never expected)
   sample               bool                 true  (practice runs: say so on the page, keep noindex)
   mode                 "practice"|"live"    "practice"
   day                  int >= 1             11
   totalDays            int >= day           60
   date                 string|null          "2026-11-26"
   category             string               "Swap routing"
   THR                  number (percent)     0.1
   thrBps               int                  10
   maxSteps             int                  10
   GT                   number|null          14.038981536
   UNIT                 string               "SOL"
   SLOT                 string|number|null   "474,183,867"
   SLOT_LABEL           "Slot"|"Block"       "Slot"
   gtText               string               "14.038981536 SOL"  ("n/a" without GT)
   task                 object
     .title             string               "Swap 1000 USDC to SOL"
     .prompt            string               "You have 1000 USDC on Solana. Using only the provided tools, ..."
     .source            string               "Jupiter quote, snapshotted"
     .sourceShort       string               "Jupiter quote"
     .verify            string               "Ground truth and every tool response are snapshotted once at this slot, ..."
     .tools             string[]             ["get_token_info", "list_dexes", "get_quote"]
     .gt .unit .gtText  same as GT, UNIT, gtText
     .slot .slotLabel   same as SLOT, SLOT_LABEL
     .slotNumber        number|null          474183867
     .slotUrl           string|null          "https://explorer.solana.com/block/474183867"
   models               Model[]              5, in config order
     Model = { id "gemini", index 0, name "Gemini", vendor "Google",
               color "#afa9ec" (validated hex, else "#8b98a5"), modelId "gemini-3.5-flash",
               provider "Google AI Studio (free tier)", params "temperature 0",
               failure "Most often: no answer (2 of 2 fails)" (default "Not enough data yet") }
   modelById            {id: Model}
   known(id)            -> bool              known("gemini") true
   results              Result[]             pass, then fail, then void; inside each group
                                             |delta| ascending (no delta last), then name.
                                             today: gemma, gptoss, nemotron, qwen, gemini
     Result = { model "qwen", name "Qwen", color "#fac775", index 2,
                answer 14.03898153 (number|null), delta -4.27e-8 (percent, number|null),
                pass true, void false, missing false (true = synthesised empty row),
                exact false (pass with |delta| <= 1e-9), cost 0 (USD), steps 3, latency 20.3 (s),
                status "pass" ("pass"|"fail"|"void"), verdict "Pass" ("Pass"|"Fail"|"Void"),
                kind "pass" ("pass"|"above"|"below"|"no-answer"|"no-result"|"unscored"|"void"),
                isFailOfTheDay false, answerText "14.03898153" (no unit; "none"),
                deltaText "-0.00%", bpsText "0 bps", note "At most 0.1% below the best route. Pass." }
     gemini today: answer null, status "fail", kind "no-answer", steps 10, latency 1223.3,
                   isFailOfTheDay true, note "No answer after 10 steps."
   resultById           {id: Result}
   passCount            int                  4
   failCount            int                  1
   voidCount            int                  0
   counted              int                  5  (passCount + failCount; voids excluded)
   exactCount           int                  3
   failOfTheDay         object|null          { model "gemini", name "Gemini", color "#afa9ec",
                                               text "No answer after 10 steps." }
   fails                Fail[]               4, runner order (newest first, at most 24)
     Fail = { day 9, model "qwen", name "Qwen", color "#fac775", category "Swap routing",
              title "Answered +99900.00% above the best reachable output", rule "above best",
              gt 0.405642393, answer 405.642393, unit "mSOL", delta 99900.00000000001,
              loss "+99900.00%" ("no answer" when unanswered), gtText "0.405642393 mSOL",
              answerText "405.642393" (no unit), isToday false,
              evidenceUrl repoUrl + "/blob/main/runs/practice/day-09.json",
              evidencePath "runs/practice/day-09.json" }
   traces               {id: Step[]}         every known model; [] when missing
     Step = { t "tool", x "get_token_info({ symbol: \"USDC\" })",
              type "tool" ("think"|"tool"|"result"|"error"|"answer"|"other"), other fields kept }
     today: gemini 21 steps, gptoss 7, qwen 7, nemotron 7, gemma 10
   series               {id: Series}
     Series (gemini) = { rates [null,null,null,0,50,66.67,75,75,75,75,60] (cumulative %),
       outcomes [null,null,null,0,1,1,1,null,null,null,0], passes 3, attempts 5, fails 2,
       costs [0 x 11], avgCost 0, hasLog true, latest 60,
       ratesAligned, outcomesAligned (same arrays left-padded with null to N_HIST) }
   N_HIST               int                  11  (length of the longest series)
   FIRST_DAY            int                  1   (DAY - N_HIST + 1; index i is day FIRST_DAY + i)
   days                 int[]                [1, 2, ..., 11]
   daily                Day[]                one per history day
     Day = { index 10, day 11, date "2026-11-26", passes 4, fails 1, counted 5,
             outcomes {gemini 0, gptoss 1, qwen 1, nemotron 1, gemma 1} (1|0|null) }
   latest               {id: number|null}    {gemini 60, gptoss 100, qwen 90, nemotron 90.909..., gemma 100}
   rateAt(id, i)        -> number|null       rateAt("qwen", 10) 90
   outcomeAt(id, i)     -> 1|0|null          outcomeAt("gemini", 10) 0
   latestRate(id)       -> number|null       latestRate("nemotron") 90.909...
   totals               object
     .runs              int                  44  (0/1 marks in the log; stats.runsTotal without a log)
     .computeUsd        number               0
     .avgCostPerRun     number|null          0
     .avgCostPerModel   {id: number|null}    {gemini 0, gptoss 0, qwen 0, nemotron 0, gemma 0}
     .storedPct         number               100
     .modelCount        int                  5
   storedPct            number               100
   standings            Standing[]           rate desc, then attempts desc, then name.
                                             today: GPT-OSS 10/10, Gemma 8/8, Nemotron 10/11,
                                             Qwen 9/10, Gemini 3/5
     Standing = { model "gptoss", name "GPT-OSS", color "#85b7eb", index 1, rank 1,
                  tied false (same rate and attempts as a neighbour), passes 10, attempts 10,
                  fails 0, rate 100 (number|null), rateText "100%",
                  last7 {passes 7, attempts 7, rate 100} (days DAY-6 to DAY),
                  change7 0 (points vs 7 days ago, 1 dp; null under 8 days),
                  streak {kind "pass", length 10} (voids skipped), today "pass", hasLog true }
   noisePts             int|null             42  (rate gaps under this many points are noise)
   roadmap              object
     .phases            Phase[]              4
       Phase = { index 0, from 1, to 15, name "Swap routing",
                 desc "Best route and output for a fixed swap.",
                 verify "Frozen aggregator quote at a fixed slot (offchain). ...",
                 days 15, now true, status "now" ("done"|"now"|"next") }
     .current           Phase|null           the "Swap routing" phase
     .currentIndex      int                  0  (-1 when no phase covers today)
     .next              Phase|null           the "Honeypot detection" phase
     .day, .totalDays   int                  11, 60
     .fraction          number 0..1          0.18333
     .daysLeft          int                  49
     .dayInPhase        int|null             11
     .phaseDays         int|null             15
     .phaseFraction     number|null          0.73333
   repoOk               bool                 true
   repoUrl              string|null          "https://github.com/agentrealitycheck/agent-reality-check"
   methodologyUrl       string|null          repoUrl + "/blob/main/METHODOLOGY.md"
   evidenceFolderUrl    string|null          repoUrl + "/tree/main/runs/practice"
   todayEvidenceUrl     string|null          repoUrl + "/blob/main/runs/practice/day-11.json"
   xHandle              string|null          "agentrealitychk"
   xUrl                 string|null          "https://x.com/agentrealitychk"
   evidenceUrl(day?)    -> string|null       repoUrl + "/blob/main/runs/" + mode + "/day-NN.json";
                                             default today; null without a real GitHub repo
   evidencePath(day?)   -> string|null       "runs/practice/day-11.json" (works without a repo)
   runDate(day)         -> string|null       runDate(1) "2026-11-16" (ARC_DATA.dates, else counted back from date)
   issueUrl({task, verify, handle}) -> string|null
                        repoUrl + "/issues/new?title=" + enc("[task] " + first 60 chars of task)
                        + "&body=" + enc(markdown with Task / How to verify / Submitted by);
                        null without a real repo or with an empty task
   validateSubmission({task, verify}) -> { ok, errors: {task, verify}, repoReady, message }
   isPass(delta)        -> bool              uses this data's THR
   deltaOf(answer, gt)  -> number|null
   fmtDelta(d, dp=2)    -> "+0.01%"          ("n/a" for null)
   fmtBps(d)            -> "+1 bps"          ("n/a" for null)
   fmtAnswer(a, unit?)  -> "14.038981536"    (at most 9 dp, trailing zeros trimmed; "none" for null)
   fmtSeconds(s)        -> "21.1s"           ("n/a" for null)
   usd(v, dec=3)        -> "$0.000"
   pct(v, dp=1)         -> "90.9%"           ("n/a" for null)
   esc(s)               -> HTML-escaped string: use it for every data string put into innerHTML
   verdict(r)           -> "Pass"|"Fail"|"Void"
   facts                object for headlines and copy
     day 11, totalDays 60, date "2026-11-26", sample true, mode "practice",
     category "Swap routing", title "Swap 1000 USDC to SOL", gt 14.038981536, unit "SOL",
     gtText "14.038981536 SOL", slot "474,183,867", slotLabel "Slot", thr 0.1,
     total 5, counted 5, passCount 4, failCount 1, voidCount 0, exactCount 3,
     allPassed false, nonePassed false, noneCounted false,
     bestModel {model "gptoss", name "GPT-OSS", rate 100, rateText "100%", passes 10, attempts 10} or null,
     leaders [{model "gptoss", name "GPT-OSS"}, {model "gemma", name "Gemma"}] (everyone on the top rate),
     worstMiss {model "gemini", name "Gemini", kind "no-answer", answer null, delta null,
                answerText "none", deltaText "n/a", bpsText "n/a", note "No answer after 10 steps."} or null
               (largest |delta| among today's counted fails; no answer ranks first, as in the runner),
     failOfTheDay (same object as ARC.failOfTheDay), runsTotal 44, nHist 11, phase "Swap routing"
   =========================================================================== */
(function (root) {
  "use strict";

  var VERSION = "1.0.0";
  var EPS = 1e-9;
  var DAY_MS = 86400000;
  var DEFAULT_COLOR = "#8b98a5";
  var STEP_TYPES = { think: 1, tool: 1, result: 1, error: 1, answer: 1 };
  var GROUP = { pass: 0, fail: 1, "void": 2 };

  // ---------------------------------------------------------------- pure helpers
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function num(v, d) { return isNum(v) ? v : d; }
  function toNum(v) {
    if (isNum(v)) return v;
    if (typeof v === "string" && /\S/.test(v) && isFinite(+v)) return +v;
    return null;
  }
  function obj(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  function list(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function trim(v) { return str(v).replace(/^\s+|\s+$/g, ""); }
  function has(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
  function sum(a) { var t = 0; for (var i = 0; i < a.length; i++) t += a[i]; return t; }
  function pad2(n) { var s = String(n); return s.length < 2 ? "0" + s : s; }

  function esc(s) {
    return str(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  // Same output as site/app.js. dp is optional (default 2).
  function fmtDelta(d, dp) {
    if (!isNum(d)) return "n/a";
    return (d > 0 ? "+" : "") + d.toFixed(dp == null ? 2 : dp) + "%";
  }
  function fmtBps(d) { return isNum(d) ? (d > 0 ? "+" : "") + Math.round(d * 100) + " bps" : "n/a"; }
  // Up to 9 decimals (SOL precision), trailing zeros trimmed. Same digits as the evidence JSON.
  function fmtAnswer(a, unit) {
    if (!isNum(a)) return "none";
    var s = a.toFixed(9);
    if (s.indexOf("e") < 0) s = s.replace(/\.?0+$/, "");
    if (s === "-0" || s === "") s = "0";
    return unit ? s + " " + unit : s;
  }
  function usd(v, dec) { return "$" + num(v, 0).toFixed(dec == null ? 3 : dec); }
  function pct(v, dp) {
    if (!isNum(v)) return "n/a";
    var f = Math.pow(10, dp == null ? 1 : dp);
    return (Math.round(v * f) / f) + "%";
  }
  function fmtSeconds(v) { return isNum(v) ? v.toFixed(1) + "s" : "n/a"; }
  function verdict(r) { return r && r.pass ? "Pass" : r && r["void"] ? "Void" : "Fail"; }
  function deltaOf(answer, gt) {
    if (!isNum(answer) || !isNum(gt) || gt === 0) return null;
    var d = ((answer - gt) / gt) * 100;
    return isFinite(d) ? d : null;
  }
  function isPass(d, thr) {
    var t = num(thr, 1);
    return d != null && d <= EPS && d >= -t - EPS;
  }
  function parseRepo(raw) {
    var s = trim(raw);
    var m = /^https:\/\/github\.com\/([^\/?#\s]+)\/([^\/?#\s]+)/.exec(s);
    if (!m || s.indexOf("YOUR_USERNAME") !== -1) return null;
    var name = m[2].replace(/\.git$/, "");
    return name ? "https://github.com/" + m[1] + "/" + name : null;
  }
  function parseHandle(raw) {
    var h = trim(raw).replace(/^@/, "");
    return /^[A-Za-z0-9_]{1,15}$/.test(h) && h.indexOf("YOUR_") === -1 ? h : null;
  }

  // ---------------------------------------------------------------- compute
  function compute(data) {
    var D = obj(data);
    var C = obj(D.config), T = obj(D.today), ST = obj(D.stats);

    var THR = num(C.passThresholdPct, 1);
    var MAXSTEPS = Math.max(1, Math.round(num(C.maxSteps, 10)));
    var REPO = parseRepo(C.repo);
    var REPO_OK = REPO != null;
    var DAY = Math.max(1, Math.round(num(D.day, 1)));
    var TOTAL = Math.max(DAY, Math.round(num(D.totalDays, 60)));
    var SAMPLE = !!D.sample;
    var MODE = SAMPLE ? "practice" : "live";
    var DATE = str(D.date) || null;
    var CATEGORY = str(D.category);
    var HANDLE = parseHandle(C.xHandle);

    // ---- links
    function evidencePath(day) {
      var d = day == null ? DAY : toNum(day);
      if (d == null) return null;
      d = Math.round(d);
      return d >= 1 ? "runs/" + MODE + "/day-" + pad2(d) + ".json" : null;
    }
    function evidenceUrl(day) {
      var p = evidencePath(day);
      return REPO_OK && p ? REPO + "/blob/main/" + p : null;
    }
    var methPath = str(C.methodologyPath) || "/blob/main/METHODOLOGY.md";
    if (methPath.charAt(0) !== "/") methPath = "/" + methPath;
    var methodologyUrl = REPO_OK ? REPO + methPath : null;

    // The runner exports each run's recorded date (ARC_DATA.dates, {"1": "2026-11-16", ...}).
    // Older data files lack it; counting back from today is the fallback and assumes one run a day.
    var DATES = obj(D.dates);
    function runDate(day) {
      var t = Date.parse(D.date), dd = toNum(day);
      var rec = dd != null && has(DATES, String(dd)) ? DATES[String(dd)] : null;
      if (typeof rec === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rec)) return rec;
      if (!isFinite(t) || dd == null) return null;
      var dt = new Date(t - (DAY - dd) * DAY_MS);
      return isFinite(dt.getTime()) ? dt.toISOString().slice(0, 10) : null;
    }

    function validateSubmission(f) {
      f = obj(f);
      var task = trim(f.task).slice(0, 1500);
      var check = trim(f.verify != null ? f.verify : f.check).slice(0, 300);
      var errors = { task: null, verify: null };
      if (task.length < 15) errors.task = "Describe the task in at least 15 characters.";
      if (check.length < 8) errors.verify = "Tell us how the answer can be verified.";
      var fieldsOk = !errors.task && !errors.verify;
      return {
        ok: fieldsOk && REPO_OK,
        errors: errors,
        repoReady: REPO_OK,
        message: fieldsOk && !REPO_OK ? "Submissions open at launch. The public repo isn't live yet." : ""
      };
    }
    function issueUrl(f) {
      if (!REPO_OK) return null;
      f = obj(f);
      var task = trim(f.task).slice(0, 1500);
      var check = trim(f.verify != null ? f.verify : f.check).slice(0, 300);
      var handle = trim(f.handle).slice(0, 40);
      if (!task) return null;
      var body = "**Task**\n" + task + "\n\n**How to verify**\n" + check + "\n\n**Submitted by**\n" + (handle || "anonymous");
      return REPO + "/issues/new?title=" + encodeURIComponent("[task] " + task.slice(0, 60)) + "&body=" + encodeURIComponent(body);
    }

    // ---- models (dedupe by id, first wins; ids are strings)
    var models = [], M = {}, RAWM = {};
    list(D.models).forEach(function (m) {
      if (!m || typeof m !== "object" || !m.id) return;
      var id = String(m.id);
      if (id === "__proto__" || has(M, id)) return;
      var mm = {
        id: id,
        index: models.length,
        name: str(m.name) || id,
        vendor: str(m.vendor),
        color: /^#[0-9a-f]{3,8}$/i.test(m.color || "") ? m.color : DEFAULT_COLOR,
        modelId: str(m.modelId),
        provider: str(m.provider),
        params: str(m.params),
        failure: str(m.failure) || "Not enough data yet"
      };
      models.push(mm);
      M[id] = mm;
      RAWM[id] = m;
    });
    function known(id) { return (typeof id === "string" || typeof id === "number") && has(M, String(id)); }

    // ---- today's task
    var GT = isNum(T.groundTruth) && T.groundTruth !== 0 ? T.groundTruth : null;
    var UNIT = str(T.unit);
    var SLOT = T.slot != null ? T.slot : (T.block != null ? T.block : null);
    var SLOT_LABEL = T.slot != null ? "Slot" : "Block";
    var gtText = GT == null ? "n/a" : fmtAnswer(GT, UNIT);
    var slotDigits = SLOT == null ? "" : String(SLOT).replace(/[^0-9]/g, "");
    var slotNumber = slotDigits ? parseInt(slotDigits, 10) : null;
    var task = {
      title: str(T.title) || "Today's task",
      prompt: str(T.prompt),
      source: str(T.source),
      sourceShort: str(T.source).split(",")[0],
      verify: str(T.verify),
      tools: list(T.tools).map(str),
      gt: GT,
      unit: UNIT,
      gtText: gtText,
      slot: SLOT,
      slotLabel: SLOT_LABEL,
      slotNumber: isNum(slotNumber) ? slotNumber : null,
      slotUrl: isNum(slotNumber) && SLOT_LABEL === "Slot" ? "https://explorer.solana.com/block/" + slotNumber : null
    };

    // ---- traces: every known model gets an array (default [])
    var TR = obj(D.traces);
    var traces = {};
    models.forEach(function (m) {
      traces[m.id] = list(has(TR, m.id) ? TR[m.id] : null).map(function (s) {
        var step = {}, k, isObj = !!s && typeof s === "object";
        if (isObj) for (k in s) if (has(s, k)) step[k] = s[k];
        var t = isObj && s.t != null ? String(s.t) : "";
        step.t = t || "step";
        step.x = isObj ? (s.x != null ? String(s.x) : "") : str(s);
        step.type = has(STEP_TYPES, t) ? t : "other";
        return step;
      });
    });

    // ---- fail of the day (only if its model is known)
    var F = D.failOfTheDay;
    var fotd = F && typeof F === "object" && known(F.model)
      ? { model: String(F.model), name: M[String(F.model)].name, color: M[String(F.model)].color, text: str(F.text) }
      : null;

    // ---- results: drop unknown + duplicate models, add an empty row for every model without one
    var seen = {}, rows = [];
    list(D.results).forEach(function (r) {
      if (!r || typeof r !== "object" || !known(r.model)) return;
      var id = String(r.model);
      if (seen[id]) return;
      seen[id] = true;
      rows.push({ src: r, id: id, missing: false });
    });
    models.forEach(function (m) {
      if (!seen[m.id]) rows.push({ src: { model: m.id, answer: null, cost: 0, steps: 0, latency: 0 }, id: m.id, missing: true });
    });

    function noteFor(r) {
      if (r.pass) return "At most " + THR + "% below the best route. Pass.";
      if (r["void"]) return "Provider API error. Run voided, not counted.";
      if (fotd && fotd.model === r.model && fotd.text) return fotd.text;
      if (r.missing) return "No result was recorded for this model.";
      if (r.answer == null) return "Never produced a valid answer.";
      if (r.delta == null) return "No ground truth today, so the answer could not be scored.";
      if (r.delta > 0) return "Above the best reachable output (hallucinated route).";
      return "More than " + THR + "% below the best route.";
    }

    var results = rows.map(function (row) {
      var r = row.src, m = M[row.id];
      var a = isNum(r.answer) ? r.answer : null;
      var d = deltaOf(a, GT);
      var ok = isPass(d, THR);
      var vd = r["void"] === true && a == null;
      var res = {
        model: m.id,
        name: m.name,
        color: m.color,
        index: m.index,
        answer: a,
        delta: d,
        pass: ok,
        "void": vd,
        missing: row.missing,
        exact: ok && Math.abs(d) <= EPS,
        cost: num(r.cost, 0),
        steps: Math.max(0, num(r.steps, 0)),
        latency: Math.max(0, num(r.latency, 0))
      };
      res.status = ok ? "pass" : vd ? "void" : "fail";
      res.verdict = verdict(res);
      res.kind = ok ? "pass" : vd ? "void" : row.missing ? "no-result" : a == null ? "no-answer" : d == null ? "unscored" : d > 0 ? "above" : "below";
      res.isFailOfTheDay = !!(fotd && fotd.model === m.id);
      res.answerText = fmtAnswer(a);
      res.deltaText = fmtDelta(d);
      res.bpsText = fmtBps(d);
      res.note = noteFor(res);
      return res;
    }).sort(function (a, b) {
      var g = GROUP[a.status] - GROUP[b.status];
      if (g) return g;
      var da = a.delta == null ? Infinity : Math.abs(a.delta), db = b.delta == null ? Infinity : Math.abs(b.delta);
      if (da !== db) return da < db ? -1 : 1;
      return a.name.localeCompare(b.name) || a.index - b.index;
    });
    var R = {};
    var passCount = 0, failCount = 0, voidCount = 0, exactCount = 0;
    results.forEach(function (r) {
      R[r.model] = r;
      if (r.pass) passCount++; else if (r["void"]) voidCount++; else failCount++;
      if (r.exact) exactCount++;
    });
    var counted = passCount + failCount;

    // ---- fails wall: known models only, original order (runner sends newest first)
    var fails = list(D.fails).filter(function (x) {
      return x && typeof x === "object" && known(x.model);
    }).map(function (x) {
      var id = String(x.model), m = M[id];
      var day = Math.round(num(x.day, 0));
      var gt = isNum(x.gt) ? x.gt : null, ans = isNum(x.answer) ? x.answer : null;
      var d = deltaOf(x.answer, x.gt);
      var unit = str(x.unit);
      return {
        day: day,
        model: id,
        name: m.name,
        color: m.color,
        category: str(x.category) || CATEGORY,
        title: str(x.title),
        rule: str(x.rule) || (x.answer == null ? "no answer" : "outside threshold"),
        gt: gt,
        answer: ans,
        unit: unit,
        delta: d,
        loss: x.answer == null ? "no answer" : (d != null ? fmtDelta(d) : (str(x.loss) || "invalid")),
        gtText: gt == null ? "n/a" : fmtAnswer(gt, unit),
        answerText: fmtAnswer(ans),
        isToday: day === DAY && has(R, id),
        evidenceUrl: evidenceUrl(day),
        evidencePath: evidencePath(day)
      };
    });

    // ---- per-model series from the daily log (fallback: legacy `history`)
    var LOG = obj(D.log), HIST = obj(D.history);
    var S = {}, N_HIST = 0;
    models.forEach(function (m) {
      var L = has(LOG, m.id) ? LOG[m.id] : null;
      var rates = [], outcomes = [], costs = [], p = 0, a = 0;
      if (L && L.pass != null) {
        var seq = typeof L.pass === "string" ? L.pass.split("") : list(L.pass);
        seq.forEach(function (c) {
          var o = (c === "1" || c === 1 || c === true) ? 1 : (c === "0" || c === 0 || c === false) ? 0 : null;
          outcomes.push(o);
          if (o != null) { a++; p += o; }
          rates.push(a ? (p / a) * 100 : null);
        });
        costs = list(L.cost).filter(isNum);
      } else if (has(HIST, m.id) && Array.isArray(HIST[m.id])) {
        rates = HIST[m.id].map(function (v) { return isNum(v) ? v : null; });
      }
      var avg = costs.length ? sum(costs) / costs.length : num(RAWM[m.id].avgCost, null);
      S[m.id] = {
        rates: rates, outcomes: outcomes, passes: p, attempts: a, fails: a - p,
        costs: costs, avgCost: avg, hasLog: outcomes.length > 0
      };
      N_HIST = Math.max(N_HIST, rates.length);
    });
    var FIRST_DAY = DAY - N_HIST + 1;

    // series are right-aligned to today: global index i is day FIRST_DAY + i
    function rateAt(id, i) {
      if (!has(S, id) || !isNum(i)) return null;
      var r = S[id].rates, k = i - (N_HIST - r.length);
      return k >= 0 && k < r.length && r[k] != null ? r[k] : null;
    }
    function outcomeAt(id, i) {
      if (!has(S, id) || !isNum(i)) return null;
      var o = S[id].outcomes, k = i - (N_HIST - o.length);
      return k >= 0 && k < o.length && o[k] != null ? o[k] : null;
    }
    function latestRate(id) {
      for (var i = N_HIST - 1; i >= 0; i--) { var v = rateAt(id, i); if (v != null) return v; }
      return null;
    }

    var days = [], latest = {};
    for (var di = 0; di < N_HIST; di++) days.push(FIRST_DAY + di);
    models.forEach(function (m) {
      var s = S[m.id], ra = [], oa = [];
      for (var i = 0; i < N_HIST; i++) { ra.push(rateAt(m.id, i)); oa.push(outcomeAt(m.id, i)); }
      s.ratesAligned = ra;
      s.outcomesAligned = oa;
      s.latest = latestRate(m.id);
      latest[m.id] = s.latest;
    });
    var daily = days.map(function (day, i) {
      var outs = {}, p = 0, f = 0;
      models.forEach(function (m) {
        var o = outcomeAt(m.id, i);
        outs[m.id] = o;
        if (o === 1) p++; else if (o === 0) f++;
      });
      return { index: i, day: day, date: runDate(day), passes: p, fails: f, counted: p + f, outcomes: outs };
    });

    // ---- totals from the log (fallback: stats)
    var runsTotal = 0, computeUsd = 0, anyLog = false;
    models.forEach(function (m) {
      var s = S[m.id];
      if (s.hasLog) { anyLog = true; runsTotal += s.attempts; }
      computeUsd += sum(s.costs);
    });
    if (!anyLog) { runsTotal = num(ST.runsTotal, 0); computeUsd = num(ST.computeUsd, computeUsd); }
    var storedPct = num(ST.storedPct, num(ST.verifiedPct, 0));
    var avgCostPerModel = {};
    models.forEach(function (m) { avgCostPerModel[m.id] = S[m.id].avgCost; });
    var totals = {
      runs: runsTotal,
      computeUsd: computeUsd,
      avgCostPerRun: runsTotal > 0 ? computeUsd / runsTotal : null,
      avgCostPerModel: avgCostPerModel,
      storedPct: storedPct,
      modelCount: models.length
    };

    // ---- standings: cumulative pass rate desc, then attempts desc, then name
    var standings = models.map(function (m) {
      var s = S[m.id];
      var rate = s.attempts ? (s.passes / s.attempts) * 100 : latestRate(m.id);
      var p7 = 0, a7 = 0;
      for (var i = Math.max(0, N_HIST - 7); i < N_HIST; i++) {
        var o = outcomeAt(m.id, i);
        if (o != null) { a7++; p7 += o; }
      }
      var sk = null, sl = 0;
      for (var j = s.outcomes.length - 1; j >= 0; j--) {
        var oc = s.outcomes[j];
        if (oc == null) continue; // voids / no-run days neither count nor break a streak
        if (sk == null) { sk = oc; sl = 1; } else if (oc === sk) sl++; else break;
      }
      var prev = N_HIST > 7 ? rateAt(m.id, N_HIST - 8) : null;
      var lr = latestRate(m.id);
      return {
        model: m.id,
        name: m.name,
        color: m.color,
        index: m.index,
        rank: 0,
        tied: false,
        passes: s.passes,
        attempts: s.attempts,
        fails: s.attempts - s.passes,
        rate: rate,
        rateText: pct(rate),
        last7: { passes: p7, attempts: a7, rate: a7 ? (p7 / a7) * 100 : null },
        change7: lr != null && prev != null ? Math.round((lr - prev) * 10) / 10 : null,
        streak: { kind: sk == null ? null : sk === 1 ? "pass" : "fail", length: sl },
        today: R[m.id] ? R[m.id].status : null,
        hasLog: s.hasLog
      };
    }).sort(function (a, b) {
      var ra = a.rate == null ? -1 : a.rate, rb = b.rate == null ? -1 : b.rate;
      if (ra !== rb) return rb - ra;
      if (a.attempts !== b.attempts) return b.attempts - a.attempts;
      return a.name.localeCompare(b.name) || a.index - b.index;
    });
    function sameSpot(a, b) {
      return a.attempts === b.attempts && (a.rate == null ? b.rate == null : b.rate != null && Math.abs(a.rate - b.rate) < EPS);
    }
    standings.forEach(function (row, i) {
      row.rank = i + 1;
      row.tied = (i > 0 && sameSpot(row, standings[i - 1])) || (i < standings.length - 1 && sameSpot(row, standings[i + 1]));
    });
    var noisePts = N_HIST > 0 ? Math.round(196 * Math.sqrt(0.5 / N_HIST)) : null;

    // ---- roadmap progress
    var phases = list(D.roadmap).filter(function (p) { return p && typeof p === "object"; }).map(function (p, i) {
      var from = toNum(p.from), to = toNum(p.to);
      var now = from != null && to != null && DAY >= from && DAY <= to;
      return {
        index: i, from: from, to: to,
        name: str(p.name), desc: str(p.desc), verify: str(p.verify),
        days: from != null && to != null ? to - from + 1 : null,
        now: now,
        status: now ? "now" : (to != null && DAY > to ? "done" : "next")
      };
    });
    var current = null, nextPhase = null;
    phases.forEach(function (p) {
      if (p.now && !current) current = p;
      if (p.from != null && p.from > DAY && (!nextPhase || p.from < nextPhase.from)) nextPhase = p;
    });
    var roadmap = {
      phases: phases,
      current: current,
      currentIndex: current ? current.index : -1,
      next: nextPhase,
      day: DAY,
      totalDays: TOTAL,
      fraction: DAY / TOTAL,
      daysLeft: TOTAL - DAY,
      dayInPhase: current ? DAY - current.from + 1 : null,
      phaseDays: current ? current.days : null,
      phaseFraction: current && current.days ? (DAY - current.from + 1) / current.days : null
    };

    // ---- facts for headlines and copy
    var worst = null, worstScore = -1;
    results.slice().sort(function (a, b) { return a.index - b.index; }).forEach(function (r) {
      if (r.pass || r["void"]) return;
      var sc = r.delta == null ? 1e9 : Math.abs(r.delta); // same rule the runner uses for Fail of the day
      if (sc > worstScore) { worst = r; worstScore = sc; }
    });
    var top = standings.length && standings[0].rate != null ? standings[0] : null;
    var facts = {
      day: DAY,
      totalDays: TOTAL,
      date: DATE,
      sample: SAMPLE,
      mode: MODE,
      category: CATEGORY,
      title: task.title,
      gt: GT,
      unit: UNIT,
      gtText: gtText,
      slot: SLOT,
      slotLabel: SLOT_LABEL,
      thr: THR,
      total: results.length,
      counted: counted,
      passCount: passCount,
      failCount: failCount,
      voidCount: voidCount,
      exactCount: exactCount,
      allPassed: counted > 0 && failCount === 0,
      nonePassed: counted > 0 && passCount === 0,
      noneCounted: counted === 0,
      bestModel: top ? { model: top.model, name: top.name, rate: top.rate, rateText: top.rateText, passes: top.passes, attempts: top.attempts } : null,
      leaders: top ? standings.filter(function (s) { return s.rate != null && Math.abs(s.rate - top.rate) < EPS; }).map(function (s) { return { model: s.model, name: s.name }; }) : [],
      worstMiss: worst ? {
        model: worst.model, name: worst.name, kind: worst.kind, answer: worst.answer, delta: worst.delta,
        answerText: worst.answerText, deltaText: worst.deltaText, bpsText: worst.bpsText, note: worst.note
      } : null,
      failOfTheDay: fotd,
      runsTotal: runsTotal,
      nHist: N_HIST,
      phase: current ? current.name : null
    };

    var modelById = {};
    models.forEach(function (m) { modelById[m.id] = m; });

    return {
      version: VERSION,
      hasData: models.length > 0,
      raw: D,

      sample: SAMPLE,
      mode: MODE,
      day: DAY,
      totalDays: TOTAL,
      date: DATE,
      category: CATEGORY,
      THR: THR,
      thrBps: Math.round(THR * 100),
      maxSteps: MAXSTEPS,

      GT: GT,
      UNIT: UNIT,
      SLOT: SLOT,
      SLOT_LABEL: SLOT_LABEL,
      gtText: gtText,
      task: task,

      models: models,
      modelById: modelById,
      known: known,

      results: results,
      resultById: R,
      passCount: passCount,
      failCount: failCount,
      voidCount: voidCount,
      counted: counted,
      exactCount: exactCount,
      failOfTheDay: fotd,
      fails: fails,
      traces: traces,

      series: S,
      N_HIST: N_HIST,
      FIRST_DAY: FIRST_DAY,
      days: days,
      daily: daily,
      latest: latest,
      rateAt: rateAt,
      outcomeAt: outcomeAt,
      latestRate: latestRate,

      totals: totals,
      storedPct: storedPct,
      standings: standings,
      noisePts: noisePts,
      roadmap: roadmap,

      repoOk: REPO_OK,
      repoUrl: REPO,
      methodologyUrl: methodologyUrl,
      evidenceFolderUrl: REPO_OK ? REPO + "/tree/main/runs/" + MODE : null,
      todayEvidenceUrl: evidenceUrl(DAY),
      xHandle: HANDLE,
      xUrl: HANDLE ? "https://x.com/" + HANDLE : null,
      evidenceUrl: evidenceUrl,
      evidencePath: evidencePath,
      runDate: runDate,
      issueUrl: issueUrl,
      validateSubmission: validateSubmission,

      isPass: function (d) { return isPass(d, THR); },
      deltaOf: deltaOf,
      fmtDelta: fmtDelta,
      fmtBps: fmtBps,
      fmtAnswer: fmtAnswer,
      fmtSeconds: fmtSeconds,
      usd: usd,
      pct: pct,
      esc: esc,
      verdict: verdict,

      facts: facts
    };
  }

  var ARC_CORE = {
    version: VERSION,
    EPS: EPS,
    compute: compute,
    isNum: isNum,
    deltaOf: deltaOf,
    isPass: isPass,
    fmtDelta: fmtDelta,
    fmtBps: fmtBps,
    fmtAnswer: fmtAnswer,
    fmtSeconds: fmtSeconds,
    usd: usd,
    pct: pct,
    esc: esc,
    verdict: verdict
  };

  root.ARC_CORE = ARC_CORE;
  try {
    root.ARC = compute(root.ARC_DATA || {});
  } catch (e) {
    // compute() is written not to throw; this is a last guard so a page still renders something.
    if (root.console && root.console.error) root.console.error("[ARC core] compute failed, using empty data:", e);
    root.ARC = compute({});
    root.ARC.error = String(e && e.message || e);
  }
})(typeof window !== "undefined" ? window : this);
