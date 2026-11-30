package com.music.bitchord.data.model

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class HomeShelfPinningTest {

    private fun shelf(
        title: String,
        trackCount: Int = 1,
        layout: ShelfLayout = ShelfLayout.CARDS,
    ): HomeShelf = HomeShelf(
        title = title,
        items = List(trackCount) { index ->
            ShelfItem(
                title = "$title item $index",
                subtitle = "Artist",
                thumbnailUrl = null,
                videoId = "vid-$title-$index",
                browseId = null,
            )
        },
        layout = layout,
    )

    @Test
    fun latestPinnedAlwaysInsertsAtTop() {
        var pinned = emptyList<String>()
        pinned = pinHomeShelf(pinned, "Quick picks")
        assertEquals(listOf("quick_picks"), pinned)

        pinned = pinHomeShelf(pinned, "Listen again")
        assertEquals(listOf("listen_again", "quick_picks"), pinned)

        // Re-pinning an existing shelf moves it back to index 0 without duplicating.
        pinned = pinHomeShelf(pinned, "Quick picks")
        assertEquals(listOf("quick_picks", "listen_again"), pinned)
    }

    @Test
    fun pinningAfterManualReorderInsertsNewPinAtTopAndKeepsExistingOrder() {
        val c = canonicalHomeShelfKey("Quick picks")
        val d = canonicalHomeShelfKey("Listen again")
        val e = canonicalHomeShelfKey("Mixed for you")

        var pinned = pinHomeShelf(emptyList(), c)
        pinned = pinHomeShelf(pinned, d)
        assertEquals(listOf(d, c), pinned)

        // Manually drag-reorder to [C, D], then pin E.
        pinned = reorderPinnedHomeShelves(pinned, listOf(c, d))
        assertEquals(listOf(c, d), pinned)

        pinned = pinHomeShelf(pinned, e)
        assertEquals(listOf(e, c, d), pinned)
    }

    @Test
    fun unpinningReturnsShelfToOriginalFeedPosition() {
        val feed = listOf(
            shelf("Recents"),
            shelf("Quick picks"),
            shelf("Listen again"),
            shelf("Mixed for you"),
        )
        val pinned = pinHomeShelf(emptyList(), "Listen again")
        val withPin = orderHomeShelves(feed, pinned)
        assertEquals(
            listOf("Listen again", "Recents", "Quick picks", "Mixed for you"),
            withPin.map { it.shelf.title },
        )

        val unpinned = unpinHomeShelf(pinned, "Listen again")
        val restored = orderHomeShelves(feed, unpinned)
        assertEquals(
            listOf("Recents", "Quick picks", "Listen again", "Mixed for you"),
            restored.map { it.shelf.title },
        )
        assertTrue(restored.none { it.isPinned })
    }

    @Test
    fun reorderingVisiblePinnedShelvesPreservesOffFeedPins() {
        val allPinned = listOf("quick_picks", "forgotten_favorites", "listen_again", "mixed_for_you")
        // Suppose forgotten_favorites is not in the currently loaded feed.
        val reordered = reorderPinnedHomeShelves(
            allPinnedKeys = allPinned,
            visibleOrderedKeys = listOf("mixed_for_you", "quick_picks", "listen_again"),
        )
        assertEquals(
            listOf("mixed_for_you", "forgotten_favorites", "quick_picks", "listen_again"),
            reordered,
        )
    }

    @Test
    fun canonicalKeysAreLanguageIndependentAndIdempotent() {
        val recentsVariants = listOf("Recents", "Recently played", "Gần đây", "Zuletzt gehört", "Недавние", "最近播放")
        recentsVariants.forEach { title ->
            assertEquals(CANONICAL_RECENTS_KEY, canonicalHomeShelfKey(title))
            assertEquals(CANONICAL_RECENTS_KEY, normalizePinnedHomeShelfKey(title))
        }

        val quickPicksVariants = listOf("Quick picks", "Lựa chọn nhanh", "Schnellauswahl", "クイック ミックス", "빠른 선곡")
        quickPicksVariants.forEach { title ->
            assertEquals("quick_picks", canonicalHomeShelfKey(title))
        }

        val listenAgainVariants = listOf("Listen again", "Nghe lại", "Erneut anhören", "Escuchar de nuevo", "もう一度聴く", "다시 듣기")
        listenAgainVariants.forEach { title ->
            assertEquals("listen_again", canonicalHomeShelfKey(title))
        }

        val similarVariants = listOf(
            "Similar to Radiohead",
            "Tương tự như Radiohead",
            "Radiohead に似ている曲",
            "Radiohead benzeri",
            "与 Radiohead 类似",
        )
        similarVariants.forEach { title ->
            assertEquals("similar_to:radiohead", canonicalHomeShelfKey(title))
        }

        // Whitespace collapse, case folding, and idempotence on custom titles.
        val custom = canonicalHomeShelfKey("  Song   Mixes  ")
        assertEquals("title:song mixes", custom)
        assertEquals(custom, normalizePinnedHomeShelfKey(custom))
        assertEquals("listen_again", normalizePinnedHomeShelfKey("title:Listen again"))
    }

    @Test
    fun recentsRetainsRecentsShelfIdentityWhenMovedBelowPinnedShelves() {
        val recents = shelf("Recents", layout = ShelfLayout.CARDS)
        val quickPicks = shelf("Quick picks")
        val ordered = orderHomeShelves(listOf(recents, quickPicks), listOf("quick_picks"))

        assertEquals(listOf("Quick picks", "Recents"), ordered.map { it.shelf.title })
        assertFalse(ordered[0].shelf.isRecentsShelf())
        assertTrue(ordered[1].shelf.isRecentsShelf())
    }

    @Test
    fun handlesMissingPinnedKeysDuplicateTitlesAndBlankTitlesSafely() {
        val feed = listOf(
            shelf("Quick picks"),
            shelf("Quick picks"),
            shelf("   "),
            shelf(""),
            shelf("Listen again"),
        )
        val ordered = orderHomeShelves(feed, listOf("missing_shelf", "quick_picks"))

        assertEquals(
            listOf("shelf:quick_picks", "shelf:quick_picks#2", "shelf:untitled#1", "shelf:untitled#2", "shelf:listen_again"),
            ordered.map { it.itemKey },
        )
        assertEquals(ordered.size, ordered.map { it.itemKey }.toSet().size)
        assertTrue(ordered[0].isPinned)
        assertTrue(ordered[0].pinnable)
        assertFalse(ordered[1].isPinned)
        assertFalse(ordered[1].pinnable)
        assertFalse(ordered[2].pinnable)
        assertFalse(ordered[3].pinnable)
        assertTrue(ordered[4].pinnable)
    }

    @Test
    fun encodeAndDecodeRoundTripPreservesSpecialCharactersAndUnicode() {
        val keys = listOf(
            "quick_picks",
            canonicalHomeShelfKey("Indie, Lo-Fi & Chill: 100% Mix"),
            canonicalHomeShelfKey("Quotes \"Live\" %0A Test\nLine"),
            canonicalHomeShelfKey("Nhạc Việt 2026"),
        )
        val encoded = encodePinnedHomeShelves(keys)
        val decoded = decodePinnedHomeShelves(encoded)
        assertEquals(keys, decoded)
        assertEquals(emptyList(), decodePinnedHomeShelves(null))
        assertEquals(emptyList(), decodePinnedHomeShelves(""))
    }

    @Test
    fun moodShelfInsertIndexPlacesMoodAfterPinnedBlock() {
        assertEquals(0, moodShelfInsertIndex(totalShelves = 0, pinnedCount = 0))
        assertEquals(1, moodShelfInsertIndex(totalShelves = 5, pinnedCount = 0))
        assertEquals(1, moodShelfInsertIndex(totalShelves = 5, pinnedCount = 1))
        assertEquals(3, moodShelfInsertIndex(totalShelves = 5, pinnedCount = 3))
        assertEquals(3, moodShelfInsertIndex(totalShelves = 3, pinnedCount = 5))
    }
}
