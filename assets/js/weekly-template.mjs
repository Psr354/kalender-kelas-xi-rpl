// Template rundown mingguan: logika murni (tanpa DOM) agar mudah diuji.
// Bentuk data: { days: { "1": [item…], …, "0": [item…] }, autoFill: true }
// item: { id, start:"HH:MM", end:"HH:MM", activity, detail, remind?:false, work?:true }

export const DAY_LABELS = [["1", "Sen"], ["2", "Sel"], ["3", "Rab"], ["4", "Kam"], ["5", "Jum"], ["6", "Sab"], ["0", "Min"]];
export const TEMPLATE_PREFIX = "tpl-";
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function newItemId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const start = String(raw.start || "");
  const end = String(raw.end || "");
  const activity = String(raw.activity || "").trim().slice(0, 80);
  if (!TIME.test(start) || !TIME.test(end) || end <= start || !activity) return null;
  const item = {
    id: String(raw.id || "").trim().slice(0, 40) || newItemId(),
    start,
    end,
    activity,
    detail: String(raw.detail || "").trim().slice(0, 140),
  };
  if (raw.remind === false) item.remind = false;
  if (raw.work === true) item.work = true;
  return item;
}

export function normalizeTemplate(raw) {
  const source = raw && typeof raw === "object" && raw.days && typeof raw.days === "object" ? raw.days : {};
  const days = {};
  for (const [day] of DAY_LABELS) {
    const list = Array.isArray(source[day]) ? source[day] : [];
    days[day] = list.map(normalizeItem).filter(Boolean).sort((a, b) => a.start.localeCompare(b.start));
  }
  return { days, autoFill: !raw || raw.autoFill !== false };
}

export function parseTemplateJson(text) {
  const template = normalizeTemplate(JSON.parse(text));
  if (!hasTemplateItems(template)) throw new Error("template_kosong");
  return template;
}

export function hasTemplateItems(template) {
  return Boolean(template && template.days && Object.values(template.days).some((list) => Array.isArray(list) && list.length));
}

export function formatDateKey(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Menempelkan template ke rundown beberapa minggu ke depan mulai `today`.
 * - Default: hanya tanggal yang belum punya item template (hasil edit per tanggal tidak ditimpa).
 * - replace: ganti semua item template dari hari ini ke depan (centang tetap terjaga untuk item yang sama).
 * - Item `work` dilewati pada tanggal libur (isHoliday).
 * Item di luar template (buatan sendiri) tidak pernah disentuh. Hari yang sudah lewat tidak diubah.
 */
export function applyTemplate(plans, template, { today, weeks = 4, replace = false, isHoliday = () => false }) {
  const next = { ...plans };
  let added = 0;
  let days = 0;
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (let i = 0; i < weeks * 7; i++) {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    const key = formatDateKey(date);
    const items = (template.days && template.days[String(date.getDay())]) || [];
    const existing = Array.isArray(next[key]) ? next[key] : [];
    const isTpl = (plan) => String(plan.id).startsWith(TEMPLATE_PREFIX);
    const hadTemplate = existing.some(isTpl);
    if (hadTemplate && !replace) continue;

    const previous = new Map(existing.filter(isTpl).map((plan) => [plan.id, plan]));
    const mine = items
      .filter((item) => !(item.work && isHoliday(key)))
      .map((item) => {
        const id = `${TEMPLATE_PREFIX}${key}-${item.id}`;
        const plan = { id, start: item.start, end: item.end, activity: item.activity, detail: item.detail || "", completed: previous.get(id)?.completed === true };
        if (item.remind === false) plan.remind = false;
        return plan;
      });
    if (!mine.length && !hadTemplate) continue;

    const merged = [...existing.filter((plan) => !isTpl(plan)), ...mine].sort((a, b) => a.start.localeCompare(b.start));
    if (merged.length) next[key] = merged;
    else delete next[key];
    added += mine.length;
    days += 1;
  }
  return { plans: next, added, days };
}
