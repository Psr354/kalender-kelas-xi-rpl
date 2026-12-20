export function notificationStatus({ supported, permission, available, subscribed }) {
  if (!supported) return "Notifikasi push tidak didukung browser ini.";
  if (permission === "denied") return "Izin notifikasi ditolak. Ubah izin di pengaturan browser untuk mengaktifkan pengingat.";
  if (subscribed) return "Pengingat rundown aktif di perangkat ini.";
  if (!available) return "Pengaturan notifikasi sedang tidak tersedia. Coba lagi nanti.";
  if (permission === "granted") return "Izin notifikasi sudah diberikan. Aktifkan pengingat untuk perangkat ini.";
  return "Pengingat rundown belum aktif.";
}

export function dueReminderCopy(activity) {
  return `Mulai dalam 15 menit: ${String(activity || "").trim()}`;
}
