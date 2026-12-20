package id.sekeluarga.kalender

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RundownParserTest {
    private val today = "2026-12-21"

    private fun plans(vararg items: String) = """{"$today":[${items.joinToString(",")}]}"""

    private fun item(start: String, end: String, name: String, done: Boolean = false) =
        """{"id":"$name","start":"$start","end":"$end","activity":"$name","completed":$done}"""

    @Test
    fun picksNextIncompleteItemAndIgnoresPastAndDone() {
        val json = plans(
            item("07:00", "08:00", "Lewat"),
            item("09:30", "10:00", "Selesai", done = true),
            item("11:00", "12:00", "Siang"),
            item("09:45", "10:30", "Berikutnya"),
        )
        val state = RundownParser.nextState(json, today, 9 * 60 + 30) as WidgetState.Next
        assertEquals("Berikutnya", state.activity.title)
        assertEquals(15, state.minutesUntilStart)
    }

    @Test
    fun ongoingItemStaysVisible() {
        val state = RundownParser.nextState(plans(item("09:00", "10:00", "Berjalan")), today, 9 * 60 + 20)
        assertTrue(state is WidgetState.Next)
        assertEquals(-20, (state as WidgetState.Next).minutesUntilStart)
    }

    @Test
    fun emptyRundownIsExplicitEmptyState() {
        assertEquals(WidgetState.Empty, RundownParser.nextState("""{"2026-12-20":[]}""", today, 600))
        assertEquals(WidgetState.Empty, RundownParser.nextState(null, today, 600))
        assertEquals(WidgetState.Empty, RundownParser.nextState("bukan json", today, 600))
    }

    @Test
    fun otherDaysNeverLeakIntoToday() {
        val json = """{"2026-12-20":[${item("23:00", "23:30", "Kemarin")}]}"""
        assertEquals(WidgetState.Empty, RundownParser.nextState(json, today, 600))
    }

    @Test
    fun allPastOrDoneIsAllDone() {
        val json = plans(item("07:00", "08:00", "Lewat"), item("20:00", "21:00", "Selesai", done = true))
        assertEquals(WidgetState.AllDone, RundownParser.nextState(json, today, 12 * 60))
    }
}
