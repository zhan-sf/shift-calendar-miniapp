import type { DetectionResult, ParsedWorkbook, ScheduleData } from "./schedule";

declare global {
  interface AppGlobalData {
    env: string;
    pendingWorkbook?: ParsedWorkbook;
    pendingDetection?: DetectionResult;
    currentSchedule?: ScheduleData;
    draftSchedule?: ScheduleData;
  }

  interface IAppOption {
    globalData: AppGlobalData;
  }
}

export {};
