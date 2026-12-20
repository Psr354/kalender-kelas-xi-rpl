import { notificationStatus } from "./notification-helpers.mjs";
import {
  DAY_LABELS,
  applyTemplate,
  hasTemplateItems,
  newItemId,
  normalizeItem,
  normalizeTemplate,
  parseTemplateJson,
} from "./weekly-template.mjs";

const API_BASE = "";

const monthNames = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const dayMap = ["minggu", "senin", "selasa", "rabu", "kamis", "jumat", "sabtu"];
const dayNameMap = {
  minggu: "Minggu",
  senin: "Senin",
  selasa: "Selasa",
  rabu: "Rabu",
  kamis: "Kamis",
  jumat: "Jumat",
  sabtu: "Sabtu",
};

let nationalHolidays = {
  "2026-01-01": { name: "Tahun Baru 2026", type: "national" },
  "2026-01-16": { name: "Isra Mikraj", type: "national" },
  "2026-02-16": { name: "Cuti Bersama Imlek", type: "joint" },
  "2026-02-17": { name: "Tahun Baru Imlek", type: "national" },
  "2026-03-18": { name: "Cuti Bersama Nyepi", type: "joint" },
  "2026-03-19": { name: "Hari Suci Nyepi", type: "national" },
  "2026-03-20": { name: "Cuti Bersama Idulfitri", type: "joint" },
  "2026-03-21": { name: "Idulfitri", type: "national" },
  "2026-03-22": { name: "Idulfitri", type: "national" },
  "2026-03-23": { name: "Cuti Bersama Idulfitri", type: "joint" },
  "2026-03-24": { name: "Cuti Bersama Idulfitri", type: "joint" },
  "2026-04-03": { name: "Wafat Yesus Kristus", type: "national" },
  "2026-04-05": { name: "Paskah", type: "national" },
  "2026-05-01": { name: "Hari Buruh", type: "national" },
  "2026-05-14": { name: "Kenaikan Yesus Kristus", type: "national" },
  "2026-05-15": { name: "Cuti Bersama Kenaikan", type: "joint" },
  "2026-05-27": { name: "Iduladha", type: "national" },
  "2026-05-28": { name: "Cuti Bersama Iduladha", type: "joint" },
  "2026-05-31": { name: "Hari Raya Waisak", type: "national" },
  "2026-06-01": { name: "Hari Lahir Pancasila", type: "national" },
  "2026-06-16": { name: "Tahun Baru Islam", type: "national" },
  "2026-08-17": { name: "Hari Kemerdekaan RI", type: "national" },
  "2026-08-25": { name: "Maulid Nabi Muhammad", type: "national" },
  "2026-12-24": { name: "Cuti Bersama Natal", type: "joint" },
  "2026-12-25": { name: "Hari Raya Natal", type: "national" },
  "2027-01-01": { name: "Hari Tahun Baru", type: "national" },
  "2027-01-05": { name: "Isra Mikraj Nabi Muhammad", type: "national" },
  "2027-02-05": { name: "Cuti Bersama Tahun Baru Imlek", type: "joint" },
  "2027-02-06": { name: "Tahun Baru Imlek", type: "national" },
  "2027-03-08": { name: "Hari Suci Nyepi (Tahun Baru Saka)", type: "national" },
  "2027-03-09": { name: "Cuti Bersama Idul Fitri", type: "joint" },
  "2027-03-10": { name: "Hari Idul Fitri", type: "national" },
  "2027-03-11": { name: "Hari Idul Fitri", type: "national" },
  "2027-03-12": { name: "Cuti Bersama Idul Fitri", type: "joint" },
  "2027-03-15": { name: "Cuti Bersama Idul Fitri", type: "joint" },
  "2027-03-25": { name: "Cuti Bersama Wafat Isa Almasih", type: "joint" },
  "2027-03-26": { name: "Wafat Isa Almasih", type: "national" },
  "2027-05-01": { name: "Hari Buruh Internasional", type: "national" },
  "2027-05-06": { name: "Kenaikan Isa Al Masih", type: "national" },
  "2027-05-17": { name: "Idul Adha (Lebaran Haji)", type: "national" },
  "2027-05-18": { name: "Idul Adha (Lebaran Haji)", type: "national" },
  "2027-05-19": { name: "Cuti Bersama Waisak", type: "joint" },
  "2027-05-20": { name: "Hari Raya Waisak", type: "national" },
  "2027-06-01": { name: "Hari Lahir Pancasila", type: "national" },
  "2027-06-06": { name: "Tahun Baru Islam 1449 H", type: "national" },
  "2027-08-15": { name: "Maulid Nabi Muhammad", type: "national" },
  "2027-08-17": { name: "Hari Proklamasi Kemerdekaan RI", type: "national" },
  "2027-12-24": { name: "Cuti Bersama Natal", type: "joint" },
  "2027-12-25": { name: "Hari Raya Natal", type: "national" },
};

let isAdmin = false;
let currentUser = null;
let isLoadingUserData = false;
let personalDataChangedDuringSync = false;

let now = new Date();
let activeStorageOwner = "guest";
let personalDataVersion = 0;
let currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
let editingPlanId = null;
let editingTaskIndex = null;
let editingTaskDate = null;
let noteRecapRange = "month";

const currentDateFormatter = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
document.getElementById("currentDateLabel").textContent = currentDateFormatter.format(now);

const state = {
  events: [],
  schedule: {},
  announcements: [],
  personalTasks: readStoredMap("personalTasks"),
  dailyPlans: readStoredMap("dailyPlans"),
  dailyNotes: readStoredMap("dailyNotes"),
  weeklyTemplate: normalizeTemplate(readStoredMap("weeklyTemplate")),
};

const monthTitle = document.getElementById("monthTitle");
const calendarGrid = document.getElementById("calendarGrid");
const eventsList = document.getElementById("eventsList");
const todayScheduleTable = document.getElementById("todayScheduleTable");
const todayScheduleLabel = document.getElementById("todayScheduleLabel");
const announcementList = document.getElementById("announcementList");
const noteRecapPeriod = document.getElementById("noteRecapPeriod");
const noteRecapSummary = document.getElementById("noteRecapSummary");
const noteRecapList = document.getElementById("noteRecapList");
const taskDateInput = document.getElementById("taskDate");
const taskEditorList = document.getElementById("taskEditorList");
const taskTitleInput = document.getElementById("taskTitle");
const taskSubmitText = document.getElementById("taskSubmitText");
const taskCancelEditBtn = document.getElementById("taskCancelEditBtn");
const plannerDateInput = document.getElementById("plannerDate");
const plannerList = document.getElementById("plannerList");
const plannerSubmitText = document.getElementById("plannerSubmitText");
const plannerCancelEditBtn = document.getElementById("plannerCancelEditBtn");
const holidayMonthList = document.getElementById("holidayMonthList");
const dailyNoteDateInput = document.getElementById("dailyNoteDate");
const dailyNoteList = document.getElementById("dailyNoteList");
const userAccountForm = document.getElementById("userAccountForm");
const userLogoutBtn = document.getElementById("userLogoutBtn");
const userLogoutAllBtn = document.getElementById("userLogoutAllBtn");
const userAccountMsg = document.getElementById("userAccountMsg");
const syncStatus = document.getElementById("syncStatus");
const notificationSettings = document.getElementById("notificationSettings");
const notificationToggle = document.getElementById("notificationToggle");
const notificationStatusText = document.getElementById("notificationStatus");
let notificationPublicKey = null;

const allModals = ["loginModal", "templateModal", "taskModal", "eventsModal", "scheduleModal", "announcementsModal", "timePickerModal"];

function updateTimeFieldDisplay(fieldId, value) {
  const input = document.getElementById(fieldId);
  const text = document.getElementById(`${fieldId}Text`);
  if (input) input.value = value;
  if (text) text.textContent = value;
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
  document.getElementById(id).classList.add("flex");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
  document.getElementById(id).classList.remove("flex");
}

function closeAllModals() {
  allModals.forEach((id) => closeModal(id));
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "request_failed");
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

function supportsPushNotifications() {
  return typeof window.Notification !== "undefined"
    && "serviceWorker" in navigator
    && "PushManager" in window;
}

async function refreshNotificationSettings() {
  notificationSettings.classList.toggle("hidden", !currentUser);
  if (!currentUser) {
    notificationToggle.checked = false;
    notificationToggle.disabled = true;
    notificationPublicKey = null;
    return;
  }

  const userId = currentUser.id;
  notificationPublicKey = null;
  notificationStatusText.textContent = "Memeriksa status pengingat…";
  const supported = supportsPushNotifications();
  const permission = supported ? Notification.permission : "unsupported";
  if (!supported) {
    notificationToggle.checked = false;
    notificationToggle.disabled = true;
    notificationStatusText.textContent = notificationStatus({
      supported,
      permission,
      available: false,
      subscribed: false,
    });
    return;
  }

  notificationToggle.disabled = true;
  let localSubscription = null;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (registration) localSubscription = await registration.pushManager.getSubscription();
    const [config, status] = await Promise.all([
      apiRequest("/api/push-config"),
      apiRequest("/api/push-subscriptions/status"),
    ]);
    if (!currentUser || currentUser.id !== userId) return;

    notificationPublicKey = typeof config.publicKey === "string" && config.publicKey
      ? config.publicKey
      : null;
    const subscribed = Boolean(localSubscription && status.subscribed);
    notificationToggle.checked = subscribed;
    notificationToggle.disabled = !notificationPublicKey && !subscribed;
    notificationStatusText.textContent = notificationStatus({
      supported,
      permission,
      available: Boolean(notificationPublicKey),
      subscribed,
    });
  } catch (error) {
    if (!currentUser || currentUser.id !== userId) return;
    notificationPublicKey = null;
    notificationToggle.checked = Boolean(localSubscription);
    notificationToggle.disabled = !localSubscription;
    notificationStatusText.textContent = notificationStatus({
      supported,
      permission,
      available: false,
      subscribed: false,
    });
  }
}

