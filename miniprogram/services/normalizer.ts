import type {
  DetectionResult,
  MappingConfig,
  ParsedWorkbook,
  ScheduleData,
  ShiftStyle,
} from "../types/schedule";
import { daysInMonth, toDateKey } from "../utils/date";
import { normalizeCellText } from "../utils/encoding";
import { shiftStyleIndex } from "../utils/shift-style";
import { getDateCandidate } from "./detector";

const buildDateColumns = (
  workbook: ParsedWorkbook,
  mapping: MappingConfig,
  year: number,
  month: number,
): Array<{ column: number; day: number }> => {
  const sheet = workbook.sheets[mapping.sheetIndex];
  const row = sheet.rows[mapping.dateRow] || [];
  const limit = daysInMonth(year, month);
  const result: Array<{ column: number; day: number }> = [];

  for (let column = mapping.dateStartColumn; column < row.length; column += 1) {
    const candidate = getDateCandidate(row[column]);
    if (!candidate) {
      if (result.length >= 7) break;
      continue;
    }

    let day = candidate.day;
    if (candidate.year && candidate.year < 1905 && result.length) {
      day = result[result.length - 1].day + 1;
    }
    if (day < 1 || day > limit) break;
    if (result.length && day <= result[result.length - 1].day) break;
    result.push({ column, day });
  }

  if (result.length < 5) {
    throw new Error("日期列不足，请返回并重新选择日期行和日期起始列");
  }
  return result;
};

export const normalizeSchedule = (
  workbook: ParsedWorkbook,
  detection: Pick<DetectionResult, "inferredYear" | "inferredMonth">,
  mapping: MappingConfig,
): ScheduleData => {
  const sheet = workbook.sheets[mapping.sheetIndex];
  const year = detection.inferredYear;
  const month = detection.inferredMonth;
  const dateColumns = buildDateColumns(workbook, mapping, year, month);
  const employees = [];
  const shiftSet = new Set<string>();
  let emptyRows = 0;

  for (let rowIndex = mapping.dataStartRow; rowIndex < sheet.rowCount; rowIndex += 1) {
    const row = sheet.rows[rowIndex] || [];
    const name = normalizeCellText(row[mapping.nameColumn]);
    const shifts: Record<string, string> = {};

    dateColumns.forEach(({ column, day }) => {
      const shift = normalizeCellText(row[column]);
      if (!shift) return;
      shifts[toDateKey(year, month, day)] = shift;
    });

    if (!name || Object.keys(shifts).length < 2) {
      emptyRows += 1;
      if (emptyRows >= 2 && employees.length) break;
      continue;
    }

    emptyRows = 0;
    Object.values(shifts).forEach((shift) => shiftSet.add(shift));
    employees.push({
      id: `${rowIndex}-${name}`,
      name,
      shifts,
    });
  }

  if (!employees.length) {
    throw new Error("没有识别到人员排班，请检查姓名列和数据起始行");
  }

  const shiftStyles: ShiftStyle[] = [...shiftSet].map((name) => ({
    name,
    styleIndex: shiftStyleIndex(name),
  }));

  return {
    id: `${Date.now()}`,
    title: `${year} 年 ${month} 月排班`,
    year,
    month,
    sourceFile: workbook.fileName,
    importedAt: Date.now(),
    employees,
    shiftStyles,
  };
};
