// normDate keeps the calendar date of ISO datetimes (fix from Codex): no timezone shift.
const fs = require("fs"), vm = require("vm"), assert = require("assert/strict");
const html = fs.readFileSync(require("path").join(__dirname, "..", "index.html"), "utf8");
const fn = name => { const a = html.indexOf(`    function ${name}(`); return html.slice(a, html.indexOf("\n    }\n", a) + 7); };
const ctx = vm.createContext({ Date, Number, String, Math, RegExp });
vm.runInContext(fn("latinDigits") + fn("validIsoDate") + fn("normDate"), ctx);
const cases = [
  ["2011-02-02", "2011-02-02"],
  ["2011-02-02T00:00:00Z", "2011-02-02"],
  ["2011-02-02T00:00:00.000Z", "2011-02-02"],
  ["2011-02-02T17:00:00+07:00", "2011-02-02"],
  ["2011-2-3 00:00", "2011-02-03"],
  ["២០១១-០២-០២", "2011-02-02"],
];
for (const [input, want] of cases) assert.equal(ctx.normDate(input), want, input);
console.log("normDate: ISO datetimes keep their calendar date —", cases.length, "cases pass");
