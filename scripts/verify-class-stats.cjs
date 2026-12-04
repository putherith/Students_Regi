// Offline check of the class statistics table: synthetic students only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const context = vm.createContext({ window:{}, Date, Map, Set, String, Number, RegExp });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'class-stats.js'), 'utf8'), context);
const report = context.window.ClassStatsReport;

const make = (className, girls, boys, track = '') => [
    ...Array.from({ length:girls }, () => ({ className, gender:'ស្រី', classTrack:track })),
    ...Array.from({ length:boys }, () => ({ className, gender:'ប្រុស', classTrack:track }))
];
const students = [
    ...make('7A', 22, 25), ...make('7B', 21, 26), ...make('8A', 24, 20),
    ...make('10A', 29, 14), ...make('10B', 22, 22, 'ថ្នាក់វិទ្យាសាស្ត្រ'),
    ...make('11A', 3, 2, 'ថ្នាក់វិទ្យាសាស្ត្រ'), ...make('11A', 10, 20),             // one science tag wins over none
    ...make('11B', 19, 21), ...make('12A', 21, 11, 'ថ្នាក់វិទ្យាសាស្ត្រ'),
    ...make('12B', 32, 14), ...make('12C', 1, 0, 'ថ្នាក់វិទ្យាសាស្ត្រសង្គម'), ...make('12C', 27, 19),
    { className:'', gender:'ស្រី' }
];
const data = report.compute(students);
assert.deepEqual(Array.from(data.grades, g => g.grade), [7, 8, 10, 11, 12]);
assert.deepEqual(Array.from(data.grades[0].classes, c => [c.label, c.total, c.female]), [['៧ក', 47, 22], ['៧ខ', 47, 21]]);
assert.equal(report.khmerClass(12, 'F'), '១២ច');
const level = key => data.levels.find(l => l.key === key);
assert.deepEqual({ ...level('G10') }, { key:'G10', total:87, female:51 }, 'grade 10 is not split by track');
assert.deepEqual({ ...level('G11Sc') }, { key:'G11Sc', total:35, female:13 }, '11A counts as science');
assert.deepEqual({ ...level('G11Ss') }, { key:'G11Ss', total:40, female:19 });
assert.deepEqual({ ...level('G12Sc') }, { key:'G12Sc', total:32, female:21 });
assert.deepEqual({ ...level('G12Ss') }, { key:'G12Ss', total:93, female:60 }, '12B (no tags) and 12C (social) count as social');
assert.deepEqual({ ...data.lower }, { total:138, female:67 });
assert.deepEqual({ ...data.upper }, { total:287, female:164 });
assert.deepEqual({ ...data.all }, { total:425, female:231 });
assert.equal(data.unassigned, 1);

const html = report.html(students, { academicYear:'2026-2027', principal:'នាយក', date:new Date(2026, 9, 16) });
assert.match(html, /តារាងស្ថិតិសិស្សតាមថ្នាក់ នៅដើមឆ្នាំសិក្សា ២០២៦-២០២៧/);
assert.match(html, /រាជធានី\/ខេត្ត តាកែវ/);
assert.match(html, /<th colspan="4">ថ្នាក់ទី៧<\/th>/, 'grade header spans its classes');
assert.match(html, /<td>47<\/td><td class="cs-female">22<\/td>/, 'female cells shaded');
assert.match(html, /<td>425<\/td><td class="cs-sum-female">231<\/td>/, 'overall total in the summary');
assert.match(html, /ព្រៃមេលង ថ្ងៃទី១៦ ខែតុលា ឆ្នាំ ២០២៦/);
assert.match(html, /នាយកវិទ្យាល័យ/); assert.match(html, /អ្នកធ្វើតារាង/);
assert.match(html, /សិស្ស ១ នាក់មិនទាន់មានថ្នាក់/);
assert.match(report.css(), /size:A4 landscape/);
const index = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
assert.match(index, /id="print-class-stats-btn"/);
assert.match(index, /<script defer src="\.\/assets\/class-stats\.js"><\/script>/);
console.log('Class statistics: per-class totals/female, Sc/Ss split for grades 11–12, level and overall totals, A4 landscape');
