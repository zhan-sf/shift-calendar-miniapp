import { loadLastSchedule, saveDraftSchedule } from "../../services/storage";
import type { EmployeeSchedule, ScheduleData } from "../../types/schedule";
import { daysInMonth, formatMonth, toDateKey } from "../../utils/date";

const nextMonth = (year: number, month: number): { year: number; month: number } =>
  month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };

const generateEmployeeDraft = (
  employee: EmployeeSchedule,
  targetYear: number,
  targetMonth: number,
): EmployeeSchedule => {
  const byWeekday = new Map<number, string[]>();
  Object.entries(employee.shifts)
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([dateKey, shift]) => {
      const [year, month, day] = dateKey.split("-").map(Number);
      const weekday = new Date(year, month - 1, day).getDay();
      const values = byWeekday.get(weekday) || [];
      values.push(shift);
      byWeekday.set(weekday, values);
    });

  const weekdayIndexes = new Map<number, number>();
  const shifts: Record<string, string> = {};
  for (let day = 1; day <= daysInMonth(targetYear, targetMonth); day += 1) {
    const weekday = new Date(targetYear, targetMonth - 1, day).getDay();
    const candidates = byWeekday.get(weekday) || [];
    if (!candidates.length) continue;
    const index = weekdayIndexes.get(weekday) || 0;
    shifts[toDateKey(targetYear, targetMonth, day)] = candidates[index % candidates.length];
    weekdayIndexes.set(weekday, index + 1);
  }

  return { ...employee, shifts };
};

Page({
  data: {
    source: null as ScheduleData | null,
    targetTitle: "",
    rules: "",
  },

  onLoad() {
    const source = loadLastSchedule();
    if (!source) return;
    const target = nextMonth(source.year, source.month);
    this.setData({
      source,
      targetTitle: formatMonth(target.year, target.month),
    });
  },

  changeRules(event: WechatMiniprogram.Input) {
    this.setData({ rules: event.detail.value });
  },

  generateDraft() {
    const source = this.data.source;
    if (!source) return;
    const target = nextMonth(source.year, source.month);
    const draft: ScheduleData = {
      ...source,
      id: `draft-${Date.now()}`,
      title: `${target.year} 年 ${target.month} 月排班草稿`,
      year: target.year,
      month: target.month,
      importedAt: Date.now(),
      employees: source.employees.map((employee) =>
        generateEmployeeDraft(employee, target.year, target.month),
      ),
      isDraft: true,
      draftRules: this.data.rules.trim(),
    };
    saveDraftSchedule(draft);
    getApp<IAppOption>().globalData.draftSchedule = draft;
    wx.navigateTo({ url: "/pages/calendar/index?draft=1" });
  },

  backToImport() {
    wx.navigateBack();
  },
});
