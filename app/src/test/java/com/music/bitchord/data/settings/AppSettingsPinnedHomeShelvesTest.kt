package com.music.bitchord.data.settings

import android.content.SharedPreferences
import com.music.bitchord.data.model.canonicalHomeShelfKey
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class AppSettingsPinnedHomeShelvesTest {

    private lateinit var prefs: InMemorySharedPreferences
    private var previousPrefs: Any? = null
    private var previousPinnedHomeShelves: List<String> = emptyList()

    @Before
    fun setUp() {
        val prefsField = AppSettings::class.java.getDeclaredField("prefs").apply { isAccessible = true }
        previousPrefs = prefsField.get(AppSettings)
        previousPinnedHomeShelves = AppSettings.pinnedHomeShelves.value

        prefs = InMemorySharedPreferences()
        AppSettings.initPrefsForTesting(prefs)
    }

    @After
    fun tearDown() {
        val prefsField = AppSettings::class.java.getDeclaredField("prefs").apply { isAccessible = true }
        prefsField.set(AppSettings, previousPrefs)
        AppSettings.pinnedHomeShelves.value = previousPinnedHomeShelves
    }

    @Test
    fun pinHomeShelfPersistsLatestOnTopAcrossReload() {
        AppSettings.pinHomeShelf("Quick picks")
        AppSettings.pinHomeShelf("Listen again")
        assertEquals(listOf("listen_again", "quick_picks"), AppSettings.pinnedHomeShelves.value)

        // Simulate process restart by resetting flow and reloading from SharedPreferences.
        AppSettings.pinnedHomeShelves.value = emptyList()
        AppSettings.reload()
        assertEquals(listOf("listen_again", "quick_picks"), AppSettings.pinnedHomeShelves.value)
    }

    @Test
    fun reorderPinnedHomeShelvesPersistsAndPreservesOffFeedPinsAcrossReload() {
        AppSettings.pinHomeShelf("Quick picks")
        AppSettings.pinHomeShelf("Forgotten favorites")
        AppSettings.pinHomeShelf("Listen again")
        // Current order: [listen_again, forgotten_favorites, quick_picks]

        // Reorder only the visible shelves (suppose forgotten_favorites is off-feed).
        AppSettings.reorderPinnedHomeShelves(listOf("quick_picks", "listen_again"))
        assertEquals(
            listOf("quick_picks", "forgotten_favorites", "listen_again"),
            AppSettings.pinnedHomeShelves.value,
        )

        AppSettings.pinnedHomeShelves.value = emptyList()
        AppSettings.reload()
        assertEquals(
            listOf("quick_picks", "forgotten_favorites", "listen_again"),
            AppSettings.pinnedHomeShelves.value,
        )
    }

    @Test
    fun unpinAndTogglePersistAcrossReload() {
        AppSettings.pinHomeShelf("Recents")
        AppSettings.pinHomeShelf("Quick picks")

        AppSettings.unpinHomeShelf("Recents")
        AppSettings.reload()
        assertEquals(listOf("quick_picks"), AppSettings.pinnedHomeShelves.value)

        assertFalse(AppSettings.togglePinnedHomeShelf("Quick picks"))
        AppSettings.reload()
        assertEquals(emptyList<String>(), AppSettings.pinnedHomeShelves.value)

        assertTrue(AppSettings.togglePinnedHomeShelf("Mixed for you"))
        AppSettings.reload()
        assertEquals(listOf("mixed_for_you"), AppSettings.pinnedHomeShelves.value)
    }

    @Test
    fun localizedAndSpecialCharacterShelfTitlesRoundTripCleanly() {
        AppSettings.pinHomeShelf("Nghe lại")
        AppSettings.pinHomeShelf("Lựa chọn nhanh")
        AppSettings.pinHomeShelf("Indie, Lo-Fi & Chill: 100% \"Live\"\nMix")
        AppSettings.reload()

        assertEquals(
            listOf(
                canonicalHomeShelfKey("Indie, Lo-Fi & Chill: 100% \"Live\"\nMix"),
                "quick_picks",
                "listen_again",
            ),
            AppSettings.pinnedHomeShelves.value,
        )
    }

    private class InMemorySharedPreferences : SharedPreferences {
        private val data = LinkedHashMap<String, Any?>()

        override fun getAll(): MutableMap<String, *> = LinkedHashMap(data)
        override fun getString(key: String?, defValue: String?): String? =
            (data[key] as? String) ?: defValue
        @Suppress("UNCHECKED_CAST")
        override fun getStringSet(key: String?, defValues: MutableSet<String>?): MutableSet<String>? =
            (data[key] as? Set<String>)?.toMutableSet() ?: defValues
        override fun getInt(key: String?, defValue: Int): Int = (data[key] as? Int) ?: defValue
        override fun getLong(key: String?, defValue: Long): Long = (data[key] as? Long) ?: defValue
        override fun getFloat(key: String?, defValue: Float): Float = (data[key] as? Float) ?: defValue
        override fun getBoolean(key: String?, defValue: Boolean): Boolean = (data[key] as? Boolean) ?: defValue
        override fun contains(key: String?): Boolean = data.containsKey(key)
        override fun edit(): SharedPreferences.Editor = EditorImpl()
        override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit
        override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit

        private inner class EditorImpl : SharedPreferences.Editor {
            private val pending = LinkedHashMap<String, Any?>()
            private var clearAll = false

            override fun putString(key: String?, value: String?): SharedPreferences.Editor = apply {
                if (key != null) pending[key] = value
            }
            override fun putStringSet(key: String?, values: MutableSet<String>?): SharedPreferences.Editor = apply {
                if (key != null) pending[key] = values?.toSet()
            }
            override fun putInt(key: String?, value: Int): SharedPreferences.Editor = apply {
                if (key != null) pending[key] = value
            }
            override fun putLong(key: String?, value: Long): SharedPreferences.Editor = apply {
                if (key != null) pending[key] = value
            }
            override fun putFloat(key: String?, value: Float): SharedPreferences.Editor = apply {
                if (key != null) pending[key] = value
            }
            override fun putBoolean(key: String?, value: Boolean): SharedPreferences.Editor = apply {
                if (key != null) pending[key] = value
            }
            override fun remove(key: String?): SharedPreferences.Editor = apply {
                if (key != null) pending[key] = null
            }
            override fun clear(): SharedPreferences.Editor = apply {
                clearAll = true
            }
            override fun commit(): Boolean {
                apply()
                return true
            }
            override fun apply() {
                if (clearAll) data.clear()
                pending.forEach { (k, v) ->
                    if (v == null) data.remove(k) else data[k] = v
                }
            }
        }
    }
}
