// Offline check of the SIS export: fills the real template with fake students, never touches data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const context = vm.createContext({ window:{}, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream,
    Uint8Array, Uint32Array, DataView, Number, String, Math, Date, Map, Set, RegExp, Error, JSON, Array, Object, Promise, console });
vm.runInContext(fs.readFileSync(path.join(root, 'assets', 'sis-export.js'), 'utf8'), context);
const sis = context.window.StudentSisExport;
const templateBytes = fs.readFileSync(path.join(root, 'assets', 'sis-student-template.xlsx'));
const template = templateBytes.buffer.slice(templateBytes.byteOffset, templateBytes.byteOffset + templateBytes.byteLength);

const students = [
    { studentCode:'9022607001', studentSurname:'សុខ', studentGivenName:'ដារ៉ា', studentName:'សុខ ដារ៉ា', studentLatinName:'Sok Dara',
      gender:'ប្រុស', dob:'2014-08-26', className:'7A', contact:'012345678', createdAt:'2026-10-19T03:31:06.989Z',
      pobVillage:'ព្រៃមេលង', pobCommune:'ព្រៃខ្លា', pobDistrict:'ស្រុកកោះអណ្តែត', pobProvince:'ខេត្តតាកែវ',
      currentVillage:'ព្រៃមេលង', currentCommune:'ពេជសារ', currentDistrict:'កោះអណ្តែត', currentProvince:'តាកែវ',
      fatherName:'សុខ ឪពុក', fatherDob:'1980-01-02', fatherOccupation:'កសិករ', fatherPhone:'0', motherName:'ម្តាយ', guardianName:'អាណាព្យាបាល' },
    { studentCode:'9022112001', studentSurname:'ចាន់', studentGivenName:'ស្រីនីត', studentName:'ចាន់ ស្រីនីត', gender:'ស្រី', dob:'2008-02-03',
      className:'12A', classTrack:'ថ្នាក់វិទ្យាសាស្ត្រ', createdAt:'2026-11-01T00:00:00.000Z',
      pobProvince:'ខេត្តតាកែវ', pobDistrict:'បុរីជលសា', pobCommune:'ក' },
    { studentName:'ឈ្មោះ តែមួយ', gender:'ស្រី', className:'', createdAt:'' }
];

(async () => {
    const { blob, rows, missing } = await sis.buildWorkbook(students, { studentType:'សិស្សពេញម៉ោង', fullName:s => s.studentName }, template);
    const out = Buffer.from(await blob.arrayBuffer());
    if (process.env.SAVE_SIS) fs.writeFileSync(process.env.SAVE_SIS, out);
    const before = sis.readZip(template), after = sis.readZip(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength));
    assert.deepEqual(Array.from(after, e => e.name), Array.from(before, e => e.name), 'same files in the same order');
    for (const e of before) {
        if (e.name === 'xl/worksheets/sheet1.xml') continue;
        const a = after.find(x => x.name === e.name);
        assert.ok(Buffer.from(a.compressed).equals(Buffer.from(e.compressed)), `${e.name} is unchanged`);
    }
    const sheet = new TextDecoder().decode(new Uint8Array(await new Response(new Blob([after.find(e => e.name === 'xl/worksheets/sheet1.xml').compressed]).stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));
    const cell = ref => { const m = sheet.match(new RegExp(`<c r="${ref}"[^>]*><is><t[^>]*>([^<]*)</t></is></c>`)); return m ? m[1] : ''; };
    assert.equal(cell('A5'), '1');
    assert.equal(cell('B5'), '', 'SIS ID left empty so SIS creates the student');
    assert.equal(cell('C5'), 'សុខ'); assert.equal(cell('D5'), 'ដារ៉ា'); assert.equal(cell('E5'), 'SOK DARA');
    assert.equal(cell('F5'), 'ថ្នាក់ទី៧', 'grade level as in the template list');
    assert.equal(cell('G5'), '7A');
    assert.equal(cell('I5'), '26/08/2014', 'date of birth dd/mm/yyyy');
    assert.equal(cell('L5'), 'ប្រុស'); assert.equal(cell('M5'), 'សិស្សពេញម៉ោង');
    assert.equal(cell('N5'), '19/10/2026', 'enrolment = date registered in the app');
    assert.equal(cell('R5'), '9022607001', "the app's code in R");
    assert.equal(cell('K5'), '012345678');
    assert.equal(cell('AI5'), 'តាកែវ', 'province matched to the template list');
    assert.equal(cell('AJ5'), 'ស្រុកកោះអណ្ដែត', 'district matched despite ត/ដ spelling');
    assert.equal(cell('AK5'), 'ព្រៃខ្លា');
    assert.equal(cell('AP5'), 'ពេជសារ');
    assert.equal(cell('AV5'), '', 'placeholder phone 0 left blank');
    assert.equal(cell('AT5'), '02/01/1980');
    assert.equal(cell('F6'), 'ថ្នាក់ទី១២'); assert.equal(cell('O6'), 'វិទ្យាសាស្រ្ត', 'science track → template programme');
    assert.equal(cell('AI6'), 'តាកែវ'); assert.equal(cell('AJ6'), '', 'unknown district spelling left blank, not invalid');
    assert.match(cell('J6'), /បុរីជលសា/, 'full place of birth text kept in J');
    assert.equal(cell('C7'), 'ឈ្មោះ'); assert.equal(cell('D7'), 'តែមួយ', 'name split when surname/given are missing');
    assert.deepEqual(new Set(missing.map(m => m.index)), new Set([2]), 'only the third student lacks required fields');
    assert.match(sheet, /<x14:dataValidation /, 'dropdown lists kept');
    assert.equal((sheet.match(/<row r="5"/g) || []).length, 1, 'no duplicated rows');
    assert.match(sheet, /<c r="A8" s="20"\/>/, 'untouched rows stay as in the template');
    assert.equal(rows.length, 3);
    console.log('SIS export: template filled in place (dropdowns, lists and notes unchanged), addresses matched to the SIS lists');
})().catch(error => { console.error(error); process.exitCode = 1; });
