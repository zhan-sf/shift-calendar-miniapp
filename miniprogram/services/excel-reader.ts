import * as XLSX from "../libs/xlsx.core.min";
import type { CellValue, ParsedSheet, ParsedWorkbook } from "../types/schedule";
import { repairMojibake } from "../utils/encoding";

const arrayBufferToBinary = (data: ArrayBuffer): string => {
  const bytes = new Uint8Array(data);
  const chunks: string[] = [];
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    let text = "";
    for (let index = 0; index < chunk.length; index += 1) {
      text += String.fromCharCode(chunk[index]);
    }
    chunks.push(text);
  }

  return chunks.join("");
};

const readFile = (filePath: string): Promise<string> =>
  new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath,
      success: (result) => {
        if (typeof result.data === "string") {
          resolve(result.data);
          return;
        }
        resolve(arrayBufferToBinary(result.data));
      },
      fail: reject,
    });
  });

const assertSpreadsheetSignature = (data: string): void => {
  const first = data.charCodeAt(0);
  const second = data.charCodeAt(1);
  const isZip = first === 0x50 && second === 0x4b;
  const isLegacyExcel =
    first === 0xd0 &&
    second === 0xcf &&
    data.charCodeAt(2) === 0x11 &&
    data.charCodeAt(3) === 0xe0;

  if (!isZip && !isLegacyExcel) {
    throw new Error("文件内容不是有效的 Excel，请重新从聊天中选择原始文件");
  }
};

const normalizeValue = (value: unknown): CellValue => {
  if (value instanceof Date || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") return repairMojibake(value);
  return null;
};

const parseSheet = (name: string, worksheet: XLSX.WorkSheet): ParsedSheet => {
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  });
  const rows = rawRows.map((row) => row.map(normalizeValue));
  const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return {
    name: repairMojibake(name),
    rows,
    rowCount: rows.length,
    columnCount,
  };
};

export const readWorkbook = async (
  fileName: string,
  filePath: string,
): Promise<ParsedWorkbook> => {
  const data = await readFile(filePath);
  assertSpreadsheetSignature(data);
  const workbook = XLSX.read(data, {
    type: "binary",
    cellDates: true,
    cellFormula: true,
    cellNF: true,
    dense: false,
  });

  const sheets = workbook.SheetNames.map((name) =>
    parseSheet(name, workbook.Sheets[name]),
  ).filter((sheet) => sheet.rowCount > 0 && sheet.columnCount > 0);

  if (!sheets.length) {
    throw new Error("Excel 中没有可读取的工作表");
  }

  const selectedSheetIndex = sheets.reduce(
    (bestIndex, sheet, index, all) =>
      sheet.rowCount * sheet.columnCount >
      all[bestIndex].rowCount * all[bestIndex].columnCount
        ? index
        : bestIndex,
    0,
  );

  return { fileName, filePath, sheets, selectedSheetIndex };
};
