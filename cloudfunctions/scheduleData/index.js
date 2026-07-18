const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const STORAGE_ROOT =
  "cloud://cloud1-d4gh03yhsfa8a7b17.636c-cloud1-d4gh03yhsfa8a7b17-1302809647";
const CATALOG_PATH = "schedules/catalog.json";
const CATALOG_FILE_ID = `${STORAGE_ROOT}/${CATALOG_PATH}`;

const monthKey = ({ year, month }) =>
  `${year}-${String(month).padStart(2, "0")}`;

const scheduleFileID = (year, month) =>
  `${STORAGE_ROOT}/schedules/${year}-${String(month).padStart(2, "0")}.json`;

const parseJsonFile = async (fileID) => {
  const result = await cloud.downloadFile({ fileID });
  return JSON.parse(result.fileContent.toString("utf8"));
};

const loadCatalog = async () => {
  try {
    const catalog = await parseJsonFile(CATALOG_FILE_ID);
    return Array.isArray(catalog) ? catalog : [];
  } catch {
    return [];
  }
};

const validMonth = (value) =>
  value &&
  Number.isInteger(Number(value.year)) &&
  Number(value.year) >= 2000 &&
  Number.isInteger(Number(value.month)) &&
  Number(value.month) >= 1 &&
  Number(value.month) <= 12;

const validateSchedule = (schedule) => {
  if (!validMonth(schedule) || !Array.isArray(schedule.employees)) {
    throw new Error("排班 JSON 格式不正确");
  }
};

const saveSchedule = async (schedule) => {
  validateSchedule(schedule);
  const cleanSchedule = { ...schedule };
  delete cleanSchedule.cloudFileId;

  const cloudPath = `schedules/${monthKey(cleanSchedule)}.json`;
  const upload = await cloud.uploadFile({
    cloudPath,
    fileContent: Buffer.from(JSON.stringify(cleanSchedule), "utf8"),
  });

  const catalog = await loadCatalog();
  const entries = catalog.filter(
    (entry) => entry.year !== cleanSchedule.year || entry.month !== cleanSchedule.month,
  );
  entries.push({
    year: cleanSchedule.year,
    month: cleanSchedule.month,
    fileID: upload.fileID,
    updatedAt: cleanSchedule.updatedAt || cleanSchedule.importedAt || Date.now(),
  });
  entries.sort(
    (left, right) =>
      right.year - left.year || right.month - left.month || right.updatedAt - left.updatedAt,
  );
  await cloud.uploadFile({
    cloudPath: CATALOG_PATH,
    fileContent: Buffer.from(JSON.stringify(entries), "utf8"),
  });
  return { fileID: upload.fileID };
};

const loadSchedules = async (preferredMonths = []) => {
  const catalog = await loadCatalog();
  const now = new Date();
  const candidates = [
    ...catalog.slice(0, 24),
    ...preferredMonths.filter(validMonth).map(({ year, month }) => ({
      year: Number(year),
      month: Number(month),
      fileID: scheduleFileID(Number(year), Number(month)),
    })),
    {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      fileID: scheduleFileID(now.getFullYear(), now.getMonth() + 1),
    },
  ];
  const unique = new Map();
  candidates.forEach((entry) => {
    if (!validMonth(entry)) return;
    unique.set(monthKey(entry), {
      ...entry,
      fileID: entry.fileID || scheduleFileID(entry.year, entry.month),
    });
  });

  const schedules = await Promise.all(
    [...unique.values()].map(async (entry) => {
      try {
        const schedule = await parseJsonFile(entry.fileID);
        validateSchedule(schedule);
        if (schedule.year !== entry.year || schedule.month !== entry.month) return null;
        return { ...schedule, cloudFileId: entry.fileID };
      } catch {
        return null;
      }
    }),
  );
  return { schedules: schedules.filter(Boolean) };
};

exports.main = async (event) => {
  try {
    if (event.action === "save") {
      return { success: true, data: await saveSchedule(event.schedule) };
    }
    if (event.action === "load") {
      return {
        success: true,
        data: await loadSchedules(Array.isArray(event.preferredMonths) ? event.preferredMonths : []),
      };
    }
    return { success: false, message: "不支持的操作" };
  } catch (error) {
    console.error("scheduleData failed", error);
    return { success: false, message: error.message || "云端排班服务异常" };
  }
};
