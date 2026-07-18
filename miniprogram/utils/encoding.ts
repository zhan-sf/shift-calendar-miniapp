// SheetJS 会按工作簿编码表还原单元格文本。这里不再引入 iconv-lite：
// 它依赖 Node.js Buffer，在微信小程序运行时会导致首页模块加载失败。
export const repairMojibake = (value: string): string => value;

export const normalizeCellText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  const text = String(value).replace(/\r\n/g, "\n").trim();
  return repairMojibake(text);
};
