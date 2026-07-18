import type { ScheduleData } from "../types/schedule";

const CACHE_KEY = "schedule-calendar:last-import";
const HISTORY_KEY = "schedule-calendar:history";
const DRAFT_KEY = "schedule-calendar:last-draft";
const CALENDAR_PREFERENCE_KEY = "schedule-calendar:view-preference";
const SCHEDULE_FUNCTION_NAME = "scheduleData";

export interface CalendarPreference {
  year: number;
  month: number;
  employeeId: string;
  employeeName: string;
}

interface CloudFunctionResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
}

const monthKey = (schedule: Pick<ScheduleData, "year" | "month">): string =>
  `${schedule.year}-${String(schedule.month).padStart(2, "0")}`;

const scheduleTimestamp = (schedule: ScheduleData): number =>
  schedule.updatedAt || schedule.importedAt;

const sortHistory = (schedules: ScheduleData[]): ScheduleData[] =>
  schedules.sort((left, right) => {
    const monthDifference = monthKey(right).localeCompare(monthKey(left));
    return monthDifference || scheduleTimestamp(right) - scheduleTimestamp(left);
  });

const saveHistory = (schedules: ScheduleData[]): ScheduleData[] => {
  const sorted = sortHistory(schedules);
  wx.setStorageSync(HISTORY_KEY, sorted);
  if (sorted[0]) wx.setStorageSync(CACHE_KEY, sorted[0]);
  return sorted;
};

export const loadScheduleHistory = (): ScheduleData[] => {
  try {
    const history = wx.getStorageSync(HISTORY_KEY) as ScheduleData[] | undefined;
    if (Array.isArray(history) && history.length) {
      return sortHistory(history);
    }

    const legacy = wx.getStorageSync(CACHE_KEY) as ScheduleData | undefined;
    if (legacy) {
      wx.setStorageSync(HISTORY_KEY, [legacy]);
      return [legacy];
    }
  } catch {
    return [];
  }
  return [];
};

export const mergeScheduleHistory = (schedules: ScheduleData[]): ScheduleData[] => {
  const byMonth = new Map<string, ScheduleData>();
  [...loadScheduleHistory(), ...schedules].forEach((schedule) => {
    const key = monthKey(schedule);
    const current = byMonth.get(key);
    if (!current || scheduleTimestamp(schedule) >= scheduleTimestamp(current)) {
      byMonth.set(key, schedule);
    }
  });
  return saveHistory([...byMonth.values()]);
};

export const loadLastSchedule = (): ScheduleData | null => {
  try {
    const latest = wx.getStorageSync(CACHE_KEY) as ScheduleData | undefined;
    return latest || loadScheduleHistory()[0] || null;
  } catch {
    return null;
  }
};

export const saveLastSchedule = (schedule: ScheduleData): void => {
  const history = loadScheduleHistory().filter(
    (item) => monthKey(item) !== monthKey(schedule),
  );
  history.push(schedule);
  saveHistory(history);
};

export const saveDraftSchedule = (schedule: ScheduleData): void => {
  wx.setStorageSync(DRAFT_KEY, schedule);
};

export const loadDraftSchedule = (): ScheduleData | null => {
  try {
    return (wx.getStorageSync(DRAFT_KEY) as ScheduleData) || null;
  } catch {
    return null;
  }
};

export const clearDraftSchedule = (): void => {
  wx.removeStorageSync(DRAFT_KEY);
};

export const loadCalendarPreference = (): CalendarPreference | null => {
  try {
    return (wx.getStorageSync(CALENDAR_PREFERENCE_KEY) as CalendarPreference) || null;
  } catch {
    return null;
  }
};

export const saveCalendarPreference = (preference: CalendarPreference): void => {
  wx.setStorageSync(CALENDAR_PREFERENCE_KEY, preference);
};

const callScheduleFunction = async <T>(data: object): Promise<T> => {
  const result = await wx.cloud.callFunction({
    name: SCHEDULE_FUNCTION_NAME,
    data,
  });
  const response = result.result as CloudFunctionResponse<T> | undefined;
  if (!response?.success || response.data === undefined) {
    throw new Error(response?.message || "云端排班服务调用失败");
  }
  return response.data;
};

export const uploadMonthlySchedule = async (schedule: ScheduleData): Promise<string> => {
  const cleanSchedule = { ...schedule, cloudFileId: undefined };
  const result = await callScheduleFunction<{ fileID: string }>({
    action: "save",
    schedule: cleanSchedule,
  });
  return result.fileID;
};

export const downloadCloudSchedules = async (
  preferredMonths: Array<{ year: number; month: number }> = [],
): Promise<ScheduleData[]> => {
  const result = await callScheduleFunction<{ schedules: ScheduleData[] }>({
    action: "load",
    preferredMonths,
  });
  if (!Array.isArray(result.schedules)) {
    throw new Error("云端排班数据格式不正确");
  }
  return result.schedules;
};
