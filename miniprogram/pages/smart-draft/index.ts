import { loadLastSchedule, saveDraftSchedule } from "../../services/storage";
import type { EmployeeSchedule, ScheduleData, ShiftStyle } from "../../types/schedule";
import { daysInMonth, formatMonth, toDateKey } from "../../utils/date";
import { shiftStyleIndex } from "../../utils/shift-style";

const FIXED_SHIFT_NAMES = ["白", "值", "下", "休", "白/休"] as const;
const FIXED_SHIFT_STYLES: ShiftStyle[] = FIXED_SHIFT_NAMES.map((name) => ({
  name,
  styleIndex: shiftStyleIndex(name),
}));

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
  const sourceDateKeys = Object.keys(employee.shifts).sort();
  let previousShift = sourceDateKeys.length
    ? employee.shifts[sourceDateKeys[sourceDateKeys.length - 1]]
    : "";
  for (let day = 1; day <= daysInMonth(targetYear, targetMonth); day += 1) {
    const weekday = new Date(targetYear, targetMonth - 1, day).getDay();
    const candidates = byWeekday.get(weekday) || [];
    if (!candidates.length) continue;
    const index = weekdayIndexes.get(weekday) || 0;
    let shift = candidates[index % candidates.length];

    if (previousShift === "值") {
      shift = "下";
    } else if (shift === "休" && (weekday === 1 || weekday === 3)) {
      shift = "白/休";
    } else if (shift === "休" && previousShift === "休") {
      shift = "白";
    }

    shifts[toDateKey(targetYear, targetMonth, day)] = shift;
    previousShift = shift;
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
      shiftStyles: FIXED_SHIFT_STYLES,
      isDraft: true,
      draftRules: this.data.rules.trim(),
    };
    saveDraftSchedule(draft);
    getApp<IAppOption>().globalData.draftSchedule = draft;
    wx.navigateTo({ url: "/pages/draft-calendar/index" });
  },

  backToImport() {
    wx.navigateBack();
  },
});