function decodeVapidPublicKey(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function enablePushNotifications() {
  if (!currentUser || !notificationPublicKey || !supportsPushNotifications()) {
    throw new Error("notification_unavailable");
  }
  if (Notification.permission === "denied") throw new Error("notification_denied");

  const permission = Notification.permission === "granted"
    ? "granted"
    : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("notification_denied");

  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration || !registration.pushManager) throw new Error("notification_unavailable");

  let subscription = await registration.pushManager.getSubscription();
  let createdSubscription = false;
  try {
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidPublicKey(notificationPublicKey),
      });
      createdSubscription = true;
    }
    await apiRequest("/api/push-subscriptions", {
      method: "PUT",
      body: JSON.stringify(subscription),
    });
  } catch (error) {
    if (createdSubscription && subscription) await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

async function disablePushNotifications() {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = registration && registration.pushManager
    ? await registration.pushManager.getSubscription()
    : null;
  if (!subscription) return;

  await apiRequest("/api/push-subscriptions", {
    method: "DELETE",
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
}

notificationToggle.addEventListener("change", async () => {
  notificationToggle.disabled = true;
  try {
    if (notificationToggle.checked) {
      await enablePushNotifications();
    } else {
      await disablePushNotifications();
    }
    await refreshNotificationSettings();
  } catch (error) {
    console.warn("Pengaturan notifikasi gagal diperbarui.", error);
    const supported = supportsPushNotifications();
    notificationStatusText.textContent = error.message === "notification_denied"
      ? notificationStatus({
        supported,
        permission: supported ? Notification.permission : "unsupported",
        available: Boolean(notificationPublicKey),
        subscribed: false,
      })
      : notificationStatus({
        supported,
        permission: supported ? Notification.permission : "unsupported",
        available: false,
        subscribed: false,
      });
    await refreshNotificationSettings();
  }
});

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function refreshForDateChange() {
  const previousToday = formatDateKey(now);
  const freshNow = new Date();
  const freshToday = formatDateKey(freshNow);
  if (freshToday === previousToday) return;

  now = freshNow;
  document.getElementById("currentDateLabel").textContent = currentDateFormatter.format(now);
  if (plannerDateInput.value === previousToday) plannerDateInput.value = freshToday;
  if (dailyNoteDateInput.value === previousToday) dailyNoteDateInput.value = freshToday;
  document.getElementById("scheduleDay").value = dayMap[now.getDay()];
  renderCalendar();
  renderDailyPlanner();
  renderDailyNotes();
  renderTodaySchedule();
  renderEvents();
  autoFillWeeklyTemplate();
}

function storageKey(key, owner = activeStorageOwner) {
  return `psr354:${owner}:${key}`;
}

function readStoredMap(key, owner = activeStorageOwner) {
  try {
    const scopedKey = storageKey(key, owner);
    let raw = localStorage.getItem(scopedKey);
    if (raw === null && owner === "guest") {
      raw = localStorage.getItem(key);
      if (raw !== null) localStorage.setItem(scopedKey, raw);
    }
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    console.warn(`Data ${key} di penyimpanan lokal rusak, memakai data kosong.`, err);
    return {};
  }
}

function writeStoredMap(key, value, owner = activeStorageOwner) {
  try {
    localStorage.setItem(storageKey(key, owner), JSON.stringify(value && typeof value === "object" ? value : {}));
    return true;
  } catch (err) {
    console.warn(`Data ${key} gagal disimpan di penyimpanan lokal.`, err);
    if (userAccountMsg) userAccountMsg.textContent = "Data belum bisa disimpan di perangkat ini. Cek izin penyimpanan browser.";
    return false;
  }
}

function readDataVersion(owner = activeStorageOwner) {
  try {
    const value = Number(localStorage.getItem(storageKey("dataVersion", owner)) || 0);
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  } catch (err) {
    console.warn("Versi data lokal tidak dapat dibaca.", err);
    return 0;
  }
}

function persistPersonalData() {
  writeStoredMap("personalTasks", state.personalTasks);
  writeStoredMap("dailyPlans", state.dailyPlans);
  writeStoredMap("dailyNotes", state.dailyNotes);
  writeStoredMap("weeklyTemplate", state.weeklyTemplate);
  try {
    localStorage.setItem(storageKey("dataVersion"), String(personalDataVersion));
  } catch (err) {
    console.warn("Versi data lokal tidak dapat disimpan.", err);
  }
}

function loadPersonalData(owner) {
  activeStorageOwner = owner;
  state.personalTasks = readStoredMap("personalTasks", owner);
  state.dailyPlans = readStoredMap("dailyPlans", owner);
  state.dailyNotes = readStoredMap("dailyNotes", owner);
  state.weeklyTemplate = normalizeTemplate(readStoredMap("weeklyTemplate", owner));
  personalDataVersion = readDataVersion(owner);
}

function hasPersonalData(data) {
  return [data.personalTasks, data.dailyPlans, data.dailyNotes].some(
    (collection) => collection && Object.values(collection).some((items) => Array.isArray(items) && items.length)
  );
}

function readPersonalData(owner) {
  return {
    personalTasks: readStoredMap("personalTasks", owner),
    dailyPlans: readStoredMap("dailyPlans", owner),
    dailyNotes: readStoredMap("dailyNotes", owner),
    dataVersion: readDataVersion(owner),
  };
}

function adoptGuestDataWhenAccountIsEmpty(guestData, remoteData = {}) {
  const accountData = {
    personalTasks: state.personalTasks,
    dailyPlans: state.dailyPlans,
    dailyNotes: state.dailyNotes,
  };
  if (!hasPersonalData(guestData) || hasPersonalData(accountData) || hasPersonalData(remoteData)) return false;

  state.personalTasks = guestData.personalTasks;
  state.dailyPlans = guestData.dailyPlans;
  state.dailyNotes = guestData.dailyNotes;
  personalDataVersion = Math.max(Date.now(), Number(guestData.dataVersion || 0));
  persistPersonalData();

  try {
    localStorage.removeItem(storageKey("personalTasks", "guest"));
    localStorage.removeItem(storageKey("dailyPlans", "guest"));
    localStorage.removeItem(storageKey("dailyNotes", "guest"));
    localStorage.removeItem(storageKey("dataVersion", "guest"));
  } catch (err) {
    console.warn("Gagal membersihkan data tamu lama.", err);
  }

  return true;
}

function markPersonalDataChanged() {
  personalDataVersion = Math.max(Date.now(), personalDataVersion + 1);
  if (isLoadingUserData) personalDataChangedDuringSync = true;
}

function savePersonalTasks() {
  markPersonalDataChanged();
  persistPersonalData();
  saveUserData();
}

function saveDailyPlans() {
  markPersonalDataChanged();
  persistPersonalData();
  saveUserData();
}

function saveWeeklyTemplate() {
  markPersonalDataChanged();
  persistPersonalData();
  saveUserData();
}

function saveDailyNotes() {
  markPersonalDataChanged();
  persistPersonalData();
  saveUserData();
}

async function saveUserData() {
  if (!currentUser || isLoadingUserData) return;
  try {
    await apiRequest("/api/user-data", {
      method: "PUT",
      body: JSON.stringify({
        personalTasks: state.personalTasks,
        dailyPlans: state.dailyPlans,
        dailyNotes: state.dailyNotes,
        weeklyTemplate: state.weeklyTemplate,
        dataVersion: personalDataVersion,
      }),
    });
  } catch (err) {
    console.warn("Sinkron data pribadi gagal. Data tetap tersimpan di browser.", err);
    syncStatus.textContent = "Tersimpan di perangkat; sinkronisasi sedang tertunda.";
  }
}

function mergePersonalData(remote = {}) {
  if (personalDataChangedDuringSync) return "local";
  const remoteVersion = Number(remote.dataVersion || 0);
  if (remoteVersion >= personalDataVersion) {
    state.personalTasks = remote.personalTasks || {};
    state.dailyPlans = remote.dailyPlans || {};
    state.dailyNotes = remote.dailyNotes || {};
    if (remote.weeklyTemplate) state.weeklyTemplate = normalizeTemplate(remote.weeklyTemplate);
    personalDataVersion = remoteVersion;
    persistPersonalData();
    return "remote";
  }
  return "local";
}

function renderDailyNotes() {
  const dateKey = dailyNoteDateInput.value || formatDateKey(new Date());
  const notes = state.dailyNotes[dateKey] || [];

  dailyNoteList.replaceChildren();
  if (!notes.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada catatan hari ini.";
    dailyNoteList.appendChild(empty);
    return;
  }

  notes.forEach((note) => {
    const item = document.createElement("li");
    item.className = "note-card rounded-lg border border-slate-200 bg-white p-3";

    const header = document.createElement("div");
    header.className = "mb-2 flex items-center justify-between gap-2";

    const type = note.type === "Ide" ? "Ide" : "Masalah";
    const typeBadge = document.createElement("span");
    typeBadge.className = `rounded px-2 py-1 text-[10px] font-bold uppercase ${type === "Ide" ? "bg-blue-100 text-blue-700" : "bg-red-100 text-red-700"}`;
    typeBadge.textContent = type;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50";
    remove.textContent = "Hapus";
    remove.addEventListener("click", () => {
      state.dailyNotes[dateKey] = (state.dailyNotes[dateKey] || []).filter((entry) => entry.id !== note.id);
      if (!state.dailyNotes[dateKey].length) delete state.dailyNotes[dateKey];
      saveDailyNotes();
      renderDailyNotes();
      renderNoteRecap();
      renderCalendar();
    });

    const text = document.createElement("p");
    text.className = "whitespace-pre-wrap text-sm leading-relaxed text-slate-700";
    text.textContent = note.text;

    header.append(typeBadge, remove);
    item.append(header, text);
    dailyNoteList.appendChild(item);
  });
}

function renderNoteRecap() {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const yearPrefix = `${year}-`;
  const dateFormatter = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const monthFormatter = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" });
  const entries = Object.entries(state.dailyNotes)
    .filter(([dateKey, notes]) => {
      const matchesPeriod = noteRecapRange === "month" ? dateKey.startsWith(monthPrefix) : dateKey.startsWith(yearPrefix);
      return matchesPeriod && Array.isArray(notes) && notes.length;
    })
    .sort(([dateA], [dateB]) => dateB.localeCompare(dateA));
  const notes = entries.flatMap(([, dateNotes]) => dateNotes);
  const ideaCount = notes.filter((note) => note.type === "Ide").length;
  const problemCount = notes.length - ideaCount;

  noteRecapPeriod.textContent = noteRecapRange === "month"
    ? monthFormatter.format(currentMonth)
    : `Januari–Desember ${year}`;
  noteRecapSummary.replaceChildren();
  [["Total", notes.length, "text-slate-700"], ["Ide", ideaCount, "text-blue-700"], ["Masalah", problemCount, "text-red-700"]].forEach(([label, value, color]) => {
    const card = document.createElement("div");
    card.className = "rounded-lg bg-slate-50 p-2 text-center";
    const count = document.createElement("div");
    count.className = `text-lg font-bold ${color}`;
    count.textContent = value;
    const caption = document.createElement("div");
    caption.className = "text-[10px] font-semibold uppercase tracking-wide text-slate-500";
    caption.textContent = label;
    card.append(count, caption);
    noteRecapSummary.appendChild(card);
  });

  noteRecapList.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada catatan pada periode ini.";
    noteRecapList.appendChild(empty);
    return;
  }

  entries.forEach(([dateKey, dateNotes]) => {
    const group = document.createElement("li");
    group.className = "rounded-lg border border-slate-200 bg-white p-3";
    const date = document.createElement("button");
    date.type = "button";
    date.className = "mb-2 w-full text-left text-xs font-bold capitalize text-slate-700 hover:text-blue-700";
    date.textContent = dateFormatter.format(new Date(`${dateKey}T00:00:00`));
    date.addEventListener("click", () => {
      dailyNoteDateInput.value = dateKey;
      renderDailyNotes();
      dailyNoteList.closest("article").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    group.appendChild(date);
    dateNotes.forEach((note) => {
      const row = document.createElement("div");
      row.className = "mt-2 flex items-start gap-2 border-t border-slate-100 pt-2 first:mt-0 first:border-0 first:pt-0";
      const badge = document.createElement("span");
      const type = note.type === "Ide" ? "Ide" : "Masalah";
      badge.className = `mt-0.5 shrink-0 rounded px-2 py-0.5 text-[10px] font-bold uppercase ${type === "Ide" ? "bg-blue-100 text-blue-700" : "bg-red-100 text-red-700"}`;
      badge.textContent = type;
      const text = document.createElement("p");
      text.className = "whitespace-pre-wrap leading-relaxed text-slate-700";
      text.textContent = note.text;
      row.append(badge, text);
      group.appendChild(row);
    });
    noteRecapList.appendChild(group);
  });
}

function calculateStreak() {
  let streak = 0;
  const cursor = new Date();
  const todayItems = state.dailyPlans[formatDateKey(cursor)] || [];
  if (!todayItems.length || !todayItems.every((item) => item.completed)) cursor.setDate(cursor.getDate() - 1);

  while (true) {
    const items = state.dailyPlans[formatDateKey(cursor)] || [];
    if (!items.length || !items.every((item) => item.completed)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function celebrate() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#2563eb", "#16a34a", "#f59e0b", "#ec4899"];
  for (let i = 0; i < 18; i++) {
    const piece = document.createElement("span");
    piece.className = "celebration-piece";
    piece.style.left = `${48 + Math.random() * 4}%`;
    piece.style.top = "38%";
    piece.style.backgroundColor = colors[i % colors.length];
    piece.style.setProperty("--x", `${(Math.random() - 0.5) * 320}px`);
    piece.style.setProperty("--y", `${80 + Math.random() * 220}px`);
    document.body.appendChild(piece);
    piece.addEventListener("animationend", () => piece.remove());
  }
}

function resetPlannerForm() {
  editingPlanId = null;
  document.getElementById("plannerForm").reset();
  updateTimeFieldDisplay("plannerStart", "08:00");
  updateTimeFieldDisplay("plannerEnd", "09:00");
  plannerSubmitText.textContent = "Tambah aktivitas";
  plannerCancelEditBtn.classList.add("hidden");
  plannerCancelEditBtn.classList.remove("inline-flex");
  syncEndAfterStartChange();
}

function editDailyPlan(dateKey, item) {
  editingPlanId = item.id;
  plannerDateInput.value = dateKey;
  updateTimeFieldDisplay("plannerStart", item.start || "08:00");
  updateTimeFieldDisplay("plannerEnd", item.end || "09:00");
  document.getElementById("plannerActivity").value = item.activity || "";
  document.getElementById("plannerDetail").value = item.detail || "";
  plannerSubmitText.textContent = "Simpan perubahan";
  plannerCancelEditBtn.classList.remove("hidden");
  plannerCancelEditBtn.classList.add("inline-flex");
  syncEndAfterStartChange();
  document.getElementById("plannerActivity").focus();
}

function renderDailyPlanner() {
  const dateKey = plannerDateInput.value || formatDateKey(new Date());
  const items = [...(state.dailyPlans[dateKey] || [])].sort((a, b) => a.start.localeCompare(b.start));
  const completed = items.filter((item) => item.completed).length;
  const percent = items.length ? Math.round((completed / items.length) * 100) : 0;
  const progressTrack = document.getElementById("plannerProgressTrack");
  const rewardPanel = document.getElementById("rewardPanel");

  document.getElementById("plannerProgressLabel").textContent = items.length ? `${completed} dari ${items.length} aktivitas selesai` : "Belum ada aktivitas";
  document.getElementById("plannerProgressPercent").textContent = `${percent}%`;
  progressTrack.setAttribute("aria-valuenow", String(percent));
  document.getElementById("plannerProgressBar").style.width = `${percent}%`;
  document.getElementById("rewardSubtitle").textContent = `${completed * 10} poin hari ini`;
  document.getElementById("streakCount").textContent = calculateStreak();

  let rewardTitle = "Mulai pelan-pelan";
  if (percent === 100) rewardTitle = "Hari ini tuntas!";
  else if (percent >= 75) rewardTitle = "Sedikit lagi";
  else if (percent >= 40) rewardTitle = "Ritmemu terbentuk";
  else if (percent > 0) rewardTitle = "Awal yang bagus";
  document.getElementById("rewardTitle").textContent = rewardTitle;
  rewardPanel.classList.toggle("reward-pop", percent === 100);

  plannerList.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500";
    empty.textContent = "Belum ada rundown. Tambahkan aktivitas pertama dari bangun tidur sampai waktu istirahat.";
    plannerList.appendChild(empty);
  }

  const datePersonalTasks = state.personalTasks[dateKey] || [];
  if (datePersonalTasks.length || items.length) {
    const taskSection = document.createElement("li");
    taskSection.className = "mt-4 rounded-xl border border-blue-200 bg-blue-50/60 p-3";

    const taskTitle = document.createElement("div");
    taskTitle.className = "mb-2 flex items-center justify-between gap-2";
    const taskHeading = document.createElement("h4");
    taskHeading.className = "text-xs font-bold uppercase tracking-wide text-blue-700";
    taskHeading.textContent = "Detail Tugas";

    const taskCount = document.createElement("span");
    taskCount.className = "rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700";
    taskCount.textContent = `${datePersonalTasks.length} item`;

    taskTitle.append(taskHeading, taskCount);
    taskSection.appendChild(taskTitle);

    if (!datePersonalTasks.length) {
      const emptyTasks = document.createElement("p");
      emptyTasks.className = "text-sm text-slate-500";
      emptyTasks.textContent = "Belum ada tugas tambahan untuk hari ini.";
      taskSection.appendChild(emptyTasks);
    } else {
      const taskList = document.createElement("ul");
      taskList.className = "space-y-2";
      datePersonalTasks.forEach((task) => {
        const taskItem = document.createElement("li");
        taskItem.className = "flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-sm text-slate-700 shadow-sm ring-1 ring-blue-100";
        const taskDot = document.createElement("span");
        taskDot.className = "h-2.5 w-2.5 shrink-0 rounded-full bg-blue-500";
        const taskText = document.createElement("span");
        taskText.className = "break-words";
        taskText.textContent = task;
        taskItem.append(taskDot, taskText);
        taskList.appendChild(taskItem);
      });
      taskSection.appendChild(taskList);
    }

    plannerList.appendChild(taskSection);
  }

  items.forEach((item) => {
    const row = document.createElement("li");
    row.className = `flex items-start gap-3 rounded-lg border p-3 transition sm:items-center ${
      editingPlanId === item.id
        ? "border-blue-300 bg-blue-50 ring-2 ring-blue-100"
        : item.completed ? "border-green-200 bg-green-50" : "border-slate-200 bg-white"
    }`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.completed;
    checkbox.className = "planner-check mt-1 h-6 w-6 shrink-0 cursor-pointer";
    checkbox.setAttribute("aria-label", `Tandai ${item.activity} selesai`);
    checkbox.addEventListener("change", () => {
      const plans = state.dailyPlans[dateKey] || [];
      const target = plans.find((plan) => plan.id === item.id);
      if (!target) return;
      const wasPerfect = plans.length > 0 && plans.every((plan) => plan.completed);
      target.completed = checkbox.checked;
      saveDailyPlans();
      const isPerfect = plans.every((plan) => plan.completed);
      renderDailyPlanner();
      renderCalendar();
      if (!wasPerfect && isPerfect) celebrate();
    });

    const content = document.createElement("div");
    content.className = "min-w-0 flex-1";
    const heading = document.createElement("div");
    heading.className = "flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-x-3";
    const time = document.createElement("span");
    time.className = "rounded bg-blue-100 px-2 py-1 text-xs font-bold tabular-nums text-blue-700";
    time.textContent = `${item.start}-${item.end}`;
    const title = document.createElement("p");
    title.className = `break-words font-semibold text-slate-800 ${item.completed ? "line-through opacity-60" : ""}`;
    title.textContent = item.activity;
    heading.append(time, title);
    content.appendChild(heading);
    if (item.detail) {
      const detail = document.createElement("p");
      detail.className = "mt-1 text-sm text-slate-500";
      detail.textContent = item.detail;
      content.appendChild(detail);
    }

    const actions = document.createElement("div");
    actions.className = "planner-actions shrink-0";

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "planner-action-btn edit";
    edit.title = "Edit aktivitas";
    edit.setAttribute("aria-label", `Edit ${item.activity}`);
    edit.innerHTML = '<i data-lucide="pencil" class="h-4 w-4" aria-hidden="true"></i>';
    edit.addEventListener("click", () => {
      editDailyPlan(dateKey, item);
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "planner-action-btn remove";
    remove.title = "Hapus aktivitas";
    remove.setAttribute("aria-label", `Hapus ${item.activity}`);
    remove.innerHTML = '<i data-lucide="trash-2" class="h-4 w-4" aria-hidden="true"></i>';
    remove.addEventListener("click", () => {
      state.dailyPlans[dateKey] = (state.dailyPlans[dateKey] || []).filter((plan) => plan.id !== item.id);
      if (!state.dailyPlans[dateKey].length) delete state.dailyPlans[dateKey];
      if (editingPlanId === item.id) resetPlannerForm();
      saveDailyPlans();
      renderDailyPlanner();
      renderCalendar();
    });

    actions.append(edit, remove);
    row.append(checkbox, content, actions);
    plannerList.appendChild(row);
  });
  if (window.lucide) window.lucide.createIcons();
}

function renderTaskEditor(selectedDate) {
  const dateKey = selectedDate || taskDateInput.value;
  taskEditorList.replaceChildren();
  if (!dateKey) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Pilih tanggal untuk melihat tugas.";
    taskEditorList.appendChild(empty);
    return;
  }

  const tasks = state.personalTasks[dateKey] || [];
  if (!tasks.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada tugas.";
    taskEditorList.appendChild(empty);
    return;
  }

  tasks.forEach((task, index) => {
    const item = document.createElement("li");
    item.className = "flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2";

    const title = document.createElement("span");
    title.className = "truncate";
    title.textContent = task;

    const actions = document.createElement("div");
    actions.className = "flex shrink-0 gap-1";

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "rounded bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", `Edit tugas ${task}`);
    edit.addEventListener("click", () => {
      editingTaskIndex = index;
      editingTaskDate = dateKey;
      taskTitleInput.value = task;
      taskSubmitText.textContent = "Simpan Perubahan";
      taskCancelEditBtn.classList.remove("hidden");
      taskTitleInput.focus();
      taskTitleInput.select();
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-100";
    remove.textContent = "Hapus";
    remove.setAttribute("aria-label", `Hapus tugas ${task}`);
    remove.addEventListener("click", () => {
      const updated = (state.personalTasks[dateKey] || []).filter((_, i) => i !== index);
      if (updated.length) state.personalTasks[dateKey] = updated;
      else delete state.personalTasks[dateKey];
      if (editingTaskIndex === index) resetTaskForm();
      else if (editingTaskIndex !== null && index < editingTaskIndex) editingTaskIndex -= 1;
      savePersonalTasks();
      renderCalendar();
      renderTaskEditor(dateKey);
    });

    actions.append(edit, remove);
    item.append(title, actions);
    taskEditorList.appendChild(item);
  });
}

function resetTaskForm() {
  editingTaskIndex = null;
  editingTaskDate = null;
  taskTitleInput.value = "";
  taskSubmitText.textContent = "Simpan Tugas";
  taskCancelEditBtn.classList.add("hidden");
}

function openTaskModal(dateKey) {
  resetTaskForm();
  taskDateInput.value = dateKey;
  renderTaskEditor(dateKey);
  openModal("taskModal");
}

function renderHolidayMonthList(year, month) {
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const holidays = Object.entries(nationalHolidays).filter(([date]) => date.startsWith(monthPrefix));
  holidayMonthList.replaceChildren();

  if (!holidays.length) {
    const empty = document.createElement("li");
    empty.className = "text-slate-500";
    empty.textContent = year === 2026
      ? "Tidak ada hari libur nasional pada bulan ini."
      : "Data hari libur hanya tersedia untuk tahun 2026.";
    holidayMonthList.appendChild(empty);
    return;
  }

  holidays.forEach(([date, holiday]) => {
    const item = document.createElement("li");
    item.className = "flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2";
    const marker = document.createElement("span");
    marker.className = `mt-1.5 h-2 w-2 shrink-0 rounded-full ${holiday.type === "joint" ? "bg-amber-500" : "bg-red-500"}`;
    const text = document.createElement("span");
    const day = Number(date.slice(-2));
    const dateText = document.createElement("strong");
    dateText.className = "text-slate-800";
    dateText.textContent = `${day} ${monthNames[month]}`;
    const nameText = document.createElement("span");
    nameText.className = "text-slate-600";
    nameText.textContent = ` ${holiday.name}`;
    text.append(dateText, nameText);
    item.append(marker, text);
    holidayMonthList.appendChild(item);
  });
}

function renderCalendar() {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  monthTitle.textContent = `${monthNames[month]} ${year}`;
  renderHolidayMonthList(year, month);
  renderNoteRecap();

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const cells = [];

  for (let i = firstDay - 1; i >= 0; i--) {
    const dayNum = daysInPrevMonth - i;
    cells.push({ day: dayNum, muted: true, date: new Date(year, month - 1, dayNum) });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, muted: false, date: new Date(year, month, day) });
  }

  while (cells.length % 7 !== 0) {
    const nextDay = cells.length - (firstDay + daysInMonth) + 1;
    cells.push({ day: nextDay, muted: true, date: new Date(year, month + 1, nextDay) });
  }

  calendarGrid.replaceChildren();

  cells.forEach((cell, index) => {
    const dayIndex = index % 7;
    const isSunday = dayIndex === 0;
    const isToday =
      cell.date.getDate() === now.getDate() &&
      cell.date.getMonth() === now.getMonth() &&
      cell.date.getFullYear() === now.getFullYear();

    const dateKey = formatDateKey(cell.date);
    const selectedKey = plannerDateInput.value || formatDateKey(now);
    const tasks = state.personalTasks[dateKey] || [];
    const holiday = nationalHolidays[dateKey];
    const dailyPlans = state.dailyPlans[dateKey] || [];
    const dailyNotes = state.dailyNotes[dateKey] || [];
    const dailyCompleted = dailyPlans.filter((item) => item.completed).length;
    const isSelected = dateKey === selectedKey;

    const cellEl = document.createElement("div");
    cellEl.className = `calendar-cell border-b border-r border-slate-200 p-2 cursor-pointer transition ${
      cell.muted ? "bg-slate-50 text-slate-400" : holiday ? "bg-red-50/40" : "bg-white"
    } ${isSelected ? "ring-2 ring-inset ring-blue-300 bg-blue-50/60" : ""}`;
    cellEl.title = `Lihat detail untuk ${dateKey}`;
    cellEl.addEventListener("click", () => {
      plannerDateInput.value = dateKey;
      dailyNoteDateInput.value = dateKey;
      renderDailyPlanner();
      renderDailyNotes();
      renderCalendar();
    });

    const header = document.createElement("div");
    header.className = "mb-1 flex items-center justify-between";

    const dayLabel = document.createElement("span");
    dayLabel.className = `text-sm font-semibold ${holiday && !cell.muted ? "text-red-600" : isSunday && !cell.muted ? "text-red-500" : ""} ${
      isToday
        ? holiday
          ? "rounded-md bg-red-50 px-2 py-0.5 text-red-700 ring-2 ring-red-400"
          : "rounded-md bg-blue-500 px-2 py-0.5 text-white"
        : ""
    }`;
    dayLabel.textContent = cell.day;
    header.appendChild(dayLabel);

    if (!cell.muted) {
      const quickAdd = document.createElement("button");
      quickAdd.type = "button";
      quickAdd.dataset.date = dateKey;
      quickAdd.className = "quickAddTask text-[10px] text-blue-500 hover:underline";
      quickAdd.textContent = "+ tugas";
      quickAdd.addEventListener("click", (e) => {
        e.stopPropagation();
        openTaskModal(dateKey);
      });
      header.appendChild(quickAdd);
    }

    const badgeContainer = document.createElement("div");
    badgeContainer.className = "space-y-1";
    cellEl.append(header, badgeContainer);

    if (holiday) {
      const holidayBadge = document.createElement("span");
      holidayBadge.className = `holiday-badge rounded px-1 py-0.5 text-[10px] font-semibold leading-tight sm:px-2 ${holiday.type === "joint" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"}`;
      holidayBadge.textContent = holiday.name;
      holidayBadge.title = holiday.name;
      badgeContainer.appendChild(holidayBadge);
    }

    if (dailyPlans.length) {
      const progressBadge = document.createElement("button");
      progressBadge.type = "button";
      progressBadge.className = `daily-progress-badge block w-full rounded px-2 py-0.5 text-left text-[10px] font-semibold ${dailyCompleted === dailyPlans.length ? "bg-green-100 text-green-700" : "bg-violet-100 text-violet-700"}`;
      progressBadge.textContent = `${dailyCompleted}/${dailyPlans.length} rundown`;
      progressBadge.addEventListener("click", (e) => {
        e.stopPropagation();
        plannerDateInput.value = dateKey;
        renderDailyPlanner();
        document.getElementById("rundown").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      badgeContainer.appendChild(progressBadge);
    }

    if (dailyNotes.length) {
      const noteBadge = document.createElement("button");
      noteBadge.type = "button";
      noteBadge.className = "daily-note-badge block w-full rounded bg-amber-100 px-2 py-0.5 text-left text-[10px] font-semibold text-amber-700";
      noteBadge.textContent = `${dailyNotes.length} catatan`;
      noteBadge.addEventListener("click", (e) => {
        e.stopPropagation();
        dailyNoteDateInput.value = dateKey;
        renderDailyNotes();
        dailyNoteList.closest("article").scrollIntoView({ behavior: "smooth", block: "start" });
      });
      badgeContainer.appendChild(noteBadge);
    }

    tasks.slice(0, 3).forEach((task) => {
      const badge = document.createElement("span");
      badge.className = "task-badge block truncate rounded bg-blue-100 px-2 py-0.5 text-[10px] text-blue-700";
      badge.textContent = task;
      badgeContainer.appendChild(badge);
    });

    if (tasks.length > 3) {
      const more = document.createElement("span");
      more.className = "block text-[10px] text-slate-500";
      more.textContent = `+${tasks.length - 3} tugas lagi`;
      badgeContainer.appendChild(more);
    }

    calendarGrid.appendChild(cellEl);
  });
}

function renderEvents() {
  eventsList.replaceChildren();
  const todayKey = formatDateKey(new Date());
  const upcomingEvents = state.events.filter((event) => event.date >= todayKey).slice(0, 8);
  if (!upcomingEvents.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada acara mendatang.";
    eventsList.appendChild(empty);
  } else {
    upcomingEvents.forEach((event) => {
      const item = document.createElement("li");
      item.className = "rounded-lg border border-slate-200 p-3";
      const date = document.createElement("p");
      date.className = "text-xs font-semibold text-blue-600";
      date.textContent = event.date || "Tanpa tanggal";
      const title = document.createElement("p");
      title.className = "mt-1 text-sm font-medium text-slate-700";
      title.textContent = event.title || "(Tanpa judul)";
      item.append(date, title);
      eventsList.appendChild(item);
    });
  }

  const editor = document.getElementById("eventsEditorList");
  editor.replaceChildren();
  if (!state.events.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada data acara.";
    editor.appendChild(empty);
  } else {
    state.events.forEach((event) => {
      const item = document.createElement("li");
      item.className = "flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2";
      const content = document.createElement("div");
      const date = document.createElement("p");
      date.className = "text-xs text-blue-600";
      date.textContent = event.date || "Tanpa tanggal";
      const title = document.createElement("p");
      title.className = "font-medium";
      title.textContent = event.title || "(Tanpa judul)";
      content.append(date, title);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-600";
      remove.textContent = "Hapus";
      remove.addEventListener("click", async () => {
      if (!isAdmin) return;
        await apiRequest(`/api/events/${encodeURIComponent(event.id)}`, { method: "DELETE" });
        await loadSharedData();
      });

      item.append(content, remove);
      editor.appendChild(item);
    });
  }
}

function renderTodaySchedule() {
  const dayKey = dayMap[new Date().getDay()];
  todayScheduleLabel.textContent = `Hari ini: ${dayNameMap[dayKey] || "-"}`;
  const todayData = state.schedule[dayKey] || { lessons: [] };
  const lessons = Array.isArray(todayData.lessons) ? todayData.lessons : [];
  todayScheduleTable.replaceChildren();

  if (!lessons.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 3;
    cell.className = "px-3 py-3 text-center text-slate-500";
    cell.textContent = "Belum ada jadwal hari ini.";
    row.appendChild(cell);
    todayScheduleTable.appendChild(row);
  } else {
    lessons.forEach((lesson) => {
      const row = document.createElement("tr");
      ["teacher", "time", "subject"].forEach((field) => {
        const cell = document.createElement("td");
        cell.className = "px-3 py-2";
        cell.textContent = lesson[field] || "-";
        row.appendChild(cell);
      });
      todayScheduleTable.appendChild(row);
    });
  }

  renderScheduleEditor();
}

function renderScheduleEditor() {
  const day = document.getElementById("scheduleDay").value;
  const list = document.getElementById("scheduleEditorList");
  const lessons = (state.schedule[day] && state.schedule[day].lessons) || [];
  list.replaceChildren();

  if (!lessons.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada jadwal untuk hari ini.";
    list.appendChild(empty);
    return;
  }

  lessons.forEach((item, i) => {
    const row = document.createElement("li");
    row.className = "flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-2";

    const text = document.createElement("p");
    const time = document.createElement("span");
    time.className = "font-semibold";
    time.textContent = item.time || "-";
    text.append(time, document.createTextNode(` - ${item.subject || "-"} (${item.teacher || "-"})`));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-600";
    remove.textContent = "Hapus";
    remove.addEventListener("click", async () => {
      if (!isAdmin) return;
      await updateScheduleLessons(day, (current) => current.filter((_, idx) => idx !== i));
    });

    row.append(text, remove);
    list.appendChild(row);
  });
}

async function updateScheduleLessons(day, updater) {
  const current = state.schedule[day] && Array.isArray(state.schedule[day].lessons)
    ? state.schedule[day].lessons
    : [];
  const saved = await apiRequest(`/api/schedule/${encodeURIComponent(day)}`, {
    method: "PUT",
    body: JSON.stringify({ lessons: updater(current) }),
  });
  state.schedule[day] = saved;
  renderTodaySchedule();
}

function renderAnnouncements() {
  if (announcementList) {
    announcementList.replaceChildren();
    if (!state.announcements.length) {
      const empty = document.createElement("li");
      empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
      empty.textContent = "Belum ada pengingat.";
      announcementList.appendChild(empty);
    } else {
      state.announcements.forEach((item) => {
        const row = document.createElement("li");
        row.className = "rounded-lg border border-slate-200 p-3 text-sm";
        row.textContent = `• ${item.text || "(Kosong)"}`;
        announcementList.appendChild(row);
      });
    }
  }

  const editor = document.getElementById("announcementEditorList");
  editor.replaceChildren();
  if (!state.announcements.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada pengingat.";
    editor.appendChild(empty);
  } else {
    state.announcements.forEach((item) => {
      const row = document.createElement("li");
      row.className = "flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2";
      const text = document.createElement("span");
      text.textContent = item.text || "(Kosong)";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-600";
      remove.textContent = "Hapus";
      remove.addEventListener("click", async () => {
      if (!isAdmin) return;
        await apiRequest(`/api/announcements/${encodeURIComponent(item.id)}`, { method: "DELETE" });
        await loadSharedData();
      });
      row.append(text, remove);
      editor.appendChild(row);
    });
  }
}

function updateAdminUI() {
  const editButtons = ["editEventsBtn", "editScheduleBtn", "editAnnouncementsBtn"];
  editButtons.forEach((id) => {
    document.getElementById(id)?.classList.toggle("hidden", !isAdmin);
  });

  let logoutBtn = document.getElementById("logoutAdminBtn");
  if (isAdmin) {
    if (!logoutBtn) {
      logoutBtn = document.createElement("button");
      logoutBtn.id = "logoutAdminBtn";
      logoutBtn.className = "fixed bottom-3 left-3 rounded-full bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-md hover:bg-blue-700";
      logoutBtn.textContent = "Logout Admin";
      document.body.appendChild(logoutBtn);
      logoutBtn.addEventListener("click", async () => {
        try {
          await disablePushNotifications();
          await apiRequest("/api/logout", { method: "POST" });
          await applySession(null);
          await loadSharedData();
        } catch (err) {
          console.error("Logout admin gagal:", err);
        }
      });
    }
  } else if (logoutBtn) {
    logoutBtn.remove();
  }
}

async function applySession(user) {
  currentUser = user;
  isAdmin = !!(user && user.isAdmin);
  updateAdminUI();
  userAccountForm.classList.toggle("hidden", !!user);
  userLogoutBtn.classList.toggle("hidden", !user);
  userLogoutAllBtn.classList.toggle("hidden", !user);
  void refreshNotificationSettings();

  if (user) {
    const guestData = readPersonalData("guest");
    loadPersonalData(`user:${user.id}`);
    personalDataChangedDuringSync = false;
    userAccountMsg.textContent = `Sinkron aktif untuk ${user.email}`;
    syncStatus.textContent = "Memuat data akun…";
    try {
      isLoadingUserData = true;
      const remoteData = await apiRequest("/api/user-data");
      const adoptedGuestData = adoptGuestDataWhenAccountIsEmpty(guestData, remoteData);
      const winner = adoptedGuestData ? "local" : mergePersonalData(remoteData);
      // Template mingguan yang dibuat saat belum login ikut pindah ke akun yang template-nya masih kosong.
      const guestTemplate = normalizeTemplate(readStoredMap("weeklyTemplate", "guest"));
      const adoptedTemplate = !hasTemplateItems(state.weeklyTemplate) && hasTemplateItems(guestTemplate);
      if (adoptedTemplate) {
        state.weeklyTemplate = guestTemplate;
        persistPersonalData();
      }
      isLoadingUserData = false;
      personalDataChangedDuringSync = false;
      renderCalendar();
      renderDailyPlanner();
      renderDailyNotes();
      if (!remoteData.dataVersion || winner === "local" || adoptedTemplate) await saveUserData();
      syncStatus.textContent = adoptedGuestData
        ? "Data laptop sudah dipindahkan ke akun dan tersinkron."
        : "Data akun sudah tersinkron.";
    } catch (err) {
      console.warn("Data akun tidak dapat dimuat.", err);
      isLoadingUserData = false;
      const changedDuringSync = personalDataChangedDuringSync;
      personalDataChangedDuringSync = false;
      if (changedDuringSync) await saveUserData();
      syncStatus.textContent = "Data akun tidak dapat dimuat; memakai salinan perangkat.";
    }
    closeModal("loginModal");
  } else {
    loadPersonalData("guest");
    userAccountMsg.textContent = "Login dengan akun yang sudah dibuat di server.";
    syncStatus.textContent = "Mode perangkat: data tidak dikirim ke akun mana pun.";
    renderCalendar();
    renderDailyPlanner();
    renderDailyNotes();
  }
  autoFillWeeklyTemplate();
}

async function loadSharedData() {
  try {
    const [events, schedule, announcements] = await Promise.all([
      apiRequest("/api/events"),
      apiRequest("/api/schedule"),
      apiRequest("/api/announcements"),
    ]);
    state.events = Array.isArray(events) ? events : [];
    state.schedule = schedule && typeof schedule === "object" ? schedule : {};
    state.announcements = Array.isArray(announcements) ? announcements : [];
    renderEvents();
    renderTodaySchedule();
    renderAnnouncements();
  } catch (err) {
    console.warn("Data bersama tidak dapat dimuat.", err);
    eventsList.innerHTML = '<li class="rounded-lg bg-red-50 p-3 text-red-700">Acara tidak dapat dimuat. Periksa koneksi lalu coba lagi.</li>';
    todayScheduleTable.innerHTML = '<tr><td colspan="3" class="px-3 py-3 text-center text-red-700">Jadwal tidak dapat dimuat.</td></tr>';
    if (announcementList) announcementList.innerHTML = '<li class="rounded-lg bg-red-50 p-3 text-red-700">Pengingat tidak dapat dimuat.</li>';
  }
}

async function fetchHolidays() {
  try {
    const cached = localStorage.getItem("cached_holidays_v1");
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && typeof parsed === "object") {
        Object.assign(nationalHolidays, parsed);
        renderCalendar();
      }
    }
  } catch (e) {
    console.warn("Gagal membaca cache hari libur lokal.", e);
  }

  try {
    let data = null;
    try {
      data = await apiRequest("/api/holidays");
    } catch (e) {
      const res = await fetch("https://raw.githubusercontent.com/guangrei/APIHariLibur_V2/main/holidays.json");
      if (res.ok) data = await res.json();
    }

    if (data && typeof data === "object") {
      let updated = false;
      for (const [dateKey, val] of Object.entries(data)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && val && typeof val === "object" && val.summary) {
          const summary = String(val.summary).trim();
          const isJoint = /cuti bersama|joint/i.test(summary);
          nationalHolidays[dateKey] = {
            name: summary,
            type: isJoint ? "joint" : "national",
          };
          updated = true;
        }
      }
      if (updated) {
        try {
          localStorage.setItem("cached_holidays_v1", JSON.stringify(nationalHolidays));
        } catch (e) {}
        renderCalendar();
      }
    }
  } catch (err) {
    console.warn("Tidak dapat memperbarui hari libur dari API.", err);
  }
}

async function initBackend() {
  try {
    const sessionData = await apiRequest("/api/me");
    await applySession(sessionData.user);
  } catch (err) {
    console.warn("Session belum dapat diperiksa.", err);
    await applySession(null);
  }
  await Promise.all([loadSharedData(), fetchHolidays()]);
}

function timeValueToParts(value) {
  const [hourText, minuteText] = String(value || "08:00").split(":");
  const hour = Number(hourText) || 0;
  const minute = Number(minuteText) || 0;
  return {
    hour: Math.min(Math.max(hour, 0), 23),
    minute: Math.min(Math.max(minute, 0), 59),
  };
}

function formatTimeParts(hour, minute) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function timeToMinutes(value) {
  const { hour, minute } = timeValueToParts(value);
  return hour * 60 + minute;
}

function minutesToTime(totalMinutes) {
  const clamped = Math.min(Math.max(totalMinutes, 0), 23 * 60 + 59);
  return formatTimeParts(Math.floor(clamped / 60), clamped % 60);
}

function syncEndAfterStartChange() {
  const endInput = document.getElementById("plannerEnd");
  const startInput = document.getElementById("plannerStart");
  const startMinutes = Math.min(timeToMinutes(startInput.value), 23 * 60 + 54);
  const endMinutes = timeToMinutes(document.getElementById("plannerEnd").value);
  if (timeToMinutes(startInput.value) !== startMinutes) updateTimeFieldDisplay("plannerStart", minutesToTime(startMinutes));
  const minEnd = Math.min(startMinutes + 5, 23 * 60 + 59);
  if (endMinutes - startMinutes < 5) {
    updateTimeFieldDisplay("plannerEnd", minutesToTime(minEnd));
  }
}

const timePickerState = {
  fieldId: "plannerStart",
  mode: "hour",
  period: 0,
  hour: 8,
  minute: 0,
};

function clampPickerTime() {
  const min = timePickerState.fieldId === "plannerEnd"
    ? Math.min(timeToMinutes(document.getElementById("plannerStart").value) + 5, 23 * 60 + 59)
    : 0;
  const max = timePickerState.fieldId === "plannerStart" ? 23 * 60 + 54 : 23 * 60 + 59;
  const nextMinutes = Math.min(Math.max(timePickerState.hour * 60 + timePickerState.minute, min), max);
  timePickerState.hour = Math.floor(nextMinutes / 60);
  timePickerState.minute = nextMinutes % 60;
  timePickerState.period = timePickerState.hour >= 12 ? 12 : 0;
}

function updateTimeDisplay() {
  clampPickerTime();
  const display = formatTimeParts(timePickerState.hour, timePickerState.minute);
  document.getElementById("timeDisplay").textContent = display;
  const hint = document.getElementById("timePickerHint");
  hint.textContent = timePickerState.fieldId === "plannerEnd"
    ? `Minimal selesai ${minutesToTime(timeToMinutes(document.getElementById("plannerStart").value) + 5)}`
    : `Putaran ${timePickerState.period === 12 ? "12-23" : "00-11"}`;
  document.querySelectorAll(".time-period-btn").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.timePeriod) === timePickerState.period);
  });
}

