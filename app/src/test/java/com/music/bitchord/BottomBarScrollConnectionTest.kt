package com.music.bitchord

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import com.music.bitchord.ui.components.BottomBarScrollConnection
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BottomBarScrollConnectionTest {

    private fun connection(
        hideThresholdPx: Float = 120f,
        showThresholdPx: Float = 72f,
        initialHidden: Boolean = false,
    ) = BottomBarScrollConnection(
        hideThresholdPx = hideThresholdPx,
        showThresholdPx = showThresholdPx,
        initialHidden = initialHidden,
    )

    private fun postScroll(
        conn: BottomBarScrollConnection,
        consumedX: Float = 0f,
        consumedY: Float = 0f,
        availableX: Float = 0f,
        availableY: Float = 0f,
        source: NestedScrollSource = NestedScrollSource.UserInput,
    ) {
        conn.onPostScroll(
            consumed = Offset(consumedX, consumedY),
            available = Offset(availableX, availableY),
            source = source,
        )
    }

    @Test
    fun hidesAfterScrollingDownPastThreshold() {
        val conn = connection()

        postScroll(conn, consumedY = -60f)
        assertFalse(conn.isHidden)

        postScroll(conn, consumedY = -60f)
        assertTrue(conn.isHidden)
    }

    @Test
    fun showsAfterScrollingUpPastThreshold() {
        val conn = connection(initialHidden = true)

        postScroll(conn, consumedY = 40f)
        assertTrue(conn.isHidden)

        postScroll(conn, consumedY = 32f)
        assertFalse(conn.isHidden)
    }

    @Test
    fun directionReversalResetsAccumulatedDistance() {
        val conn = connection()

        postScroll(conn, consumedY = -1000f)
        assertTrue(conn.isHidden)

        // Continuing downward should not create a backlog when the user reverses.
        postScroll(conn, consumedY = -500f)
        postScroll(conn, consumedY = 72f)
        assertFalse(conn.isHidden)
    }

    @Test
    fun unconsumedDownwardScrollNeverHidesBar() {
        val conn = connection()

        postScroll(conn, consumedY = 0f, availableY = -400f)
        assertFalse(conn.isHidden)
    }

    @Test
    fun horizontalDominantScrollDoesNotToggleBar() {
        val conn = connection()

        postScroll(conn, consumedX = -300f, consumedY = -150f)
        assertFalse(conn.isHidden)

        conn.hide()
        postScroll(conn, consumedX = 300f, consumedY = 150f)
        assertTrue(conn.isHidden)
    }

    @Test
    fun unconsumedUpwardPullRevealsHiddenBar() {
        val conn = connection(initialHidden = true)

        postScroll(conn, consumedY = 0f, availableY = 80f)
        assertFalse(conn.isHidden)
    }

    @Test
    fun programmaticShowClearsHiddenStateAndPendingScroll() {
        val conn = connection()

        postScroll(conn, consumedY = -100f)
        conn.show()
        assertFalse(conn.isHidden)

        // Accumulator was cleared, so a small downward delta should not hide yet.
        postScroll(conn, consumedY = -30f)
        assertFalse(conn.isHidden)
    }
}
