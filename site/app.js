/* ARC-6060 front panel                                             site/app.js
   Renders window.ARC into site/index.html. Load order in index.html:
     data.js  window.ARC_DATA (runner/run.py rewrites it after each run)
     core.js  window.ARC_CORE and window.ARC = ARC_CORE.compute(ARC_DATA)
     app.js   this file
   Every number on the page comes from window.ARC: nothing here recomputes a
   pass, a delta, a rate, a rank or a URL. Data strings reach the DOM only
   through ARC.esc() or textContent.

   Display rules on top of core (each sits next to its code):
     isExact      "exact" only when the answer equals the ground truth; the
                  exact count is counted here from ARC.results for that reason
     deltaShown   a void prints "-" (METHODOLOGY.md); a delta that rounds to
                  zero prints the decimals it needs ("-0.1 bps")
     noteOf       an above-ground-truth fail reads "no frozen route offered this
                  output", and a power-of-ten miss is called a likely decimals
                  mistake; fixTitle drops the minus sign before "below"
     failureText  a tie in the runner's "Most often" prints as "Mixed"
     programView  in practice, past the phase it repeats, the schedule shows
                  that phase as running and leaves out the live day counts

   What it draws: the dot-matrix result display and readouts (SVG, a 5x7
   font defined below), 7-segment windows for short values, the CRT history
   chart, channel keys and trace switches, the calibration report, the trace
   printer, the meter bank, the fault log, the manual figures, form SR-1 and
   the 1200 x 675 share card (#card). Under 760px, long secondary blocks fold
   behind disclosure buttons; without JavaScript nothing is folded.
   Test hook: window.ARC_DM.normalize(text) returns the string the dot-matrix
   would print, and ARC_DM.has(char) says whether the font has that glyph. */