function setTimePickerValue(hour, minute) {
  timePickerState.hour = hour;
  timePickerState.minute = minute;
  updateTimeDisplay();
  updateDialNumbers();
}

function hourFromDial(value) {
  return timePickerState.period + (value === 12 ? 0 : value);
}

function updateDialNumbers() {
  const dial = document.getElementById("timePickerDial");
  const hand = document.getElementById("timePickerHand");
  const values = timePickerState.mode === "hour"
    ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  const boundaryMin = timePickerState.fieldId === "plannerEnd"
    ? Math.min(timeToMinutes(document.getElementById("plannerStart").value) + 5, 23 * 60 + 59)
    : 0;
  const boundaryMax = timePickerState.fieldId === "plannerStart" ? 23 * 60 + 54 : 23 * 60 + 59;

  dial.replaceChildren();
  values.forEach((item, index) => {
    const angle = (-Math.PI / 2) + (index / values.length) * (Math.PI * 2);
    const x = 141 + Math.cos(angle) * 100;
    const y = 141 + Math.sin(angle) * 100;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "time-picker-number";
    button.style.left = `${x}px`;
    button.style.top = `${y}px`;

    const candidateHour = timePickerState.mode === "hour" ? hourFromDial(item) : timePickerState.hour;
    const candidateMinute = timePickerState.mode === "minute" ? item : timePickerState.minute;
    const candidateMinutes = candidateHour * 60 + candidateMinute;
    button.disabled = candidateMinutes < boundaryMin || candidateMinutes > boundaryMax;
    button.textContent = timePickerState.mode === "hour"
      ? String(item).padStart(2, "0")
      : String(item).padStart(2, "0");
    const selected = timePickerState.mode === "hour"
      ? candidateHour === timePickerState.hour
      : item === timePickerState.minute;
    if (selected) button.classList.add("selected");
    button.addEventListener("click", () => {
      if (button.disabled) return;
      if (timePickerState.mode === "hour") setTimePickerValue(candidateHour, timePickerState.minute);
      else setTimePickerValue(timePickerState.hour, item);
    });
    dial.appendChild(button);
  });

  const handAngle = timePickerState.mode === "hour"
    ? ((timePickerState.hour % 12) || 0) * 30
    : timePickerState.minute * 6;
  hand.style.transform = `translate(-50%, -100%) rotate(${handAngle}deg)`;
}

