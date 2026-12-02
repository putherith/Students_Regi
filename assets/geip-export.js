/* GEIP export: fills the blank GEIP student sheet (assets/geip-template.xlsx, «4-៣.០_ព័ត៌.សិស្ស»)
   from row 6, in the same input columns the school uses in the GEIP workbook. Formulas (A–C, K–M,
   health/PISA helpers) are left in place and recalculate when the file is opened.
   Read-only for student data. Uses window.XlsxTemplate (assets/sis-export.js). */
(function () {
    "use strict";

    const TEMPLATE_URL = "./assets/geip-template.xlsx";
    const FIRST_ROW = 6;
    const COL = { D:3, E:4, F:5, G:6, H:7, I:8, J:9, O:14, P:15, AE:30, AF:31, AM:38, AN:39, AO:40, AP:41, AQ:42, AR:43, AS:44, AT:45 };
    const COLUMNS = COL.AT + 1;
    // Codes, day/month/year, grade and phones are numbers in the GEIP workbook.
    const NUMERIC = new Set([COL.D, COL.H, COL.I, COL.J, COL.O, COL.AE, COL.AO, COL.AR]);

    const digits = value => String(value ?? "").replace(/[០-៩]/g, d => String(d.charCodeAt(0) - 0x17E0));
    const gradeOf = className => {
        const match = digits(className).match(/^\s*(?:ថ្នាក់ទី|ថ្នាក់|ទី)?\s*(1[0-2]|[7-9])(?=\D|$)/);
        return match ? Number(match[1]) : null;
    };
    // "7A" → "A", "12F" → "F"; GEIP's B column rebuilds the class as O&P.
    const roomOf = className => digits(className).replace(/^\s*(?:ថ្នាក់ទី|ថ្នាក់|ទី)?\s*(1[0-2]|[7-9])\s*/, "").trim();
    const dateParts = value => {
        const text = String(value || "").trim();
        let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return [Number(m[3]), Number(m[2]), Number(m[1])];
        m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : ["", "", ""];
    };
    const phone = value => { const text = digits(value).replace(/[\s.-]/g, ""); return /^\d{6,}$/.test(text) && !/^0+$/.test(text) ? text : ""; };
    // "ភូមិ… ឃុំ… ស្រុក… ខេត្ត…" — the GEIP address format; adds a prefix only when the part has none.
    const withPrefix = (value, prefix, already) => {
        const text = String(value || "").trim();
        return !text ? "" : already.test(text) ? text : prefix + text;
    };
    const address = (village, commune, district, province) => [
        withPrefix(village, "ភូមិ", /^ភូមិ/),
        withPrefix(commune, "ឃុំ", /^(ឃុំ|សង្កាត់)/),
        withPrefix(district, "ស្រុក", /^(ស្រុក|ខណ្ឌ|ក្រុង)/),
        withPrefix(province, "ខេត្ត", /^(ខេត្ត|រាជធានី)/)
    ].filter(Boolean).join(" ");

    function studentRow(student, { fullName = s => s.studentName } = {}) {
        const row = new Array(COLUMNS).fill("");
        let surname = String(student.studentSurname || "").trim(), given = String(student.studentGivenName || "").trim();
        if (!surname && !given) { const parts = String(fullName(student) || "").trim().split(/\s+/); surname = parts.shift() || ""; given = parts.join(" "); }
        const [day, month, year] = dateParts(student.dob);
        const grade = gradeOf(student.className);
        row[COL.D] = String(student.studentCode || "");
        row[COL.E] = surname;
        row[COL.F] = given;
        row[COL.G] = student.gender || "";
        row[COL.H] = String(day); row[COL.I] = String(month); row[COL.J] = String(year);
        row[COL.O] = grade ? String(grade) : "";
        row[COL.P] = roomOf(student.className);
        row[COL.AE] = phone(student.contact);
        row[COL.AF] = address(student.pobVillage, student.pobCommune, student.pobDistrict, student.pobProvince);
        row[COL.AM] = student.fatherName || ""; row[COL.AN] = student.fatherOccupation || ""; row[COL.AO] = phone(student.fatherPhone);
        row[COL.AP] = student.motherName || ""; row[COL.AQ] = student.motherOccupation || ""; row[COL.AR] = phone(student.motherPhone);
        row[COL.AS] = address(student.currentVillage, student.currentCommune, student.currentDistrict, student.currentProvince);
        row[COL.AT] = student.guardianName || "";
        return row;
    }

    async function buildWorkbook(students, options = {}, templateBuffer = null) {
        const filler = window.XlsxTemplate;
        if (!filler?.fillWorkbook) throw new Error("Excel template tools are not loaded");
        const buffer = templateBuffer || await (await fetch(TEMPLATE_URL, { cache:"no-cache" })).arrayBuffer();
        const rows = students.map(student => studentRow(student, options));
        const blob = await filler.fillWorkbook(buffer, rows, { firstRow:FIRST_ROW, columns:COLUMNS, defaultStyle:"", numeric:NUMERIC, styleRow:FIRST_ROW });
        const missing = rows.filter(row => !row[COL.D] || !row[COL.G] || !row[COL.J] || !row[COL.O]).length;
        return { blob, rows, missing };
    }

    window.StudentGeipExport = Object.freeze({ buildWorkbook, studentRow, TEMPLATE_URL, FIRST_ROW, COL });
})();