(function () {
  "use strict";

  var doc = document;
  function $(id) { return doc.getElementById(id); }

  var A = window.ARC;
  if (!A || !Array.isArray(A.models)) {
    var fatal = $("fatal");
    if (fatal) fatal.hidden = false;
    return;
  }

  // ------------------------------------------------------------------ basics
  var esc = A.esc;
  var F = A.facts || {};
  var MODELS = A.models;
  var N = A.N_HIST || 0;
  var DAYS = Array.isArray(A.days) ? A.days : [];
  var RES = A.resultById || {};
  var TRACES = A.traces || {};
  var STAND = {};
  (A.standings || []).forEach(function (s) { STAND[s.model] = s; });
  var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function reduced() { return !!(mq && mq.matches); }

  // Channel identity: number + dash pattern + marker shape. Never colour.
  var PAT = [
    { dash: "", marker: "circle" },
    { dash: "7 4", marker: "square" },
    { dash: "2 3", marker: "triangle" },
    { dash: "10 3 2 3", marker: "diamond" },
    { dash: "14 5", marker: "cross" },
    { dash: "4 2", marker: "plus" },
    { dash: "1 3", marker: "tridown" },
    { dash: "12 3 2 3 2 3", marker: "bar" }
  ];
  function pat(i) { return PAT[((i % PAT.length) + PAT.length) % PAT.length]; }
  function chNo(m) { return "CH" + ((m && isFinite(m.index) ? m.index : 0) + 1); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
  function rep(s, n) { var o = ""; for (var i = 0; i < n; i++) o += s; return o; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function thrText() { return (Math.round(A.THR * 100) / 100).toFixed(2); }
  function modelOf(id) { return A.modelById[id] || null; }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function byChannel(list) { return list.slice().sort(function (a, b) { return a.index - b.index; }); }
  function safe(fn, label) {
    try { return fn(); } catch (e) { if (window.console && console.error) console.error("[ARC-6060] " + label + " failed:", e); }
    return undefined;
  }

  // DOM-safe ids per model; two ids that clean up to the same string get the index appended
  var SID = {};
  (function () {
    var used = {};
    MODELS.forEach(function (m) {
      var s = String(m.id).replace(/[^A-Za-z0-9_-]/g, "-") || "m";
      if (used[s]) s += "-" + m.index;
      used[s] = true;
      SID[m.id] = s;
    });
  })();
  function sid(id) { return SID[id] || String(id).replace(/[^A-Za-z0-9_-]/g, "-"); }

  var AMBER = "#ffb000", CRT_BG = "#140d05";

  // ------------------------------------------------------------------ 7-segment digits (SVG polygons)
  var SEGMAP = {
    "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg",
    "7": "abc", "8": "abcdefg", "9": "abcdfg", "-": "g", " ": "", "_": "d",
    "A": "abcefg", "b": "cdefg", "C": "adef", "c": "deg", "d": "bcdeg", "E": "adefg", "F": "aefg",
    "H": "bcefg", "h": "cefg", "L": "def", "n": "ceg", "o": "cdeg", "P": "abefg", "r": "eg",
    "S": "acdfg", "t": "defg", "U": "bcdef", "u": "cde", "y": "bcdfg"
  };
  function seg7(text, h) {
    var H = 36, W = 19, T = 3.7, t = T / 2, G = 0.65, PITCH = W + 8.5, SK = 0.125;
    var cells = [];
    String(text).split("").forEach(function (ch) {
      if (ch === "." || ch === ",") {
        var last = cells[cells.length - 1];
        if (last && !last.dp) { last.dp = ch; return; }
        cells.push({ c: " ", dp: ch });
        return;
      }
      cells.push({ c: ch, dp: null });
    });
    if (!cells.length) cells.push({ c: " ", dp: null });
    function hs(x1, x2, y) {
      return [x1, y, x1 + t, y - t, x2 - t, y - t, x2, y, x2 - t, y + t, x1 + t, y + t].map(function (v) { return +v.toFixed(2); }).join(" ");
    }
    function vs(x, y1, y2) {
      return [x, y1, x + t, y1 + t, x + t, y2 - t, x, y2, x - t, y2 - t, x - t, y1 + t].map(function (v) { return +v.toFixed(2); }).join(" ");
    }
    var S = {
      a: hs(t + G, W - t - G, t), g: hs(t + G, W - t - G, H / 2), d: hs(t + G, W - t - G, H - t),
      f: vs(t, t + G, H / 2 - G), b: vs(W - t, t + G, H / 2 - G),
      e: vs(t, H / 2 + G, H - t - G), c: vs(W - t, H / 2 + G, H - t - G)
    };
    var ox = H * SK + 1.5;
    var lit = [], ghost = [];
    cells.forEach(function (cell, i) {
      var x0 = +(ox + i * PITCH).toFixed(2);
      var key = SEGMAP[cell.c] != null ? cell.c : (SEGMAP[cell.c.toUpperCase()] != null ? cell.c.toUpperCase() : (SEGMAP[cell.c.toLowerCase()] != null ? cell.c.toLowerCase() : " "));
      var on = SEGMAP[key];
      "abcdefg".split("").forEach(function (s) {
        (on.indexOf(s) >= 0 ? lit : ghost).push('<polygon transform="translate(' + x0 + ' 0)" points="' + S[s] + '"/>');
      });
      // the decimal point is a full stroke wide (r 2.7 on a 3.7 stroke), so it reads at 20px
      var DPR = 2.7, dx = +(x0 + W + 4.25).toFixed(2), dy = +(H - DPR).toFixed(2);
      var dot = '<circle cx="' + dx + '" cy="' + dy + '" r="' + DPR + '"/>';
      if (cell.dp) {
        lit.push(dot);
        if (cell.dp === ",") lit.push('<path d="M' + (dx + 0.8) + " " + dy + " L" + (dx - 1.8) + " " + (dy + 6) + '" stroke-width="' + (t * 1.2).toFixed(2) + '" stroke-linecap="round"/>');
      } else {
        ghost.push(dot);
      }
    });
    var VW = +(ox + cells.length * PITCH + 1).toFixed(2), VH = H + 8;
    var k = (h || 36) / VH;
    return '<svg class="seg" viewBox="0 0 ' + VW + " " + VH + '" width="' + (VW * k).toFixed(1) + '" height="' + (VH * k).toFixed(1) + '" aria-hidden="true" focusable="false">' +
      '<g transform="translate(0 1) skewX(-7)"><g class="g">' + ghost.join("") + '</g><g class="l">' + lit.join("") + "</g></g></svg>";
  }
  function setSeg(el, digits, h, spoken) {
    if (!el) return;
    el.innerHTML = seg7(digits, h) + (spoken ? '<span class="sr-only">' + esc(spoken) + "</span>" : "");
  }

  // ------------------------------------------------------------------ 5x7 dot-matrix display (SVG)
  // Rows top to bottom, 5 bits each, written as two hex digits per row (0x10 = left column).
  var DM_FONT = {
    "A": "0E1111111F1111", "B": "1E11111E11111E", "C": "0E11101010110E", "D": "1C12111111121C",
    "E": "1F10101E10101F", "F": "1F10101E101010", "G": "0E11101711110F", "H": "1111111F111111",
    "I": "0E04040404040E", "J": "0702020202120C", "K": "11121418141211", "L": "1010101010101F",
    "M": "111B1515111111", "N": "11111915131111", "O": "0E11111111110E", "P": "1E11111E101010",
    "Q": "0E11111115120D", "R": "1E11111E141211", "S": "0F10100E01011E", "T": "1F040404040404",
    "U": "1111111111110E", "V": "11111111110A04", "W": "1111111515150A", "X": "11110A040A1111",
    "Y": "1111110A040404", "Z": "1F01020408101F",
    "0": "0E11131519110E", "1": "040C040404040E", "2": "0E11010204081F", "3": "1F02040201110E",
    "4": "02060A121F0202", "5": "1F101E0101110E", "6": "0608101E11110E", "7": "1F010204080808",
    "8": "0E11110E11110E", "9": "0E11110F01020C",
    " ": "00000000000000", ".": "00000000000C0C", ",": "000000000C0408", ":": "000C0C000C0C00",
    ";": "000C0C000C0408", "-": "0000001F000000", "+": "0004041F040400", "/": "00010204081000",
    "%": "18190204081303", "(": "02040808080402", ")": "08040202020408", "=": "00001F001F0000",
    "<": "02040810080402", ">": "08040201020408", "?": "0E110102040004", "!": "04040404000004",
    "'": "0C040800000000", "\"": "0A0A0A00000000", "#": "0A0A1F0A1F0A0A", "_": "0000000000001F",
    "&": "0C12140815120D", "*": "0004150E150400", "$": "040F140E051E04", "@": "0E11010D15150E",
    "[": "0E08080808080E", "]": "0E02020202020E", "|": "04040404040404",
    "~": "00000815020000", "\\": "00100804020100", "^": "040A1100000000", "{": "02040408040402",
    "}": "08040402040408", "`": "08040200000000"
  };
  // Characters the font lacks print as a close stand-in; anything still unknown prints blank, never "?".
  var DM_SUB = {
    "\u00b7": "-", "\u2022": "-", "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2015": "-", "\u2212": "-",
    "\u2264": "<=", "\u2265": ">=", "\u2260": "!=", "\u2248": "~", "\u00b1": "+-", "\u2192": "->", "\u2190": "<-", "\u2191": "^",
    "\u00d7": "X", "\u00f7": "/", "\u2044": "/", "\u2018": "'", "\u2019": "'", "\u201a": ",", "\u2032": "'",
    "\u201c": "\"", "\u201d": "\"", "\u201e": "\"", "\u2033": "\"", "\u00ab": "\"", "\u00bb": "\"",
    "\u00d8": "O", "\u00c6": "AE", "\u0152": "OE", "\u00d0": "D", "\u0110": "D", "\u00de": "TH", "\u0141": "L",
    "\u0126": "H", "\u0166": "T", "\u20ac": "EUR", "\u00a3": "GBP"
  };
  var NBSP = "\u00a0";   // a no-break space: prints blank, and dmWrap never breaks a line on it
  var dmCache = {};
  function dmGlyph(c) {
    if (dmCache[c]) return dmCache[c];
    var hex = DM_FONT[c] || DM_FONT[" "], rows = [];
    for (var i = 0; i < 7; i++) rows.push(parseInt(hex.substr(i * 2, 2), 16));
    dmCache[c] = rows;
    return rows;
  }
  // Upper case with accents dropped (NFKD), stand-ins from DM_SUB, other white space as one space,
  // and a blank for anything else. No-break spaces are kept.
  function dmNormalize(s) {
    s = String(s == null ? "" : s).replace(/\u00a0/g, "\ue000");
    if (typeof s.normalize === "function") s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    s = s.replace(/[\u200b-\u200d\u2060\ufeff]/g, "").toUpperCase();
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === "\ue000") out += NBSP;
      else if (DM_FONT[c]) out += c;
      else if (DM_SUB[c]) out += DM_SUB[c];
      else out += " ";
    }
    return out.replace(/ {2,}/g, function (m) { return m.length > 2 ? "  " : m; }).replace(/^ +| +$/g, "");
  }
  function dmWrap(text, cols) {
    var words = text.split(" "), lines = [], cur = "";
    words.forEach(function (w) {
      while (w.length > cols) {
        if (cur) { lines.push(cur); cur = ""; }
        lines.push(w.slice(0, cols));
        w = w.slice(cols);
      }
      if (!cur) cur = w;
      else if ((cur + " " + w).length <= cols) cur += " " + w;
      else { lines.push(cur); cur = w; }
    });
    if (cur || !lines.length) lines.push(cur);
    return lines;
  }
  // rows: [{ text, big }]; small rows wrap, the big row scales down to fit and only wraps when tiny
  function dmSvg(rows, W) {
    var ps = W >= 400 ? 2.2 : 2;
    var colsS = Math.max(6, Math.floor((W + ps) / (6 * ps)));
    var lines = [];
    rows.forEach(function (r, ri) {
      var t = dmNormalize(r.text);
      if (!t) return;
      var gapAfter = ri < rows.length - 1 ? (r.big ? 9 : 6) : 0;
      var chunk = [];
      if (r.big) {
        var p = Math.min(5.2, (W) / Math.max(1, t.length * 6 - 1));
        if (p >= 2.8) chunk.push({ text: t, p: Math.floor(p * 10) / 10 });
        else {
          var pb = 2.8, cols = Math.max(4, Math.floor((W + pb) / (6 * pb)));
          dmWrap(t, cols).forEach(function (l) { chunk.push({ text: l, p: pb }); });
        }
      } else {
        dmWrap(t, colsS).forEach(function (l) { chunk.push({ text: l, p: ps }); });
      }
      chunk.forEach(function (c, i) { c.gap = i === chunk.length - 1 ? gapAfter : Math.round(c.p * 2); lines.push(c); });
    });
    var y = 0, defs = {}, body = "";
    lines.forEach(function (ln) {
      var p = ln.p, d = +(p * 0.8).toFixed(2), key = "dmg" + String(p).replace(".", "_");
      if (!defs[key]) {
        var cells = "";
        for (var r = 0; r < 7; r++) for (var c = 0; c < 5; c++) cells += "M" + (+(c * p).toFixed(2)) + " " + (+(r * p).toFixed(2)) + "h" + d + "v" + d + "h-" + d + "z";
        defs[key] = '<pattern id="' + key + '" width="' + (+(6 * p).toFixed(2)) + '" height="' + (+(7 * p).toFixed(2)) + '" patternUnits="userSpaceOnUse"><path d="' + cells + '" fill="' + AMBER + '" fill-opacity=".08"/></pattern>';
      }
      var cols = Math.max(1, Math.floor((W + p) / (6 * p)));
      var lit = "";
      for (var i = 0; i < ln.text.length; i++) {
        var g = dmGlyph(ln.text.charAt(i)), x0 = i * 6 * p;
        for (var r2 = 0; r2 < 7; r2++) {
          var row = g[r2];
          if (!row) continue;
          for (var c2 = 0; c2 < 5; c2++) {
            if (row & (16 >> c2)) lit += "M" + (+(x0 + c2 * p).toFixed(2)) + " " + (+(r2 * p).toFixed(2)) + "h" + d + "v" + d + "h-" + d + "z";
          }
        }
      }
      body += '<g transform="translate(0 ' + (+y.toFixed(2)) + ')"><rect width="' + (+(cols * 6 * p - p).toFixed(2)) + '" height="' + (+(7 * p).toFixed(2)) + '" fill="url(#' + key + ')"/>' +
        (lit ? '<path d="' + lit + '" fill="' + AMBER + '"/>' : "") + "</g>";
      y += 7 * p + ln.gap;
    });
    var Hh = Math.max(1, Math.ceil(y));
    var defsHtml = Object.keys(defs).map(function (k) { return defs[k]; }).join("");
    return '<svg viewBox="0 0 ' + W + " " + Hh + '" width="' + W + '" height="' + Hh + '" focusable="false"><defs>' + defsHtml + "</defs>" + body + "</svg>";
  }

  // ------------------------------------------------------------------ 5x7 readouts for long exact values
  // The ground truth, the slot and every channel's answer print in the dot-matrix font, not in
  // 7-segment digits: its "1" is centred in the cell, and . , : sit in a narrow two-dot cell, so a
  // long number never shows a false gap. Unlit dots ghost at 9%, as in the 7-segment windows. The
  // exact value is always on the page as text too (sr-only next to the drawing, and in the report).
  var DM_NARROW = { ".": [0, 0, 0, 0, 0, 3, 3], ",": [0, 0, 0, 0, 3, 1, 2], ":": [0, 3, 3, 0, 3, 3, 0] };
  function sq(x, y) { return "M" + (+(x + 0.1).toFixed(2)) + " " + (+(y + 0.1).toFixed(2)) + "h.8v.8h-.8z"; }
  function cellDots(cols) {
    var d = "";
    for (var r = 0; r < 7; r++) for (var c = 0; c < cols; c++) d += sq(c, r);
    return d;
  }
  // the unlit cells are drawn once, in the page's sprite, and reused
  function dmDefs() {
    if ($("dmc5")) return true;
    var defs = doc.querySelector(".sprite defs");
    if (!defs) return false;
    defs.insertAdjacentHTML("beforeend", '<path id="dmc5" d="' + cellDots(5) + '"/><path id="dmc2" d="' + cellDots(2) + '"/>');
    return !!$("dmc5");
  }
  function dmLine(text, h) {
    var useDefs = dmDefs();
    var t = dmNormalize(text) || "-";
    var x = 0, ghost = "", lit = "";
    for (var i = 0; i < t.length; i++) {
      var ch = t.charAt(i), nar = DM_NARROW[ch], cols = nar ? 2 : 5, rows = nar || dmGlyph(ch);
      if (useDefs) ghost += '<use href="#dmc' + cols + '" x="' + x + '"/>';
      for (var r = 0; r < 7; r++) {
        for (var c = 0; c < cols; c++) {
          if (rows[r] & (1 << (cols - 1 - c))) lit += sq(x + c, r);
          else if (!useDefs) ghost += sq(x + c, r);
        }
      }
      x += cols + 1;
    }
    var VW = Math.max(1, x - 1), k = h / 7;
    return '<svg class="dmr" viewBox="0 0 ' + VW + ' 7" width="' + (VW * k).toFixed(1) + '" height="' + h + '" aria-hidden="true" focusable="false">' +
      (useDefs ? '<g class="g">' + ghost + "</g>" : '<path class="g" d="' + ghost + '"/>') + '<path class="l" d="' + lit + '"/></svg>';
  }
  function setDm(el, text, h, spoken) {
    if (!el) return;
    el.innerHTML = dmLine(text, h) + (spoken ? '<span class="sr-only">' + esc(spoken) + "</span>" : "");
  }
  // test hook: what the dot-matrix prints for a string, and whether the font has a glyph
  window.ARC_DM = Object.freeze({
    normalize: function (s) { return dmNormalize(s); },
    has: function (c) { return c === " " || c === NBSP || !!DM_FONT[c] || !!DM_NARROW[c]; }
  });

  // ------------------------------------------------------------------ marker shapes (CRT, swatches)
  function marker(kind, x, y, s, stroke, bg, sw) {
    var h = s / 2, X = +x.toFixed(1), Y = +y.toFixed(1);
    var line = ' stroke="' + stroke + '" stroke-width="' + (sw || 1.3) + '"';
    var solid = ' fill="' + stroke + '"' + line, hollow = ' fill="' + bg + '"' + line, open = ' fill="none"' + line;
    switch (kind) {
      case "circle": return '<circle cx="' + X + '" cy="' + Y + '" r="' + h + '"' + solid + "/>";
      case "square": return '<rect x="' + (X - h) + '" y="' + (Y - h) + '" width="' + s + '" height="' + s + '"' + hollow + "/>";
      case "triangle": return '<path d="M' + X + " " + (Y - h - 0.8) + "L" + (X + h + 0.8) + " " + (Y + h) + "H" + (X - h - 0.8) + 'Z"' + solid + "/>";
      case "diamond": return '<path d="M' + X + " " + (Y - h - 1.2) + "L" + (X + h + 1.2) + " " + Y + "L" + X + " " + (Y + h + 1.2) + "L" + (X - h - 1.2) + " " + Y + 'Z"' + hollow + "/>";
      case "cross": return '<path d="M' + (X - h) + " " + (Y - h) + "L" + (X + h) + " " + (Y + h) + "M" + (X + h) + " " + (Y - h) + "L" + (X - h) + " " + (Y + h) + '"' + open + "/>";
      case "plus": return '<path d="M' + (X - h - 0.8) + " " + Y + "H" + (X + h + 0.8) + "M" + X + " " + (Y - h - 0.8) + "V" + (Y + h + 0.8) + '"' + open + "/>";
      case "tridown": return '<path d="M' + X + " " + (Y + h + 0.8) + "L" + (X + h + 0.8) + " " + (Y - h) + "H" + (X - h - 0.8) + 'Z"' + hollow + "/>";
      default: return '<rect x="' + (X - h - 1) + '" y="' + (Y - h / 2) + '" width="' + (s + 2) + '" height="' + h + '"' + solid + "/>";
    }
  }
  function swatch(m) {
    var p = pat(m.index);
    return '<svg class="swatch" viewBox="0 0 48 14" aria-hidden="true" focusable="false">' +
      '<path d="M4 7H44" stroke="' + AMBER + '" stroke-width="1.6"' + (p.dash ? ' stroke-dasharray="' + p.dash + '"' : "") + "/>" +
      marker(p.marker, 24, 7, 6, AMBER, CRT_BG, 1.4) + "</svg>";
  }
  // a short dash sample with the marker in the middle, for chart legends
  function keySample(m, x, y, sw, len) {
    var p = pat(m.index), L = len || 18;
    return '<path d="M' + (+x.toFixed(1)) + " " + (+y.toFixed(1)) + "h" + L + '" stroke="' + AMBER + '" stroke-width="' + (sw || 1.5) + '"' + (p.dash ? ' stroke-dasharray="' + p.dash + '"' : "") + "/>" +
      marker(p.marker, x + L / 2, y, 6, AMBER, CRT_BG, 1.3);
  }

  // ------------------------------------------------------------------ state
  // cursor: the committed day index (slider, keys, a click on the display).
  // preview: a day the pointer hovers on the display, shown but not announced.
  var state = { sel: null, cursor: Math.max(0, N - 1), preview: null, mode: "rate", vis: {}, full: false };
  MODELS.forEach(function (m) { state.vis[m.id] = true; });
  function viewIndex() { return state.preview != null ? state.preview : state.cursor; }

  // ------------------------------------------------------------------ copy helpers
  // "Exact" means the answer equals the ground truth to the last digit. Core's exact flag also
  // accepts the scorer's rounding margin of 1e-9 percent, which for a ground truth of 100 SOL or
  // more is wider than one lamport, so the page asks for equality before it prints "exact".
  function isExact(r) { return !!r && !!r.exact && r.answer != null && A.GT != null && r.answer === A.GT; }
  var EXACT_N = (A.results || []).filter(isExact).length;
  function headline() {
    if (!A.hasData) return "No channels configured";
    if (F.noneCounted) return F.total ? "No counted results" : "No results yet";
    if (F.allPassed) return F.counted === 1 ? "1 of 1 passed" : "All " + F.counted + " passed";
    return F.passCount + " of " + F.counted + " passed";
  }
  function countBits() {
    var bits = [plural(F.failCount || 0, "fail", "fails"), plural(F.voidCount || 0, "void", "voids")];
    if (EXACT_N) bits.push(EXACT_N + " exact");
    return bits;
  }
  function countsText(sep) {
    if (!A.hasData) return "";
    return countBits().join(sep);
  }
  var KIND_SHORT = { "no-answer": "no answer", "no-result": "no result", above: "above GT", below: "below band", unscored: "not scored" };
  function faultTarget() {
    var fo = A.failOfTheDay;
    if (fo && RES[fo.model]) return RES[fo.model];
    if (F.worstMiss && RES[F.worstMiss.model]) return RES[F.worstMiss.model];
    return null;
  }
  function nb(s) { return String(s).replace(/ /g, NBSP); }
  function countsDm() {
    if (!A.hasData) return "";
    return countBits().map(nb).join("  ");
  }
  // Older runner fault titles sign the loss ("Answered -0.17% below the best route", where "below"
  // already gives the direction) and count "steps" where the page says "tool calls".
  function fixTitle(s) {
    return String(s == null ? "" : s)
      .replace(/\bAnswered -(\d[\d.,]*%) below\b/g, "Answered $1 below")
      .replace(/\bafter (\d+) steps\b/g, "after $1 tool calls");
  }
  // An answer a power of ten away from the ground truth is almost always a decimals mistake.
  function decimalsHint(r) {
    if (!r || r.answer == null || A.GT == null || !(r.answer > 0) || !(A.GT > 0)) return "";
    var ratio = r.answer / A.GT, k = Math.round(Math.log(ratio) / Math.LN10);
    if (!k || !isFinite(k) || Math.abs(ratio / Math.pow(10, k) - 1) > 0.01) return "";
    var f = Math.pow(10, Math.abs(k)).toLocaleString("en-US");
    return k > 0 ? " About " + f + " times the ground truth, likely a decimals mistake." : " About 1/" + f + " of the ground truth, likely a decimals mistake.";
  }
  // The note under a result. Core calls an above-ground-truth answer a "hallucinated route", a cause
  // the scorer cannot know (the ones seen so far were decimals mistakes on a real route), so the
  // page says what is known: no frozen route offered that output.
  function noteOf(r) {
    if (!r) return "";
    var fo = A.failOfTheDay;
    var runnerText = !!(r.isFailOfTheDay && fo && fo.text);
    var n = runnerText ? fixTitle(r.note) : r.note;
    if (r.kind === "above" && !runnerText) n = "Above the ground truth: no frozen route offered this output.";
    if (r.pass && r.delta > 0) n = "Above the ground truth by less than the 1e-9 percent rounding margin. Pass.";
    if (r.kind === "above" || (r.kind === "below" && !runnerText)) n += decimalsHint(r);
    return n;
  }
  function faultShort() {
    var r = faultTarget();
    if (r) {
      var more = Math.max(0, (F.failCount || 0) - 1);
      return "Fault " + nb(chNo(modelOf(r.model)) + " " + r.name + ":") + " " + nb(KIND_SHORT[r.kind] || "fail") + (more ? " " + nb("+" + more + " more") : "");
    }
    if (F.allPassed) return "No faults";
    if (F.noneCounted && F.total) return "All channels void";
    return "";
  }
  // the runner keeps a provider error on the forced final answer turn as a fail (no answer), not a void
  function providerErrorAfterLimit(id) {
    var r = RES[id], st = TRACES[id] || [];
    if (!r || r.status !== "fail" || !st.length) return null;
    var last = st[st.length - 1];
    if (!last || last.type !== "error" || !/^\s*API error/i.test(last.x || "")) return null;
    var m = /API error\s+(\d{3})/i.exec(last.x || "");
    return { code: m ? m[1] : "" };
  }
  function verdictSpoken(r) {
    if (!r) return "no result";
    var a = r.answer == null ? (r.kind === "void" ? "provider error" : "no answer") : "answer " + r.answerText + (A.UNIT ? " " + A.UNIT : "");
    return r.verdict + ", " + a;
  }
  // a small non-zero value with as few decimals as show a digit ("-0.1"), in exponent form past hi
  function fine(v, lo, hi) {
    var sign = v < 0 ? "-" : "+";
    for (var dp = lo; dp <= hi; dp++) {
      var s = Math.abs(v).toFixed(dp);
      if (/[1-9]/.test(s)) return sign + s;
    }
    return sign + Math.abs(v).toExponential(1);
  }
  // A void has no answer and no delta: it prints "-", as METHODOLOGY.md says; a missing delta prints
  // "n/a" once (none: true). A delta that rounds to zero prints with the decimals it needs ("-0.1 bps",
  // "-0.000004 bps"), never a sign in front of "<".
  function deltaShown(r) {
    if (r.status === "void") return { pct: "-", bps: "-", none: true };
    if (r.delta == null) return { pct: r.deltaText, bps: r.bpsText, none: true };
    var pct = r.deltaText, bps = r.bpsText;
    if (isExact(r)) { pct = "0.00%"; bps = "0 bps"; }
    else {
      if (/^[+-]?0\.00%$/.test(pct)) pct = fine(r.delta, 3, 8) + "%";
      if (/^[+-]?0 bps$/.test(bps)) bps = fine(r.delta * 100, 1, 6) + " bps";
    }
    return { pct: pct, bps: bps };
  }
  function answerShown(r) { return r.status === "void" ? "-" : r.answerText; }
  function outcomeWord(o) { return o === 1 ? "pass" : o === 0 ? "fail" : "void or no run"; }

  // per-channel answer readout: amber dot-matrix, red when the channel failed today
  function chanRead(r) {
    var text, note, fault = !!r && r.status === "fail";
    if (!r) { text = "----"; note = "no result"; }
    else if (r.kind === "void") { text = "----"; note = "void"; }
    else if (r.kind === "no-result") { text = "----"; note = "no result"; }
    else if (r.answer == null) { text = "NONE"; note = "no answer"; }
    else { text = r.answerText; note = r.kind === "unscored" ? "not scored" : deltaShown(r).bps; }
    return '<span class="chan-led' + (fault ? " fault" : "") + '">' + dmLine(text, 15) + '</span><span class="chan-bps">' + esc(note) + "</span>";
  }

  // ------------------------------------------------------------------ masthead
  function renderMast() {
    $("np-run").innerHTML = [A.date, A.category].filter(Boolean).map(function (s) { return '<span class="nw">' + esc(s) + "</span>"; }).join(' <span class="np-sep">/</span> ');
    if (A.sample) {
      $("demo-lamp").classList.add("on");
      $("mode-label").textContent = "Practice mode";
      $("mode-note").textContent = "Practice run. Not the live benchmark.";
    } else {
      $("np-mode").classList.add("is-live");
      $("mode-label").textContent = "Live run";
      $("mode-note").textContent = "Public benchmark run.";
    }
    var links = [];
    if (A.repoUrl) links.push('<a class="key key-sm" href="' + esc(A.repoUrl) + '" rel="noopener">GitHub</a>');
    if (A.xUrl) links.push('<a class="key key-sm" href="' + esc(A.xUrl) + '" rel="noopener" aria-label="X: @' + esc(A.xHandle) + '"><b>X</b>@' + esc(A.xHandle) + "</a>");
    $("np-links").innerHTML = links.join("");
    doc.title = "Agent Reality Check: day " + A.day + " of " + A.totalDays + (A.sample ? " (practice)" : "");
  }

  // ------------------------------------------------------------------ result display and readouts
  var dmRaf = 0;
  function drawDm() {
    var host = $("dm-glass");
    if (!host) return;
    var W = Math.floor(host.clientWidth);
    if (W < 40) return;
    var rows = [
      { text: A.hasData ? A.task.title : "" },
      { text: headline(), big: true },
      { text: countsDm() },
      { text: faultShort() }
    ];
    host.innerHTML = dmSvg(rows, W);
  }
  function renderReadouts() {
    $("dm-task").textContent = "Task: " + A.task.title + ".";
    $("result-title").textContent = "Today: " + headline() + ".";
    $("dm-counts").textContent = countsText(", ") ? cap(countsText(", ")) + "." : "";
    var fr = faultTarget();
    $("dm-fault").textContent = fr
      ? "Today's fault: " + chNo(modelOf(fr.model)) + " " + fr.name + ". " + noteOf(fr)
      : (F.allPassed ? "No faults today." : (F.noneCounted && F.total ? "Every channel was void: provider errors, not counted." : ""));
    drawDm();
    var host = $("dm-glass");
    if (host && window.ResizeObserver) {
      var lastW = 0;
      new ResizeObserver(function () {
        var w = Math.floor(host.clientWidth);
        if (w === lastW) return;
        lastW = w;
        if (dmRaf) cancelAnimationFrame(dmRaf);
        dmRaf = requestAnimationFrame(function () { dmRaf = 0; drawDm(); });
      }).observe(host);
    }

    var gt = A.GT == null ? "--------" : A.fmtAnswer(A.GT);
    setDm($("ro-gt"), gt, 28, A.GT == null ? "No ground truth today" : A.gtText);
    $("ro-unit").textContent = A.GT == null ? "n/a" : (A.UNIT || "");
    setSeg($("ro-day"), String(A.day), 30, "Day " + A.day + " of " + A.totalDays);
    $("ro-of").textContent = "of " + A.totalDays;
    $("ro-slot-label").textContent = A.SLOT_LABEL;
    setDm($("ro-slot"), A.SLOT == null ? "--------" : String(A.SLOT), 18, A.SLOT == null ? "Not recorded" : String(A.SLOT));
    setSeg($("ro-lo"), "-" + thrText(), 22, "Pass band from minus " + thrText() + " percent");
    setSeg($("ro-hi"), "0.00", 22, "to 0 percent of the ground truth");
  }

  // ------------------------------------------------------------------ channel select (the printer's tabs) and trace switches
  function renderChannels() {
    var host = $("channels");
    if (!MODELS.length) {
      host.removeAttribute("role");
      host.innerHTML = '<p class="chan-bps">No channels configured.</p>';
      return;
    }
    var cols = MODELS.length <= 5 ? MODELS.length : Math.ceil(MODELS.length / 2);
    host.style.setProperty("--cols", cols);
    host.innerHTML = MODELS.map(function (m, i) {
      var r = RES[m.id];
      var st = r ? r.status : null;
      function lamp(k, label) {
        var on = st === k;
        return '<span class="lampcell' + (on ? " is-lit" : "") + '"><i class="lamp' + (on ? " on" : "") + '"></i>' + label + "</span>";
      }
      return '<div class="chan' + (i % cols === 0 ? " rs-d" : "") + (i % 3 === 0 ? " rs-t" : "") + (st === "fail" ? " is-fault" : "") + '" role="none" data-model="' + esc(m.id) + '">' +
        '<div class="chan-top" aria-hidden="true"><span class="chan-no">' + chNo(m) + "</span>" + swatch(m) + "</div>" +
        '<button type="button" role="tab" class="key chan-key" id="tab-' + sid(m.id) + '" aria-selected="false" aria-controls="trace-' + sid(m.id) + '" tabindex="-1" data-model="' + esc(m.id) + '">' +
          '<span class="sr-only">' + chNo(m) + " </span><span class=\"nm\">" + esc(m.name) + '</span><span class="sr-only">. Today: ' + esc(verdictSpoken(r)) + ".</span></button>" +
        '<div class="lamps" aria-hidden="true">' + lamp("pass", "Pass") + lamp("fail", "Fail") + lamp("void", "Void") + "</div>" +
        '<div class="chan-read" aria-hidden="true">' + chanRead(r) + "</div>" +
        "</div>";
    }).join("");

    // Enter or Space on a key (a click with detail 0) also takes keyboard users to the printed trace,
    // which sits after the report in the page; a pointer click only selects.
    host.addEventListener("click", function (e) {
      var t = e.target.closest('[role="tab"]');
      var kb = e.detail === 0;
      if (t && host.contains(t)) selectChannel(t.getAttribute("data-model"), { feed: true, hash: true, scroll: kb, focus: kb });
    });
    host.addEventListener("keydown", function (e) {
      var list = Array.prototype.slice.call(host.querySelectorAll('[role="tab"]'));
      var i = list.indexOf(doc.activeElement);
      if (i < 0) return;
      var j = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % list.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + list.length) % list.length;
      else if (e.key === "Home") j = 0;
      else if (e.key === "End") j = list.length - 1;
      if (j == null) return;
      e.preventDefault();
      list[j].focus();
      selectChannel(list[j].getAttribute("data-model"), { feed: true, hash: true });
    });
  }
  function renderToggles() {
    var host = $("tgls");
    if (!MODELS.length) { host.closest(".ctl-trace").hidden = true; return; }
    host.innerHTML = MODELS.map(function (m) {
      return '<button type="button" class="tgl" role="switch" aria-checked="true" data-model="' + esc(m.id) + '" aria-label="' + esc(chNo(m) + " " + m.name) + ' trace on the display">' +
        '<span class="tgl-nut"></span><span class="tgl-lever"></span><span class="tgl-label" aria-hidden="true">' + esc(m.name) + "</span></button>";
    }).join("");
    host.addEventListener("click", function (e) {
      var t = e.target.closest(".tgl");
      if (!t || !host.contains(t)) return;
      var id = t.getAttribute("data-model");
      state.vis[id] = !state.vis[id];
      t.setAttribute("aria-checked", String(!!state.vis[id]));
      doc.querySelectorAll('.chan[data-model]').forEach(function (c) { if (c.getAttribute("data-model") === id) c.classList.toggle("is-off", !state.vis[id]); });
      drawCrt();
      announceCursor(true);
    });
  }

  // ------------------------------------------------------------------ CRT
  var crt = { host: $("crt"), geom: null, raf: 0 };
  function labelStep(pxPerDay) {
    var steps = [1, 2, 5, 10, 15, 20, 30];
    for (var i = 0; i < steps.length; i++) if (pxPerDay * steps[i] >= 28) return steps[i];
    return 30;
  }
  function svgText(x, y, s, o) {
    o = o || {};
    return '<text x="' + (+x.toFixed(1)) + '" y="' + (+y.toFixed(1)) + '" font-size="' + (o.size || 12) + '"' +
      (o.anchor ? ' text-anchor="' + o.anchor + '"' : "") + (o.cls ? ' class="' + o.cls + '"' : "") +
      (o.weight ? ' font-weight="' + o.weight + '"' : "") + ">" + esc(s) + "</text>";
  }
  // model names on the displays: upper case, cut to fit with an ellipsis (the full name is in the report)
  var MONO_EM = 0.616;   // Overpass Mono advance width in em: every glyph, every weight
  function nameMax() {
    var n = 3;
    MODELS.forEach(function (m) { n = Math.max(n, String(m.name || m.id).length); });
    return Math.min(9, n);
  }
  function legendName(m, max) {
    var s = String(m.name || m.id).toUpperCase();
    return s.length > max ? s.slice(0, Math.max(1, max - 1)) + "…" : s;
  }
  // a key for one channel: dash sample with its marker, the model name, and a value at the right edge
  function keyEntry(m, x, xr, y, o) {
    var p = [], cw = o.fs * MONO_EM, nm = legendName(m, o.max);
    var nx = x + o.sl + o.gap;
    p.push(keySample(m, x, y, o.sel ? 2.2 : 1.4, o.sl));
    if (o.sel) p.push('<rect x="' + (nx - 3).toFixed(1) + '" y="' + (y - o.fs * 0.66).toFixed(1) + '" width="' + (nm.length * cw + 6).toFixed(1) + '" height="' + (o.fs * 1.3).toFixed(1) + '" fill="' + AMBER + '"/>');
    p.push(svgText(nx, y + o.fs * 0.33, nm, { size: o.fs, cls: o.sel ? "inv" : null, weight: 600 }));
    p.push(svgText(xr, y + o.fs * 0.33, o.value, { size: o.fs, anchor: "end", weight: o.sel ? 600 : 400 }));
    return p.join("");
  }
  // The key under a plot, for narrow screens: entries run down the columns, and each column is as
  // wide as its longest name plus a five-character value. Two columns when they fit the width, else
  // one; names are cut only when even one column is too narrow.
  function keyBelow(models, W, o) {
    var cw = o.fs * MONO_EM;
    function layout(cols) {
      var rows = Math.ceil(models.length / cols), widths = [];
      for (var c = 0; c < cols; c++) {
        var nm = 3;
        models.slice(c * rows, (c + 1) * rows).forEach(function (m) { nm = Math.max(nm, Math.min(9, String(m.name || m.id).length)); });
        widths.push(o.sl + o.gap + nm * cw + 8 + 5 * cw);
      }
      return { cols: cols, rows: rows, widths: widths, sum: widths.reduce(function (a, b) { return a + b; }, 0) + (cols - 1) * 12 };
    }
    function fit(w) { return Math.max(3, Math.min(9, Math.floor((w - o.sl - o.gap - 8 - 5 * cw) / cw))); }
    var L = models.length > 1 ? layout(2) : null;
    L = L && L.sum <= W ? L : null;
    if (L) L.max = 9;
    else if (models.length > 5) {
      // more than five rows would crush the plot: two even columns, names cut to fit
      L = layout(2);
      var half = (W - 12) / 2;
      L.widths = [half, half];
      L.max = fit(half);
    } else {
      L = layout(1);
      L.widths[0] = Math.min(W, L.widths[0]);
      L.max = fit(W);
    }
    L.x = L.cols === 1 ? [0] : [0, W - L.widths[1]];
    L.h = models.length ? L.rows * o.rowH + 8 : 0;
    return L;
  }
  function keyBelowSvg(L, models, x0, y0, o, valueOf) {
    var outp = "";
    models.forEach(function (m, j) {
      var c = Math.floor(j / L.rows), r = j % L.rows, x = x0 + L.x[c];
      outp += keyEntry(m, x, x + L.widths[c], y0 + r * o.rowH + o.rowH / 2, { fs: o.fs, sl: o.sl, gap: o.gap, max: L.max, sel: m.id === state.sel && !o.noSel, value: valueOf(m) });
    });
    return outp;
  }
  function drawCrt() {
    var host = crt.host;
    if (!host) return;
    var W = Math.max(220, Math.round(host.clientWidth));
    var H = Math.max(170, Math.round(host.clientHeight));
    var small = W < 470;
    var fs = 12.5, cw = fs * MONO_EM;
    var logic = state.mode === "logic";
    var vis = MODELS.filter(function (m) { return state.vis[m.id]; });
    var nmax = nameMax();
    // the key sits in a column at the right when the screen is wide enough, else under the plot.
    // Logic mode names each band at its left edge instead.
    var side = W >= 400, leg = null, lcol = 0, P;
    if (logic) {
      lcol = Math.min(nmax, Math.max(3, Math.floor(W * (side ? 0.24 : 0.3) / cw)));
      P = { l: 14 + lcol * cw + 10, r: side ? 8 + 10 + 5 * cw + 10 + cw + 14 : 8 + 8 + cw + 12, t: 30, b: 30 };
    } else if (side) {
      P = { l: 40, r: 8 + 8 + 18 + 8 + nmax * cw + 10 + 5 * cw + 12, t: 30, b: 30 };
    } else {
      leg = keyBelow(vis, W - 20, { fs: fs, sl: 10, gap: 5, rowH: 17 });
      P = { l: 30, r: 20, t: 30, b: 30 + leg.h };
    }
    var pw = W - P.l - P.r, ph = H - P.t - P.b;
    var cw2 = N ? pw / N : pw;
    function xAt(i) {
      if (logic) return P.l + (i + 0.5) * cw2;
      return N <= 1 ? P.l + pw / 2 : P.l + (pw * i) / (N - 1);
    }
    crt.geom = {
      toIndex: function (x) {
        if (!N) return 0;
        var i = logic ? Math.floor((x - P.l) / cw2) : Math.round(((x - P.l) / pw) * (N - 1));
        return Math.max(0, Math.min(N - 1, i));
      }
    };
    var out = [];
    var GRID = "rgba(255,176,0,.17)", GRID2 = "rgba(255,176,0,.09)";
    var vi = viewIndex();

    var head = logic ? (small ? "DAILY OUTCOME" : "DAILY OUTCOME, HIGH = PASS") : (small ? "CUM. PASS RATE %" : "CUMULATIVE PASS RATE, %");
    out.push(svgText(14, 20, head, { size: fs }));
    if (N) out.push(svgText(W - 16, 20, "D" + DAYS[0] + "-D" + DAYS[N - 1], { size: fs, anchor: "end", cls: "t2" }));

    if (!A.hasData || !N) {
      out.push(svgText(W / 2, H / 2, A.hasData ? "NO HISTORY YET" : "NO CHANNELS", { size: 15, anchor: "middle" }));
      host.innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">' + out.join("") + "</svg>";
      return;
    }

    // the cursor box, worked out first so no day label prints under it
    var dvx = W - P.r + 8;
    var cx = xAt(vi), lab = "D" + DAYS[vi], lw = lab.length * 7.6 + 10;
    var lx = Math.max(P.l - 6, Math.min((side || logic ? dvx - 2 : W - 6) - lw, cx - lw / 2));
    // day graticule and axis labels
    var ppd = logic ? cw2 : (N > 1 ? pw / (N - 1) : pw);
    var step = labelStep(ppd);
    for (var i = 0; i < N; i++) {
      var x = xAt(i), d = DAYS[i];
      var isLab = i === 0 || i === N - 1 || d % step === 0;
      if (isLab && i !== N - 1 && i !== 0) {
        if (Math.abs(x - xAt(N - 1)) < 30 || Math.abs(x - xAt(0)) < 24) isLab = false;
      }
      out.push('<line x1="' + x.toFixed(1) + '" y1="' + (P.t - 4) + '" x2="' + x.toFixed(1) + '" y2="' + (H - P.b + (isLab ? 5 : 3)) + '" stroke="' + (isLab ? GRID : GRID2) + '" stroke-width="1"/>');
      if (isLab && (x < lx - 9 || x > lx + lw + 9)) out.push(svgText(x, H - P.b + 18, String(d), { size: fs, anchor: "middle", cls: "t2" }));
    }
    // divider between the plot and the value column
    if (side || logic) out.push('<line x1="' + dvx + '" y1="' + (P.t - 8) + '" x2="' + dvx + '" y2="' + (H - P.b + 4) + '" stroke="' + GRID + '" stroke-width="1"/>');

    if (!vis.length) {
      out.push(svgText(P.l + pw / 2, P.t + ph / 2, "ALL TRACES SWITCHED OFF", { size: 13.5, anchor: "middle" }));
    }

    if (logic && vis.length) {
      var bandH = ph / vis.length;
      var hs = Math.max(1, cw2 / 2 - Math.min(2, cw2 * 0.12));
      vis.forEach(function (m, j) {
        var top = P.t + j * bandH;
        var hi = top + Math.max(4, bandH * 0.22), lo = top + bandH - Math.max(5, bandH * 0.24);
        if (lo - hi < 6) lo = hi + 6;
        var mid = (hi + lo) / 2;
        var sel = m.id === state.sel;
        if (j > 0) out.push('<line x1="' + P.l + '" y1="' + top.toFixed(1) + '" x2="' + (P.l + pw) + '" y2="' + top.toFixed(1) + '" stroke="' + GRID2 + '" stroke-width="1"/>');
        var outs = (A.series[m.id] || {}).outcomesAligned || [];
        var path = "", prev = null;
        for (var i = 0; i < N; i++) {
          var o = outs[i];
          if (o == null) { prev = null; continue; }
          var y = o === 1 ? hi : lo, x1 = xAt(i) - cw2 / 2, x2 = xAt(i) + cw2 / 2;
          if (prev == null) path += "M" + (x1 + (cw2 / 2 - hs)).toFixed(1) + " " + y.toFixed(1);
          else if (prev !== o) path += "V" + y.toFixed(1);
          var nextNull = i === N - 1 || outs[i + 1] == null;
          path += "H" + (nextNull ? x2 - (cw2 / 2 - hs) : x2).toFixed(1);
          prev = o;
        }
        if (path) out.push('<path d="' + path + '" fill="none" stroke="' + AMBER + '" stroke-width="' + (sel ? 2.6 : 1.6) + '" stroke-linejoin="miter"/>');
        // the band's model name at its left edge, boxed when that channel is selected
        var nm = legendName(m, lcol), nx = P.l - 10;
        if (sel) out.push('<rect x="' + (nx - nm.length * cw - 3).toFixed(1) + '" y="' + (mid - 8.5).toFixed(1) + '" width="' + (nm.length * cw + 6).toFixed(1) + '" height="17" fill="' + AMBER + '"/>');
        out.push(svgText(nx, mid + 4.5, nm, { size: fs, anchor: "end", cls: sel ? "inv" : null, weight: 600 }));
        var rv = A.rateAt(m.id, vi), oc = A.outcomeAt(m.id, vi);
        if (side) out.push(svgText(dvx + 10, mid + 4, rv == null ? "--" : A.pct(rv), { size: fs, weight: sel ? 600 : 400 }));
        out.push(svgText(W - (side ? 14 : 12), mid + 4, oc === 1 ? "P" : oc === 0 ? "F" : "-", { size: fs, anchor: "end", cls: "t2" }));
      });
    } else if (vis.length) {
      var top = P.t + 4, bot = H - P.b - 4;
      var yAt = function (v) { return bot - (v / 100) * (bot - top); };
      [0, 25, 50, 75, 100].forEach(function (v) {
        var y = yAt(v);
        out.push('<line x1="' + P.l + '" y1="' + y.toFixed(1) + '" x2="' + (P.l + pw) + '" y2="' + y.toFixed(1) + '" stroke="' + (v % 50 === 0 ? GRID : GRID2) + '" stroke-width="1"/>');
        if (v % 50 === 0) out.push(svgText(P.l - 7, y + 4, String(v), { size: fs, anchor: "end", cls: "t2" }));
      });
      var markEvery = Math.max(1, Math.ceil(20 / Math.max(1, ppd)));
      var traces = vis.map(function (m) {
        var S = A.series[m.id] || {};
        var rates = S.ratesAligned || [], outs = S.outcomesAligned || [];
        var p = pat(m.index), off = m.index % markEvery, dd = "", marks = "";
        for (var i = 0; i < N; i++) {
          var ok = outs[i] != null && rates[i] != null;
          if (!ok) continue;
          var prevOk = i > 0 && outs[i - 1] != null && rates[i - 1] != null;
          var nextOk = i < N - 1 && outs[i + 1] != null && rates[i + 1] != null;
          var x = xAt(i), y = yAt(rates[i]);
          dd += (prevOk ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
          if ((i - off) % markEvery === 0 || i === N - 1 || (!prevOk && !nextOk)) marks += marker(p.marker, x, y, 6, AMBER, CRT_BG, 1.3);
        }
        var sel = m.id === state.sel;
        return { sel: sel, m: m, g: '<path d="' + dd + '" fill="none" stroke="' + AMBER + '" stroke-width="' + (sel ? 2.6 : 1.4) + '" stroke-linejoin="round"' + (p.dash ? ' stroke-dasharray="' + p.dash + '"' : "") + "/>" + marks };
      });
      traces.forEach(function (t) { if (!t.sel) out.push(t.g); });
      traces.forEach(function (t) { if (t.sel) out.push(t.g); });
      // key: dash sample, model name, rate at the cursor
      if (side) {
        var rowH = Math.min(20, (H - P.t - 10) / Math.max(1, vis.length));
        vis.forEach(function (m, j) {
          var rv = A.rateAt(m.id, vi);
          out.push(keyEntry(m, dvx + 8, W - 12, P.t + 4 + j * rowH + rowH / 2, { fs: fs, sl: 18, gap: 8, max: nmax, sel: m.id === state.sel, value: rv == null ? "--" : A.pct(rv) }));
        });
      } else {
        out.push(keyBelowSvg(leg, vis, 10, H - leg.h + 4, { fs: fs, sl: 10, gap: 5, rowH: 17 }, function (m) { var rv = A.rateAt(m.id, vi); return rv == null ? "--" : A.pct(rv); }));
      }
    }

    // cursor
    out.push('<line x1="' + cx.toFixed(1) + '" y1="' + (P.t - 6) + '" x2="' + cx.toFixed(1) + '" y2="' + (H - P.b + 2) + '" stroke="' + AMBER + '" stroke-width="1" stroke-dasharray="3 3" opacity=".75"/>');
    out.push('<rect x="' + lx.toFixed(1) + '" y="' + (H - P.b + 5) + '" width="' + lw.toFixed(1) + '" height="17" fill="' + AMBER + '"/>');
    out.push(svgText(lx + lw / 2, H - P.b + 18, lab, { size: fs, anchor: "middle", cls: "inv", weight: 600 }));

    host.innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg">' + out.join("") + "</svg>";
  }
  function scheduleCrt() {
    if (crt.raf) return;
    crt.raf = requestAnimationFrame(function () { crt.raf = 0; drawCrt(); });
  }
  function renderCrtKey() {
    $("crt-key").textContent = state.mode === "logic"
      ? "High = pass / Low = fail / Gap = void"
      : "Gap = void, not counted";
  }

  var liveTimer = 0;
  function cursorSummary() {
    var i = state.cursor, d = DAYS[i];
    var bits = MODELS.filter(function (m) { return state.vis[m.id]; }).map(function (m) {
      var rv = A.rateAt(m.id, i);
      return m.name + " " + (rv == null ? "no rate yet" : A.pct(rv)) + " (" + outcomeWord(A.outcomeAt(m.id, i)) + ")";
    });
    return "Day " + d + (A.runDate(d) ? ", " + A.runDate(d) : "") + ". Cumulative pass rate: " + (bits.length ? bits.join("; ") : "all traces off") + ".";
  }
  function announceCursor(now) {
    if (!N) return;
    clearTimeout(liveTimer);
    liveTimer = setTimeout(function () { $("crt-live").textContent = cursorSummary(); }, now ? 0 : 450);
  }
  function renderCursorText() {
    var el = $("crt-ev");
    if (!N) { el.textContent = "No history yet. The cursor works once there is a logged day."; return; }
    var d = DAYS[state.cursor];
    var path = A.evidencePath(d), url = A.evidenceUrl(d);
    var ev = path ? (url ? '<a href="' + esc(url) + '" rel="noopener">' + esc(path) + "</a>" : '<span class="mono">' + esc(path) + "</span>") : "";
    el.innerHTML = "Evidence d" + esc(d) + (ev ? ": " + ev : "");
  }
  function setCursor(i, silent) {
    if (!N) return;
    i = Math.max(0, Math.min(N - 1, i));
    state.cursor = i;
    state.preview = null;
    var sl = $("day");
    sl.value = String(DAYS[i]);
    sl.setAttribute("aria-valuetext", "Day " + DAYS[i] + (A.runDate(DAYS[i]) ? ", " + A.runDate(DAYS[i]) : "") + (i === N - 1 ? ", today" : ""));
    setSeg($("day-seg"), "d" + pad(DAYS[i], 2), 20, "");
    renderCursorText();
    drawCrt();
    safe(updateMeters, "meters");
    if (!silent) announceCursor(false);
  }
  function previewAt(i) {
    if (state.preview === i || (state.preview == null && i === state.cursor)) return;
    state.preview = i === state.cursor ? null : i;
    scheduleCrt();
  }
  // fader scale: a label every 1, 2, 5 or 10 days, whichever keeps labels about 24px apart
  function renderTicks() {
    var ticks = $("day-ticks");
    if (!ticks || !N) return;
    var w = Math.max(60, ticks.clientWidth - 22);
    var per = N > 1 ? w / (N - 1) : w;
    var labStep = [1, 2, 5, 10, 20].filter(function (s) { return per * s >= 24; })[0] || 30;
    var html = "";
    for (var i = 0; i < N; i++) {
      var f = N > 1 ? i / (N - 1) : 0.5, d = DAYS[i];
      var lab = i === 0 || i === N - 1 || (d % labStep === 0 && Math.abs(i - (N - 1)) * per >= 22 && i * per >= 22);
      if (per < 4 && !lab) continue;
      html += '<i style="--f:' + f.toFixed(4) + '"' + (lab ? ' class="maj"' : "") + "></i>";
      if (lab) html += '<b style="--f:' + f.toFixed(4) + '">' + esc(d) + "</b>";
    }
    ticks.innerHTML = html;
  }
  function initCrt() {
    var sl = $("day");
    var ticks = $("day-ticks");
    renderCrtKey();
    if (N) {
      // with one logged day the range is one day either side, so the thumb sits centred over the
      // only tick and the cursor (the fader is disabled then)
      sl.min = String(N < 2 ? DAYS[0] - 1 : DAYS[0]);
      sl.max = String(N < 2 ? DAYS[0] + 1 : DAYS[N - 1]);
      sl.value = String(DAYS[N - 1]);
      sl.disabled = N < 2;
      renderTicks();
      if (window.ResizeObserver) {
        var lastFw = 0;
        new ResizeObserver(function () { var w = ticks.clientWidth; if (Math.abs(w - lastFw) > 4) { lastFw = w; renderTicks(); } }).observe(ticks);
      }
    } else {
      sl.disabled = true;
      $("day-today").disabled = true;
      setSeg($("day-seg"), "d--", 20, "");
      renderCursorText();
    }
    sl.addEventListener("input", function () { setCursor(Number(sl.value) - DAYS[0]); });
    $("day-today").addEventListener("click", function () { setCursor(N - 1); });
    doc.querySelectorAll('input[name="crt-mode"]').forEach(function (r) {
      r.addEventListener("change", function () {
        if (!r.checked) return;
        state.mode = r.value === "logic" ? "logic" : "rate";
        renderCrtKey();
        drawCrt();
      });
    });
    var host = crt.host, dragging = false;
    function idxFor(e) {
      if (!crt.geom || N < 1) return null;
      var rect = host.getBoundingClientRect();
      return crt.geom.toIndex(e.clientX - rect.left);
    }
    host.addEventListener("pointerdown", function (e) {
      var i = idxFor(e);
      if (i == null || N < 2) return;
      dragging = true;
      setCursor(i);
    });
    host.addEventListener("pointermove", function (e) {
      var i = idxFor(e);
      if (i == null || N < 2) return;
      if (dragging) { if (i !== state.cursor) setCursor(i); }
      else if (e.pointerType === "mouse") previewAt(i);
    });
    function end() { dragging = false; }
    host.addEventListener("pointerup", end);
    host.addEventListener("pointercancel", end);
    host.addEventListener("pointerleave", function () {
      dragging = false;
      if (state.preview != null) { state.preview = null; scheduleCrt(); }
    });
    if (window.ResizeObserver) new ResizeObserver(scheduleCrt).observe(host);
    else window.addEventListener("resize", scheduleCrt);

    // the same numbers as a table, for screen readers
    var t = $("crt-table");
    if (N && MODELS.length) {
      var head = "<caption>Cumulative pass rate by day and channel. Void or no-run days are not attempts.</caption><thead><tr><th scope=\"col\">Day</th>" +
        MODELS.map(function (m) { return '<th scope="col">' + chNo(m) + " " + esc(m.name) + "</th>"; }).join("") + "</tr></thead>";
      var body = DAYS.map(function (d, i) {
        return '<tr><th scope="row">Day ' + esc(d) + (A.runDate(d) ? ", " + esc(A.runDate(d)) : "") + "</th>" +
          MODELS.map(function (m) {
            var rv = A.rateAt(m.id, i);
            return "<td>" + (rv == null ? "no rate" : esc(A.pct(rv))) + ", " + outcomeWord(A.outcomeAt(m.id, i)) + "</td>";
          }).join("") + "</tr>";
      }).join("");
      t.innerHTML = head + "<tbody>" + body + "</tbody>";
    }
    if (N) setCursor(N - 1, true);
    else drawCrt();
  }

  // ------------------------------------------------------------------ calibration report
  function toolsHtml() {
    var tools = (A.task.tools || []).slice();
    var items = tools.map(function (x) { return "<li>" + esc(x) + "</li>"; });
    if (tools.indexOf("submit_answer") < 0) items.push('<li>submit_answer <span class="end">(ends the run)</span></li>');
    return '<ul class="tools">' + items.join("") + "</ul>";
  }
  // right-aligned answers line up on the decimal point: missing decimals are padded with hidden zeros
  // (not past maxLen characters, so the padding never pushes a long number out of its column)
  function decAligned(text, maxDec, maxLen) {
    if (!/^-?\d+(\.\d+)?$/.test(text)) return esc(text);
    var dot = text.indexOf("."), dec = dot < 0 ? 0 : text.length - dot - 1;
    var n = maxDec - dec;
    if (n <= 0 || (maxLen && text.length + n + (dot < 0 ? 1 : 0) > maxLen)) return esc(text);
    return esc(text) + '<span class="pad" aria-hidden="true">' + (dot < 0 ? "." : "") + rep("0", n) + "</span>";
  }
  function maxDecimals(list) {
    var m = 0;
    list.forEach(function (r) {
      if (r.answer == null) return;
      var t = r.answerText, dot = t.indexOf(".");
      if (dot >= 0) m = Math.max(m, t.length - dot - 1);
    });
    return m;
  }
  function renderReport() {
    $("report-title").textContent = A.task.title;
    $("rp-no").textContent = pad(A.day, 3);
    $("rp-date").textContent = A.date || "n/a";
    $("rp-cat").textContent = A.category || "n/a";
    $("rp-status").textContent = A.sample ? "Practice run, not for record" : "Live run";
    $("rp-prompt").textContent = A.task.prompt || "No prompt was recorded for today.";
    $("rp-tools").innerHTML = toolsHtml();
    $("rp-gt").innerHTML = A.GT == null ? "Not available today, so no answer can be scored." : esc(A.fmtAnswer(A.GT)) + " " + esc(A.UNIT);
    $("rp-source").textContent = A.task.source || "n/a";
    $("rp-slot-label").textContent = A.SLOT_LABEL;
    $("rp-slot").innerHTML = A.SLOT == null ? "Not recorded" :
      esc(A.SLOT) + (A.task.slotUrl ? ' <a href="' + esc(A.task.slotUrl) + '" rel="noopener">explorer</a>' : "");
    $("rp-band").textContent = "Pass if the answer is at most " + A.THR + "% (" + A.thrBps + " bps) below the ground truth. " +
      "An answer above the ground truth fails, because no frozen route offered it. Both limits allow a rounding margin of 1e-9 percent.";
    $("rp-verify").textContent = A.task.verify || "No verification note today.";
    $("rp-ans-h").textContent = A.UNIT ? "Answer, " + A.UNIT : "Answer";

    var rows = $("rp-rows");
    var list = byChannel(A.results || []);
    var md = maxDecimals(list);
    if (!list.length) {
      rows.innerHTML = '<tr role="row"><td role="cell" colspan="7">No results recorded.</td></tr>';
    } else {
      rows.innerHTML = list.map(function (r) {
        var m = modelOf(r.model);
        var na = r.missing;
        var ds = deltaShown(r);
        var vd = r.status === "pass" ? "Pass" : r.status === "void" ? "Void" : "Fail";
        return '<tr role="row" data-model="' + esc(r.model) + '">' +
          '<td role="cell" class="td-ch"><span class="ch-cell">' + chNo(m) + "</span>" +
            '<button type="button" class="row-btn" data-model="' + esc(r.model) + '" aria-controls="tapes" aria-label="' + esc(r.name) + ', print trace">' + esc(r.name) + "</button>" +
            (r.pass ? "" : '<span class="rp-note">' + esc(noteOf(r)) + "</span>") + "</td>" +
          '<td role="cell" class="td-vd"><span class="vd vd-' + esc(r.status) + '">' + vd.toUpperCase() + "</span>" + (isExact(r) ? '<span class="exact">exact</span>' : "") + "</td>" +
          '<td role="cell" class="num td-ans">' + decAligned(answerShown(r), md) + (r.answer != null && A.UNIT ? '<span class="unit-m"> ' + esc(A.UNIT) + "</span>" : "") + "</td>" +
          '<td role="cell" class="num td-dl">' + esc(ds.pct) + (ds.none ? "" : '<span class="bps">' + esc(ds.bps) + "</span>") + "</td>" +
          '<td role="cell" class="num td-st"><span class="ml" aria-hidden="true">Calls</span>' + (na ? "n/a" : r.steps + "/" + A.maxSteps) + "</td>" +
          '<td role="cell" class="num td-lt"><span class="ml" aria-hidden="true">Latency</span>' + (na ? "n/a" : esc(A.fmtSeconds(r.latency))) + "</td>" +
          '<td role="cell" class="num td-co"><span class="ml" aria-hidden="true">Cost</span>' + (na ? "n/a" : esc(A.usd(r.cost))) + "</td>" +
          "</tr>";
      }).join("");
    }
    rows.addEventListener("click", function (e) {
      var tr = e.target.closest("tr[data-model]");
      if (!tr) return;
      if (e.target.closest("a")) return;
      var viaButton = !!e.target.closest(".row-btn");
      selectChannel(tr.getAttribute("data-model"), { feed: true, scroll: true, focus: viaButton && e.detail === 0, hash: true });
    });

    var fr = faultTarget(), box = $("rp-fotd");
    if (fr) {
      var fm = modelOf(fr.model);
      var text = noteOf(fr);
      var pe = providerErrorAfterLimit(fr.model);
      var extra = pe ? " Its last call returned a provider error" + (pe.code ? " (" + pe.code + ")" : "") + " after the " + A.maxSteps + "-call limit, so it counts as no answer, which is a fail, not a void." : "";
      box.innerHTML = '<span class="fotd-label">Today\'s fault</span>' +
        '<p class="fotd-text"><b>' + chNo(fm) + " " + esc(fr.name) + ".</b> " + esc(text) + esc(extra) + "</p>" +
        '<button type="button" class="key key-sm" data-model="' + esc(fr.model) + '" aria-label="Print trace, ' + esc(fr.name) + '">Print trace</button>';
      box.hidden = false;
      box.querySelector("button").addEventListener("click", function (e) {
        selectChannel(fr.model, { feed: true, scroll: true, focus: e.detail === 0, hash: true });
      });
    }

    var foot = [];
    var p = A.evidencePath(A.day);
    if (p) foot.push("<span>Evidence: " + (A.todayEvidenceUrl ? '<a class="mono" href="' + esc(A.todayEvidenceUrl) + '" rel="noopener">' + esc(p) + "</a>" : '<span class="mono">' + esc(p) + "</span>") + "</span>");
    if (A.methodologyUrl) foot.push('<span>Rules: <a href="' + esc(A.methodologyUrl) + '" rel="noopener">METHODOLOGY.md</a></span>');
    foot.push("<span>Cost is the provider charge in USD. Free tiers bill $0.</span>");
    $("rp-foot").innerHTML = foot.join("");
  }

  // ------------------------------------------------------------------ folds (narrow screens)
  // Under 760px long secondary blocks close behind disclosure buttons: manual subsections, older
  // fault-log entries, the middle of a long condensed trace, and the share card. The CSS hides a fold
  // body only while <html> has .folds-on (set here) and the viewport is under 760px, so wide screens,
  // and pages without JavaScript, show everything and never show the buttons.
  function foldButton(label, controls, cls) {
    return '<button type="button" class="fold-btn' + (cls ? " " + cls : "") + '" aria-expanded="false" aria-controls="' + esc(controls) + '">' +
      '<span class="fold-lab">' + esc(label) + '</span><span class="fold-ind" aria-hidden="true"></span></button>';
  }
  function toggleFold(btn, box) {
    if (!btn || !box) return;
    var open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    box.classList.toggle("is-open", open);
  }
  // static folds in index.html: <div class="fold" data-fold> with a .fold-h heading and a .fold-body
  function initFolds() {
    var n = 0;
    doc.querySelectorAll(".fold[data-fold]").forEach(function (f) {
      var hd = f.querySelector(".fold-h"), body = f.querySelector(".fold-body");
      if (!hd || !body || hd.querySelector(".fold-btn")) return;
      if (!body.id) body.id = "fold-" + (++n);
      var label = hd.textContent.replace(/\s+/g, " ").trim();
      hd.innerHTML = '<span class="fold-t">' + esc(label) + "</span>" + foldButton(label, body.id);
      hd.querySelector(".fold-btn").addEventListener("click", function (e) { toggleFold(e.currentTarget, f); });
    });
    doc.documentElement.classList.add("folds-on");
  }

  // ------------------------------------------------------------------ trace printer
  var TAPE_FOLD = 6;   // a condensed trace longer than this folds its middle lines on narrow screens
  var TYPE_LABEL ={ think: "THINK", tool: "TOOL", result: "RESULT", error: "ERROR", answer: "ANSWER" };
  var CONDENSED = { tool: 1, error: 1, answer: 1, other: 1 };
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // the cut-bar tear: fine 2-3 unit serration, uneven depth, a slight lean
  function tearSvg(seed) {
    var r = rng(seed * 7919 + 13), pts = [], x = 400;
    pts.push("M0 0H400V" + (1.5 + r() * 2).toFixed(2));
    while (x > 0) {
      var w = 2 + r() * 1.4;
      var deep = 2.4 + r() * 3.6 + (r() < 0.08 ? 1.2 : 0);
      x -= w;
      pts.push("L" + Math.max(0, x + w * 0.62).toFixed(2) + " " + deep.toFixed(2) + "L" + Math.max(0, x).toFixed(2) + " " + (1 + r() * 1.6).toFixed(2));
    }
    pts.push("V0Z");
    return '<svg class="tear" viewBox="0 0 400 8" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="' + pts.join("") + '"/></svg>';
  }
  function tapeHtml(m) {
    var r = RES[m.id];
    var steps = TRACES[m.id] || [];
    var full = state.full;
    var h = '<div class="tp-head"><p class="tp-brand">ARC-6060 TRACE</p>' +
      '<p class="tp-ch">' + chNo(m) + " " + esc(m.name) + "</p>" +
      '<p class="tp-meta">' + esc(m.modelId || m.id) + "</p>" +
      '<p class="tp-meta">DAY ' + esc(A.day) + "/" + esc(A.totalDays) + (A.date ? " " + esc(A.date) : "") + (A.sample ? " PRACTICE" : "") + "</p></div>";
    h += '<dl class="tp-kv"><dt>TASK</dt><dd>' + esc(A.task.title) + "</dd><dt>GT</dt><dd>" + esc(A.gtText) + "</dd></dl>";
    if (steps.length) {
      var rows = [];
      steps.forEach(function (s, i) {
        if (!full && !CONDENSED[s.type]) return;
        var lab = TYPE_LABEL[s.type] || String(s.t || "STEP").toUpperCase().slice(0, 6);
        rows.push({ cls: "ln ln-" + esc(s.type), html: '<span class="ln-no">' + pad(i + 1, 3) + '</span><span class="ln-t">' + esc(lab) + '</span><span class="ln-x">' + esc(s.x) + "</span>" });
      });
      var kept = rows.length;
      // under 760px a long condensed trace prints its first two and last two lines; the middle folds
      var fold = !full && kept > TAPE_FOLD, lid = "lines-" + sid(m.id);
      var lines = rows.map(function (r, i) {
        var li = '<li class="' + r.cls + (fold && i >= 2 && i < kept - 2 ? " ln-fold" : "") + '">' + r.html + "</li>";
        return fold && i === 2 ? '<li class="ln-more">' + foldButton(plural(kept - 4, "more line", "more lines"), lid, "fold-line") + "</li>" + li : li;
      }).join("");
      h += '<p class="tp-mode">' + (full || kept === steps.length
        ? "FULL TRACE, " + plural(steps.length, "LINE", "LINES")
        : "CONDENSED: TOOL CALLS, ERRORS, ANSWER. " + kept + " OF " + steps.length + " LINES") + "</p>";
      h += kept ? '<ol class="tp-lines" id="' + lid + '">' + lines + "</ol>" : '<p class="tp-empty">NO TOOL CALLS. PRINT THE FULL TRACE FOR THE REST.</p>';
    } else {
      h += '<p class="tp-empty">NO TRACE RECORDED FOR THIS CHANNEL.</p>';
    }
    if (r) {
      var ds = deltaShown(r), pe = providerErrorAfterLimit(m.id);
      // a no-break space ties each label to its value, so a line never ends on a bare label
      h += '<div class="tp-foot">' +
        '<p class="tp-verdict">VERDICT&nbsp;' + esc(r.verdict.toUpperCase()) + (isExact(r) ? " (EXACT)" : "") + "</p>" +
        "<p>ANSWER&nbsp;" + esc(answerShown(r)) + (r.answer != null && A.UNIT ? " " + esc(A.UNIT) : "") + "</p>" +
        "<p>DELTA&nbsp;" + esc(ds.pct) + (ds.none ? "" : " / " + esc(ds.bps)) + "</p>" +
        "<p>CALLS&nbsp;" + (r.missing ? "n/a" : r.steps + "/" + A.maxSteps) + "&nbsp; LATENCY&nbsp;" + (r.missing ? "n/a" : esc(A.fmtSeconds(r.latency))) + "&nbsp; COST&nbsp;" + (r.missing ? "n/a" : esc(A.usd(r.cost))) + "</p>" +
        "<p>" + esc(noteOf(r)) + "</p>" +
        (pe ? '<p class="tp-warn">PROVIDER ERROR ' + esc(pe.code) + (pe.code ? " " : "") + "AFTER THE TOOL-CALL LIMIT. SCORED AS NO ANSWER (FAIL), NOT VOID.</p>" : "") +
        "</div>";
    }
    h += '<p class="tp-end">END OF TRACE / ' + plural(steps.length, "LINE", "LINES") + "</p>";
    return h;
  }
  function printTapes() {
    MODELS.forEach(function (m) {
      var el = $("trace-" + sid(m.id)), paper = el && el.querySelector(".tape-paper");
      if (!paper) return;
      paper.classList.remove("is-open");
      paper.innerHTML = tapeHtml(m);
    });
  }
  function renderPrinter() {
    var tapes = $("tapes");
    if (!MODELS.length) {
      tapes.innerHTML = '<div class="tape"><div class="tape-paper"><p class="tp-empty">NO CHANNELS.</p></div>' + tearSvg(1) + "</div>";
      $("pr-full").disabled = true;
      return;
    }
    tapes.innerHTML = MODELS.map(function (m) {
      return '<div class="tape" role="tabpanel" id="trace-' + sid(m.id) + '" data-model="' + esc(m.id) + '" aria-labelledby="tab-' + sid(m.id) + '" tabindex="0" hidden>' +
        '<div class="tape-paper">' + tapeHtml(m) + "</div>" + tearSvg(m.index + 1) + "</div>";
    }).join("");
    var key = $("pr-full");
    key.addEventListener("click", function () {
      state.full = !state.full;
      key.setAttribute("aria-pressed", String(state.full));
      printTapes();
      feed(visibleTape());
    });
    tapes.addEventListener("click", function (e) {
      var fb = e.target.closest(".fold-btn");
      if (fb) toggleFold(fb, fb.closest(".tape-paper"));
    });
  }
  function visibleTape() {
    var shown = null;
    doc.querySelectorAll('#tapes [role="tabpanel"]').forEach(function (p) { if (!p.hidden) shown = p; });
    return shown;
  }
  var feedTimer = 0;
  function feed(panel) {
    var lampEl = $("feed-lamp");
    lampEl.classList.add("on");
    clearTimeout(feedTimer);
    feedTimer = setTimeout(function () { lampEl.classList.remove("on"); }, 700);
    if (panel && !reduced()) {
      panel.classList.remove("feeding");
      void panel.offsetWidth;
      panel.classList.add("feeding");
    }
  }

  function selectChannel(id, o) {
    o = o || {};
    if (!modelOf(id)) return;
    var changed = state.sel !== id;
    state.sel = id;
    doc.querySelectorAll('#channels [role="tab"]').forEach(function (t) {
      var on = t.getAttribute("data-model") === id;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
    });
    doc.querySelectorAll("#rp-rows tr[data-model]").forEach(function (tr) { tr.classList.toggle("is-sel", tr.getAttribute("data-model") === id); });
    var panel = null;
    doc.querySelectorAll('#tapes [role="tabpanel"]').forEach(function (p) {
      var on = p.getAttribute("data-model") === id;
      p.hidden = !on;
      if (on) panel = p;
    });
    var m = modelOf(id);
    setSeg($("pr-ch"), "CH" + (m.index + 1), 18, "");
    if (panel && changed && o.feed) feed(panel);
    drawCrt();
    if (o.hash && history.replaceState) history.replaceState(null, "", "#trace-" + sid(id));
    if (o.scroll && panel) {
      var rect = panel.getBoundingClientRect();
      var visible = rect.bottom > 80 && rect.top < window.innerHeight - 80;
      if (!visible) $("traces").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
    }
    if (o.focus && panel) panel.focus({ preventScroll: !!o.scroll });
  }

  // ------------------------------------------------------------------ meter bank and standings
  function needleAngle(rate) { return rate == null ? -54 : -50 + Math.max(0, Math.min(100, rate)); }
  function meterSvg(m, rate) {
    var cx = 100, cy = 118, R = 78;
    function pt(r, deg) { var t = (deg * Math.PI) / 180; return [cx + r * Math.sin(t), cy - r * Math.cos(t)]; }
    var o = [];
    o.push('<rect x="0" y="0" width="200" height="134" rx="7" fill="#3e3832"/>');
    o.push('<rect x="6" y="5" width="188" height="124" rx="4" fill="#1d1a17"/>');
    o.push('<rect x="10" y="9" width="180" height="96" rx="2" fill="#f1ead9"/>');
    var m1 = pt(R - 7, -50), m2 = pt(R - 7, 50);
    o.push('<path d="M' + m1[0].toFixed(1) + " " + m1[1].toFixed(1) + " A" + (R - 7) + " " + (R - 7) + " 0 0 1 " + m2[0].toFixed(1) + " " + m2[1].toFixed(1) + '" fill="none" stroke="#cfc7b6" stroke-width="4"/>');
    var a1 = pt(R, -50), a2 = pt(R, 50);
    o.push('<path d="M' + a1[0].toFixed(1) + " " + a1[1].toFixed(1) + " A" + R + " " + R + " 0 0 1 " + a2[0].toFixed(1) + " " + a2[1].toFixed(1) + '" fill="none" stroke="#2b2723" stroke-width="1.2"/>');
    for (var v = 0; v <= 100; v += 5) {
      var maj = v % 25 === 0, mid = v % 10 === 0;
      var p1 = pt(R, -50 + v), p2 = pt(R + (maj ? 11 : mid ? 7 : 4), -50 + v);
      o.push('<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="#2b2723" stroke-width="' + (maj ? 1.7 : 1) + '"/>');
      if (maj) {
        // dial printing at 18 to 19 units: 11px or more on the 124px desktop meter
        var pl = pt(R + 21, -50 + v);
        o.push('<text x="' + pl[0].toFixed(1) + '" y="' + (pl[1] + 6).toFixed(1) + '" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="600" font-size="18" fill="#2b2723">' + v + "</text>");
      }
    }
    o.push('<text x="15" y="98" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="600" font-size="18" letter-spacing=".8" fill="#554e44">PASS %</text>');
    o.push('<text x="184" y="98" text-anchor="end" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="19" letter-spacing="1" fill="#2b2723">' + chNo(m) + "</text>");
    o.push('<g class="needle" style="--a:' + needleAngle(rate).toFixed(2) + 'deg"><line x1="100" y1="118" x2="100" y2="30" stroke="#1d1a17" stroke-width="1.7" stroke-linecap="round"/></g>');
    o.push('<rect x="10" y="102" width="180" height="24" fill="#2b2723"/>');
    o.push('<circle cx="100" cy="116" r="6" fill="#bcb7aa" stroke="#141210"/><path d="M95.5 116h9" stroke="#3e3832" stroke-width="1.6"/>');
    return '<svg viewBox="0 0 200 134" aria-hidden="true" focusable="false">' + o.join("") + "</svg>";
  }
  // tied rows share one rank number (1, 2, =2, 4)
  function sharedRanks(list) {
    var out = [], prev = null, prevRank = 0;
    list.forEach(function (s) {
      var same = prev && s.tied && prev.tied && s.attempts === prev.attempts &&
        ((s.rate == null && prev.rate == null) || (s.rate != null && prev.rate != null && Math.abs(s.rate - prev.rate) < 1e-9));
      var rk = same ? prevRank : s.rank;
      out.push(rk);
      prev = s;
      prevRank = rk;
    });
    return out;
  }
  var RANK = {};
  // ARC.noisePts is the 95% band for two models with N_HIST counted runs each; voids leave a model
  // fewer runs and a wider band. One wording for the standings note and 4.5 Known limits.
  function noiseText() {
    // The band can pass 100 points (139 with one run), and no gap between two rates can exceed 100.
    if (A.noisePts >= 100) return "With " + plural(N, "run", "runs") + " each, no gap between two models can be told apart from sampling noise yet (95% level).";
    return "With " + plural(N, "run", "runs") + " each, a gap under " + A.noisePts + " points between two models can be sampling noise (95% level). " +
      "Models with fewer counted runs, because of voids, have a wider band.";
  }
  function meterCaption(m) {
    var i = state.cursor, today = !N || i === N - 1;
    var rate = N ? A.rateAt(m.id, i) : null;
    var s = STAND[m.id];
    var num = rate == null ? "n/a" : A.pct(rate);
    var sub;
    if (today && s) sub = s.attempts ? s.passes + "/" + s.attempts + ", rank " + (RANK[m.id] || s.rank) : "no attempts yet";
    else sub = N ? "day " + DAYS[i] : "no history";
    return { num: num, sub: sub, rate: rate };
  }
  function renderStandings() {
    var meters = $("meters");
    var list = A.standings || [];
    var ranks = sharedRanks(list);
    list.forEach(function (s, i) { RANK[s.model] = (s.tied ? "=" : "") + ranks[i]; });
    if (!MODELS.length) {
      meters.innerHTML = '<p class="meter-num">No channels.</p>';
    } else {
      meters.innerHTML = MODELS.map(function (m) {
        var c = meterCaption(m);
        return '<figure class="meter" data-model="' + esc(m.id) + '">' + meterSvg(m, c.rate) +
          '<figcaption><span class="meter-name">' + esc(m.name) + "</span>" +
          '<span class="meter-num">' + esc(c.num) + "</span>" +
          '<span class="meter-sub">' + esc(c.sub) + "</span></figcaption></figure>";
      }).join("");
    }
    // needles start at their value; later cursor moves get a short damped move
    requestAnimationFrame(function () { requestAnimationFrame(function () { meters.classList.add("is-live"); }); });

    $("st-day").textContent = A.day;
    var rows = $("st-rows");
    rows.innerHTML = list.length ? list.map(function (s, i) {
      var m = modelOf(s.model);
      var l7 = s.last7 && s.last7.attempts ? s.last7.passes + "/" + s.last7.attempts : "n/a";
      var sk = s.streak && s.streak.kind ? s.streak.length + " " + (s.streak.kind === "pass" ? (s.streak.length === 1 ? "pass" : "passes") : (s.streak.length === 1 ? "fail" : "fails")) : "n/a";
      return '<tr role="row"><td role="cell" class="st-rank td-rk">' + esc(RANK[s.model]) + "</td>" +
        '<td role="cell" class="td-nm"><span class="st-ch">' + chNo(m) + '</span><span class="st-name">' + esc(s.name) + "</span></td>" +
        '<td role="cell" class="num td-rt">' + esc(s.rateText) + "</td>" +
        '<td role="cell" class="num td-ps"><span class="ml" aria-hidden="true">Passes</span>' + s.passes + "/" + s.attempts + "</td>" +
        '<td role="cell" class="num td-l7"><span class="ml" aria-hidden="true">Last 7</span>' + l7 + "</td>" +
        '<td role="cell" class="td-sk st-sk"><span class="ml" aria-hidden="true">Streak</span>' + sk + "</td></tr>";
    }).join("") : '<tr role="row"><td role="cell" colspan="6">No standings yet.</td></tr>';

    var note = $("noise-note");
    var html = "";
    if (N && A.noisePts != null) {
      html += "<p><b>Small sample.</b> " + plural(N, "day", "days") + " of history and " + plural(A.totals.runs, "counted run", "counted runs") + " so far. " +
        esc(noiseText()) + "</p>";
    } else {
      html += "<p><b>Small sample.</b> No logged days yet, so there is nothing to rank.</p>";
    }
    html += "<p>Void days are not attempts, so models can have different attempt counts. A rank marked = is a tie on rate and attempts.</p>";
    html += A.sample ? "<p>These are practice runs. Treat the order as provisional.</p>" : "<p>Treat the order as provisional while the sample is small.</p>";
    note.innerHTML = html;
    updateMeters();
  }
  function updateMeters() {
    var i = state.cursor;
    setSeg($("mb-day"), N ? "d" + pad(DAYS[i], 2) : "d--", 20, "");
    $("mb-day-sr").textContent = N ? "Meters show day " + DAYS[i] + "." : "";
    doc.querySelectorAll("#meters .meter[data-model]").forEach(function (fig) {
      var m = modelOf(fig.getAttribute("data-model"));
      if (!m) return;
      var c = meterCaption(m);
      var nd = fig.querySelector(".needle");
      if (nd) nd.style.setProperty("--a", needleAngle(c.rate).toFixed(2) + "deg");
      fig.querySelector(".meter-num").textContent = c.num;
      fig.querySelector(".meter-sub").textContent = c.sub;
    });
  }

  // ------------------------------------------------------------------ section 2: compute modules
  var TYPE_IDS = ["a", "b", "c", "d"];
  function providerTypes() {
    var order = [], map = {};
    MODELS.forEach(function (m) {
      var p = m.provider || "Provider not recorded";
      if (!(p in map)) { map[p] = TYPE_IDS[order.length % TYPE_IDS.length]; order.push(p); }
    });
    return { order: order, map: map };
  }
  // Fig. 2-1. The full drawing (every slot, the mains panel) needs about 612px for its 12px labels to
  // print at 11px or more. A narrower box gets the compact drawing: fitted modules only, larger labels,
  // in as many rows as it takes to keep them at 11px or more.
  var REAR_FULL_MIN = 612;
  function rearLayout(w) {
    var n = MODELS.length;
    if (!n || w >= REAR_FULL_MIN) return null;
    var per = Math.max(1, Math.min(n, Math.floor((w / 0.75 - 28) / 72)));
    var rows = Math.ceil(n / per);
    return Math.ceil(n / rows);
  }
  function rearSvg(types, perRow) {
    var n = MODELS.length;
    var compact = perRow != null;
    var slots = n <= 6 ? 6 : 8;
    var SW = 64, GAP = 8, BH = 206, ROWH = 300;
    var rowsN = compact ? Math.max(1, Math.ceil(n / perRow)) : 1;
    var X0 = compact ? 18 : 34;
    var px = X0 + slots * (SW + GAP) + 6;
    var Wd = compact ? X0 * 2 + perRow * (SW + GAP) - GAP : px + 196, Hd = compact ? rowsN * ROWH + 30 : 330;
    var fs = compact ? { ch: 18, name: 15, type: 15 } : { ch: 17, name: 14, type: 13 };
    var o = [];
    var FONT = 'font-family="Barlow Condensed, Arial Narrow, sans-serif"';
    for (var row = 0; row < rowsN; row++) {
      var y0 = row * ROWH;
      o.push('<rect x="10" y="' + (y0 + 22) + '" width="' + (Wd - 20) + '" height="244" rx="5" fill="#f3eee3" stroke="#2b2723" stroke-width="1.6"/>');
      o.push('<path d="M10 ' + (y0 + 34) + "H" + (Wd - 10) + "M10 " + (y0 + 254) + "H" + (Wd - 10) + '" stroke="#2b2723" stroke-width="1" fill="none"/>');
      [[20, 28], [Wd - 20, 28], [20, 260], [Wd - 20, 260]].forEach(function (c) {
        o.push('<circle cx="' + c[0] + '" cy="' + (y0 + c[1]) + '" r="3.2" fill="none" stroke="#2b2723"/>');
      });
    }
    var count = compact ? n : slots;
    for (var k = 0; k < count; k++) {
      var col = compact ? k % perRow : k, TOP = 40 + (compact ? Math.floor(k / perRow) * ROWH : 0);
      var bx = X0 + col * (SW + GAP), m = MODELS[k];
      var g = '<g fill="none" stroke="#2b2723" stroke-width="1.3">';
      g += '<rect x="' + bx + '" y="' + TOP + '" width="' + SW + '" height="' + BH + '" fill="#f8f5ee"/>';
      if (m) {
        var tp = types.map[m.provider || "Provider not recorded"];
        g += '<circle cx="' + (bx + SW / 2) + '" cy="' + (TOP + 11) + '" r="5"/><path d="M' + (bx + SW / 2 - 3) + " " + (TOP + 8) + "l6 6M" + (bx + SW / 2 + 3) + " " + (TOP + 8) + 'l-6 6" stroke-width="1"/>';
        g += '<rect x="' + (bx + 7) + '" y="' + (TOP + 22) + '" width="' + (SW - 14) + '" height="24" fill="#e6dfd0"/>';
        var vy = TOP + 58;
        if (tp === "a") {
          for (var r = 0; r < 8; r++) for (var c = 0; c < 3; c++) g += '<circle cx="' + (bx + 17 + c * 15) + '" cy="' + (vy + 6 + r * 14) + '" r="4.2"/>';
        } else if (tp === "b") {
          for (var r2 = 0; r2 < 9; r2++) g += '<rect x="' + (bx + 9) + '" y="' + (vy + r2 * 12.5) + '" width="' + (SW - 18) + '" height="5.5" rx="2.75"/>';
        } else if (tp === "c") {
          for (var c3 = 0; c3 < 5; c3++) g += '<rect x="' + (bx + 9 + c3 * 10) + '" y="' + vy + '" width="5" height="106" rx="2.5"/>';
        } else {
          for (var r4 = 0; r4 < 8; r4++) for (var c4 = 0; c4 < 3; c4++) g += '<circle cx="' + (bx + 15 + c4 * 15 + (r4 % 2 ? 7 : 0)) + '" cy="' + (vy + 6 + r4 * 14) + '" r="' + (c4 === 2 && r4 % 2 ? 0 : 4.2) + '"/>';
        }
        g += '<rect x="' + (bx + 12) + '" y="' + (TOP + 172) + '" width="16" height="10" rx="1.5"/><rect x="' + (bx + 36) + '" y="' + (TOP + 172) + '" width="16" height="10" rx="1.5"/>';
        g += '<circle cx="' + (bx + SW / 2) + '" cy="' + (TOP + 194) + '" r="3.5"/>';
        g += "</g>";
        var nm = String(m.name).toUpperCase().slice(0, 10);
        var nfs = +(fs.name * Math.min(1, 8 / Math.max(1, nm.length))).toFixed(1);
        g += '<text x="' + (bx + SW / 2) + '" y="' + (TOP + 40) + '" text-anchor="middle" ' + FONT + ' font-weight="700" font-size="' + fs.ch + '" fill="#2b2723">' + chNo(m) + "</text>";
        g += '<text x="' + (bx + SW / 2) + '" y="' + (TOP + BH + 36) + '" text-anchor="middle" ' + FONT + ' font-weight="600" font-size="' + nfs + '" fill="#2b2723">' + esc(nm) + "</text>";
        g += '<text x="' + (bx + SW / 2) + '" y="' + (TOP + BH + 55) + '" text-anchor="middle" ' + FONT + ' font-weight="500" font-size="' + fs.type + '" fill="#554e44">TYPE ' + tp.toUpperCase() + "</text>";
      } else {
        g += '<circle cx="' + (bx + SW / 2) + '" cy="' + (TOP + 11) + '" r="5"/><circle cx="' + (bx + SW / 2) + '" cy="' + (TOP + BH - 11) + '" r="5"/>';
        g += "</g>";
        g += '<text transform="translate(' + (bx + SW / 2 + 5) + " " + (TOP + BH / 2) + ') rotate(-90)" text-anchor="middle" ' + FONT + ' font-weight="600" font-size="14" letter-spacing="1.5" fill="#2b2723">NO MODULE FITTED</text>';
        g += '<text x="' + (bx + SW / 2) + '" y="' + (TOP + BH + 36) + '" text-anchor="middle" ' + FONT + ' font-weight="700" font-size="14" fill="#2b2723">SLOT ' + (k + 1) + "</text>";
        g += '<text x="' + (bx + SW / 2) + '" y="' + (TOP + BH + 55) + '" text-anchor="middle" ' + FONT + ' font-weight="500" font-size="13" fill="#554e44">BLANK</text>';
      }
      o.push(g);
    }
    if (!compact) {
      // mains inlet, fuse, switch and the serial label
      var serial = (A.date || "").replace(/-/g, "") || "00000000";
      o.push('<g fill="none" stroke="#2b2723" stroke-width="1.4">' +
        '<path d="M' + (px + 22) + " 70h60l12 14v34h-84v-34z" + '" fill="#f8f5ee"/>' +
        '<rect x="' + (px + 36) + '" y="92" width="6" height="16" fill="#2b2723"/><rect x="' + (px + 51) + '" y="84" width="6" height="16" fill="#2b2723"/><rect x="' + (px + 66) + '" y="92" width="6" height="16" fill="#2b2723"/>' +
        '<circle cx="' + (px + 146) + '" cy="94" r="19" fill="#f8f5ee"/><circle cx="' + (px + 146) + '" cy="94" r="12"/><path d="M' + (px + 138) + " 94h16" + '" stroke-width="2.4"/>' +
        '<rect x="' + (px + 30) + '" y="146" width="34" height="48" rx="3" fill="#f8f5ee"/><path d="M' + (px + 34) + " 170h26M" + (px + 34) + " 150l26 18" + '" stroke-width="1.1"/>' +
        '<rect x="' + (px + 92) + '" y="150" width="88" height="44" fill="#f8f5ee"/>' +
        '<path d="M' + (px + 98) + " 182h76" + '" stroke-width="1"/>' +
        "</g>");
      o.push('<g ' + FONT + ' fill="#2b2723" font-weight="600" font-size="13">' +
        '<text x="' + (px + 58) + '" y="138" text-anchor="middle">MAINS</text>' +
        '<text x="' + (px + 146) + '" y="132" text-anchor="middle">FUSE</text>' +
        '<text x="' + (px + 47) + '" y="212" text-anchor="middle">I / O</text>' +
        '<text x="' + (px + 98) + '" y="167" font-size="12">SER. ARC6060</text>' +
        '<text x="' + (px + 98) + '" y="178" font-size="12" font-family="Overpass Mono, monospace" font-weight="400">' + esc(serial) + "</text>" +
        "</g>");
    }
    var label = "Rear of the compute chassis: " + n + " of " + slots + " slots fitted" +
      (n ? ". " + MODELS.map(function (m) { return chNo(m) + " " + m.name + ", type " + String(types.map[m.provider || "Provider not recorded"]).toUpperCase(); }).join("; ") : "") + ".";
    return '<svg viewBox="0 0 ' + Wd + " " + Hd + '" role="img" aria-label="' + esc(label) + '">' + o.join("") + "</svg>";
  }
  var rear = { key: null, types: null };
  function drawRear() {
    var host = $("rear-art");
    if (!host || !rear.types) return;
    var w = Math.floor(host.clientWidth);
    if (w < 40) return;
    var per = rearLayout(w), key = per == null ? "full" : "c" + per;
    if (key === rear.key) return;
    rear.key = key;
    host.innerHTML = rearSvg(rear.types, per);
  }
  // The runner's "Most often: <rule> (n of m fails)" picks one rule even when two tie. While the
  // fault list is complete (the runner sends at most 24), a tie prints as "Mixed" with the counts.
  function failureText(m) {
    var fl = A.fails || [];
    if (fl.length >= 24) return m.failure;
    var counts = {}, total = 0;
    fl.forEach(function (f) {
      if (f.model !== m.id) return;
      counts[f.rule] = (counts[f.rule] || 0) + 1;
      total++;
    });
    if (total < 2) return m.failure;
    var rules = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); });
    if (rules.length > 1 && counts[rules[0]] === counts[rules[1]]) {
      return "Mixed: " + rules.map(function (k) { return counts[k] + " " + k; }).join(", ") + " (" + total + " fails)";
    }
    return m.failure;
  }
  var rearRaf = 0;
  function renderModels() {
    var types = providerTypes();
    rear.types = types;
    drawRear();
    var rh = $("rear-art");
    // redraw on the next frame: redrawing inside the observer changes the box it watches
    if (rh && window.ResizeObserver) {
      new ResizeObserver(function () {
        if (rearRaf) return;
        rearRaf = requestAnimationFrame(function () { rearRaf = 0; drawRear(); });
      }).observe(rh);
    }
    if (!MODELS.length) {
      $("types").innerHTML = "<p>No modules fitted.</p>";
    } else {
      $("types").innerHTML = types.order.map(function (prov) {
        var tp = types.map[prov];
        var fitted = MODELS.filter(function (m) { return (m.provider || "Provider not recorded") === prov; })
          .map(function (m) { return chNo(m) + " " + m.name; });
        return '<figure class="type"><svg viewBox="0 0 420 180" aria-hidden="true" focusable="false"><use href="#mod-' + tp + '"/></svg>' +
          "<figcaption><p><b>Type " + tp.toUpperCase() + "</b>" + esc(prov) + ". Fitted in " + esc(fitted.join(", ")) + ".</p></figcaption></figure>";
      }).join("");
    }
    var rows = $("reg-rows");
    rows.innerHTML = MODELS.length ? MODELS.map(function (m) {
      var s = STAND[m.id];
      var rate = s ? esc(s.rateText) + " (" + s.passes + "/" + s.attempts + ")" : "n/a";
      return '<tr role="row"><td role="cell" class="rg-ch rg-c1">' + chNo(m) + "</td>" +
        '<td role="cell" class="rg-c2"><span class="rg-nm">' + esc(m.name) + '</span><span class="rg-vd">' + esc(m.vendor || "Vendor not recorded") + "</span></td>" +
        '<td role="cell" class="mono"><span class="ml" aria-hidden="true">ID </span>' + esc(m.modelId || "n/a") + "</td>" +
        '<td role="cell"><span class="ml" aria-hidden="true">Provider </span>' + esc(m.provider || "n/a") + "</td>" +
        '<td role="cell"><span class="ml" aria-hidden="true">Params </span>' + esc(m.params || "n/a") + "</td>" +
        '<td role="cell" class="num"><span class="ml" aria-hidden="true">Pass rate </span>' + rate + "</td>" +
        '<td role="cell" class="rg-fail"><span class="ml" aria-hidden="true">Typical failure </span>' + esc(failureText(m)) + "</td></tr>";
    }).join("") : '<tr role="row"><td role="cell" colspan="7">No modules fitted.</td></tr>';
  }

  // ------------------------------------------------------------------ fault log
  var FL_KEEP = 2;
  function renderFaults() {
    var host = $("faultlog");
    var fails = A.fails || [];
    // the runner sends the newest 24 fails; the daily log counts all of them
    var logged = 0;
    MODELS.forEach(function (m) { var s = A.series[m.id]; if (s && s.hasLog) logged += s.fails || 0; });
    var cut = logged > fails.length;
    setSeg($("fl-seg"), pad(fails.length, 2), 18, "");
    $("fl-count").textContent = !fails.length ? "No entries" : cut ? "Newest " + fails.length + " of " + logged + " fails" : plural(fails.length, "entry", "entries") + ", newest first";
    var body;
    if (!fails.length) {
      body = '<p class="fl-empty">NO FAULTS LOGGED.</p>';
    } else {
      // newest first; under 760px only the newest FL_KEEP entries show until the log is opened
      body = '<ol class="fl" id="fl-list">' + fails.map(function (f, i) {
        var m = modelOf(f.model);
        var ev = f.evidencePath ? (f.evidenceUrl ? '<a href="' + esc(f.evidenceUrl) + '" rel="noopener">' + esc(f.evidencePath) + "</a>" : esc(f.evidencePath)) : "";
        var date = A.runDate(f.day);
        return '<li class="fl-e' + (i >= FL_KEEP ? " fl-old" : "") + '">' +
          '<p class="fl-day">DAY ' + pad(f.day, 2) + (date ? "<small>" + esc(date) + "</small>" : "") + "</p>" +
          '<p class="fl-1"><span class="fl-ch">' + chNo(m) + " " + esc(String(f.name).toUpperCase()) + '</span><span class="fl-rule">RULE: ' + esc(String(f.rule).toUpperCase()) + "</span><span>" + esc(f.category) + "</span></p>" +
          '<p class="fl-title">' + esc(fixTitle(f.title) || "Fail") + "</p>" +
          '<p class="fl-nums">GT&nbsp;<b>' + esc(f.gtText) + "</b>&nbsp;/ ANSWER&nbsp;<b>" + esc(f.answerText) + (f.answer != null && f.unit ? " " + esc(f.unit) : "") + "</b>&nbsp;/ DELTA&nbsp;<b>" + esc(f.loss) + "</b></p>" +
          '<p class="fl-links">' + (ev ? "<span>Evidence " + ev + "</span>" : "") +
            (f.isToday ? '<button type="button" class="fl-trace" data-model="' + esc(f.model) + '">Print today\'s trace</button>' : "") + "</p>" +
          "</li>";
      }).join("") + "</ol>" +
        (fails.length > FL_KEEP ? '<p class="fl-more">' + foldButton(plural(fails.length - FL_KEEP, "older entry", "older entries"), "fl-list", "fold-line") + "</p>" : "");
    }
    host.innerHTML = '<div class="ff-head"><span>ARC-6060 FAULT LOG</span><span>' + esc(A.date || "") + "</span></div>" + body +
      '<p class="ff-end">Voids (provider errors before the tool-call limit) are not listed. A provider error on the final answer turn counts as no answer and is listed.' +
      (cut ? " Older fails are in the run files." : "") + "</p>";
    host.addEventListener("click", function (e) {
      var b = e.target.closest(".fl-trace");
      if (b) selectChannel(b.getAttribute("data-model"), { feed: true, scroll: true, focus: e.detail === 0, hash: true });
      var fb = e.target.closest(".fold-btn");
      if (fb) toggleFold(fb, host);
    });
  }

  // ------------------------------------------------------------------ section 4: manual
  // The roadmap marks phases by day number. Practice runs keep repeating the swap tasks after day 15,
  // so while a practice run's category names a phase that does not cover today's day, that phase is
  // the one shown as running, and the schedule leaves out the live phase and day counts.
  function programView() {
    var R = A.roadmap || { phases: [] };
    var phases = R.phases || [];
    var cat = String(A.category || "").replace(/^\s+|\s+$/g, "").toLowerCase(), cp = null;
    phases.forEach(function (p) { if (!cp && cat && String(p.name || "").replace(/^\s+|\s+$/g, "").toLowerCase() === cat) cp = p; });
    if (!A.sample || !cp || cp.now) {
      return {
        R: R, repeat: false,
        cur: R.currentIndex >= 0 ? R.currentIndex : (R.next ? R.next.index : phases.length - 1),
        status: function (p) { return p.status; }
      };
    }
    return {
      R: R, repeat: true, cp: cp, cur: cp.index,
      status: function (p) { return p.index < cp.index ? "done" : p.index === cp.index ? "now" : "next"; }
    };
  }
  function dialSvg(view) {
    var P = A.roadmap.phases || [];
    var n = P.length;
    if (!n) return "";
    var cur = view.cur;
    var cx = 110, cy = 104;
    var sweep = n === 1 ? 0 : Math.min(250, 70 * (n - 1));
    function ang(i) { return n === 1 ? 0 : -sweep / 2 + (sweep * i) / (n - 1); }
    function pt(r, deg) { var t = (deg * Math.PI) / 180; return [cx + r * Math.sin(t), cy - r * Math.cos(t)]; }
    var o = [];
    o.push('<circle cx="' + cx + '" cy="' + cy + '" r="66" fill="#e6dfd0" stroke="#2b2723" stroke-width="1.5"/>');
    for (var i = 0; i < n; i++) {
      var p1 = pt(68, ang(i)), p2 = pt(80, ang(i)), pl = pt(93, ang(i));
      var on = i === cur;
      o.push('<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="#2b2723" stroke-width="' + (on ? 3 : 1.6) + '"/>');
      o.push('<text x="' + pl[0].toFixed(1) + '" y="' + (pl[1] + 6).toFixed(1) + '" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="' + (on ? 19 : 16) + '" fill="' + (on ? "#8a2a14" : "#2b2723") + '">' + (i + 1) + "</text>");
    }
    for (var k = 0; k < 48; k++) {
      var q1 = pt(44, k * 7.5), q2 = pt(50, k * 7.5);
      o.push('<line x1="' + q1[0].toFixed(1) + '" y1="' + q1[1].toFixed(1) + '" x2="' + q2[0].toFixed(1) + '" y2="' + q2[1].toFixed(1) + '" stroke="#57504a" stroke-width="2.4"/>');
    }
    o.push('<circle cx="' + cx + '" cy="' + cy + '" r="50" fill="none" stroke="#141210" stroke-width="1.2"/>');
    o.push('<circle cx="' + cx + '" cy="' + cy + '" r="44" fill="#2b2723"/>');
    o.push('<circle cx="' + cx + '" cy="' + cy + '" r="34" fill="#3e3832"/>');
    var t1 = pt(10, ang(cur)), t2 = pt(41, ang(cur));
    o.push('<line x1="' + t1[0].toFixed(1) + '" y1="' + t1[1].toFixed(1) + '" x2="' + t2[0].toFixed(1) + '" y2="' + t2[1].toFixed(1) + '" stroke="#efe8d8" stroke-width="4.5" stroke-linecap="round"/>');
    o.push('<text x="' + cx + '" y="' + (cy + 92) + '" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="600" font-size="13" letter-spacing="2" fill="#2b2723">PROGRAM</text>');
    return '<svg viewBox="0 0 220 204" aria-hidden="true" focusable="false">' + o.join("") + "</svg>";
  }
  function renderManual() {
    var unit = A.UNIT || "units of the output token";
    var calls = $("flow-calls");
    if (calls) calls.textContent = "≤" + A.maxSteps + " calls";
    // the runner reads the slot first, then fetches the quotes one after another, so each quote is
    // from a slot just after the recorded one
    $("m-freeze").textContent = "Before any model runs, the runner reads a finalized Solana slot and snapshots every quote the tools can return: full aggregator routing, direct routes only, and one quote per listed DEX. Ground truth is the highest output among those frozen quotes." +
      (A.GT != null && A.SLOT != null ? " Today: " + A.gtText + ", quoted right after " + A.SLOT_LABEL.toLowerCase() + " " + A.SLOT + "." : "");
    var tools = (A.task.tools || []).slice();
    if (tools.indexOf("submit_answer") < 0) tools.push("submit_answer");
    $("m-tools").textContent = "Every model gets the same system prompt, the same task prompt and the same tools (" + tools.join(", ") + "). The tools answer only from the snapshot. A call with any other arguments returns a logged error, so price movement during the run cannot change a score.";
    // the output cap is set in runner/config.json (maxTokens) and recorded in METHODOLOGY.md
    $("m-limits").textContent = "One channel per model. Temperature 0 and an output cap of 4096 tokens (2048 on Groq); provider defaults otherwise. At most " + A.maxSteps + " tool calls. After the last one the model gets one final turn in which the only tool is submit_answer.";
    $("m-score").textContent = "Compares the single number the model submits, in whole " + unit + ", with the ground truth and sets the verdict.";
    var ep = A.evidencePath(A.day);
    $("m-evidence").textContent = "The snapshot, every message and the raw API responses of every model are committed as one run file per day" + (ep ? ", today " + ep : "") + ".";
    $("m-pass").textContent = "Pass when −" + A.THR + " ≤ delta ≤ 0, which means at most " + A.THR + "% (" + A.thrBps + " bps) below the ground truth. " +
      "An answer above the ground truth fails, because no frozen route offered that output. No answer is a fail. " +
      "Both limits allow a rounding margin of 1e-9 percent.";
    $("m-limit-sample").textContent = N && A.noisePts != null
      ? "Sample sizes are small: " + plural(N, "day", "days") + " so far. " + noiseText()
      : "There is no history yet, so no rate can be compared.";

    var refs = [];
    function ref(label, url, path) {
      return "<li>" + (url ? '<a href="' + esc(url) + '" rel="noopener">' + esc(label) + "</a>" : esc(label)) + (path ? ' <span class="path">' + esc(path) + "</span>" : "") + "</li>";
    }
    refs.push(ref("Methodology", A.methodologyUrl, "METHODOLOGY.md"));
    if (ep) refs.push(ref("Today's evidence file", A.todayEvidenceUrl, ep));
    refs.push(ref("All evidence files", A.evidenceFolderUrl, "runs/" + A.mode + "/"));
    if (A.repoUrl) refs.push(ref("Runner source", A.repoUrl + "/blob/main/runner/run.py", "runner/run.py"));
    $("m-links").innerHTML = refs.join("");

    // program schedule: Now, then Next for the first upcoming phase, Planned for the rest
    var view = programView(), R = view.R;
    $("dial").innerHTML = dialSvg(view);
    var phases = R.phases || [];
    var firstNext = null;
    phases.forEach(function (p) { if (view.status(p) === "next" && (firstNext == null || (p.from != null && phases[firstNext].from != null && p.from < phases[firstNext].from))) firstNext = p.index; });
    $("phases").innerHTML = phases.length ? phases.map(function (p) {
      var range = p.from != null && p.to != null ? "days " + p.from + "-" + p.to : "";
      var ps = view.status(p);
      var st = ps === "now" ? (view.repeat ? "Now, in practice" : "Now") : ps === "done" ? "Done" : p.index === firstNext ? "Next" : "Planned";
      // the name is one box, so a narrow line wraps before the day range rather than inside the name
      return '<li class="phase is-' + esc(ps) + '"><span class="phase-no">' + (p.index + 1) + "</span>" +
        '<span class="phase-name"><span class="pn">' + esc(p.name || "Phase " + (p.index + 1)) + "</span>" + (range ? "<small>" + esc(range) + "</small>" : "") + '<span class="phase-st">' + st + "</span></span>" +
        (p.desc ? '<p class="phase-desc">' + esc(p.desc) + "</p>" : "") +
        (p.verify ? '<p class="phase-verify">Checked by: ' + esc(p.verify) + "</p>" : "") + "</li>";
    }).join("") : "<li>No program published yet.</li>";

    var withDays = phases.filter(function (p) { return p.days; });
    var segs = withDays.map(function (p) {
      return '<div class="prog-seg" style="flex:' + p.days + ' 1 0"><span>' + (p.index + 1) + "</span></div>";
    }).join("") || '<div class="prog-seg" style="flex:1 1 0"><span>All days</span></div>';
    var pctDone = Math.max(0, Math.min(1, R.fraction || 0)) * 100;
    var capBits, label;
    if (view.repeat) {
      // practice past the phase it repeats: the bar fills that phase, and the caption says why
      var all = 0, upTo = 0;
      withDays.forEach(function (p) { all += p.days; if (p.index <= view.cp.index) upTo += p.days; });
      pctDone = all ? (upTo / all) * 100 : 0;
      capBits = ["<span>Practice day <b>" + esc(A.day) + "</b></span>", "<span>" + esc(view.cp.name) + " tasks repeat until launch</span>", "<span>Program: " + plural(all || R.totalDays, "day", "days") + "</span>"];
      label = "Practice day " + A.day + ". Practice runs repeat the " + view.cp.name + " tasks until the " + (all || R.totalDays) + "-day program starts at launch.";
    } else {
      capBits = ["<span>Day <b>" + esc(R.day) + "</b> of " + esc(R.totalDays) + "</span>"];
      if (R.current) capBits.push("<span>Phase " + (R.current.index + 1) + ", day " + R.dayInPhase + " of " + R.phaseDays + "</span>");
      capBits.push("<span>" + plural(R.daysLeft, "day", "days") + " left</span>");
      label = "Day " + R.day + " of " + R.totalDays + ", " + R.daysLeft + " days left";
    }
    $("prog").innerHTML = '<div class="prog-bar" role="img" aria-label="' + esc(label) + '">' + segs +
      '<div class="prog-fill" style="width:' + pctDone.toFixed(2) + '%"></div><div class="prog-mark" style="left:' + pctDone.toFixed(2) + '%"></div></div>' +
      '<div class="prog-cap">' + capBits.join("") + "</div>";
  }

  // ------------------------------------------------------------------ service request form
  function initForm() {
    var form = $("sr");
    var fields = { task: $("sr-task"), verify: $("sr-verify"), handle: $("sr-handle") };
    function setErr(name, text) {
      var f = fields[name], err = $("sr-" + name + "-err");
      var wrap = f.closest(".sr-field");
      if (text) {
        err.textContent = text; err.hidden = false;
        f.setAttribute("aria-invalid", "true");
        wrap.classList.add("has-err");
      } else {
        err.textContent = ""; err.hidden = true;
        f.removeAttribute("aria-invalid");
        wrap.classList.remove("has-err");
      }
    }
    function handleError(v) {
      var h = v.trim();
      return h && !/^@?[A-Za-z0-9_]{1,15}$/.test(h) ? "An X handle is 1 to 15 letters, digits or underscores." : null;
    }
    function check() {
      var v = A.validateSubmission({ task: fields.task.value, verify: fields.verify.value });
      return { v: v, handle: handleError(fields.handle.value) };
    }
    ["task", "verify", "handle"].forEach(function (name) {
      fields[name].addEventListener("input", function () {
        if (!fields[name].hasAttribute("aria-invalid")) return;
        var c = check();
        setErr(name, name === "handle" ? c.handle : c.v.errors[name]);
      });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var c = check();
      setErr("task", c.v.errors.task);
      setErr("verify", c.v.errors.verify);
      setErr("handle", c.handle);
      var msg = $("sr-msg");
      msg.className = "sr-msg";
      msg.textContent = "";
      var first = c.v.errors.task ? fields.task : c.v.errors.verify ? fields.verify : c.handle ? fields.handle : null;
      if (first) { first.focus(); return; }
      if (!c.v.repoReady) {
        msg.classList.add("is-warn");
        msg.textContent = c.v.message || "Submissions open at launch.";
        return;
      }
      var h = fields.handle.value.trim().replace(/^@/, "");
      var url = A.issueUrl({ task: fields.task.value, verify: fields.verify.value, handle: h ? "@" + h : "" });
      if (!url) return;
      window.open(url, "_blank", "noopener");
      msg.classList.add("is-ok");
      msg.innerHTML = "A prefilled issue opened in a new tab. Nothing was sent from this page. If no tab opened, use " +
        '<a href="' + esc(url) + '" target="_blank" rel="noopener">this link to the issue form</a>.';
    });
    // index.html ships the button disabled, so without JavaScript the form never puts its text in a URL;
    // it is enabled only once the submit handler above is in place
    $("sr-submit").disabled = false;
  }

  // ------------------------------------------------------------------ share card
  function cardChartSvg(Wc, Hc) {
    var fsz = Wc >= 400 ? 13.5 : 12.5, cw = fsz * MONO_EM;
    if (!N || !MODELS.length) {
      return '<svg viewBox="0 0 ' + Wc + " " + Hc + '" width="' + Wc + '" height="' + Hc + '"><text x="' + (Wc / 2) + '" y="' + (Hc / 2) + '" text-anchor="middle" font-size="' + fsz + '">NO HISTORY YET</text></svg>';
    }
    // key with model names: a column at the right on the 1200 x 675 card, under the plot when narrow
    var nmax = nameMax(), side = Wc >= 380, leg = null;
    var P = { l: fsz * 2.4, r: side ? fsz * 0.7 + 6 + 18 + 7 + nmax * cw + 10 + 5 * cw : fsz * 0.6, t: fsz * 1.9, b: fsz * 1.8 };
    if (!side) {
      leg = keyBelow(MODELS, Wc, { fs: fsz, sl: 10, gap: 6, rowH: fsz * 1.4 });
      P.b += leg.h;
    }
    var pw = Wc - P.l - P.r, ph = Hc - P.t - P.b;
    function xAt(i) { return N <= 1 ? P.l + pw / 2 : P.l + (pw * i) / (N - 1); }
    function yAt(v) { return P.t + ph - (v / 100) * ph; }
    var o = [];
    var GRID = "rgba(255,176,0,.2)";
    o.push('<text x="0" y="' + (fsz * 1.05).toFixed(1) + '" font-size="' + fsz + '" class="t2">CUMULATIVE PASS RATE, %</text>');
    [0, 50, 100].forEach(function (v) {
      var y = yAt(v);
      o.push('<line x1="' + P.l + '" y1="' + y.toFixed(1) + '" x2="' + (P.l + pw).toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="' + GRID + '" stroke-width="1"/>');
      o.push('<text x="' + (P.l - 6).toFixed(1) + '" y="' + (y + fsz * 0.35).toFixed(1) + '" font-size="' + fsz + '" text-anchor="end" class="t2">' + v + "</text>");
    });
    var axisY = Hc - (leg ? leg.h : 0) - 2;
    o.push('<text x="' + P.l + '" y="' + axisY.toFixed(1) + '" font-size="' + fsz + '" class="t2">D' + DAYS[0] + "</text>");
    o.push('<text x="' + (P.l + pw).toFixed(1) + '" y="' + axisY.toFixed(1) + '" font-size="' + fsz + '" text-anchor="end" class="t2">D' + DAYS[N - 1] + "</text>");
    var dvx = P.l + pw + fsz * 0.7;
    if (side) o.push('<line x1="' + dvx.toFixed(1) + '" y1="' + P.t + '" x2="' + dvx.toFixed(1) + '" y2="' + (P.t + ph) + '" stroke="' + GRID + '" stroke-width="1"/>');
    var markEvery = Math.max(1, Math.ceil(16 / Math.max(1, N > 1 ? pw / (N - 1) : pw)));
    MODELS.forEach(function (m) {
      var S = A.series[m.id] || {};
      var rates = S.ratesAligned || [], outs = S.outcomesAligned || [];
      var p = pat(m.index), dd = "", marks = "";
      for (var i = 0; i < N; i++) {
        if (outs[i] == null || rates[i] == null) continue;
        var prevOk = i > 0 && outs[i - 1] != null && rates[i - 1] != null;
        var x = xAt(i), y = yAt(rates[i]);
        dd += (prevOk ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
        if ((i - (m.index % markEvery)) % markEvery === 0 || i === N - 1) marks += marker(p.marker, x, y, 6, AMBER, CRT_BG, 1.3);
      }
      o.push('<path d="' + dd + '" fill="none" stroke="' + AMBER + '" stroke-width="1.5"' + (p.dash ? ' stroke-dasharray="' + p.dash + '"' : "") + "/>" + marks);
    });
    if (side) {
      var rowH = Math.min(fsz * 1.55, ph / Math.max(1, MODELS.length));
      MODELS.forEach(function (m, j) {
        var rv = A.latestRate(m.id);
        o.push(keyEntry(m, dvx + 6, Wc, P.t + j * rowH + rowH / 2, { fs: fsz, sl: 18, gap: 7, max: nmax, sel: false, value: rv == null ? "--" : A.pct(rv) }));
      });
    } else {
      o.push(keyBelowSvg(leg, MODELS, 0, Hc - leg.h + 6, { fs: fsz, sl: 10, gap: 6, rowH: fsz * 1.4, noSel: true }, function (m) { var rv = A.latestRate(m.id); return rv == null ? "--" : A.pct(rv); }));
    }
    return '<svg viewBox="0 0 ' + Wc + " " + Hc + '" width="' + Wc + '" height="' + Hc + '" aria-hidden="true" focusable="false">' + o.join("") + "</svg>";
  }
  function drawCardChart() {
    var box = doc.querySelector("#card .c-chart");
    if (!box) return;
    var w = Math.floor(box.clientWidth), h = Math.floor(box.clientHeight);
    if (w < 60 || h < 60) { box.innerHTML = ""; return; }
    box.innerHTML = cardChartSvg(w, h);
  }
  function lenCls(t, a, b) { var n = String(t).length; return n > b ? " is-xlong" : n > a ? " is-long" : ""; }
  // the card's bps column is narrow: a huge delta (an answer in raw units) prints in exponent form
  function cardBps(r) {
    var s = deltaShown(r).bps;
    if (s.length <= 13 || r.delta == null) return s;
    var b = r.delta * 100, e = Math.floor(Math.log(Math.abs(b)) / Math.LN10), mant = Math.abs(b) / Math.pow(10, e);
    if (+mant.toFixed(1) >= 10) { mant /= 10; e += 1; }
    return (b < 0 ? "-" : "+") + mant.toFixed(1) + "e" + e + " bps";
  }
  function renderCard() {
    var host = $("card");
    var rows = byChannel(A.results || []).slice(0, 8);
    var more = (A.results || []).length - rows.length;
    var cmd = maxDecimals(rows);
    var repo = A.repoUrl ? A.repoUrl.replace(/^https:\/\//, "") : "";
    var mode = A.sample
      ? '<div class="c-mode"><i class="lamp on"></i><div class="c-mode-text"><b>Practice mode</b><span>Practice run. Not the live benchmark.</span></div></div>'
      : '<div class="c-mode"><i class="lamp"></i><div class="c-mode-text"><b>Live run</b><span>Public benchmark run.</span></div></div>';
    var gt = A.GT == null ? "--------" : A.fmtAnswer(A.GT);
    var list = rows.map(function (r) {
      var m = modelOf(r.model);
      var vd = r.status === "pass" ? "Pass" : r.status === "void" ? "Void" : "Fail";
      var ans = answerShown(r), bps = r.status === "void" ? "-" : cardBps(r);
      // .c-num is one grid cell per value on the 1200 x 675 card and a wrapping line on a narrow one
      return '<li class="c-row is-' + esc(r.status) + '"><span class="c-ch">' + chNo(m) + '</span><span class="c-nm">' + esc(r.name) + "</span>" +
        '<span class="c-num"><span class="c-ans' + lenCls(ans, 15, 21) + '">' + decAligned(ans, cmd, 15) + '</span><span class="c-bps' + lenCls(bps, 8, 13) + '">' + esc(bps) + "</span></span>" +
        '<span class="c-vd is-' + esc(r.status) + '">' + vd + "</span></li>";
    }).join("");
    var fr = faultTarget();
    var voids = byChannel(A.results || []).filter(function (r) { return r.status === "void"; });
    var fault = fr
      ? '<div class="c-fault"><b>Today\'s fault</b>' + chNo(modelOf(fr.model)) + " " + esc(fr.name) + ": " + esc(noteOf(fr)) + "</div>"
      : voids.length
        // channel numbers only: the rows above carry the names, and the box stays two lines at most
        ? '<div class="c-fault c-void"><b>Void, not counted</b>' + esc(voids.map(function (r) { return chNo(modelOf(r.model)); }).join(", ")) +
          ": the provider API failed while the model still had tool calls left.</div>"
        : "";
    var band = '<div class="c-band"><span class="c-lbl">Pass band, % of GT</span><span class="c-gt-row"><span class="c-lim">Lo</span><span class="c-win">' + seg7("-" + thrText(), 26) + '</span><span class="c-lim">Hi</span><span class="c-win">' + seg7("0.00", 26) + "</span></span></div>";
    var slot = A.SLOT != null ? A.SLOT_LABEL + " " + A.SLOT : null;
    var bottomLeft = [A.date, slot, A.category].filter(Boolean).map(function (s) { return '<span class="nw">' + esc(s) + "</span>"; }).join(' <span class="np-sep">/</span> ');
    host.innerHTML =
      '<div class="c-top"><div class="c-brand"><span class="c-name">Agent Reality Check</span><span class="c-model">ARC-6060 / Agent analyzer</span></div>' + mode + "</div>" +
      '<div class="c-display">' +
        '<div class="c-screen">' +
          // in practice the run line names it on the screen itself, next to the result (the date is in the bottom line)
          '<div class="c-run"><span>Day ' + esc(A.day) + " of " + esc(A.totalDays) + "</span>" +
            (A.sample ? '<span class="c-prac">Practice run</span>' : (A.date ? "<span>" + esc(A.date) + "</span>" : "")) + "</div>" +
          '<div class="c-task">' + esc(A.task.title) + '</div><div class="c-head">' + esc(headline()) + "</div>" +
          (A.hasData ? '<div class="c-counts">' + esc(countsText(", ")) + "</div>" : "") + '<div class="c-chart"></div>' +
        "</div>" +
        '<div class="c-right">' +
          '<div class="c-read"><div class="c-gt"><span class="c-lbl">Ground truth</span><div class="c-gt-row"><span class="c-win">' + dmLine(gt, 28) + '</span><span class="c-unit">' + esc(A.GT == null ? "n/a" : A.UNIT) + "</span></div></div>" + band + "</div>" +
          '<ol class="c-rows">' +
            '<li class="c-row c-hd" aria-hidden="true"><span>Ch</span><span>Model</span><span class="c-r">Answer</span><span class="c-r">bps</span><span class="c-r">Verdict</span></li>' +
            (list || '<li class="c-row"><span></span><span class="c-nm">No results</span></li>') + "</ol>" +
          (more > 0 ? '<p class="c-more">+ ' + more + " more channels in the report</p>" : "") +
          fault +
        "</div>" +
      "</div>" +
      '<div class="c-bottom"><span class="c-meta">' + bottomLeft + "</span>" + (repo ? '<span class="c-url">' + esc(repo) + "</span>" : "") + "</div>";
    host.classList.toggle("c-few", rows.length <= 5);
    host.setAttribute("role", "img");
    host.setAttribute("aria-label", "Share card. Agent Reality Check, day " + A.day + " of " + A.totalDays + (A.sample ? ", practice run" : "") + ". " +
      A.task.title + ". " + headline() + (A.hasData ? ", " + countsText(", ") : "") + ". Ground truth " + A.gtText + ". " +
      byChannel(A.results || []).map(function (r) { return r.name + " " + r.verdict + (r.answer != null ? ", " + r.answerText : ""); }).join("; ") + ".");
    // nothing in the runner posts to X, so the caption says what the card is for, not that it was posted
    $("capture-title").textContent = "Share image for X, day " + A.day + ".";
    drawCardChart();
    var box = host.querySelector(".c-chart");
    if (box && window.ResizeObserver) {
      var lw = 0, lh = 0;
      new ResizeObserver(function () {
        var w = Math.floor(box.clientWidth), h = Math.floor(box.clientHeight);
        if (w === lw && h === lh) return;
        lw = w; lh = h;
        drawCardChart();
      }).observe(box);
    }
  }

  // ------------------------------------------------------------------ footer plate
  function renderFooter() {
    var rows = [];
    rows.push(["Run", "Day " + A.day + " of " + A.totalDays + (A.date ? ", " + A.date : "") + (A.sample ? ", practice" : ", live")]);
    rows.push(["Channels", plural(MODELS.length, "model", "models") + ", one channel each"]);
    rows.push(["Data", "site/data.js, rewritten by runner/run.py after each run"]);
    $("plate-rows").innerHTML = rows.map(function (r) { return "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>"; }).join("");
    var links = [];
    if (A.repoUrl) links.push('<li><a class="key key-sm" href="' + esc(A.repoUrl) + '" rel="noopener">Source on GitHub</a></li>');
    if (A.methodologyUrl) links.push('<li><a class="key key-sm" href="' + esc(A.methodologyUrl) + '" rel="noopener">Methodology</a></li>');
    if (A.evidenceFolderUrl) links.push('<li><a class="key key-sm" href="' + esc(A.evidenceFolderUrl) + '" rel="noopener">Evidence files</a></li>');
    if (A.xUrl) links.push('<li><a class="key key-sm" href="' + esc(A.xUrl) + '" rel="noopener">X @' + esc(A.xHandle) + "</a></li>");
    $("plate-links").innerHTML = links.join("");
  }

  // ------------------------------------------------------------------ table overflow
  // a scroll container is a tab stop (so keyboard users can scroll it) only while it scrolls
  function checkOverflow() {
    ["rp-wrap", "st-wrap", "reg-wrap"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var over = el.scrollWidth > el.clientWidth + 1;
      el.classList.toggle("has-overflow", over);
      if (over) { el.setAttribute("tabindex", "0"); el.setAttribute("role", "region"); el.setAttribute("aria-label", "Table, scrolls sideways"); }
      else { el.removeAttribute("tabindex"); el.removeAttribute("role"); el.removeAttribute("aria-label"); }
    });
  }

  // ------------------------------------------------------------------ deep links
  function modelFromHash() {
    var m = /^#trace-(.+)$/.exec(location.hash || "");
    if (!m) return null;
    var key;
    try { key = decodeURIComponent(m[1]); } catch (e) { key = m[1]; }
    for (var i = 0; i < MODELS.length; i++) if (sid(MODELS[i].id) === key || MODELS[i].id === key) return MODELS[i].id;
    return null;
  }

  // ------------------------------------------------------------------ boot
  function boot() {
    safe(renderMast, "masthead");
    safe(renderReadouts, "readouts");
    safe(renderChannels, "channels");
    safe(renderToggles, "trace switches");
    safe(renderReport, "report");
    safe(renderPrinter, "printer");
    safe(renderStandings, "standings");
    safe(initCrt, "display");
    safe(renderFaults, "fault log");
    safe(renderModels, "modules");
    safe(renderManual, "manual");
    safe(initForm, "form");
    safe(renderCard, "share card");
    safe(renderFooter, "footer");
    safe(initFolds, "folds");

    var fromHash = safe(modelFromHash, "deep link") || null;
    var fr = safe(faultTarget, "fault") || null;
    var first = fromHash || (fr && fr.model) || (MODELS[0] && MODELS[0].id);
    if (first) safe(function () { selectChannel(first, {}); }, "select channel");
    if (fromHash) {
      // A deep link lands on the printer. Fonts and the observer redraws move the layout after the
      // first scroll, so it is repeated once they settle, unless the reader has scrolled by then.
      var moved = false;
      var stop = function () { moved = true; };
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (t) { window.addEventListener(t, stop, { once: true, passive: true }); });
      var land = function () { var t = $("traces"); if (t && !moved) t.scrollIntoView({ block: "start" }); };
      var settle = function () { requestAnimationFrame(function () { requestAnimationFrame(land); }); };
      setTimeout(land, 0);
      if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(settle);
      window.addEventListener("load", settle, { once: true });
    }
    window.addEventListener("hashchange", function () {
      var id = safe(modelFromHash, "deep link");
      if (id) { selectChannel(id, { feed: true }); $("traces").scrollIntoView({ block: "start" }); }
    });
    safe(checkOverflow, "overflow");
    window.addEventListener("resize", function () { safe(checkOverflow, "overflow"); if (!window.ResizeObserver) { safe(renderTicks, "fader scale"); safe(drawDm, "result display"); safe(drawCardChart, "card chart"); safe(drawRear, "rear figure"); } });
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function () { safe(drawCrt, "display"); safe(renderTicks, "fader scale"); safe(drawDm, "result display"); safe(drawCardChart, "card chart"); safe(checkOverflow, "overflow"); });
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
