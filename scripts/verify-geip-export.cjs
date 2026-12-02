// Offline check of the GEIP export: fills the blank GEIP template with fake students, never touches data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const context = vm.createContext({ window:{}, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream,
    Uint8Array, Uint32Array, DataView, Number, String, Math, Date, Map, Set, RegExp, Error, JSON, Array, Object, Promise, console });
vm.runInContext(fs.readFileSync(path.join(root, 'assets', 'sis-export.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'assets', 'geip-export.js'), 'utf8'), context);
const geip = context.window.StudentGeipExport, tools = context.window.XlsxTemplate;
const bytes = fs.readFileSync(path.join(root, 'assets', 'geip-template.xlsx'));
const template = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const inflate = async compressed => new TextDecoder().decode(new Uint8Array(await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()));

(async () => {
    // The shipped template must hold no student values: nothing below the headers, no cached names.
    const blank = tools.readZip(template);
    const blankSheet = await inflate(blank.find(e => e.name === 'xl/worksheets/sheet1.xml').compressed);
    const below = blankSheet.slice(blankSheet.indexOf('<row r="5"'));
    assert.equal((below.match(/<v>|<is>/g) || []).length, 0, 'template rows 5+ hold no values');
    assert.doesNotMatch(below, /DUMMYFUNCTION\("(?:[^"]|"")*"\),"[^"]/, 'no cached results kept inside formulas');
    assert.match(await inflate(blank.find(e => e.name === 'xl/workbook.xml').compressed), /fullCalcOnLoad="1"/);

    const students = [
        { studentCode:'9022607001', studentSurname:'សុខ', studentGivenName:'ដារ៉ា', gender:'ប្រុស', dob:'2014-08-26', className:'7A', contact:'0978427887',
          pobVillage:'កែវកាំភ្លើង', pobCommune:'ព្រៃខ្លា', pobDistrict:'ស្រុកកោះអណ្តែត', pobProvince:'ខេត្តតាកែវ',
          currentVillage:'ភូមិកែវកាំភ្លើង', currentCommune:'ឃុំព្រៃខ្លា', currentDistrict:'កោះអណ្តែត', currentProvince:'តាកែវ',
          fatherName:'ណុប ណាង', fatherOccupation:'កសិករ', motherName:'ឆឹង ណាំ', motherOccupation:'កសិករ', motherPhone:'0', guardianName:'ឆឹង ណាំ' },
        { studentCode:'9022112001', studentName:'ចាន់ ស្រីនីត', gender:'ស្រី', dob:'2008-02-03', className:'12F' }
    ];
    const { blob, rows, missing } = await geip.buildWorkbook(students, { fullName:s => s.studentName }, template);
    assert.equal(missing, 0);
    const outBuffer = Buffer.from(await blob.arrayBuffer());
    if (process.env.SAVE_GEIP) fs.writeFileSync(process.env.SAVE_GEIP, outBuffer);
    const after = tools.readZip(outBuffer.buffer.slice(outBuffer.byteOffset, outBuffer.byteOffset + outBuffer.byteLength));
    for (const e of blank) {
        if (e.name === 'xl/worksheets/sheet1.xml') continue;
        assert.ok(Buffer.from(after.find(x => x.name === e.name).compressed).equals(Buffer.from(e.compressed)), `${e.name} unchanged`);
    }
    const sheet = await inflate(after.find(e => e.name === 'xl/worksheets/sheet1.xml').compressed);
    const rowXml = r => sheet.match(new RegExp(`<row\\b[^>]*\\br="${r}"[^>]*>([\\s\\S]*?)</row>`))[1];
    const value = (r, col) => { const m = rowXml(r).match(new RegExp(`<c r="${col}${r}"[^>]*>(?:<v>([^<]*)</v>|<is><t[^>]*>([^<]*)</t></is>)</c>`)); return m ? (m[1] ?? m[2]) : ''; };
    assert.equal(value(6, 'D'), '9022607001'); assert.match(rowXml(6), /<c r="D6"[^>]*><v>9022607001<\/v>/, 'code stored as a number');
    assert.equal(value(6, 'E'), 'សុខ'); assert.equal(value(6, 'F'), 'ដារ៉ា'); assert.equal(value(6, 'G'), 'ប្រុស');
    assert.deepEqual([value(6, 'H'), value(6, 'I'), value(6, 'J')], ['26', '8', '2014']);
    assert.equal(value(6, 'O'), '7'); assert.equal(value(6, 'P'), 'A');
    assert.equal(value(6, 'AE'), '0978427887');
    assert.equal(value(6, 'AF'), 'ភូមិកែវកាំភ្លើង ឃុំព្រៃខ្លា ស្រុកកោះអណ្តែត ខេត្តតាកែវ', 'GEIP address format');
    assert.equal(value(6, 'AS'), 'ភូមិកែវកាំភ្លើង ឃុំព្រៃខ្លា ស្រុកកោះអណ្តែត ខេត្តតាកែវ', 'prefixes added only when missing');
    assert.equal(value(6, 'AM'), 'ណុប ណាង'); assert.equal(value(6, 'AP'), 'ឆឹង ណាំ'); assert.equal(value(6, 'AT'), 'ឆឹង ណាំ');
    assert.equal(value(6, 'AR'), '', 'placeholder phone 0 left blank');
    assert.equal(value(7, 'E'), 'ចាន់'); assert.equal(value(7, 'F'), 'ស្រីនីត'); assert.equal(value(7, 'O'), '12'); assert.equal(value(7, 'P'), 'F');
    assert.match(rowXml(6), /<c r="C6"[^>]*><f\b/, 'formula columns kept');
    for (const r of [6, 7, 8]) {
        const order = [...rowXml(r).matchAll(/<c r="([A-Z]+)\d+"/g)].map(m => m[1].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0));
        assert.deepEqual(order, [...order].sort((a, b) => a - b), `row ${r} cells in column order`);
        assert.equal(new Set(order).size, order.length, `row ${r} has no duplicate cells`);
    }
    assert.equal(rows.length, 2);
    console.log('GEIP export: blank template (no student data) filled from row 6, formulas kept, cells in column order');
})().catch(error => { console.error(error); process.exitCode = 1; });
