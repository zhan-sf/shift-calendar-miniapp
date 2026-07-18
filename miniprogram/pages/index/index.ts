import { detectWorkbookStructure } from "../../services/detector";
import { readWorkbook } from "../../services/excel-reader";
import { normalizeSchedule } from "../../services/normalizer";
import {
  loadLastSchedule,
  saveLastSchedule,
  uploadMonthlySchedule,
} from "../../services/storage";
import type { ScheduleData } from "../../types/schedule";

const formatImportTime = (timestamp: number): string => {
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
};

Page({
  data: {
    importing: false,
    lastSchedule: null as ScheduleData | null,
    lastImportedText: "",
  },

  onShow() {
    const schedule = loadLastSchedule();
    this.setData({
      lastSchedule: schedule,
      lastImportedText: schedule ? formatImportTime(schedule.importedAt) : "",
    });
  },

  chooseExcel() {
    wx.chooseMessageFile({
      count: 1,
      type: "file",
      extension: ["xlsx", "xls"],
      success: async (result) => {
        const file = result.tempFiles[0];
        if (!file) return;
        this.setData({ importing: true });
        wx.showLoading({ title: "正在识别表格", mask: true });

        try {
          const workbook = await readWorkbook(file.name, file.path);
          const detection = detectWorkbookStructure(workbook);
          const app = getApp<IAppOption>();
          app.globalData.pendingWorkbook = workbook;
          app.globalData.pendingDetection = detection;

          if (detection.confidence >= 0.72) {
            const schedule = normalizeSchedule(workbook, detection, detection.mapping);
            app.globalData.currentSchedule = schedule;
            saveLastSchedule(schedule);
            await this.backupToCloud(schedule);
            wx.reLaunch({ url: "/pages/calendar/index?fresh=1" });
          } else {
            wx.navigateTo({ url: "/pages/mapping/index" });
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "无法读取这个 Excel";
          wx.showModal({
            title: "导入失败",
            content: `${message}\n\n请确认文件没有加密，并优先使用 .xlsx 格式。`,
            showCancel: false,
          });
        } finally {
          wx.hideLoading();
          this.setData({ importing: false });
        }
      },
    });
  },

  async backupToCloud(schedule: ScheduleData) {
    try {
      schedule.cloudFileId = await uploadMonthlySchedule(schedule);
      saveLastSchedule(schedule);
      getApp<IAppOption>().globalData.currentSchedule = schedule;
    } catch {
      wx.showToast({ title: "云备份失败，已保存本地", icon: "none" });
    }
  },

  openLastSchedule() {
    const schedule = this.data.lastSchedule;
    if (!schedule) return;
    getApp<IAppOption>().globalData.currentSchedule = schedule;
    wx.reLaunch({ url: "/pages/calendar/index" });
  },

  openSmartDraft() {
    wx.navigateTo({ url: "/pages/smart-draft/index" });
  },
});
