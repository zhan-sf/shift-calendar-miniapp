import type {
  CellValue,
  DetectionResult,
  MappingConfig,
  ParsedSheet,
  ParsedWorkbook,
} from "../types/schedule";
import { excelSerialToDate } from "../utils/date";
import { normalizeCellText } from "../utils/encoding";

interface MonthHint {
  year: number;
  month: number;
}

interface DateCandidate {
  day: number;
  year?: number;
  month?: number;
}

const currentYear = new Date().getFullYear();

const parseTextDate = (text: string): DateCandidate | null => {
  const full = text.match(/(20\d{2})\s*[年./-]\s*(1[0-2]|\d)\s*[月./-]\s*(3[01]|[12]\d|\d)/);
  if (full) return { year: Number(full[1]), month: Number(full[2]), day: Number(full[3]) };

  const monthDay = text.match(/(1[0-2]|\d)\s*[月./-]\s*(3[01]|[12]\d|\d)\s*日?/);
  if (monthDay) return { month: Number(monthDay[1]), day: Number(monthDay[2]) };

  const day = text.match(/^(3[01]|[12]\d|\d)\s*[日号]?$/);
  return day ? { day: Number(day[1]) } : null;
};

const parseDateCandidate = (value: CellValue): DateCandidate | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // SheetJS 在部分时区会把 Excel 零点日期解析成前一天 23:59:xx。
    // 排班表日期不包含时间，向后平移 12 小时可稳定取到日历日期。
    const calendarDate = new Date(value.getTime() + 12 * 60 * 60 * 1000);
    return {
      year: calendarDate.getFullYear(),
      month: calendarDate.getMonth() + 1,
      day: calendarDate.getDate(),
    };
  }
  if (typeof value === "number") {
    if (Number.isInteger(value) && value >= 1 && value <= 31) return { day: value };
    const date = excelSerialToDate(value);
    if (date) return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
  }
  if (typeof value === "string") return parseTextDate(normalizeCellText(value));
  return null;
};

