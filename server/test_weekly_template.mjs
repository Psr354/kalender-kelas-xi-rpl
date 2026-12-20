// Jalankan: node --test server/test_weekly_template.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { applyTemplate, normalizeItem, normalizeTemplate, parseTemplateJson } from "../assets/js/weekly-template.mjs";

const template = normalizeTemplate({
  days: {
    1: [
      { id: "k", start: "09:00", end: "16:00", activity: "PKL", work: true, remind: false },
      { id: "g", start: "19:00", end: "20:00", activity: "Gitar", detail: "Latihan" },
    ],
    0: [{ id: "r", start: "20:00", end: "20:30", activity: "Review" }],
  },
});
const monday = new Date(2026, 11, 21); // Senin 21 Des 2026

test("normalizeItem menolak data tidak valid dan memangkas panjang", () => {
  assert.equal(normalizeItem({ start: "10:00", end: "09:00", activity: "x" }), null);
  assert.equal(normalizeItem({ start: "25:00", end: "26:00", activity: "x" }), null);
  assert.equal(normalizeItem({ start: "09:00", end: "10:00", activity: "  " }), null);
  const item = normalizeItem({ start: "09:00", end: "10:00", activity: "a".repeat(200), detail: "d".repeat(300) });
  assert.equal(item.activity.length, 80);
  assert.equal(item.detail.length, 140);
  assert.ok(item.id);
});

test("mengisi 4 minggu sesuai hari dan melewati blok kerja saat libur", () => {
  const { plans, added } = applyTemplate({}, template, { today: monday, weeks: 4, isHoliday: (k) => k === "2026-12-28" });
  assert.equal(plans["2026-12-21"].length, 2);
  assert.deepEqual(plans["2026-12-28"].map((p) => p.activity), ["Gitar"]); // libur: tanpa PKL
  assert.equal(plans["2026-12-27"][0].activity, "Review"); // Minggu
  assert.equal(plans["2026-12-22"], undefined); // Selasa kosong di template
  assert.equal(plans["2026-12-21"][0].remind, false);
  assert.equal(plans["2026-12-21"][1].remind, undefined);
  assert.equal(added, 4 * 2 + 4 - 1 + 4 * 0 + 0); // 4 Senin × 2, minus 1 PKL libur, + 4 Minggu
  assert.equal(Object.keys(plans).some((k) => k < "2026-12-21"), false);
});

test("tidak menimpa tanggal yang sudah punya item template, kecuali replace", () => {
  let { plans } = applyTemplate({}, template, { today: monday, weeks: 1 });
  plans["2026-12-21"] = plans["2026-12-21"].filter((p) => p.activity !== "Gitar"); // dihapus manual untuk tanggal itu
  plans["2026-12-21"].find((p) => p.activity === "PKL").start = "10:00"; // diedit manual
  const second = applyTemplate(plans, template, { today: monday, weeks: 1 });
  assert.equal(second.added, 0);
  assert.equal(second.plans["2026-12-21"].find((p) => p.activity === "PKL").start, "10:00");
  const forced = applyTemplate(plans, template, { today: monday, weeks: 1, replace: true });
  assert.equal(forced.plans["2026-12-21"].find((p) => p.activity === "PKL").start, "09:00");
  assert.ok(forced.plans["2026-12-21"].some((p) => p.activity === "Gitar"));
});

test("replace menjaga centang, item buatan sendiri, dan hari yang sudah lewat", () => {
  const today = new Date(2026, 11, 22);
  let { plans } = applyTemplate({}, template, { today: monday, weeks: 1 });
  plans["2026-12-21"].find((p) => p.activity === "Gitar").completed = true; // hari lewat
  plans["2026-12-28"] = [{ id: "manual-1", start: "07:00", end: "08:00", activity: "Manual", detail: "", completed: false }];
  const first = applyTemplate(plans, template, { today: monday, weeks: 2 });
  first.plans["2026-12-28"].find((p) => p.activity === "Gitar").completed = true;
  const again = applyTemplate(first.plans, template, { today, weeks: 3, replace: true });
  assert.equal(again.plans["2026-12-28"].find((p) => p.activity === "Gitar").completed, true);
  assert.ok(again.plans["2026-12-28"].some((p) => p.id === "manual-1"));
  assert.equal(again.plans["2026-12-21"].find((p) => p.activity === "Gitar").completed, true); // tidak disentuh
});

test("parseTemplateJson menolak template kosong dan JSON rusak", () => {
  assert.throws(() => parseTemplateJson('{"days":{}}'));
  assert.throws(() => parseTemplateJson("bukan json"));
  assert.equal(parseTemplateJson(JSON.stringify(template)).days["1"].length, 2);
});
