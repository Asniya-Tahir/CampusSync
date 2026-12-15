export const TIME_SLOTS = [
  { index: 0, start: "9:00", end: "9:55", label: "9.00 - 9.55", kind: "period" },
  { index: 1, start: "9:55", end: "10:50", label: "9.55 - 10.50", kind: "period" },
  { index: 2, start: "10:50", end: "11:10", label: "10.50 - 11.10", kind: "break" },
  { index: 3, start: "11:10", end: "12:05", label: "11.10 - 12.05", kind: "period" },
  { index: 4, start: "12:05", end: "1:00", label: "12.05 - 1.00", kind: "period" },
  { index: 5, start: "1:00", end: "1:55", label: "1.00 - 1.55", kind: "break" },
  { index: 6, start: "1:55", end: "2:50", label: "1.55 - 2.50", kind: "period" },
  { index: 7, start: "2:50", end: "3:00", label: "2.50 - 3.00", kind: "break" },
  { index: 8, start: "3:00", end: "3.55", label: "3.00 - 3.55", kind: "period" },
  { index: 9, start: "3:55", end: "4:45", label: "3.55 - 4.45", kind: "period" },
];

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const TIMETABLE_DEPARTMENTS = [
  "Artificial Intelligence and Machine Learning (ML)",
  "Artificial Intelligence and Data Science (DS)",
  "Computer Science and Engineering (CSE)",
];

const slot = (colSpan, kind, code, title, extra = {}) => ({
  colSpan,
  kind, // "class" | "lab" | "break" | "activity"
  code,
  title,
  ...extra,
});

const cls = (code, extra = {}) => slot(extra.colSpan || 1, "class", code, extra.title || code, extra);
const lab = (colSpan, code, title, extra = {}) => slot(colSpan, "lab", code, title || code, extra);
const act = (colSpan, title, extra = {}) => slot(colSpan, "activity", extra.code || "", title, extra);
const tea = () => slot(1, "break", "", "Tea Break");
const lunch = () => slot(1, "break", "", "Lunch Break");
const leisure = () => slot(1, "break", "", "Leisure");

const course = (code, name, ltp, type, credits, faculty) => ({
  code,
  name,
  ltp,
  type,
  credits,
  faculty,
});

/* ------------------------------------------------------------------ */
/* Shared CSE Course Dictionaries (by Semester)                       */
/* ------------------------------------------------------------------ */

const CSE_SEM3_BASE_COURSES = [
  ["25MACC311", "Probability, Distributions and Statistics", "3:2:0", "ASC", 4],
  ["25CSIP320", "Object Oriented Programming with Java", "3:0:2", "IPCC", 4],
  ["25CSCC330", "Digital Design & Computer Organization", "4:0:0", "PCC", 4],
  ["25CSCC340", "Operating Systems", "3:0:0", "PCC", 3],
  ["25CSCC350", "Data Structure and Applications", "3:1:0", "PCC", 3],
  ["25CSCL360", "Data Structure Laboratory", "0:2:0", "PCCL", 1],
  ["25CSAE370", "Project Management (with GIT)", "0:2:0", "AEC", 1],
  ["25HUSE380", "Community Project (Project Based Learning / Societal Project)", "0:0:4", "SDC", 1],
  ["25HUNC391", "National Service Scheme", "0:0:2", "MC", 0],
  ["25MANC300", "Mathematics course for Lateral Entry Students", "2:0:0", "NCMC", 0],
  ["25ECSD040", "IIoT and Cloud Skill Lab", "0:0:2", "SEC", 1],
];

const withFaculty = (baseList, facultyMap) =>
  baseList.map(([code, name, ltp, type, credits]) =>
    course(code, name, ltp, type, credits, facultyMap[code] || "")
  );

const CSE_SEM5_BASE_COURSES = [
  ["BCS501", "Software Engineering & Project Management", "3:0:0", "HSMS", 3],
  ["BCS502", "Computer Networks", "3:0:2", "IPCC", 4],
  ["BCS503", "Theory of Computation", "3:2:0", "PCC", 4],
  ["BCSL504", "Web Technology Lab", "0:0:2", "PCCL", 1],
  ["BCS515B", "Artificial Intelligence", "3:0:0", "PEC", 3],
  ["BRMK557", "Research Methodology and IPR", "2:2:0", "AEC", 3],
  ["BCS508", "Environmental Studies", "2:0:0", "MC", 2],
  ["BCS586", "Mini Project", "0:0:4", "PROJ", 2],
  ["BNSK559", "National Service Scheme", "0:0:2", "MC", 0],
];

