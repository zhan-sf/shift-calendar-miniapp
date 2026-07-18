import { normalizeSchedule } from "../../services/normalizer";
import { saveLastSchedule, uploadMonthlySchedule } from "../../services/storage";
import type { MappingConfig } from "../../types/schedule";
import { normalizeCellText } from "../../utils/encoding";

interface Option {
  value: number;
  label: string;
}

const columnName = (index: number): string => {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
};

Page({
  data: {
    rowOptions: [] as Option[],
    columnOptions: [] as Option[],
    nameColumnIndex: 0,
    dateRowIndex: 0,
    dateStartColumnIndex: 0,
    dataStartRowIndex: 0,
    previewRows: [] as Array<{ rowNumber: number; cells: Array<{ column: number; text: string }> }>,
  },

  onLoad() {
    const app = getApp<IAppOption>();
    const workbook = app.globalData.pendingWorkbook;
    const detection = app.globalData.pendingDetection;
    if (!workbook || !detection) {
      wx.showModal({
        title: "没有待确认的表格",
        content: "请返回首页重新选择 Excel。",
        showCancel: false,
        success: () => wx.navigateBack(),
      });
      return;
    }

    const sheet = workbook.sheets[detection.mapping.sheetIndex];
    const rowOptions = Array.from({ length: Math.min(sheet.rowCount, 80) }, (_, value) => ({
      value,
      label: `第 ${value + 1} 行`,
    }));
    const columnOptions = Array.from({ length: Math.min(sheet.columnCount, 60) }, (_, value) => ({
      value,
      label: `${columnName(value)} 列`,
    }));

    this.setData({
      rowOptions,
      columnOptions,
      nameColumnIndex: detection.mapping.nameColumn,
      dateRowIndex: detection.mapping.dateRow,
      dateStartColumnIndex: detection.mapping.dateStartColumn,
      dataStartRowIndex: detection.mapping.dataStartRow,
    });
    this.refreshPreview();
  },

  refreshPreview() {
    const workbook = getApp<IAppOption>().globalData.pendingWorkbook;
    const detection = getApp<IAppOption>().globalData.pendingDetection;
    if (!workbook || !detection) return;
    const sheet = workbook.sheets[detection.mapping.sheetIndex];
    const startRow = Math.max(0, this.data.dateRowIndex - 1);
    const startColumn = Math.max(0, Math.min(this.data.nameColumnIndex, this.data.dateStartColumnIndex) - 1);
    const previewRows = sheet.rows.slice(startRow, startRow + 8).map((row, offset) => ({
      rowNumber: startRow + offset + 1,
      cells: Array.from({ length: 10 }, (_, index) => ({
        column: startColumn + index,
        text: normalizeCellText(row[startColumn + index]).slice(0, 16),
      })),
    }));
    this.setData({ previewRows });
  },

  changeNameColumn(event: WechatMiniprogram.PickerChange) {
    this.setData({ nameColumnIndex: Number(event.detail.value) });
    this.refreshPreview();
  },

  changeDateRow(event: WechatMiniprogram.PickerChange) {
    this.setData({ dateRowIndex: Number(event.detail.value) });
    this.refreshPreview();
  },

  changeDateStartColumn(event: WechatMiniprogram.PickerChange) {
    this.setData({ dateStartColumnIndex: Number(event.detail.value) });
    this.refreshPreview();
  },

  changeDataStartRow(event: WechatMiniprogram.PickerChange) {
    this.setData({ dataStartRowIndex: Number(event.detail.value) });
    this.refreshPreview();
  },

  async confirmMapping() {
    const app = getApp<IAppOption>();
    const workbook = app.globalData.pendingWorkbook;
    const detection = app.globalData.pendingDetection;
    if (!workbook || !detection) return;

    const mapping: MappingConfig = {
      sheetIndex: detection.mapping.sheetIndex,
      nameColumn: this.data.columnOptions[this.data.nameColumnIndex].value,
      dateRow: this.data.rowOptions[this.data.dateRowIndex].value,
      dateStartColumn: this.data.columnOptions[this.data.dateStartColumnIndex].value,
      dataStartRow: this.data.rowOptions[this.data.dataStartRowIndex].value,
    };

    wx.showLoading({ title: "正在生成日历", mask: true });
    try {
      const schedule = normalizeSchedule(workbook, detection, mapping);
      app.globalData.currentSchedule = schedule;
      saveLastSchedule(schedule);
      try {
        schedule.cloudFileId = await uploadMonthlySchedule(schedule);
        saveLastSchedule(schedule);
        app.globalData.currentSchedule = schedule;
      } catch {
        wx.showToast({ title: "云备份失败，已保存本地", icon: "none" });
      }
      wx.reLaunch({ url: "/pages/calendar/index?fresh=1" });
    } catch (error) {
      wx.showModal({
        title: "仍然无法导入",
        content: error instanceof Error ? error.message : "请检查选择的位置",
        showCancel: false,
      });
    } finally {
      wx.hideLoading();
    }
  },
});