const inferMonth = (sheet: ParsedSheet): MonthHint => {
  const counts = new Map<string, number>();

  sheet.rows.slice(0, 20).forEach((row) => {
    row.forEach((value) => {
      const candidate = parseDateCandidate(value);
      if (candidate?.year && candidate.year >= 2000 && candidate.month) {
        const key = `${candidate.year}-${candidate.month}`;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      const text = normalizeCellText(value);
      const match = text.match(/(20\d{2})\s*[年./-]\s*(1[0-2]|\d)\s*月?/);
      if (match) {
        const key = `${match[1]}-${Number(match[2])}`;
        counts.set(key, (counts.get(key) || 0) + 3);
      }
    });
  });

  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (best) {
    const [year, month] = best[0].split("-").map(Number);
    return { year, month };
  }

  for (let rowIndex = 0; rowIndex < Math.min(sheet.rowCount, 12); rowIndex += 1) {
    const row = sheet.rows[rowIndex];
    for (let column = 0; column < row.length - 1; column += 1) {
      const year = Number(row[column]);
      if (year < 2000 || year > currentYear + 5) continue;
      for (let offset = 1; offset <= 4; offset += 1) {
        const month = Number(row[column + offset]);
        if (month >= 1 && month <= 12) return { year, month };
      }
    }
  }

  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
};

const scoreDateRow = (row: CellValue[]): { score: number; startColumn: number } => {
  let bestRun = 0;
  let bestStart = 0;
  let run = 0;
  let runStart = 0;
  let previousDay = 0;

  row.forEach((value, column) => {
    const candidate = parseDateCandidate(value);
    const isSequential =
      candidate && (!previousDay || candidate.day === previousDay + 1 || candidate.day === 1);
    if (candidate && (isSequential || run < 2)) {
      if (!run) runStart = column;
      run += 1;
      previousDay = candidate.day;
      if (run > bestRun) {
        bestRun = run;
        bestStart = runStart;
      }
    } else {
      run = 0;
      previousDay = 0;
    }
  });

  return { score: bestRun, startColumn: bestStart };
};

const detectDateRow = (sheet: ParsedSheet): { row: number; startColumn: number; score: number } => {
  let best = { row: 0, startColumn: 0, score: 0 };
  sheet.rows.slice(0, Math.min(sheet.rowCount, 40)).forEach((row, rowIndex) => {
    const result = scoreDateRow(row);
    if (result.score > best.score) best = { row: rowIndex, startColumn: result.startColumn, score: result.score };
  });
  return best;
};

const detectNameColumn = (
  sheet: ParsedSheet,
  dateRow: number,
  dateStartColumn: number,
): { column: number; headerMatched: boolean } => {
  const keywords = /姓名|名字|员工|人员|医生|护士/;
  for (let row = Math.max(0, dateRow - 3); row <= dateRow; row += 1) {
    for (let column = 0; column < dateStartColumn; column += 1) {
      if (keywords.test(normalizeCellText(sheet.rows[row]?.[column]))) {
        return { column, headerMatched: true };
      }
    }
  }

  let bestColumn = Math.max(0, dateStartColumn - 1);
  let bestScore = -Infinity;
  for (let column = 0; column < dateStartColumn; column += 1) {
    const values = sheet.rows
      .slice(dateRow + 1, dateRow + 35)
      .map((row) => normalizeCellText(row[column]))
      .filter(Boolean);
    if (!values.length) continue;
    const uniqueRatio = new Set(values).size / values.length;
    const idRatio = values.filter((value) => /^[a-z]{1,4}\d{3,}$/i.test(value)).length / values.length;
    const shortTextRatio = values.filter((value) => value.length >= 2 && value.length <= 12).length / values.length;
    const score = values.length + uniqueRatio * 8 + shortTextRatio * 6 - idRatio * 12;
    if (score > bestScore) {
      bestScore = score;
      bestColumn = column;
    }
  }
  return { column: bestColumn, headerMatched: false };
};

const detectDataStartRow = (
  sheet: ParsedSheet,
  dateRow: number,
  nameColumn: number,
  dateStartColumn: number,
): number => {
  for (let row = dateRow + 1; row < Math.min(sheet.rowCount, dateRow + 20); row += 1) {
    const name = normalizeCellText(sheet.rows[row]?.[nameColumn]);
    const shifts = sheet.rows[row]
      ?.slice(dateStartColumn, dateStartColumn + 31)
      .filter((value) => normalizeCellText(value)).length || 0;
    if (name && shifts >= 2) return row;
  }
  return dateRow + 1;
};

export const detectWorkbookStructure = (workbook: ParsedWorkbook): DetectionResult => {
  const sheet = workbook.sheets[workbook.selectedSheetIndex];
  const month = inferMonth(sheet);
  const date = detectDateRow(sheet);
  const name = detectNameColumn(sheet, date.row, date.startColumn);
  const dataStartRow = detectDataStartRow(sheet, date.row, name.column, date.startColumn);
  const warnings: string[] = [];

  if (date.score < 7) warnings.push("没有找到连续的日期表头");
  if (!name.headerMatched) warnings.push("姓名列由数据特征推测");
  if (dataStartRow === date.row + 1) warnings.push("人员数据默认从日期行下一行开始");

  const confidence = Math.min(
    0.98,
    (date.score >= 20 ? 0.55 : date.score >= 7 ? 0.4 : 0.2) +
      (name.headerMatched ? 0.28 : 0.14) +
      (month.year !== currentYear || month.month !== new Date().getMonth() + 1 ? 0.12 : 0.08),
  );

  const mapping: MappingConfig = {
    sheetIndex: workbook.selectedSheetIndex,
    nameColumn: name.column,
    dateRow: date.row,
    dateStartColumn: date.startColumn,
    dataStartRow,
  };

  return {
    mapping,
    confidence,
    warnings,
    inferredYear: month.year,
    inferredMonth: month.month,
  };
};

export const getDateCandidate = parseDateCandidate;