function openTimePicker(targetFieldId) {
  const parts = timeValueToParts(document.getElementById(targetFieldId).value);
  timePickerState.fieldId = targetFieldId;
  timePickerState.mode = "hour";
  timePickerState.hour = parts.hour;
  timePickerState.minute = parts.minute;
  timePickerState.period = parts.hour >= 12 ? 12 : 0;
  document.getElementById("timePickerTitle").textContent = targetFieldId === "plannerStart" ? "Waktu mulai" : "Waktu selesai";
  document.querySelectorAll(".time-mode-btn").forEach((button) => {
    button.classList.toggle("active", button.dataset.timeMode === "hour");
  });
  updateTimeDisplay();
  updateDialNumbers();
  openModal("timePickerModal");
}

// ===== Event bindings =====
document.getElementById("prevMonthBtn").addEventListener("click", () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
  renderCalendar();
});

document.getElementById("nextMonthBtn").addEventListener("click", () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
  renderCalendar();
});

plannerDateInput.value = formatDateKey(new Date());
plannerDateInput.addEventListener("change", () => {
  editingPlanId = null;
  plannerSubmitText.textContent = "Tambah aktivitas";
  plannerCancelEditBtn.classList.add("hidden");
  plannerCancelEditBtn.classList.remove("inline-flex");
  renderDailyPlanner();
});
dailyNoteDateInput.value = formatDateKey(new Date());
dailyNoteDateInput.addEventListener("change", renderDailyNotes);
document.querySelectorAll(".note-recap-range").forEach((button) => {
  button.addEventListener("click", () => {
    noteRecapRange = button.dataset.noteRecapRange === "year" ? "year" : "month";
    document.querySelectorAll(".note-recap-range").forEach((option) => {
      const active = option.dataset.noteRecapRange === noteRecapRange;
      option.classList.toggle("bg-white", active);
      option.classList.toggle("text-blue-700", active);
      option.classList.toggle("shadow-sm", active);
      option.classList.toggle("text-slate-600", !active);
    });
    renderNoteRecap();
  });
});
document.querySelectorAll(".time-input-trigger").forEach((button) => {
  button.addEventListener("click", () => openTimePicker(button.dataset.target));
});
plannerCancelEditBtn.addEventListener("click", () => {
  resetPlannerForm();
});
document.querySelectorAll(".time-period-btn").forEach((button) => {
  button.addEventListener("click", () => {
    timePickerState.period = Number(button.dataset.timePeriod);
    const dialHour = timePickerState.hour % 12 || 12;
    setTimePickerValue(hourFromDial(dialHour), timePickerState.minute);
  });
});
document.querySelectorAll(".time-mode-btn").forEach((button) => {
  button.addEventListener("click", () => {
    timePickerState.mode = button.dataset.timeMode;
    document.querySelectorAll(".time-mode-btn").forEach((item) => {
      item.classList.toggle("active", item === button);
    });
    updateDialNumbers();
  });
});
document.getElementById("timePickerSet").addEventListener("click", () => {
  updateTimeFieldDisplay(timePickerState.fieldId, formatTimeParts(timePickerState.hour, timePickerState.minute));
  if (timePickerState.fieldId === "plannerStart") syncEndAfterStartChange();
  closeModal("timePickerModal");
});
syncEndAfterStartChange();

