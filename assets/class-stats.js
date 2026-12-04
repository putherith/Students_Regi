/* «តារាងស្ថិតិសិស្សតាមថ្នាក់ នៅដើមឆ្នាំសិក្សា»: one wide table of every class (total សរ and female ស),
   grouped by grade; a summary by level (G7 … G12, with science/social for 11–12); lower/upper
   secondary and overall totals; dated signatures. A4 landscape. Read-only, from the loaded students. */
(function () {
    "use strict";

    const khmer = value => String(value ?? "").replace(/\d/g, d => "០១២៣៤៥៦៧៨៩"[Number(d)]);
    const LETTER = { A:"ក", B:"ខ", C:"គ", D:"ឃ", E:"ង", F:"ច", G:"ឆ", H:"ជ", I:"ឈ", J:"ញ" };
    const MONTHS = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"];
    const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
    const digits = value => String(value ?? "").replace(/[០-៩]/g, d => String(d.charCodeAt(0) - 0x17E0));
    const parseClass = name => {
        const m = digits(name).trim().match(/^(?:ថ្នាក់ទី|ថ្នាក់|ទី)?\s*(1[0-2]|[7-9])\s*([A-Za-z])?$/);
        return m ? { grade:Number(m[1]), room:(m[2] || "").toUpperCase() } : null;
    };
    // "12A" → "១២ក"
    const khmerClass = (grade, room) => khmer(grade) + (LETTER[room] || room || "");
    const isScience = track => /វិទ្យាសាស្ត្រ|វិទ្យាសាស្រ្ត/.test(track || "") && !/សង្គម/.test(track || "");
    const isSocial = track => /សង្គម/.test(track || "");

    /* students: [{ className, gender, classTrack }] → classes grouped by grade, plus level totals. */
    function compute(students) {
        const classes = new Map();
        let unassigned = 0;
        for (const s of students) {
            const parsed = parseClass(s.className);
            if (!parsed) { unassigned++; continue; }
            const key = `${parsed.grade}${parsed.room}`;
            if (!classes.has(key)) classes.set(key, { ...parsed, label:khmerClass(parsed.grade, parsed.room), total:0, female:0, science:0, social:0 });
            const c = classes.get(key);
            c.total++;
            if (s.gender === "ស្រី") c.female++;
            if (isScience(s.classTrack)) c.science++; else if (isSocial(s.classTrack)) c.social++;
        }
        const list = [...classes.values()].sort((a, b) => a.grade - b.grade || a.room.localeCompare(b.room));
        // Grades 11–12: a class is science (Sc) when it has more science-tagged students than social ones.
        list.forEach(c => { c.stream = c.grade >= 11 ? (c.science > c.social ? "Sc" : "Ss") : ""; });
        const grades = [...new Set(list.map(c => c.grade))].map(grade => ({ grade, classes:list.filter(c => c.grade === grade) }));
        const levels = new Map();
        for (const c of list) {
            const key = `G${c.grade}${c.stream}`;
            if (!levels.has(key)) levels.set(key, { key, total:0, female:0 });
            const l = levels.get(key); l.total += c.total; l.female += c.female;
        }
        const sum = filter => list.filter(filter).reduce((acc, c) => ({ total:acc.total + c.total, female:acc.female + c.female }), { total:0, female:0 });
        return { grades, levels:[...levels.values()], lower:sum(c => c.grade <= 9), upper:sum(c => c.grade >= 10), all:sum(() => true), unassigned };
    }

    function html(students, { school = "វិទ្យាល័យសុខអានព្រៃមេលង", province = "តាកែវ", place = "ព្រៃមេលង", academicYear = "", principal = "", preparer = "", date = new Date() } = {}) {
        const data = compute(students);
        const year = academicYear || `${date.getFullYear()}-${date.getFullYear() + 1}`;
        const cell = (value, female) => `<td${female ? ' class="cs-female"' : ""}>${value}</td>`;
        const gradeHead = data.grades.map(g => `<th colspan="${g.classes.length * 2}">ថ្នាក់ទី${khmer(g.grade)}</th>`).join("");
        const classHead = data.grades.flatMap(g => g.classes).map(c => `<th colspan="2">${escape(c.label)}</th>`).join("");
        const sexHead = data.grades.flatMap(g => g.classes).map(() => `<th>សរ</th><th>ស</th>`).join("");
        const values = data.grades.flatMap(g => g.classes).map(c => cell(c.total) + cell(c.female, true)).join("");
        const levelHead = data.levels.map(l => `<th colspan="2">${l.key}</th>`).join("") + `<th colspan="2">សរុប</th>`;
        const levelSex = data.levels.map(() => `<th>សរ</th><th>ស</th>`).join("") + `<th>សរ</th><th>ស</th>`;
        const levelValues = data.levels.map(l => cell(l.total) + `<td class="cs-sum-female">${l.female}</td>`).join("")
            + `<td>${data.all.total}</td><td class="cs-sum-female">${data.all.female}</td>`;
        const day = String(date.getDate()).padStart(2, "0");
        return `<section class="cs-page">
            <div class="cs-kingdom"><div>ព្រះរាជាណាចក្រកម្ពុជា</div><div>ជាតិ សាសនា ព្រះមហាក្សត្រ</div></div>
            <div class="cs-office"><div>រាជធានី/ខេត្ត ${escape(province)}</div><div>មន្ទីរអប់រំ យុវជន និងកីឡា</div><div>${escape(school)}</div></div>
            <h1 class="cs-title">តារាងស្ថិតិសិស្សតាមថ្នាក់ នៅដើមឆ្នាំសិក្សា ${escape(khmer(year))}</h1>
            <table class="cs-table cs-classes"><thead><tr>${gradeHead}</tr><tr>${classHead}</tr><tr>${sexHead}</tr></thead><tbody><tr>${values}</tr></tbody></table>
            <div class="cs-summary">
                    <table class="cs-table cs-levels"><thead><tr>${levelHead}</tr><tr>${levelSex}</tr></thead><tbody><tr>${levelValues}</tr></tbody></table>
                    <table class="cs-totals"><tbody>
                        <tr><th>អនុវិទ្យាល័យ (ទី៧–៩)</th><td>${data.lower.total}</td><td>${data.lower.female}</td></tr>
                        <tr><th>វិទ្យាល័យ (ទី១០–១២)</th><td>${data.upper.total}</td><td>${data.upper.female}</td></tr>
                        <tr class="cs-grand"><th>សរុបរួម</th><td>${data.all.total}</td><td>${data.all.female}</td></tr>
                    </tbody></table>
            </div>
            ${data.unassigned ? `<p class="cs-note">* សិស្ស ${khmer(data.unassigned)} នាក់មិនទាន់មានថ្នាក់ មិនបានរាប់បញ្ចូលក្នុងតារាង។</p>` : ""}
            <div class="cs-signatures">
                <div class="cs-sign cs-sign-left"><div>បានឃើញ និង ឯកភាព</div><div>នាយកវិទ្យាល័យ</div><div class="cs-name">${escape(principal)}</div></div>
                <div class="cs-sign">
                    <div class="cs-date">ថ្ងៃ............ ខែ............ ឆ្នាំ............ ព.ស ............</div>
                    <div class="cs-date">${escape(place)} ថ្ងៃទី${khmer(day)} ខែ${MONTHS[date.getMonth()]} ឆ្នាំ ${khmer(date.getFullYear())}</div>
                    <div class="cs-role">អ្នកធ្វើតារាង</div><div class="cs-name">${escape(preparer)}</div>
                </div>
            </div>
        </section>`;
    }

    function css() {
        return `
            @page { size:A4 landscape; margin:10mm 10mm 8mm; }
            .cs-page { color:#000; font:10pt/1.45 "Khmer OS Siemreap","Siemreap",sans-serif; }
            .cs-kingdom { text-align:center; font:11pt/1.8 "Khmer OS Muol Light","Moul",serif; }
            .cs-office { margin-top:1mm; font-size:10.5pt; line-height:1.75; }
            .cs-title { margin:2mm 0 2mm; text-align:center; font:12pt/1.7 "Khmer OS Muol Light","Moul",serif; font-weight:400; }
            .cs-table { border-collapse:collapse; table-layout:fixed; }
            .cs-table th, .cs-table td { border:.3mm solid #000; padding:.6mm 0; text-align:center; vertical-align:middle; font-weight:400; font-size:8.5pt; line-height:1.35; }
            .cs-classes { width:100%; }
            .cs-classes thead tr:first-child th { font:9pt/1.7 "Khmer OS Muol Light","Moul",serif; }
            .cs-classes thead tr:nth-child(2) th { font-size:7.5pt; letter-spacing:-.1mm; }
            .cs-classes thead tr:nth-child(3) th { font-size:7pt; letter-spacing:-.15mm; }
            .cs-classes th, .cs-classes td { padding:.5mm 0; overflow:hidden; white-space:nowrap; }
            .cs-table td { font-family:Arial,"Khmer OS Siemreap",sans-serif; font-size:8pt; height:6mm; }
            .cs-female { background:#cfe2f3; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
            .cs-sum-female { background:#ffe699; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
            .cs-summary { display:flex; align-items:flex-start; gap:10mm; margin-top:6mm; }
            .cs-signatures { display:grid; grid-template-columns:1fr 1fr; margin-top:2mm; }
            .cs-levels th, .cs-levels td { min-width:8mm; padding:.6mm 1.2mm; }
            .cs-totals { border-collapse:collapse; font-size:9.5pt; }
            .cs-totals th { text-align:left; font-weight:400; padding:.4mm 4mm .4mm 0; }
            .cs-totals td { font-family:Arial,sans-serif; text-align:right; padding:.4mm 2mm; min-width:10mm; }
            .cs-totals .cs-grand th, .cs-totals .cs-grand td { font-weight:700; border-top:.3mm solid #000; }
            .cs-note { margin:2mm 0 0; font-size:8.5pt; }
            .cs-sign { text-align:center; line-height:1.8; }
            .cs-sign-left { padding-top:15mm; }
            .cs-sign > div:not(.cs-date):not(.cs-name) { font:10pt/1.8 "Khmer OS Muol Light","Moul",serif; }
            .cs-name { margin-top:16mm; font:10.5pt/1.8 "Khmer OS Muol Light","Moul",serif; }
            @media screen { body { background:#e7ebf1; } .cs-page { box-sizing:border-box; width:297mm; min-height:210mm; margin:12px auto; padding:10mm; background:#fff; box-shadow:0 4px 18px #0002; } }
        `;
    }

    window.ClassStatsReport = Object.freeze({ compute, html, css, khmerClass, parseClass });
})();