const CSE_SEM7_BASE_COURSES = [
  ["BCS701", "Internet of Things", "3:0:2:0", "IPCC", 4],
  ["BCS702", "Parallel Computing", "3:0:2:0", "IPCC", 4],
  ["BCS703", "Cryptography & Network Security", "4:0:0:0", "PCC", 4],
  ["BCS714B", "Natural Language Processing", "3:0:0:0", "PEC", 3],
  ["BCS714D", "Big Data Analytics", "3:0:0:0", "PEC", 3],
  ["BEC755A / BME755A", "E-Waste Management / Introduction to Non-traditional Machining", "3:0:0:0", "OEC", 3],
  ["BCS786", "Major Project Phase-II", "0:0:0:12", "PROJ", 6],
];

const satRow = (extra) => [
  act(2, "Regular Classes", { note: "#*" }),
  tea(),
  act(1, "Regular Classes", { note: "#*" }),
  act(1, "MMM", { note: "Mentor Mentee Meeting (*)" }),
  lunch(),
  ...extra,
];

/* ------------------------------------------------------------------ */
/* Complete Extracted Timetables (11 Independent Schedules)           */
/* ------------------------------------------------------------------ */

export const TIMETABLES = [
  /* ===================== 1. MACHINE LEARNING (AB03) ===================== */
  {
    id: "ml-sem5-ab03",
    department: "Artificial Intelligence and Machine Learning (ML)",
    departmentShort: "AI & ML",
    semester: "V",
    semesterLabel: "5th Sem",
    section: "Single Section",
    classroom: "AB03",
    roomsUsed: ["AB03"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Department of Artificial Intelligence and Machine Learning — Class Timetable (AB03)",
    courses: [
      course("BCS501", "Software Engineering & Project Management", "4:0:0", "PCC", 3, "Dr. Ganesha Prasad"),
      course("BCS502", "Computer Networks", "3:0:2", "IPCC", 4, "Ms. Ashwini K (B1 and B2: VS, MR)"),
      course("BCS503", "Theory of Computation", "3:2:0", "PCC", 4, "Ms. Megha Rani"),
      course("BAIL504", "Data Visualization Lab", "0:0:2", "PCCL", 1, "Dr. Ganesha Prasad (B1 and B2: MI, MR)"),
      course("BAI515E", "Exploratory Data Analysis", "3:0:0", "PEC", 3, "Dr. Mamatha I"),
      course("BAI586", "Mini Project", "0:0:4", "PROJ", 2, "Ms. Ashwini K"),
      course("BRMK557", "Research Methodology and IPR", "3:0:0", "AEC", 3, "Dr. Vandana Bhat"),
      course("BCS508", "Environmental Studies and E-waste Management", "2:0:0", "HSMS", 2, "Dr. Vighnesh Shenoy / Dr. Mamatha I"),
      course("BNSK559", "National Service Scheme (NSS)", "0:0:2", "MC", 0, "Dr. Ganesha Prasad"),
    ],
    days: {
      Monday: [cls("BCS501"), cls("BRMK557"), tea(), cls("BAI515E"), cls("BCS502"), lunch(), cls("BCS503"), leisure(), cls("BCS508"), cls("BCS508")],
      Tuesday: [act(2, "PLACEMENT TRAINING"), tea(), cls("BCS503"), cls("BAI515E"), lunch(), cls("BCS502"), leisure(), cls("BNSK559", { colSpan: 2 })],
      Wednesday: [lab(2, "BCS502", "BCS502 (B1 and B2)", { batchNote: "B1 and B2" }), tea(), cls("BCS502"), cls("BRMK557"), lunch(), cls("BCS503"), leisure(), cls("BCS501"), lab(1, "BAI586", "BAI586")],
      Thursday: [cls("BRMK557"), cls("BCS503"), tea(), lab(2, "BAIL504", "BAIL504 (B1 and B2)", { batchNote: "B1 and B2" }), lunch(), cls("BCS501"), leisure(), lab(2, "BAI586", "BAI586")],
      Friday: [cls("BAI515E"), act(1, "TUT", { note: "Tutorial" }), tea(), cls("BCS502"), cls("BCS501"), lunch(), cls("BCS503"), leisure(), act(2, "PLACEMENT TRAINING")],
      Saturday: [act(4, "*REGULAR CLASSES", { note: "Applicable on working Saturdays" }), act(1, "MMM", { note: "Mentor Mentee Meeting" }), lunch(), lab(4, "BAI586", "BAI586")],
    },
  },

  /* ===================== 2. DATA SCIENCE (A303) ===================== */
  {
    id: "ds-sem5-a-a303",
    department: "Artificial Intelligence and Data Science (DS)",
    departmentShort: "AI & DS",
    semester: "V",
    semesterLabel: "V (5th Sem)",
    section: "A",
    classroom: "A303",
    roomsUsed: ["A303", "F107", "F110", "F111"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Department of Artificial Intelligence and Data Science — Official Class Timetable (Time Table-DS-ODD-2.pdf)",
    courses: [
      course("BCS501", "Software Engineering & Project Management", "4:0:0", "PCC", 4, "Dr. Deepika B V"),
      course("BCS502", "Computer Networks", "3:1:2", "IPCC", 4, "Mr. Sarvesh S Rao (B1 & B2: SR, BJ, SL) · Lab: F107"),
      course("BCS503", "Theory of Computation", "3:2:0", "PCC", 4, "Dr. B Dinesh Rao"),
      course("BAIL504", "Data Visualization Lab", "0:0:2", "PCCL", 1, "Mr. Sunil S Haldankar (B1 & B2: SH, TH, BJ) · Lab: F107"),
      course("BAI515E", "Exploratory Data Analysis", "3:0:0", "PEC", 3, "Ms. Sthuthi Bhat"),
      course("BAD586", "Mini Project", "0:0:4", "PROJ", 2, "Ms. Tejaswini H"),
      course("BRMK557", "Research Methodology and IPR", "3:0:0", "AEC", 3, "Mr. Balachandra Jogi"),
      course("BCS508", "Environmental Studies and E-waste Management", "2:0:0", "HSMS", 2, "Mr. Sunil S Haldankar"),
      course("BNSK559", "National Service Scheme (NSS)", "0:0:2", "MC", 0, "Mr. Balachandra Jogi"),
      course("PLACEMENT TRAINING", "Placement Training", "—", "TRG", 0, "B1: F110, B2: F111"),
    ],
    days: {
      Monday: [cls("BCS503", { colSpan: 2 }), tea(), act(2, "PLACEMENT TRAINING", { room: "F110 / F111", batchNote: "B1: F110, B2: F111" }), lunch(), cls("BAI515E"), leisure(), cls("BCS501"), act(1, "TUTORIAL")],
      Tuesday: [cls("BCS508"), cls("BCS502"), tea(), cls("BRMK557"), cls("BCS501"), lunch(), cls("BAI515E"), leisure(), cls("BNSK559", { colSpan: 2 })],
      Wednesday: [act(2, "PLACEMENT TRAINING", { room: "F110 / F111", batchNote: "B1: F110, B2: F111" }), tea(), cls("BCS502"), cls("BCS501"), lunch(), lab(3, "BAIL504", "BAIL504 LAB (B1&B2)", { room: "F107", batchNote: "B1 & B2" }), lab(1, "BAD586", "BAD586")],
      Thursday: [cls("BCS501"), cls("BAI515E"), tea(), cls("BCS502"), cls("BRMK557"), lunch(), cls("BCS503", { colSpan: 3 }), cls("BCS508")],
      Friday: [cls("BCS502"), cls("BRMK557"), tea(), lab(2, "BCS502", "BCS502 LAB (B1&B2)", { room: "F107", batchNote: "B1 & B2" }), lunch(), act(4, "VALUE ADDED COURSE/ACTIVITIES")],
      Saturday: [act(2, "REGULAR CLASSES*", { note: "Working Saturdays" }), tea(), act(1, "REGULAR CLASSES*"), act(1, "MMM", { note: "Mentor Mentee Meeting" }), lunch(), lab(4, "BAD586", "BAD586")],
    },
  },

  /* ===================== 3. CSE SEM III - SEC A (A201) ===================== */
  {
    id: "cse-sem3-a-a201",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "III",
    semesterLabel: "Semester III",
    section: "A",
    classroom: "A201",
    roomsUsed: ["A201", "F103", "B203", "F109", "F106"],
    scheme: "2025",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 1)",
    courses: withFaculty(CSE_SEM3_BASE_COURSES, {
      "25MACC311": "L: Ms. Bhagyalaxmi",
      "25CSIP320": "L: Mr. Raghavendra Hegde; P: (A1: RH & SK | A2: RH & SK)",
      "25CSCC330": "L: Mr. Deepak Rao M",
      "25CSCC340": "L: Ms. R Soundharya",
      "25CSCC350": "L: Ms. Sahana",
      "25CSCL360": "P: (A1: SK & PM | A2: SK & PN)",
      "25CSAE370": "P: (A1: RGS & AKP | A2: RGS & AKP)",
      "25HUSE380": "P: Ms. Sahana",
      "25HUNC391": "Ms. Babitha Poojary",
      "25MANC300": "L: Dr. Lolita Priya Castelino",
      "25ECSD040": "P: A1: Ms. Reshma | A2: Ms. Mahadevi",
    }),
    days: {
      Monday: [cls("25CSCC340"), cls("25CSIP320"), tea(), act(2, "Placement Training Lab"), lunch(), cls("25MACC311"), leisure(), lab(2, "25CSIP320 / 25ECSD040", "25CSIP320 Lab (A1) (F103) / 25ECSD040 (A2) (B203)", { room: "F103 / B203" })],
      Tuesday: [cls("25CSCC330"), cls("25CSCC350"), tea(), lab(2, "25CSCL360 / 25CSAE370", "25CSCL360 (A1) (F109) / 25CSAE370 (A2) (F106)", { room: "F109 / F106" }), lunch(), cls("25MACC311"), leisure(), cls("25HUNC391 / 25MANC300", { colSpan: 2 })],
      Wednesday: [lab(2, "25ECSD040 / 25CSIP320", "25ECSD040 (A1) (B203) / 25CSIP320 Lab (A2) (F103)", { room: "B203 / F103" }), tea(), cls("25MACC311"), cls("25CSIP320"), lunch(), cls("25CSCC330"), leisure(), act(2, "Placement Training Lab")],
      Thursday: [cls("25MACC311"), cls("25CSCC350"), tea(), lab(2, "25CSAE370 / 25CSCL360", "25CSAE370 (A1) (F106) / 25CSCL360 (A2) (F109)", { room: "F106 / F109" }), lunch(), cls("25CSCC330"), leisure(), cls("25CSCC340"), act(1, "TUTORIAL")],
      Friday: [cls("25CSCC350"), cls("25CSIP320"), tea(), cls("25MACC311"), cls("25CSCC340"), lunch(), cls("25CSCC330"), leisure(), cls("25CSCC350"), act(1, "TUTORIAL")],
      Saturday: satRow([lab(4, "25HUSE380", "25HUSE380")]),
    },
  },

  /* ===================== 4. CSE SEM III - SEC B (A202) ===================== */
  {
    id: "cse-sem3-b-a202",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "III",
    semesterLabel: "Semester III",
    section: "B",
    classroom: "A202",
    roomsUsed: ["A202", "F103", "B203", "F109", "F106"],
    scheme: "2025",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 2)",
    courses: withFaculty(CSE_SEM3_BASE_COURSES, {
      "25MACC311": "L: Ms. Kavyalaxmi Upadhyaya",
      "25CSIP320": "L: Ms. Sahana; P: (B1: AT & SS | B2: AT & SS)",
      "25CSCC330": "L: Mr. Deepak Rao M",
      "25CSCC340": "L: Ms. Mahadevi",
      "25CSCC350": "L: Ms. Savitha A Shenoy",
      "25CSCL360": "P: (B1: SS & PN | B2: SS & RH)",
      "25CSAE370": "P: (B1: AKP & RJ | B2: AKP & SNH)",
      "25HUSE380": "P: Ms. Savitha Shenoy",
      "25HUNC391": "Ms. Babitha Poojary",
      "25MANC300": "L: Dr. Lolita Priya Castelino",
      "25ECSD040": "P: B1: Mr. Raghavendra Hegde | B2: Ms. Jovita Relasha Lewis",
    }),
    days: {
      Monday: [lab(2, "25CSIP320 / 25ECSD040", "25CSIP320 Lab (B1) (F103) / 25ECSD040 (B2) (B203)", { room: "F103 / B203" }), tea(), cls("25CSCC330"), cls("25MACC311"), lunch(), cls("25CSIP320"), leisure(), cls("25CSCC350"), act(1, "TUTORIAL")],
      Tuesday: [act(2, "Placement Training Lab"), tea(), cls("25CSCC340"), cls("25CSCC350"), lunch(), cls("25MACC311"), leisure(), cls("25HUNC391 / 25MANC300", { colSpan: 2 })],
      Wednesday: [cls("25CSCC340"), cls("25CSCC330"), tea(), cls("25CSCC350"), cls("25CSIP320"), lunch(), cls("25MACC311"), leisure(), lab(2, "25CSCL360 / 25CSAE370", "25CSCL360 (B1) (F109) / 25CSAE370 (B2) (F106)", { room: "F109 / F106" })],
      Thursday: [cls("25MACC311"), cls("25CSCC350"), tea(), lab(2, "25ECSD040 / 25CSIP320", "25ECSD040 (B1) (B203) / 25CSIP320 Lab (B2) (F103)", { room: "B203 / F103" }), lunch(), cls("25CSIP320"), leisure(), cls("25CSCC330"), act(1, "TUTORIAL")],
      Friday: [cls("25MACC311"), cls("25CSCC330"), tea(), act(2, "Placement Training Lab"), lunch(), cls("25CSCC340"), leisure(), lab(2, "25CSAE370 / 25CSCL360", "25CSAE370 (B1) (F106) / 25CSCL360 (B2) (F109)", { room: "F106 / F109" })],
      Saturday: satRow([lab(4, "25HUSE380", "25HUSE380")]),
    },
  },

  /* ===================== 5. CSE SEM III - SEC C (A207) ===================== */
  {
    id: "cse-sem3-c-a207",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "III",
    semesterLabel: "Semester III",
    section: "C",
    classroom: "A207",
    roomsUsed: ["A207", "F109", "F106", "AB04", "B203", "F103"],
    scheme: "2025",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 3)",
    courses: withFaculty(CSE_SEM3_BASE_COURSES, {
      "25MACC311": "L: Ms. Reshma Nayak",
      "25CSIP320": "L: Ms. Ashwitha C Thomas; P: (C1: AT & MD | C2: AT & RH)",
      "25CSCC330": "L: Ms. Babitha Poojary",
      "25CSCC340": "L: Ms. Ranjani",
      "25CSCC350": "L: Ms. Reshma",
      "25CSCL360": "P: (C1: PN & RN | C2: PN & RA)",
      "25CSAE370": "P: (C1: RS & YAS | C2: RS & BB)",
      "25HUSE380": "P: Ms. Sowmya NH",
      "25HUNC391": "Ms. Babitha Poojary",
      "25MANC300": "L: Dr. Lolita Priya Castelino",
      "25ECSD040": "P: C1: Mr. Raghavendra Joshi | C2: Dr. Surajit Deb Berma",
    }),
    days: {
      Monday: [cls("25CSCC330"), cls("25CSCC340"), tea(), cls("25CSCC350"), cls("25MACC311"), lunch(), cls("25CSIP320"), leisure(), lab(2, "25CSAE370 / 25CSCL360", "25CSAE370 (C1) (F106) / 25CSCL360 (C2) (F109)", { room: "F106 / F109" })],
      Tuesday: [lab(2, "25CSCL360 / 25CSAE370", "25CSCL360 (C1) (F109) / 25CSAE370 (C2) (F106)", { room: "F109 / F106" }), tea(), cls("25MACC311"), cls("25CSCC350"), lunch(), cls("25CSCC330"), leisure(), cls("25HUNC391 / 25MANC300", { colSpan: 2 })],
      Wednesday: [cls("25MACC311"), cls("25CSIP320"), tea(), lab(2, "25CSIP320 / 25ECSD040", "25CSIP320 Lab (C1) (AB04) / 25ECSD040 (C2) (B203)", { room: "AB04 / B203" }), lunch(), cls("25CSCC330"), leisure(), cls("25CSCC350"), cls("25CSCC340")],
      Thursday: [cls("25CSIP320"), cls("25CSCC330"), tea(), act(2, "Placement Training Lab"), lunch(), cls("25MACC311"), leisure(), cls("25CSCC350"), act(1, "TUTORIAL")],
      Friday: [act(2, "Placement Training Lab"), tea(), lab(2, "25ECSD040 / 25CSIP320", "25ECSD040 (C1) (B203) / 25CSIP320 Lab (C2) (F103)", { room: "B203 / F103" }), lunch(), cls("25CSCC340"), leisure(), cls("25MACC311"), act(1, "TUTORIAL")],
      Saturday: satRow([lab(4, "25HUSE380", "25HUSE380")]),
    },
  },

  /* ===================== 6. CSE SEM V - SEC A (A302) ===================== */
  {
    id: "cse-sem5-a-a302",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "V",
    semesterLabel: "Semester V",
    section: "A",
    classroom: "A302",
    roomsUsed: ["A302", "F107", "F103"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 4)",
    courses: withFaculty(CSE_SEM5_BASE_COURSES, {
      BCS501: "L: Ms. Ashwitha C Thomas",
      BCS502: "L: Dr. Soumya J Bhat; P: (Ms. Rukmini B Bhat | RN | SNH)",
      BCS503: "L: Ms. Reshma",
      BCSL504: "P: (Ms. Mahadevi | SDB | RMS)",
      BCS515B: "L: Ms. Ashritha KP",
      BRMK557: "L: Dr. Sadananda L",
      BCS508: "L: Ms. Reshma",
      BCS586: "L: Ms. Rukmini B Bhat",
      BNSK559: "Ms. Reshma",
    }),
    days: {
      Monday: [act(2, "Placement Training Lab"), tea(), cls("BCS501"), cls("BCS515B"), lunch(), cls("BCS503"), leisure(), lab(2, "BCS586", "BCS586")],
      Tuesday: [cls("BCS515B"), cls("BCS508"), tea(), cls("BCS502"), cls("BCS501"), lunch(), cls("BCS503"), leisure(), cls("BNSK559", { colSpan: 2 })],
      Wednesday: [cls("BCS502"), cls("BCS515B"), tea(), cls("BCS503"), cls("BRMK557"), lunch(), lab(3, "BCS586", "BCS586"), act(1, "TUTORIAL")],
      Thursday: [cls("BRMK557"), cls("BCS502"), tea(), act(2, "Placement Training Lab"), lunch(), cls("BCS503"), leisure(), lab(2, "BCS502", "BCS502 Lab (F107)", { room: "F107" })],
      Friday: [lab(2, "BCSL504", "BCSL504 Lab (F103)", { room: "F103" }), tea(), cls("BCS502"), cls("BCS503"), lunch(), cls("BRMK557"), leisure(), cls("BCS501"), cls("BCS508")],
      Saturday: satRow([act(4, "VALUE-ADDED COURSES/ACTIVITIES")]),
    },
  },

  /* ===================== 7. CSE SEM V - SEC B (Multi-Room) ===================== */
  {
    id: "cse-sem5-b-multi",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "V",
    semesterLabel: "Semester V",
    section: "B",
    classroom: "Multi-Room (A201–A304)",
    roomsUsed: ["A201", "A202", "A203", "A204", "A304", "F103", "F107"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 5 — Per-period room mapping)",
    courses: withFaculty(CSE_SEM5_BASE_COURSES, {
      BCS501: "L: Ms. Ranjani",
      BCS502: "L: Ms. Rukmini Bhat B; P: (RB | SNH | SJB)",
      BCS503: "L: Ms. Sowmya NH",
      BCSL504: "P: (Ms. Preethi M | RMS | MD)",
      BCS515B: "L: Ms. Savitha A Shenoy",
      BRMK557: "L: Dr. Surajit Deb Berma",
      BCS508: "L: Ms. R. Soundharya",
      BCS586: "L: Ms. Rukmini B Bhat",
      BNSK559: "Ms. Reshma",
    }),
    days: {
      Monday: [cls("BRMK557", { room: "A202" }), cls("BCS503", { room: "A202" }), tea(), cls("BCS501", { room: "A201" }), cls("BCS502", { room: "A201" }), lunch(), cls("BCS508", { room: "A204" }), leisure(), lab(2, "BCS586", "BCS586 (A204)", { room: "A204" })],
      Tuesday: [cls("BCS502", { room: "A202" }), cls("BCS515B", { room: "A202" }), tea(), act(2, "Placement Training Lab"), lunch(), cls("BCS503", { room: "A203" }), leisure(), cls("BNSK559", { colSpan: 2, room: "A203" })],
      Wednesday: [cls("BCS502", { room: "A201" }), cls("BCS515B", { room: "A201" }), tea(), cls("BCS501", { room: "A204" }), cls("BCS503", { room: "A204" }), lunch(), cls("BRMK557", { room: "A203" }), leisure(), lab(2, "BCS586", "BCS586 (A203)", { room: "A203" })],
      Thursday: [cls("BRMK557", { room: "A304" }), cls("BCS508", { room: "A304" }), tea(), cls("BCS502", { room: "A201" }), cls("BCS503", { room: "A201" }), lunch(), cls("BCS501", { room: "A204" }), leisure(), lab(2, "BCSL504", "BCSL504 (F103)", { room: "F103" })],
      Friday: [act(2, "Placement Training Lab"), tea(), cls("BCS515B", { room: "A202" }), cls("BCS503", { room: "A202" }), lunch(), lab(3, "BCS502", "BCS502 Lab (F107)", { room: "F107" }), act(1, "TUTORIAL")],
      Saturday: satRow([act(4, "VALUE-ADDED COURSES/ACTIVITIES")]),
    },
  },

  /* ===================== 8. CSE SEM V - SEC C (Multi-Room) ===================== */
  {
    id: "cse-sem5-c-multi",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "V",
    semesterLabel: "Semester V",
    section: "C",
    classroom: "Multi-Room (A203–AB02)",
    roomsUsed: ["A203", "A206", "A207", "A302", "AB02", "F103", "F107"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 6 — Per-period room mapping)",
    courses: withFaculty(CSE_SEM5_BASE_COURSES, {
      BCS501: "L: Ms. M S Rajeshwari",
      BCS502: "L: Ms. Yashaswini A S; P: (YAS | RB | SL)",
      BCS503: "L: Ms. Preethi M",
      BCSL504: "P: (Ms. R. Soundharya | AT | YAS)",
      BCS515B: "L: Dr. Sadananda L",
      BRMK557: "L: Ms. Mahadevi",
      BCS508: "L: Ms. Yashaswini A S",
      BCS586: "L: Ms. Rukmini B Bhat",
      BNSK559: "Ms. Reshma",
    }),
    days: {
      Monday: [cls("BCS502", { room: "A302" }), cls("BRMK557", { room: "A302" }), tea(), cls("BCS515B", { room: "A203" }), cls("BCS501", { room: "A203" }), lunch(), cls("BCS503", { room: "A206" }), leisure(), lab(2, "BCS586", "BCS586")],
      Tuesday: [cls("BCS501", { room: "A207" }), cls("BCS503", { room: "A207" }), tea(), lab(2, "BCS502", "BCS502 Lab (F107)", { room: "F107" }), lunch(), cls("BRMK557", { room: "A206" }), leisure(), cls("BNSK559", { colSpan: 2, room: "A206" })],
      Wednesday: [cls("BCS503", { room: "A206" }), cls("BCS515B", { room: "A206" }), tea(), act(2, "Placement Training Lab"), lunch(), cls("BCS502", { room: "A206" }), leisure(), lab(2, "BCSL504", "BCSL504 (F103)", { room: "F103" })],
      Thursday: [cls("BRMK557", { room: "AB02" }), cls("BCS503", { room: "AB02" }), tea(), cls("BCS502", { room: "A207" }), cls("BCS501", { room: "A207" }), lunch(), cls("BCS508", { room: "A302" }), leisure(), lab(2, "BCS586", "BCS586 (AB02)", { room: "AB02" })],
      Friday: [cls("BCS515B", { room: "A207" }), cls("BCS508", { room: "A207" }), tea(), act(2, "Placement Training Lab"), lunch(), cls("BCS502", { room: "A206" }), leisure(), cls("BCS503", { room: "A206" }), act(1, "TUTORIAL")],
      Saturday: satRow([act(4, "VALUE-ADDED COURSES/ACTIVITIES")]),
    },
  },

  /* ===================== 9. CSE SEM VII - SEC A (A203) ===================== */
  {
    id: "cse-sem7-a-a203",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "VII",
    semesterLabel: "Semester VII",
    section: "A",
    classroom: "A203",
    roomsUsed: ["A203", "A204", "A206", "A307", "A309", "C201"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 7)",
    courses: withFaculty(CSE_SEM7_BASE_COURSES, {
      BCS701: "L: Mr. Raghavendra Joshi, P: (A1: RJ & MD | A2: RJ & RH)",
      BCS702: "L: Mr. Raghavendra G S, P: (A1: RGS & MD | A2: RGS & SL)",
      BCS703: "L: Ms. Pallavi Nayak",
      BCS714B: "L: Ms. Ashritha K P",
      BCS714D: "L: Ms. Rukmini Bhat B. / M S Rajeshwari",
      "BEC755A / BME755A": "L: Ms. Jovita Relasha Lewis, Mr. Sachin Prabhu, Dr. Puneeth Bekal / Mr. Bharath Bhat",
      BCS786: "L: Ms. Rukmini Bhat B.",
    }),
    days: {
      Monday: [cls("BCS703"), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), tea(), lab(2, "BCS702 / BCS701", "BCS702 (A1 - A307) / BCS701 (A2 - A309)", { room: "A307 / A309" }), lunch(), lab(4, "BCS786", "BCS786")],
      Tuesday: [cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), cls("BCS702"), tea(), cls("BCS701"), act(1, "TUTORIAL"), lunch(), lab(4, "BCS786", "BCS786")],
      Wednesday: [cls("BCS703"), cls("BCS702"), tea(), cls("BCS701"), cls("BCS703"), lunch(), act(1, "TUTORIAL"), leisure(), lab(2, "BCS701 / BCS702", "BCS701 (A1 - A309) / BCS702 (A2 - A307)", { room: "A309 / A307" })],
      Thursday: [cls("BCS701"), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), tea(), cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), act(1, "TUTORIAL"), lunch(), act(4, "VALUE-ADDED COURSES/ACTIVITIES")],
      Friday: [cls("BCS703"), cls("BCS702"), tea(), cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), lunch(), lab(4, "BCS786", "BCS786")],
      Saturday: satRow([act(4, "Regular Classes", { note: "#*" })]),
    },
  },

  /* ===================== 10. CSE SEM VII - SEC B (A204) ===================== */
  {
    id: "cse-sem7-b-a204",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "VII",
    semesterLabel: "Semester VII",
    section: "B",
    classroom: "A204",
    roomsUsed: ["A204", "A203", "A206", "A309", "A307", "C201"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 8)",
    courses: withFaculty(CSE_SEM7_BASE_COURSES, {
      BCS701: "L: Ms. Babitha Poojary, P: (B1: BB & AKP | B2: BB & JL)",
      BCS702: "L: Mr. Deepak Rao M, P: (B1: DR & RB | B2: DR & RGS)",
      BCS703: "L: Ms. Sowmya N H",
      BCS714B: "L: Ms. Ashritha KP",
      BCS714D: "L: Ms. Rukmini Bhat B. / M S Rajeshwari",
      "BEC755A / BME755A": "L: Ms. Jovita Relasha Lewis, Mr. Sachin Prabhu, Dr. Puneeth Bekal / Mr. Bharath Bhat",
      BCS786: "L: Ms. Rukmini Bhat B",
    }),
    days: {
      Monday: [cls("BCS702"), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), tea(), cls("BCS701"), cls("BCS703"), lunch(), lab(3, "BCS701 / BCS702", "BCS701 (B1 - A309) / BCS702 (B2 - A307)", { room: "A309 / A307" }), act(1, "TUTORIAL")],
      Tuesday: [cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), cls("BCS703"), tea(), cls("BCS702"), act(1, "TUTORIAL"), lunch(), lab(4, "BCS786", "BCS786")],
      Wednesday: [cls("BCS701"), cls("BCS703"), tea(), lab(2, "BCS702 / BCS701", "BCS702 (B1 - A307) / BCS701 (B2 - A309)", { room: "A307 / A309" }), lunch(), lab(4, "BCS786", "BCS786")],
      Thursday: [cls("BCS702"), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), tea(), cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), act(1, "TUTORIAL"), lunch(), act(4, "VALUE ADDED COURSE/ ACTIVITIES")],
      Friday: [cls("BCS703"), cls("BCS701"), tea(), cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), lunch(), lab(4, "BCS786", "BCS786")],
      Saturday: satRow([act(4, "Regular Classes", { note: "#*" })]),
    },
  },

  /* ===================== 11. CSE SEM VII - SEC C (A206) ===================== */
  {
    id: "cse-sem7-c-a206",
    department: "Computer Science and Engineering (CSE)",
    departmentShort: "CSE",
    semester: "VII",
    semesterLabel: "Semester VII",
    section: "C",
    classroom: "A206",
    roomsUsed: ["A206", "A203", "A204", "A309", "A307", "C201"],
    scheme: "2022",
    academicYear: "2026-27",
    sourceLabel: "Class Time Table - CSE 2026-27.pdf (Page 9)",
    courses: withFaculty(CSE_SEM7_BASE_COURSES, {
      BCS701: "L: Ms. Raghavendra Joshi, P: (C1: RMS & RJ | C2: RMS & BB)",
      BCS702: "L: Ms. R Soundharya, P: (C1: RS & RGS | C2: RS & RN)",
      BCS703: "L: Ms. Yashaswini A S",
      BCS714B: "L: Ms. Ashritha K P",
      BCS714D: "L: Ms. Rukmini Bhat B. / M S Rajeshwari",
      "BEC755A / BME755A": "L: Ms. Jovita Relasha Lewis, Mr. Sachin Prabhu, Dr. Puneeth Bekal / Mr. Bharath Bhat",
      BCS786: "L: Ms. Rukmini Bhat B",
    }),
    days: {
      Monday: [cls("BCS701"), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), tea(), cls("BCS703"), act(1, "TUTORIAL"), lunch(), lab(4, "BCS786", "BCS786")],
      Tuesday: [cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), cls("BCS703"), tea(), cls("BCS702"), act(1, "TUTORIAL"), lunch(), lab(4, "BCS786", "BCS786")],
      Wednesday: [lab(2, "BCS701 / BCS702", "BCS701 (C1 - A309) / BCS702 (C2 - A307)", { room: "A309 / A307" }), tea(), cls("BCS703"), cls("BCS702"), lunch(), lab(4, "BCS786", "BCS786")],
      Thursday: [cls("BCS703"), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), tea(), cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), cls("BCS701"), lunch(), act(4, "VALUE-ADDED COURSES/ACTIVITIES")],
      Friday: [cls("BCS701"), cls("BCS702"), tea(), cls("BEC755A / BME755A", { title: "BEC755A / BME755A (C201)", room: "C201" }), cls("BCS714B / BCS714D", { title: "BCS714B (A206) / BCS714D (A203, A204)", room: "A206 / A203, A204" }), lunch(), lab(3, "BCS702 / BCS701", "BCS702 (C1 - A307) / BCS701 (C2 - A309)", { room: "A307 / A309" }), act(1, "TUTORIAL")],
      Saturday: satRow([act(4, "Regular Classes", { note: "#*" })]),
    },
  },
];