document.getElementById("plannerForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const dateKey = plannerDateInput.value;
  const start = document.getElementById("plannerStart").value;
  const end = document.getElementById("plannerEnd").value;
  const activity = document.getElementById("plannerActivity").value.trim();
  const detail = document.getElementById("plannerDetail").value.trim();
  const formError = document.getElementById("plannerFormError");
  if (!dateKey || !start || !end || !activity) return;
  if (timeToMinutes(end) - timeToMinutes(start) < 5) {
    formError.textContent = "Jam selesai minimal 5 menit setelah jam mulai.";
    formError.classList.remove("hidden");
    document.getElementById("plannerEnd").focus();
    return;
  }
  formError.classList.add("hidden");

  if (!state.dailyPlans[dateKey]) state.dailyPlans[dateKey] = [];
  if (editingPlanId) {
    const target = state.dailyPlans[dateKey].find((plan) => plan.id === editingPlanId);
    if (!target) {
      formError.textContent = "Aktivitas yang diedit tidak ditemukan.";
      formError.classList.remove("hidden");
      resetPlannerForm();
      renderDailyPlanner();
      return;
    }
    target.start = start;
    target.end = end;
    target.activity = activity;
    target.detail = detail;
  } else {
    state.dailyPlans[dateKey].push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      start,
      end,
      activity,
      detail,
      completed: false,
    });
  }
  saveDailyPlans();
  resetPlannerForm();
  renderDailyPlanner();
  renderCalendar();
});

