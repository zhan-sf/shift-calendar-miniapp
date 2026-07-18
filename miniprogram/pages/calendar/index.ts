import {
  downloadCloudSchedules,
  loadCalendarPreference,
  loadDraftSchedule,
  loadLastSchedule,
  loadScheduleHistory,
  mergeScheduleHistory,
  saveCalendarPreference,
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
  styleIndex: number;
  isToday: boolean;
  isSelected: boolean;
  isEmpty: boolean;
}

let pageQuery: Record<string, string> = {};
let freshToastShown = false;
let adminTapCount = 0;
let adminTapTimer: ReturnType<typeof setTimeout> | undefined;
let editTapCount = 0;
let editTapTimer: ReturnType<typeof setTimeout> | undefined;

const sharedEmployeeName = (): string => {
  try {
    return decodeURIComponent(pageQuery.employee || "");
  } catch {
    return pageQuery.employee || "";
  }
};

const findSharedSchedule = (history: ScheduleData[]): ScheduleData | undefined => {
  const year = Number(pageQuery.year);
  const month = Number(pageQuery.month);
  if (!year || !month) return undefined;
  return history.find((item) => item.year === year && item.month === month);
};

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
    scheduleHistory: [] as ScheduleData[],
    monthLabels: [] as string[],
    selectedMonthIndex: 0,
    selectedEmployeeIndex: 0,
    selectedEmployee: null as EmployeeSchedule | null,
    employeeNames: [] as string[],
    monthTitle: "排班日历",
    monthNumber: "",
    yearText: "",
    sourceTitle: "",
    assignedDays: 0,
    weekdays: ["日", "一", "二", "三", "四", "五", "六"],
    calendarCells: [] as CalendarCell[],
    calendarRowClass: "rows-5",
    shiftLegend: [] as ShiftStyle[],
    shiftOptions: [] as string[],
    selectedDateText: "",
    selectedShiftText: "",
    syncingCloud: false,
    cloudSyncError: "",
    savingEdit: false,
    editMode: false,
  },

  onLoad(query: Record<string, string>) {
    pageQuery = query;
    freshToastShown = false;
    editTapCount = 0;
    const windowInfo = wx.getWindowInfo();
    this.setData({
      statusBarHeight: windowInfo.statusBarHeight || 20,
      editMode: false,
    });
    wx.showShareMenu({
      menus: ["shareAppMessage", "shareTimeline"],
    });
  },

  onShow() {
    const app = getApp<IAppOption>();
    if (pageQuery.draft === "1") {
      const draft = app.globalData.draftSchedule || loadDraftSchedule();
      this.applySchedule(draft, draft ? [draft] : []);
      return;
    }

    const history = loadScheduleHistory();
    const current = app.globalData.currentSchedule || loadLastSchedule();
    const preference = loadCalendarPreference();
    const preferredSchedule =
      preference &&
      history.find(
        (item) => item.year === preference.year && item.month === preference.month,
      );
    const currentSchedule =
      current &&
      history.find(
        (item) => item.year === current.year && item.month === current.month,
      );
    const sharedSchedule = findSharedSchedule(history);
    const selected =
      pageQuery.fresh === "1"
        ? currentSchedule || preferredSchedule
        : sharedSchedule || preferredSchedule || currentSchedule;
    const sharedEmployee = sharedEmployeeName();
    this.applySchedule(
      selected || history[0] || null,
      history,
      sharedEmployee ? undefined : preference?.employeeId,
      sharedEmployee || preference?.employeeName,
    );
    void this.syncFromCloud();

    if (pageQuery.fresh === "1" && current && !freshToastShown) {
      freshToastShown = true;
      wx.showToast({ title: `已更新 ${current.year}年${current.month}月`, icon: "success" });
    }
  },

  onUnload() {
    if (adminTapTimer) clearTimeout(adminTapTimer);
    if (editTapTimer) clearTimeout(editTapTimer);
  },

  async syncFromCloud() {
    if (this.data.syncingCloud || pageQuery.draft === "1") return;
    this.setData({ syncingCloud: true, cloudSyncError: "" });
    try {
      const preference = loadCalendarPreference();
      const localHistory = loadScheduleHistory();
      const sharedYear = Number(pageQuery.year);
      const sharedMonth = Number(pageQuery.month);
      const cloudSchedules = await downloadCloudSchedules([
        ...(sharedYear && sharedMonth
          ? [{ year: sharedYear, month: sharedMonth }]
          : []),
        ...(preference
          ? [{ year: preference.year, month: preference.month }]
          : []),
        ...localHistory.map((item) => ({ year: item.year, month: item.month })),
      ]);
      if (!cloudSchedules.length) return;
      const history = mergeScheduleHistory(cloudSchedules);
      const schedule =
        findSharedSchedule(history) ||
        (preference &&
          history.find(
            (item) => item.year === preference.year && item.month === preference.month,
          )) ||
        history[0];
      if (!schedule) return;
      const sharedEmployee = sharedEmployeeName();
      getApp<IAppOption>().globalData.currentSchedule = schedule;
      this.applySchedule(
        schedule,
        history,
        sharedEmployee ? undefined : preference?.employeeId,
        sharedEmployee || preference?.employeeName,
      );
    } catch (error) {
      console.error("读取共享排班失败", error);
      this.setData({
        cloudSyncError: "云端排班同步失败，请稍后重试",
      });
    } finally {
      this.setData({ syncingCloud: false });
    }
  },

  retryCloudSync() {
    void this.syncFromCloud();
  },

  applySchedule(
    schedule: ScheduleData | null,
    history: ScheduleData[],
    preferredEmployeeId?: string,
    preferredEmployeeName?: string,
  ) {
    if (!schedule) {
      this.setData({
        schedule: null,
        scheduleHistory: [],
        monthLabels: [],
        selectedEmployee: null,
        employeeNames: [],
        monthTitle: "排班日历",
        monthNumber: "",
        yearText: "",
        sourceTitle: "",
        calendarCells: [],
        calendarRowClass: "rows-5",
        shiftLegend: [],
        shiftOptions: [],
        selectedDateText: "",
        selectedShiftText: "",
      });
      return;
    }

    const selectedMonthIndex = Math.max(
      0,
      history.findIndex(
        (item) => item.year === schedule.year && item.month === schedule.month,
      ),
    );
    this.setData({
      schedule,
      scheduleHistory: history,
      monthLabels: history.map((item) => formatMonth(item.year, item.month)),
      selectedMonthIndex,
      employeeNames: schedule.employees.map((employee) => employee.name),
      monthTitle: formatMonth(schedule.year, schedule.month),
      monthNumber: `${schedule.month}月`,
      yearText: `${schedule.year}`,
      sourceTitle: schedule.sourceFile,
      shiftLegend: schedule.shiftStyles,
      shiftOptions: schedule.shiftStyles.map((style) => style.name),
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
        styleIndex: 0,
        isToday: false,
        isSelected: false,
        isEmpty: true,
      });
    }

    for (let day = 1; day <= totalDays; day += 1) {
      const key = toDateKey(schedule.year, schedule.month, day);
      const shift = selectedEmployee.shifts[key] || "";
      cells.push({
        key,
        day,
        shift,
        shiftClass: shift ? `has-shift shift-${shiftStyleIndex(shift)}` : "no-shift",
        shiftOptionIndex: Math.max(
          0,
          schedule.shiftStyles.findIndex((style) => style.name === shift),
        ),
        styleIndex: shift ? shiftStyleIndex(shift) : 0,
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
        styleIndex: 0,
        isToday: false,
        isSelected: false,
        isEmpty: true,
      });
    }

    const selectedKey = toDateKey(schedule.year, schedule.month, defaultDay);
    this.setData({
      selectedEmployeeIndex: index,
      selectedEmployee,
      assignedDays: Object.values(selectedEmployee.shifts).filter(Boolean).length,
      calendarCells: cells,
      calendarRowClass: cells.length > 35 ? "rows-6" : "rows-5",
      selectedDateText: `${schedule.month}月${defaultDay}日 ${weekdayLabel(
        new Date(schedule.year, schedule.month - 1, defaultDay),
      )}`,
      selectedShiftText: selectedEmployee.shifts[selectedKey] || "暂无班次",
    });
    if (!schedule.isDraft) {
      saveCalendarPreference({
        year: schedule.year,
        month: schedule.month,
        employeeId: selectedEmployee.id,
        employeeName: selectedEmployee.name,
      });
    }
  },

  changeEmployee(event: WechatMiniprogram.PickerChange) {
    this.updateEmployee(Number(event.detail.value));
  },

  changeMonth(event: WechatMiniprogram.PickerChange) {
    const index = Number(event.detail.value);
    const schedule = this.data.scheduleHistory[index];
    if (!schedule) return;
    const employee = this.data.selectedEmployee;
    getApp<IAppOption>().globalData.currentSchedule = schedule;
    this.applySchedule(
      schedule,
      this.data.scheduleHistory,
      employee?.id,
      employee?.name,
    );
  },

  selectDay(event: WechatMiniprogram.TouchEvent) {
    const key = String(event.currentTarget.dataset.key || "");
    const day = Number(event.currentTarget.dataset.day);
    const schedule = this.data.schedule;
    const employee = this.data.selectedEmployee;
    if (!schedule || !employee || !day) return;

    this.showSelectedDay(key, day);
    this.trackEditTap();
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

  trackEditTap() {
    if (this.data.schedule?.isDraft || this.data.savingEdit || this.data.editMode) return;
    editTapCount += 1;
    if (editTapTimer) clearTimeout(editTapTimer);
    editTapTimer = setTimeout(() => {
      editTapCount = 0;
    }, 3000);

    if (editTapCount < 10) return;
    editTapCount = 0;
    if (editTapTimer) clearTimeout(editTapTimer);
    this.setData({ editMode: true });
    wx.showToast({ title: "已进入编辑模式", icon: "none" });
  },

  changeDayShift(event: WechatMiniprogram.PickerChange) {
    if (this.data.savingEdit) return;
    const key = String(event.currentTarget.dataset.key || "");
    const day = Number(event.currentTarget.dataset.day);
    const shift = this.data.shiftOptions[Number(event.detail.value)];
    if (!key || !day || !shift) return;
    this.showSelectedDay(key, day);
    void this.saveEditedShift(key, day, shift);
  },

  async saveEditedShift(key: string, day: number, shiftText: string) {
    const schedule = this.data.schedule;
    const selectedEmployee = this.data.selectedEmployee;
    if (!schedule || !selectedEmployee || this.data.savingEdit) return;

    const shift = shiftText.trim();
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

    this.setData({ savingEdit: true });
    wx.showLoading({ title: "正在同步排班", mask: true });
    saveLastSchedule(updated);
    getApp<IAppOption>().globalData.currentSchedule = updated;

    try {
      updated.cloudFileId = await uploadMonthlySchedule(updated);
      saveLastSchedule(updated);
      const history = loadScheduleHistory();
      this.applySchedule(
        updated,
        history,
        selectedEmployee.id,
        selectedEmployee.name,
      );
      this.showSelectedDay(key, day);
      wx.showToast({ title: "排班已更新", icon: "success" });
    } catch {
      this.applySchedule(
        updated,
        loadScheduleHistory(),
        selectedEmployee.id,
        selectedEmployee.name,
      );
      this.showSelectedDay(key, day);
      wx.showModal({
        title: "云同步失败",
        content: "修改已保存在本机，但其他人暂时看不到，请稍后重试。",
        showCancel: false,
      });
    } finally {
      wx.hideLoading();
      this.setData({ savingEdit: false });
    }
  },

  handleAdminTap() {
    adminTapCount += 1;
    if (adminTapTimer) clearTimeout(adminTapTimer);
    adminTapTimer = setTimeout(() => {
      adminTapCount = 0;
    }, 2500);

    if (adminTapCount < 10) return;
    adminTapCount = 0;
    if (adminTapTimer) clearTimeout(adminTapTimer);
    wx.navigateTo({ url: "/pages/index/index" });
  },

  async saveDraftAsCurrent() {
    const schedule = this.data.schedule;
    if (!schedule) return;
    const saved = { ...schedule, isDraft: false, importedAt: Date.now() };
    saveLastSchedule(saved);
    getApp<IAppOption>().globalData.currentSchedule = saved;
    let cloudSaved = true;
    try {
      saved.cloudFileId = await uploadMonthlySchedule(saved);
      saveLastSchedule(saved);
    } catch {
      cloudSaved = false;
    }
    pageQuery = {};
    this.applySchedule(saved, loadScheduleHistory());
    wx.showToast({
      title: cloudSaved ? "草稿已保存" : "已保存本地，云同步失败",
      icon: cloudSaved ? "success" : "none",
    });
  },

  onShareAppMessage() {
    const schedule = this.data.schedule;
    const employee = this.data.selectedEmployee;
    if (!schedule || !employee) {
      return {
        title: "排班日历｜随时查看每一天的班次",
        path: "/pages/calendar/index",
      };
    }
    return {
      title: `${employee.name}的${schedule.year}年${schedule.month}月排班`,
      path: `/pages/calendar/index?year=${schedule.year}&month=${schedule.month}&employee=${encodeURIComponent(employee.name)}`,
    };
  },

  onShareTimeline() {
    const schedule = this.data.schedule;
    const employee = this.data.selectedEmployee;
    if (!schedule || !employee) {
      return { title: "排班日历｜随时查看每一天的班次" };
    }
    return {
      title: `${employee.name}的${schedule.year}年${schedule.month}月排班`,
      query: `year=${schedule.year}&month=${schedule.month}&employee=${encodeURIComponent(employee.name)}`,
    };
  },
});
