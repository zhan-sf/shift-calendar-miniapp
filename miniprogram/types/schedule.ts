export type CellValue = string | number | boolean | Date | null;

export interface ParsedSheet {
  name: string;
  rows: CellValue[][];
  rowCount: number;
  columnCount: number;
}

export interface ParsedWorkbook {
  fileName: string;
  filePath: string;
  sheets: ParsedSheet[];
  selectedSheetIndex: number;
}

export interface MappingConfig {
  sheetIndex: number;
  nameColumn: number;
  dateRow: number;
  dateStartColumn: number;
  dataStartRow: number;
}

export interface DetectionResult {
  mapping: MappingConfig;
  confidence: number;
  warnings: string[];
  inferredYear: number;
  inferredMonth: number;
}

export interface ShiftStyle {
  name: string;
  styleIndex: number;
}

export interface EmployeeSchedule {
  id: string;
  name: string;
  shifts: Record<string, string>;
}

export interface ScheduleData {
  id: string;
  title: string;
  year: number;
  month: number;
  sourceFile: string;
  importedAt: number;
  updatedAt?: number;
  employees: EmployeeSchedule[];
  shiftStyles: ShiftStyle[];
  cloudFileId?: string;
  isDraft?: boolean;
  draftRules?: string;
}
