const pad = (value: number): string => String(value).padStart(2, "0");

export const toDateKey = (year: number, month: number, day: number): string =>
  `${year}-${pad(month)}-${pad(day)}`;

export const daysInMonth = (year: number, month: number): number =>
  new Date(year, month, 0).getDate();

export const weekdayLabel = (date: Date): string =>
  ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][date.getDay()];

export const excelSerialToDate = (serial: number): Date | null => {
  if (!Number.isFinite(serial) || serial < 1) return null;
  const epoch = Date.UTC(1899, 11, 30);
  const date = new Date(epoch + Math.round(serial) * 86400000);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatMonth = (year: number, month: number): string =>
  `${year} 年 ${month} 月`;