document.getElementById("dailyNoteForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const dateKey = dailyNoteDateInput.value || formatDateKey(new Date());
  const textInput = document.getElementById("dailyNoteText");
  const text = textInput.value.trim();
  const type = new FormData(e.target).get("dailyNoteType") === "Ide" ? "Ide" : "Masalah";
  if (!text) return;

  if (!state.dailyNotes[dateKey]) state.dailyNotes[dateKey] = [];
  state.dailyNotes[dateKey].unshift({
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    type,
    text,
    createdAt: new Date().toISOString(),
  });
  saveDailyNotes();
  textInput.value = "";
  renderDailyNotes();
  renderCalendar();
});

document.getElementById("openAdminBtn").addEventListener("click", () => openModal("loginModal"));
document.getElementById("topAddTaskBtn").addEventListener("click", () => {
  openTaskModal(formatDateKey(new Date()));
});
document.getElementById("sidebarAddTaskBtn").addEventListener("click", () => {
  openTaskModal(formatDateKey(new Date()));
});
document.getElementById("mobileAddTaskBtn").addEventListener("click", () => {
  openTaskModal(formatDateKey(new Date()));
});

taskDateInput.addEventListener("change", () => {
  resetTaskForm();
  renderTaskEditor(taskDateInput.value);
});
taskCancelEditBtn.addEventListener("click", resetTaskForm);

