import {
  clearDraftSchedule,
  loadDraftSchedule,
  saveDraftSchedule,
  saveLastSchedule,
  uploadMonthlySchedule,
} from "../../services/storage";
import type { EmployeeSchedule, ScheduleData, ShiftStyle } from "../../types/schedule";
import { daysInMonth, formatMonth, toDateKey, weekdayLabel } from "../../utils/date";
import { shiftStyleIndex } from "../../utils/shift-style";

interface CalendarCell {
  key: string;
  day: number;
  shift: string;
  shiftClass: string;
  shiftOptionIndex: number;
  isToday: boolean;
  isSelected: boolean;
  isEmpty: boolean;
}

const EMPTY_SHIFT_LABEL = "清空班次";

const buildShiftStyles = (schedule: ScheduleData): ShiftStyle[] => {
  const names = new Set<string>();
  schedule.employees.forEach((employee) => {
    Object.values(employee.shifts).forEach((shift) => {
      if (shift) names.add(shift);
    });
  });
  return [...names].map((name) => ({
    name,
    styleIndex: shiftStyleIndex(name),
  }));
};

Page({
  data: {
    statusBarHeight: 20,
    schedule: null as ScheduleData | null,
    selectedEmployeeIndex: 0,
    selectedEmployee: null as EmployeeSchedule | null,
    employeeNames: [] as string[],
    monthTitle: "智能排班预览",
    monthNumber: "",
    yearText: "",
    sourceTitle: "",
    weekdays: ["日", "一", "二", "三", "四", "五", "六"],
    calendarCells: [] as CalendarCell[],
    calendarRowClass: "rows-5",
    shiftLegend: [] as ShiftStyle[],
    shiftOptions: [] as string[],
    selectedDateText: "",
    selectedShiftText: "",
    saving: false,
  },

  onLoad() {
    const windowInfo = wx.getWindowInfo();
    this.setData({ statusBarHeight: windowInfo.statusBarHeight || 20 });
    const app = getApp<IAppOption>();
    const draft = app.globalData.draftSchedule || loadDraftSchedule();
    this.applySchedule(draft);
  },

  applySchedule(
    schedule: ScheduleData | null,
    preferredEmployeeId?: string,
    preferredEmployeeName?: string,
  ) {
    if (!schedule) {
      this.setData({
        schedule: null,
        selectedEmployee: null,
        employeeNames: [],
        calendarCells: [],
        shiftLegend: [],
        shiftOptions: [],
      });
      return;
    }

    this.setData({
      schedule,
      employeeNames: schedule.employees.map((employee) => employee.name),
      monthTitle: formatMonth(schedule.year, schedule.month),
      monthNumber: `${schedule.month}月`,
      yearText: `${schedule.year}`,
      sourceTitle: schedule.sourceFile,
      shiftLegend: schedule.shiftStyles,
      shiftOptions: [EMPTY_SHIFT_LABEL, ...schedule.shiftStyles.map((style) => style.name)],
    });
    const employeeIndex = schedule.employees.findIndex(
      (employee) =>
        (preferredEmployeeId && employee.id === preferredEmployeeId) ||
        (preferredEmployeeName && employee.name === preferredEmployeeName),
    );
    this.updateEmployee(employeeIndex >= 0 ? employeeIndex : 0);
  },

  updateEmployee(index: number) {
    const schedule = this.data.schedule;
    const selectedEmployee = schedule?.employees[index];
    if (!schedule || !selectedEmployee) return;

    const firstWeekday = new Date(schedule.year, schedule.month - 1, 1).getDay();
    const totalDays = daysInMonth(schedule.year, schedule.month);
    const today = new Date();
    const todayIsInMonth =
      today.getFullYear() === schedule.year && today.getMonth() + 1 === schedule.month;
    const defaultDay = todayIsInMonth ? today.getDate() : 1;
    const cells: CalendarCell[] = [];

    for (let offset = 0; offset < firstWeekday; offset += 1) {
      cells.push({
        key: `empty-before-${offset}`,
        day: 0,
        shift: "",
        shiftClass: "",
        shiftOptionIndex: 0,
        isToday: false,
        isSelected: false,
        isEmpty: true,
      });
    }

    for (let day = 1; day <= totalDays; day += 1) {
      const key = toDateKey(schedule.year, schedule.month, day);
      const shift = selectedEmployee.shifts[key] || "";
      const shiftIndex = schedule.shiftStyles.findIndex((style) => style.name === shift);
      cells.push({
        key,
        day,
        shift,
        shiftClass: shift ? `has-shift shift-${shiftStyleIndex(shift)}` : "no-shift",
        shiftOptionIndex: shiftIndex >= 0 ? shiftIndex + 1 : 0,
        isToday: todayIsInMonth && today.getDate() === day,
        isSelected: day === defaultDay,
        isEmpty: false,
      });
    }

    while (cells.length % 7) {
      cells.push({
        key: `empty-after-${cells.length}`,
        day: 0,
        shift: "",
        shiftClass: "",
        shiftOptionIndex: 0,
        isToday: false,
        isSelected: false,
        isEmpty: true,
      });
    }

    const selectedKey = toDateKey(schedule.year, schedule.month, defaultDay);
    this.setData({
      selectedEmployeeIndex: index,
      selectedEmployee,
      calendarCells: cells,
      calendarRowClass: cells.length > 35 ? "rows-6" : "rows-5",
      selectedDateText: `${schedule.month}月${defaultDay}日 ${weekdayLabel(
        new Date(schedule.year, schedule.month - 1, defaultDay),
      )}`,
      selectedShiftText: selectedEmployee.shifts[selectedKey] || "暂无班次",
    });
  },

  changeEmployee(event: WechatMiniprogram.PickerChange) {
    this.updateEmployee(Number(event.detail.value));
  },

  showSelectedDay(key: string, day: number) {
    const schedule = this.data.schedule;
    const employee = this.data.selectedEmployee;
    if (!schedule || !employee || !day) return;
    this.setData({
      calendarCells: this.data.calendarCells.map((cell) => ({
        ...cell,
        isSelected: cell.key === key,
      })),
      selectedDateText: `${schedule.month}月${day}日 ${weekdayLabel(
        new Date(schedule.year, schedule.month - 1, day),
      )}`,
      selectedShiftText: employee.shifts[key] || "暂无班次",
    });
  },

  changeDayShift(event: WechatMiniprogram.PickerChange) {
    const key = String(event.currentTarget.dataset.key || "");
    const day = Number(event.currentTarget.dataset.day);
    const optionIndex = Number(event.detail.value);
    const shift = optionIndex === 0 ? "" : this.data.shiftOptions[optionIndex];
    if (!key || !day || shift === undefined) return;
    this.saveEditedShift(key, day, shift);
  },

  saveEditedShift(key: string, day: number, shift: string) {
    const schedule = this.data.schedule;
    const selectedEmployee = this.data.selectedEmployee;
    if (!schedule || !selectedEmployee) return;

    const employees = schedule.employees.map((employee) => {
      if (employee.id !== selectedEmployee.id) return employee;
      const shifts = { ...employee.shifts };
      if (shift) {
        shifts[key] = shift;
      } else {
        delete shifts[key];
      }
      return { ...employee, shifts };
    });
    const updated: ScheduleData = {
      ...schedule,
      employees,
      updatedAt: Date.now(),
    };
    updated.shiftStyles = buildShiftStyles(updated);
    saveDraftSchedule(updated);
    getApp<IAppOption>().globalData.draftSchedule = updated;
    this.applySchedule(updated, selectedEmployee.id, selectedEmployee.name);
    this.showSelectedDay(key, day);
  },

  async saveDraftAsCurrent() {
    const schedule = this.data.schedule;
    if (!schedule || this.data.saving) return;

    const saved: ScheduleData = {
      ...schedule,
      isDraft: false,
      importedAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.setData({ saving: true });
    wx.showLoading({ title: "正在保存排班", mask: true });
    try {
      saved.cloudFileId = await uploadMonthlySchedule(saved);
      saveLastSchedule(saved);
      const app = getApp<IAppOption>();
      app.globalData.currentSchedule = saved;
      app.globalData.draftSchedule = undefined;
      clearDraftSchedule();
      wx.showToast({ title: "排班已保存", icon: "success" });
      setTimeout(() => {
        wx.reLaunch({ url: "/pages/calendar/index?fresh=1" });
      }, 600);
    } catch (error) {
      console.error("保存智能排班失败", error);
      wx.showModal({
        title: "保存失败",
        content: "草稿仍保存在本机，首页数据没有变化。请稍后重试。",
        showCancel: false,
      });
    } finally {
      wx.hideLoading();
      this.setData({ saving: false });
    }
  },

  goBack() {
    wx.navigateBack();
  },
});
