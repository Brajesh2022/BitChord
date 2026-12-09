package com.music.bitchord.data.settings

import android.content.SharedPreferences
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import java.lang.reflect.Proxy

class PlaybackNotificationIconTest {
    private val values = mutableMapOf<String, String?>()
    private val prefsField = AppSettings::class.java.getDeclaredField("prefs").apply {
        isAccessible = true
    }
    private var previousPrefs: Any? = null
    private var previousIcon = PlaybackNotificationIcon.DEFAULT
    private var previousCustomSvgUri = ""

    @Before
    fun setUp() {
        previousPrefs = runCatching { prefsField.get(AppSettings) }.getOrNull()
        previousIcon = AppSettings.playbackNotificationIcon.value
        previousCustomSvgUri = AppSettings.playbackNotificationCustomSvgUri.value
        prefsField.set(AppSettings, fakePreferences())
    }

    @After
    fun tearDown() {
        AppSettings.setPlaybackNotificationIcon(previousIcon)
        AppSettings.setPlaybackNotificationCustomSvgUri(previousCustomSvgUri)
        prefsField.set(AppSettings, previousPrefs)
    }

    @Test
    fun selectionUpdatesStateAndPersists() {
        AppSettings.setPlaybackNotificationIcon(PlaybackNotificationIcon.SPOTIFY)

        assertEquals(PlaybackNotificationIcon.SPOTIFY, AppSettings.playbackNotificationIcon.value)
        assertEquals("SPOTIFY", values["playback_notification_icon"])
    }

    @Test
    fun youtubeMusicSelectionPersists() {
        AppSettings.setPlaybackNotificationIcon(PlaybackNotificationIcon.YOUTUBE_MUSIC)

        assertEquals(PlaybackNotificationIcon.YOUTUBE_MUSIC, AppSettings.playbackNotificationIcon.value)
        assertEquals("YOUTUBE_MUSIC", values["playback_notification_icon"])
    }

    @Test
    fun customSvgUriPersists() {
        AppSettings.setPlaybackNotificationCustomSvgUri("content://icons/custom.svg")

        assertEquals(
            "content://icons/custom.svg",
            AppSettings.playbackNotificationCustomSvgUri.value,
        )
        assertEquals(
            "content://icons/custom.svg",
            values["playback_notification_custom_svg_uri"],
        )
    }

    private fun fakePreferences(): SharedPreferences {
        val editor = Proxy.newProxyInstance(
            SharedPreferences.Editor::class.java.classLoader,
            arrayOf(SharedPreferences.Editor::class.java),
        ) { proxy, method, args ->
            when (method.name) {
                "putString" -> {
                    val arguments = requireNotNull(args)
                    values[arguments[0] as String] = arguments[1] as String?
                    proxy
                }
                "apply" -> null
                "commit" -> true
                else -> null
            }
        }
        return Proxy.newProxyInstance(
            SharedPreferences::class.java.classLoader,
            arrayOf(SharedPreferences::class.java),
        ) { _, method, _ ->
            if (method.name == "edit") editor else null
        } as SharedPreferences
    }
}