document.getElementById("editEventsBtn").addEventListener("click", () => openModal("eventsModal"));
document.getElementById("editScheduleBtn").addEventListener("click", () => openModal("scheduleModal"));
document.getElementById("editAnnouncementsBtn")?.addEventListener("click", () => openModal("announcementsModal"));

document.querySelectorAll(".closeModal").forEach((btn) => {
  btn.addEventListener("click", () => closeAllModals());
});

allModals.forEach((id) => {
  const modal = document.getElementById(id);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal(id);
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeAllModals();
  }
});

userAccountForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("userEmail").value.trim();
  const password = document.getElementById("userPassword").value;
  try {
    const user = await apiRequest("/api/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    userAccountMsg.textContent = "Login berhasil. Data sedang disinkronkan.";
    e.target.reset();
    await applySession(user);
  } catch (err) {
    userAccountMsg.textContent = err.status === 401
      ? "Email atau password salah."
      : "Login belum berhasil. Silakan coba lagi.";
  }
});

userLogoutBtn.addEventListener("click", async () => {
  try {
    await disablePushNotifications();
    await apiRequest("/api/logout", { method: "POST" });
    await applySession(null);
  } catch (err) {
    console.error("Logout gagal:", err);
  }
});

userLogoutAllBtn.addEventListener("click", async () => {
  if (!window.confirm("Keluar dari semua perangkat (HP, laptop, dll.)? Pengingat di perangkat lain juga dimatikan sampai login lagi.")) return;
  try {
    await apiRequest("/api/logout-all", { method: "POST" });
    await applySession(null);
  } catch (err) {
    console.error("Logout semua perangkat gagal:", err);
  }
});

document.getElementById("taskForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const date = taskDateInput.value;
  const title = taskTitleInput.value.trim();
  if (!date || !title) return;

  if (editingTaskIndex !== null && editingTaskDate) {
    if (editingTaskDate === date) {
      if (!state.personalTasks[date]) state.personalTasks[date] = [];
      state.personalTasks[date][editingTaskIndex] = title;
    } else {
      if (state.personalTasks[editingTaskDate]) {
        state.personalTasks[editingTaskDate] = state.personalTasks[editingTaskDate].filter((_, i) => i !== editingTaskIndex);
        if (!state.personalTasks[editingTaskDate].length) delete state.personalTasks[editingTaskDate];
      }
      if (!state.personalTasks[date]) state.personalTasks[date] = [];
      state.personalTasks[date].push(title);
    }
  } else {
    if (!state.personalTasks[date]) state.personalTasks[date] = [];
    state.personalTasks[date].push(title);
  }
  savePersonalTasks();
  renderCalendar();
  resetTaskForm();
  renderTaskEditor(date);
  closeModal("taskModal");
});

document.getElementById("eventForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;

  const date = document.getElementById("eventDate").value;
  const title = document.getElementById("eventTitle").value.trim();
  if (!date || !title) return;

  await apiRequest("/api/events", {
    method: "POST",
    body: JSON.stringify({ date, title }),
  });
  await loadSharedData();
  e.target.reset();
});

document.getElementById("scheduleDay").addEventListener("change", renderScheduleEditor);

document.getElementById("addScheduleItemBtn").addEventListener("click", async () => {
  if (!isAdmin) return;
  const day = document.getElementById("scheduleDay").value;
  const teacher = document.getElementById("scheduleTeacher").value.trim();
  const time = document.getElementById("scheduleTime").value.trim();
  const subject = document.getElementById("scheduleSubject").value.trim();

  if (!teacher || !time || !subject) return;

  await updateScheduleLessons(day, (existing) => [...existing, { teacher, time, subject }]);

  document.getElementById("scheduleTeacher").value = "";
  document.getElementById("scheduleTime").value = "";
  document.getElementById("scheduleSubject").value = "";
});

