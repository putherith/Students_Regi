/* SIS export: fills the ministry SIS student templates (grade 7–9 and grade 10–12)
   in place, so its dropdown lists, required-column colours, comments and list sheets stay
   exactly as SIS made them. Rows start at 5 on the «សិស្ស» sheet; every value is written
   as text, matching the template's text-formatted cells. Read-only for student data. */
(function () {
    "use strict";

    // SIS gives one template per school level; their grade/class lists differ.
    const TEMPLATES = Object.freeze({
        lower:{ url:"./assets/sis-template-grade7-9.xlsx", label:"7-9" },
        upper:{ url:"./assets/sis-template-grade10-12.xlsx", label:"10-12" }
    });
    const FIRST_ROW = 5;
    const COLUMNS = 62; // A … BJ
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const columnName = index => {
        let name = "", n = index + 1;
        while (n > 0) { const r = (n - 1) % 26; name = String.fromCharCode(65 + r) + name; n = Math.floor((n - 1) / 26); }
        return name;
    };
    const xml = value => String(value ?? "").replace(/[<>&"]/g, c => ({ "<":"&lt;", ">":"&gt;", "&":"&amp;", '"':"&quot;" })[c])
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
    const unxml = value => String(value ?? "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

    /* ---------- zip (read: stored/deflate; write: keeps untouched entries byte-for-byte) ---------- */
    const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    const crc32 = bytes => { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    async function pipe(bytes, stream) {
        const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
        return new Uint8Array(await out.arrayBuffer());
    }
    const inflate = bytes => pipe(bytes, new DecompressionStream("deflate-raw"));
    const deflate = bytes => pipe(bytes, new CompressionStream("deflate-raw"));

    function readZip(buffer) {
        const bytes = new Uint8Array(buffer), view = new DataView(buffer);
        let end = bytes.length - 22;
        while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
        if (end < 0) throw new Error("Not a valid .xlsx file");
        const count = view.getUint16(end + 10, true);
        let offset = view.getUint32(end + 16, true);
        const entries = [];
        for (let i = 0; i < count; i++) {
            if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("Damaged .xlsx directory");
            const method = view.getUint16(offset + 10, true), time = view.getUint16(offset + 12, true), date = view.getUint16(offset + 14, true);
            const crc = view.getUint32(offset + 16, true), compressedSize = view.getUint32(offset + 20, true), size = view.getUint32(offset + 24, true);
            const nameLength = view.getUint16(offset + 28, true), extraLength = view.getUint16(offset + 30, true), commentLength = view.getUint16(offset + 32, true);
            const local = view.getUint32(offset + 42, true);
            const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
            const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
            entries.push({ name, method, time, date, crc, size, compressed:bytes.subarray(dataStart, dataStart + compressedSize) });
            offset += 46 + nameLength + extraLength + commentLength;
        }
        return entries;
    }
    async function entryText(entry) {
        const raw = entry.method === 0 ? entry.compressed : await inflate(entry.compressed);
        return decoder.decode(raw).replace(/^﻿/, "");
    }
    function writeZip(entries) {
        const chunks = [], directory = [];
        let offset = 0;
        for (const e of entries) {
            const name = encoder.encode(e.name);
            const header = new Uint8Array(30 + name.length), h = new DataView(header.buffer);
            h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, e.method, true);
            h.setUint16(10, e.time, true); h.setUint16(12, e.date, true); h.setUint32(14, e.crc, true);
            h.setUint32(18, e.compressed.length, true); h.setUint32(22, e.size, true); h.setUint16(26, name.length, true);
            header.set(name, 30);
            const central = new Uint8Array(46 + name.length), c = new DataView(central.buffer);
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, e.method, true);
            c.setUint16(12, e.time, true); c.setUint16(14, e.date, true); c.setUint32(16, e.crc, true);
            c.setUint32(20, e.compressed.length, true); c.setUint32(24, e.size, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
            central.set(name, 46);
            chunks.push(header, e.compressed); directory.push(central);
            offset += header.length + e.compressed.length;
        }
        const dirSize = directory.reduce((sum, d) => sum + d.length, 0);
        const end = new Uint8Array(22), v = new DataView(end.buffer);
        v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true);
        v.setUint32(12, dirSize, true); v.setUint32(16, offset, true);
        return new Blob([...chunks, ...directory, end], { type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    }

    /* ---------- template lists (provinces → districts → communes) for exact dropdown values ---------- */
    const norm = value => String(value ?? "").normalize("NFC").replace(/[\s​-‍⁠﻿]/g, "").replace(/្ដ/g, "្ត");
    const bare = value => norm(value).replace(/^(ខេត្ត|រាជធានី|ក្រុង|ស្រុក|ខណ្ឌ|ឃុំ|សង្កាត់)/, "");

    async function readLists(entries) {
        const byName = name => entries.find(e => e.name === name);
        const shared = byName("xl/sharedStrings.xml") ? [...(await entryText(byName("xl/sharedStrings.xml"))).matchAll(/<si>([\s\S]*?)<\/si>/g)]
            .map(m => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join(""))) : [];
        const workbook = await entryText(byName("xl/workbook.xml"));
        const rels = await entryText(byName("xl/_rels/workbook.xml.rels"));
        const sheetPath = sheetName => {
            const sheet = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map(m => m[0]).find(tag => unxml((tag.match(/name="([^"]*)"/) || [])[1]) === sheetName);
            const id = sheet && (sheet.match(/r:id="([^"]+)"/) || [])[1];
            const rel = id && [...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => m[0]).find(tag => tag.includes(`Id="${id}"`));
            const target = rel && (rel.match(/Target="([^"]+)"/) || [])[1];
            return target ? "xl/" + target.replace(/^\/?xl\//, "").replace(/^\//, "") : null;
        };
        // Column B is the parent (merged cells: only on the group's first row), column C the item.
        async function grouped(sheetName, itemColumn) {
            const path = sheetPath(sheetName);
            if (!path || !byName(path)) return [];
            const text = await entryText(byName(path));
            const out = []; let parent = "";
            for (const row of text.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
                const cell = col => {
                    const m = row[1].match(new RegExp(`<c r="${col}\\d+"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`));
                    if (!m || !m[2]) return "";
                    const v = (m[2].match(/<v>([\s\S]*?)<\/v>/) || m[2].match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1] || "";
                    return /t="s"/.test(m[1]) ? shared[Number(v)] || "" : unxml(v);
                };
                const b = cell("B"), item = cell(itemColumn);
                if (b) parent = b;
                if (item) out.push([parent, item]);
            }
            return out.slice(1); // header row
        }
        const provinces = (await grouped("ក្រុង", "B")).map(([, name]) => name);
        return { provinces, districts:await grouped("ស្រុក", "C"), communes:await grouped("ឃុំ", "C"),
            classes:(await grouped("ថ្នាក់", "C")).map(([, name]) => name) };
    }

    /* Map an app address to the template's exact names; anything not found is left blank. */
    function matchAddress(lists, province, district, commune) {
        const p = lists.provinces.find(name => bare(name) === bare(province)) || "";
        const d = p ? (lists.districts.find(([parent, name]) => parent === p && bare(name) === bare(district)) || [])[1] || "" : "";
        const c = d ? (lists.communes.find(([parent, name]) => parent === d && bare(name) === bare(commune)) || [])[1] || "" : "";
        return [p, d, c];
    }

    /* ---------- fill a template sheet from a given row ---------- */
    const columnIndex = letters => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    // Big sheets (SIS ~6.7 MB, GEIP ~21 MB): split into rows once, edit only the rows being filled, join once.
    // Empty template cells keep their style; a missing cell is inserted in column order (Excel requires it);
    // cells that already hold a value or formula are never overwritten. numeric: column indexes written as numbers.
    function fillSheet(sheetXml, rows, { firstRow = FIRST_ROW, columns = COLUMNS, defaultStyle = ' s="20"', numeric = new Set(), styleRow = null } = {}) {
        const open = sheetXml.indexOf("<sheetData>"), close = sheetXml.indexOf("</sheetData>");
        if (open < 0 || close < open) throw new Error("The template sheet has no data area");
        const parts = sheetXml.slice(open + 11, close).split(/(?=<row\b)/);
        const indexByRow = new Map();
        parts.forEach((part, i) => { const m = part.match(/^<row\b[^>]*\br="(\d+)"/); if (m) indexByRow.set(Number(m[1]), i); });
        // Inserted cells copy the formatting of the same column in styleRow (e.g. the first data row).
        const columnStyle = new Map();
        if (styleRow && indexByRow.has(styleRow)) {
            for (const m of parts[indexByRow.get(styleRow)].matchAll(/<c r="([A-Z]+)\d+"((?:\s+s="\d+")?)/g)) columnStyle.set(columnIndex(m[1]), m[2]);
        }
        const styleOf = col => columnStyle.has(col) ? columnStyle.get(col) : defaultStyle;
        const cellXml = (ref, value, style, col) => numeric.has(col) && /^-?\d+(\.\d+)?$/.test(value)
            ? `<c r="${ref}"${style}><v>${value}</v></c>`
            : `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
        rows.forEach((values, index) => {
            const r = firstRow + index;
            const cells = values.slice(0, columns).map((value, col) => ({ col, ref:`${columnName(col)}${r}`, value:String(value ?? "") }));
            const at = indexByRow.get(r);
            if (at === undefined) {   // beyond the template's prepared rows
                parts.push(`<row r="${r}">${cells.filter(c => c.value).map(({ ref, value, col }) => cellXml(ref, value, styleOf(col), col)).join("")}</row>`);
                return;
            }
            let segment = parts[at].replace(/^(<row\b[^>]*?)\s*\/>/, "$1></row>");
            for (const { ref, value, col } of cells) {
                if (!value) continue;
                const empty = new RegExp(`<c r="${ref}"((?:\\s+s="\\d+")?)\\s*/>`);
                if (empty.test(segment)) { segment = segment.replace(empty, (_, style) => cellXml(ref, value, style, col)); continue; }
                if (new RegExp(`<c r="${ref}"[\\s>]`).test(segment)) continue;   // holds a value or formula: keep it
                const later = [...segment.matchAll(/<c r="([A-Z]+)\d+"/g)].find(m => columnIndex(m[1]) > col);
                const insert = cellXml(ref, value, styleOf(col), col);
                segment = later ? segment.slice(0, later.index) + insert + segment.slice(later.index)
                    : segment.replace(/<\/row>\s*$/, insert + "</row>");
            }
            parts[at] = segment;
        });
        return sheetXml.slice(0, open + 11) + parts.join("") + sheetXml.slice(close);
    }

    /* Fill sheet1 of any template workbook and return the new .xlsx Blob (other parts kept byte-for-byte). */
    async function fillWorkbook(buffer, rows, options = {}) {
        const entries = readZip(buffer);
        const sheetEntry = entries.find(e => e.name === (options.sheetPath || "xl/worksheets/sheet1.xml"));
        if (!sheetEntry) throw new Error("The template has no data sheet");
        const filled = encoder.encode(fillSheet(await entryText(sheetEntry), rows, options));
        const compressed = await deflate(filled);
        return writeZip(entries.map(e => e === sheetEntry ? { ...e, method:8, crc:crc32(filled), size:filled.length, compressed } : e));
    }

    const dmy = value => {
        const text = String(value || "").trim();
        let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${m[3].padStart(2, "0")}/${m[2].padStart(2, "0")}/${m[1]}`;
        m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        return m ? `${m[1].padStart(2, "0")}/${m[2].padStart(2, "0")}/${m[3]}` : "";
    };
    const localDmy = iso => {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? "" : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
    };
    const khmerDigits = value => String(value).replace(/\d/g, d => "០១២៣៤៥៦៧៨៩"[Number(d)]);
    const phone = value => { const text = String(value || "").trim(); return /^0*$/.test(text) || !/\d{6,}/.test(text) ? "" : text; };
    const gradeOf = className => {
        const match = String(className || "").replace(/[០-៩]/g, d => String(d.charCodeAt(0) - 0x17E0)).match(/^\s*(?:ថ្នាក់ទី|ថ្នាក់|ទី)?\s*(1[0-2]|[7-9])(?=\D|$)/);
        return match ? Number(match[1]) : null;
    };
    const program = track => /សង្គម/.test(track || "") ? "សង្គម" : /វិទ្យាសាស្ត្រ|វិទ្យាសាស្រ្ត/.test(track || "") ? "វិទ្យាសាស្រ្ត" : "";
    const joinPlace = (...parts) => parts.map(part => String(part || "").trim()).filter(Boolean).join(" ");

    /* One template row (A … BJ) for a student. */
    function studentRow(student, index, lists, { studentType = "សិស្សពេញម៉ោង", fullName = s => s.studentName } = {}) {
        const row = new Array(COLUMNS).fill("");
        const set = (col, value) => { row[col] = value ?? ""; };
        const grade = gradeOf(student.className);
        const [pobP, pobD, pobC] = matchAddress(lists, student.pobProvince, student.pobDistrict, student.pobCommune);
        const [curP, curD, curC] = matchAddress(lists, student.currentProvince, student.currentDistrict, student.currentCommune);
        set(0, String(index + 1));                          // A ល.រ
        set(1, "");                                         // B SIS ID: empty → SIS creates the student
        set(2, student.studentSurname || "");               // C នាមត្រកូល
        set(3, student.studentGivenName || "");             // D ឈ្មោះ
        set(4, String(student.studentLatinName || "").toUpperCase()); // E Latin name
        set(5, grade ? `ថ្នាក់ទី${khmerDigits(grade)}` : ""); // F កម្រិតថ្នាក់
        set(6, student.className || "");                    // G ឈ្មោះថ្នាក់
        set(8, dmy(student.dob));                           // I ថ្ងៃកំណើត
        set(9, joinPlace(student.pobVillage, student.pobCommune, student.pobDistrict, student.pobProvince)); // J ទីកន្លែងកំណើត
        set(10, phone(student.contact));                    // K លេខទូរស័ព្ទ
        set(11, student.gender || "");                      // L ភេទ
        set(12, studentType);                               // M ប្រភេទសិស្ស
        set(13, localDmy(student.createdAt));               // N ថ្ងៃចូលរួម (registered in the app)
        set(14, program(student.classTrack));               // O ឈ្មោះកម្មវិធីសិក្សា
        set(17, student.studentCode || "");                 // R លេខសម្គាល់សិស្ស (the app's code)
        set(34, pobP); set(35, pobD); set(36, pobC); set(37, student.pobVillage || "");           // AI–AL
        set(39, curP); set(40, curD); set(41, curC); set(42, student.currentVillage || "");       // AN–AQ
        set(44, student.fatherName || ""); set(45, dmy(student.fatherDob)); set(46, student.fatherOccupation || ""); set(47, phone(student.fatherPhone));   // AS–AV
        set(50, student.motherName || ""); set(51, dmy(student.motherDob)); set(52, student.motherOccupation || ""); set(53, phone(student.motherPhone));   // AY–BB
        set(56, student.guardianName || ""); set(57, dmy(student.guardianDob));                    // BE–BF
        if (!row[2] && !row[3]) { const parts = String(fullName(student) || "").trim().split(/\s+/); set(2, parts.shift() || ""); set(3, parts.join(" ")); }
        return row;
    }

    /* "lower" for grades 7–9, "upper" for 10–12, null when the class has no grade. */
    const levelOf = student => { const grade = gradeOf(student.className); return grade ? (grade <= 9 ? "lower" : "upper") : null; };

    /* Build the filled workbook. Returns { blob, rows, missing, unknownClasses }: missing lists required
       gaps; unknownClasses lists classes that the template's SIS class list does not contain. */
    async function buildWorkbook(students, options = {}, templateBuffer = null) {
        const level = options.level || "lower";
        const buffer = templateBuffer || await (await fetch(TEMPLATES[level].url, { cache:"no-cache" })).arrayBuffer();
        const entries = readZip(buffer);
        const lists = await readLists(entries);
        const rows = students.map((student, index) => studentRow(student, index, lists, options));
        const required = { 2:"នាមត្រកូល", 3:"ឈ្មោះ", 5:"កម្រិតថ្នាក់", 8:"ថ្ងៃកំណើត", 11:"ភេទ", 12:"ប្រភេទសិស្ស", 13:"ថ្ងៃចូលរួម" };
        const missing = [];
        rows.forEach((row, i) => Object.entries(required).forEach(([col, label]) => { if (!row[col]) missing.push({ index:i, label }); }));
        const sheetEntry = entries.find(e => e.name === "xl/worksheets/sheet1.xml");
        if (!sheetEntry) throw new Error("The SIS template has no student sheet");
        const known = new Set(lists.classes.map(norm));
        const unknownClasses = [...new Set(students.map(s => String(s.className || "").trim()).filter(c => c && known.size && !known.has(norm(c))))];
        const filled = encoder.encode(fillSheet(await entryText(sheetEntry), rows));
        const compressed = await deflate(filled);
        const updated = entries.map(e => e === sheetEntry ? { ...e, method:8, crc:crc32(filled), size:filled.length, compressed } : e);
        return { blob:writeZip(updated), rows, missing, unknownClasses };
    }

    window.StudentSisExport = Object.freeze({ buildWorkbook, studentRow, matchAddress, readLists, readZip, levelOf, TEMPLATES });
    // Shared .xlsx template filling, also used by the GEIP export.
    window.XlsxTemplate = Object.freeze({ readZip, fillSheet, fillWorkbook, columnName });
})();
