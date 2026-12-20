package id.sekeluarga.kalender

import android.content.Context
import android.webkit.CookieManager
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/** Menyimpan snapshot rundown terakhir agar widget tetap bisa dirender tanpa jaringan. */
object RundownStore {
    private const val PREFS = "rundown_widget"
    private const val KEY_PLANS = "dailyPlans"
    private const val KEY_SIGNED_OUT = "signedOut"

    fun plansJson(context: Context): String? = prefs(context).getString(KEY_PLANS, null)

    fun isSignedOut(context: Context): Boolean = prefs(context).getBoolean(KEY_SIGNED_OUT, true)

    /** Mengambil data terbaru memakai cookie sesi dari WebView. Mengembalikan true bila berhasil. */
    fun refresh(context: Context): Boolean {
        val cookie = CookieManager.getInstance().getCookie(BuildConfig.BASE_URL)
        if (cookie.isNullOrEmpty()) {
            prefs(context).edit().putBoolean(KEY_SIGNED_OUT, true).remove(KEY_PLANS).apply()
            return true
        }
        val conn = URL("${BuildConfig.BASE_URL}/api/user-data").openConnection() as HttpURLConnection
        return try {
            conn.connectTimeout = 10_000
            conn.readTimeout = 10_000
            conn.setRequestProperty("Cookie", cookie)
            conn.setRequestProperty("Accept", "application/json")
            when (conn.responseCode) {
                200 -> {
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    val plans = JSONObject(body).optJSONObject("dailyPlans") ?: JSONObject()
                    prefs(context).edit()
                        .putBoolean(KEY_SIGNED_OUT, false)
                        .putString(KEY_PLANS, plans.toString())
                        .apply()
                    true
                }
                401 -> {
                    prefs(context).edit().putBoolean(KEY_SIGNED_OUT, true).remove(KEY_PLANS).apply()
                    true
                }
                else -> false
            }
        } catch (e: Exception) {
            false
        } finally {
            conn.disconnect()
        }
    }

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