document.getElementById("announcementForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAdmin) return;

  const text = document.getElementById("announcementText").value.trim();
  if (!text) return;

  await apiRequest("/api/announcements", {
    method: "POST",
    body: JSON.stringify({ text }),
  });
  await loadSharedData();

  e.target.reset();
});


// ---------------------------------------------------------------------------
// Template rundown mingguan
// ---------------------------------------------------------------------------
const templateDayTabs = document.getElementById("templateDayTabs");
const templateItemList = document.getElementById("templateItemList");
const templateForm = document.getElementById("templateForm");
const templateStatus = document.getElementById("templateStatus");
let templateDay = String(new Date().getDay());
let editingTemplateItemId = null;

function templateToday() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function isNationalHoliday(dateKey) {
  return Boolean(nationalHolidays[dateKey]);
}

function setTemplateStatus(message) {
  templateStatus.textContent = message;
}

function applyWeeklyTemplate({ replace = false } = {}) {
  const result = applyTemplate(state.dailyPlans, state.weeklyTemplate, {
    today: templateToday(),
    weeks: 4,
    replace,
    isHoliday: isNationalHoliday,
  });
  if (result.added || replace) {
    state.dailyPlans = result.plans;
    saveDailyPlans();
    renderCalendar();
    renderDailyPlanner();
  }
  return result;
}

function autoFillWeeklyTemplate() {
  if (!state.weeklyTemplate.autoFill || !hasTemplateItems(state.weeklyTemplate)) return;
  if (isLoadingUserData) return;
  applyWeeklyTemplate();
}

function resetTemplateForm() {
  editingTemplateItemId = null;
  templateForm.reset();
  document.getElementById("templateStart").value = "08:00";
  document.getElementById("templateEnd").value = "09:00";
  document.getElementById("templateRemind").checked = true;
  document.getElementById("templateSubmitText").textContent = "Tambah ke hari ini";
  document.getElementById("templateCancelEditBtn").classList.add("hidden");
}

function renderTemplateEditor() {
  templateDayTabs.replaceChildren();
  DAY_LABELS.forEach(([day, label]) => {
    const button = document.createElement("button");
    const count = (state.weeklyTemplate.days[day] || []).length;
    button.type = "button";
    button.textContent = count ? `${label} (${count})` : label;
    button.className = `rounded-lg px-3 py-2 text-xs font-semibold ${day === templateDay ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`;
    button.addEventListener("click", () => {
      templateDay = day;
      resetTemplateForm();
      renderTemplateEditor();
    });
    templateDayTabs.appendChild(button);
  });

  document.getElementById("templateSubmitText").textContent = editingTemplateItemId ? "Simpan perubahan" : `Tambah ke ${DAY_LABELS.find(([d]) => d === templateDay)[1]}`;
  document.getElementById("templateAutoFill").checked = state.weeklyTemplate.autoFill;

  templateItemList.replaceChildren();
  const items = state.weeklyTemplate.days[templateDay] || [];
  if (!items.length) {
    const empty = document.createElement("li");
    empty.className = "rounded-lg bg-slate-50 p-3 text-slate-500";
    empty.textContent = "Belum ada aktivitas di hari ini. Tambahkan lewat form di bawah, atau impor template.";
    templateItemList.appendChild(empty);
    return;
  }
  items.forEach((item) => {
    const row = document.createElement("li");
    row.className = "flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3";
    const text = document.createElement("div");
    text.className = "min-w-0";
    const title = document.createElement("p");
    title.className = "break-words font-semibold text-slate-800";
    title.textContent = `${item.start}–${item.end}  ${item.activity}${item.remind === false ? "" : "  🔔"}${item.work ? "  (kerja)" : ""}`;
    const detail = document.createElement("p");
    detail.className = "break-words text-xs text-slate-500";
    detail.textContent = item.detail || "";
    text.append(title, detail);
    const actions = document.createElement("div");
    actions.className = "flex shrink-0 gap-1";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "rounded bg-slate-100 px-2 py-1 text-xs font-semibold hover:bg-slate-200";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => {
      editingTemplateItemId = item.id;
      document.getElementById("templateStart").value = item.start;
      document.getElementById("templateEnd").value = item.end;
      document.getElementById("templateActivity").value = item.activity;
      document.getElementById("templateDetail").value = item.detail || "";
      document.getElementById("templateRemind").checked = item.remind !== false;
      document.getElementById("templateWork").checked = item.work === true;
      document.getElementById("templateSubmitText").textContent = "Simpan perubahan";
      document.getElementById("templateCancelEditBtn").classList.remove("hidden");
      document.getElementById("templateActivity").focus();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-100";
    remove.textContent = "Hapus";
    remove.addEventListener("click", () => {
      state.weeklyTemplate.days[templateDay] = items.filter((entry) => entry.id !== item.id);
      saveWeeklyTemplate();
      resetTemplateForm();
      renderTemplateEditor();
      setTemplateStatus("Item dihapus dari template. Klik \"Terapkan ulang\" agar tanggal ke depan ikut berubah.");
    });
    actions.append(edit, remove);
    row.append(text, actions);
    templateItemList.appendChild(row);
  });
}

templateForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const item = normalizeItem({
    id: editingTemplateItemId || newItemId(),
    start: document.getElementById("templateStart").value,
    end: document.getElementById("templateEnd").value,
    activity: document.getElementById("templateActivity").value,
    detail: document.getElementById("templateDetail").value,
    remind: document.getElementById("templateRemind").checked ? undefined : false,
    work: document.getElementById("templateWork").checked,
  });
  if (!item) {
    setTemplateStatus("Isi nama aktivitas, dan pastikan jam selesai setelah jam mulai.");
    return;
  }
  const list = (state.weeklyTemplate.days[templateDay] || []).filter((entry) => entry.id !== item.id);
  state.weeklyTemplate.days[templateDay] = [...list, item].sort((a, b) => a.start.localeCompare(b.start));
  saveWeeklyTemplate();
  resetTemplateForm();
  renderTemplateEditor();
  setTemplateStatus("Tersimpan di template. Tanggal yang sudah terisi tidak berubah sampai kamu klik \"Terapkan ulang\".");
});

document.getElementById("templateCancelEditBtn").addEventListener("click", () => {
  resetTemplateForm();
  renderTemplateEditor();
});

document.getElementById("templateAutoFill").addEventListener("change", (e) => {
  state.weeklyTemplate.autoFill = e.target.checked;
  saveWeeklyTemplate();
  setTemplateStatus(e.target.checked ? "Isi otomatis aktif: 4 minggu ke depan terisi tiap aplikasi dibuka." : "Isi otomatis mati.");
});

document.getElementById("templateFillBtn").addEventListener("click", () => {
  if (!hasTemplateItems(state.weeklyTemplate)) {
    setTemplateStatus("Template masih kosong.");
    return;
  }
  const result = applyWeeklyTemplate();
  setTemplateStatus(result.added ? `${result.added} aktivitas ditambahkan di ${result.days} hari.` : "Tidak ada yang perlu ditambahkan: 4 minggu ke depan sudah terisi.");
});

document.getElementById("templateReplaceBtn").addEventListener("click", () => {
  if (!hasTemplateItems(state.weeklyTemplate)) {
    setTemplateStatus("Template masih kosong.");
    return;
  }
  if (!window.confirm("Ganti semua aktivitas hasil template dari hari ini ke depan? Perubahan manual pada tanggal tertentu akan hilang. Aktivitas buatanmu sendiri tidak disentuh.")) return;
  const result = applyWeeklyTemplate({ replace: true });
  setTemplateStatus(`Diterapkan ulang: ${result.added} aktivitas di ${result.days} hari.`);
});

document.getElementById("templateExportBtn").addEventListener("click", async () => {
  const text = JSON.stringify(state.weeklyTemplate, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    setTemplateStatus("Template tersalin ke clipboard sebagai cadangan.");
  } catch {
    document.getElementById("templateImportText").value = text;
    setTemplateStatus("Salin teks di kotak impor sebagai cadangan.");
  }
});

document.getElementById("templateImportBtn").addEventListener("click", () => {
  const box = document.getElementById("templateImportText");
  try {
    const imported = parseTemplateJson(box.value);
    if (hasTemplateItems(state.weeklyTemplate) && !window.confirm("Template yang sekarang akan diganti. Lanjutkan?")) return;
    state.weeklyTemplate = imported;
    saveWeeklyTemplate();
    box.value = "";
    resetTemplateForm();
    renderTemplateEditor();
    setTemplateStatus("Template berhasil diimpor. Klik \"Terapkan ulang\" untuk mengisi tanggal ke depan.");
  } catch {
    setTemplateStatus("Teks impor tidak valid atau template kosong.");
  }
});

document.getElementById("openTemplateBtn").addEventListener("click", () => {
  resetTemplateForm();
  setTemplateStatus("");
  renderTemplateEditor();
  openModal("templateModal");
});

renderCalendar();
renderDailyPlanner();
renderDailyNotes();
renderEvents();
document.getElementById("scheduleDay").value = dayMap[new Date().getDay()];
renderTodaySchedule();
renderAnnouncements();
initBackend();
window.setInterval(() => {
  if (!document.hidden) {
    loadSharedData();
  }
}, 30_000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    loadSharedData();
  }
});
window.setInterval(refreshForDateChange, 60_000);
if (window.lucide) window.lucide.createIcons();
