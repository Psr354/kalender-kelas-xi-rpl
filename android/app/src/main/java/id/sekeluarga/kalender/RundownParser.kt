package id.sekeluarga.kalender

import org.json.JSONArray
import org.json.JSONObject

data class Activity(val start: String, val end: String, val title: String)

sealed interface WidgetState {
    /** Belum login atau sesi berakhir. */
    object SignedOut : WidgetState

    /** Tidak ada rundown untuk hari ini. */
    object Empty : WidgetState

    /** Semua aktivitas hari ini sudah selesai atau lewat. */
    object AllDone : WidgetState

    data class Next(val activity: Activity, val minutesUntilStart: Int) : WidgetState
}

object RundownParser {
    fun toMinutes(value: String): Int? {
        val parts = value.split(":")
        if (parts.size != 2) return null
        val h = parts[0].toIntOrNull() ?: return null
        val m = parts[1].toIntOrNull() ?: return null
        return if (h in 0..23 && m in 0..59) h * 60 + m else null
    }

    /**
     * @param dailyPlansJson isi `dailyPlans` dari /api/user-data (objek tanggal -> daftar aktivitas)
     * @param dateKey tanggal hari ini (yyyy-MM-dd); data tanggal lain tidak pernah ditampilkan
     * @param nowMinutes menit sejak 00:00 waktu lokal
     */
    fun nextState(dailyPlansJson: String?, dateKey: String, nowMinutes: Int): WidgetState {
        val plans = try {
            JSONObject(dailyPlansJson ?: "{}").optJSONArray(dateKey) ?: JSONArray()
        } catch (e: Exception) {
            JSONArray()
        }
        val items = (0 until plans.length()).mapNotNull { plans.optJSONObject(it) }
        if (items.isEmpty()) return WidgetState.Empty

        val upcoming = items
            .filter { !it.optBoolean("completed", false) }
            .mapNotNull { item ->
                val start = toMinutes(item.optString("start")) ?: return@mapNotNull null
                val end = toMinutes(item.optString("end")) ?: start
                // Yang sedang berlangsung tetap tampil; yang sudah berakhir diabaikan.
                if (end <= nowMinutes && start < nowMinutes) return@mapNotNull null
                Triple(start, end, item)
            }
            .minByOrNull { it.first }
            ?: return WidgetState.AllDone

        val (start, _, item) = upcoming
        return WidgetState.Next(
            Activity(item.optString("start"), item.optString("end"), item.optString("activity").trim()),
            start - nowMinutes,
        )
    }
}