export function resolveCourseDetails(schedule, code = "") {
  if (!code) return null;
  const courseMap = new Map(schedule.courses.map((c) => [c.code, c]));
  if (courseMap.has(code)) return courseMap.get(code);
  const parts = code.split("/").map((p) => p.trim()).filter(Boolean);
  const matched = parts.map((p) => courseMap.get(p)).filter(Boolean);
  if (matched.length === 0) return null;
  return {
    code,
    name: matched.map((m) => m.name).join(" / "),
    faculty: matched.map((m) => m.faculty).filter(Boolean).join(" | "),
  };
}

export function getDayTimeline(schedule, day) {
  const cells = schedule.days[day] || [];
  let cursor = 0;
  return cells.map((cell, idx) => {
    const startSlot = TIME_SLOTS[cursor];
    const endSlot = TIME_SLOTS[cursor + cell.colSpan - 1];
    cursor += cell.colSpan;
    const courseInfo = resolveCourseDetails(schedule, cell.code);
    return {
      ...cell,
      key: `${day}-${idx}`,
      startTime: startSlot?.start || "",
      endTime: endSlot?.end || "",
      timeRange: startSlot && endSlot ? `${startSlot.start} - ${endSlot.end}` : "",
      subjectName: cell.kind === "break" ? "" : courseInfo?.name || cell.title,
      faculty: courseInfo?.faculty || "",
    };
  });
}
