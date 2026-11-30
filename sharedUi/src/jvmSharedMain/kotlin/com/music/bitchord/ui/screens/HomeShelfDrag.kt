package com.music.bitchord.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.changedToUpIgnoreConsumed
import androidx.compose.ui.input.pointer.isSecondaryPressed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import androidx.compose.ui.zIndex
import com.music.bitchord.data.model.OrderedHomeShelf
import com.music.bitchord.sharedui.resources.Res
import com.music.bitchord.sharedui.resources.pinned
import com.music.bitchord.ui.components.LongPressOrigin
import com.music.bitchord.ui.components.PAGE_GUTTER
import com.music.bitchord.ui.components.contextClick
import com.music.bitchord.ui.haptics.Haptic
import com.music.bitchord.ui.haptics.Haptics
import com.music.bitchord.ui.player.edgeScrollSpeed
import com.music.bitchord.ui.icons.BitChordIcons
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import org.jetbrains.compose.resources.stringResource
import kotlin.math.abs

private const val SWAP_THRESHOLD = 0.55f
private val EDGE_SCROLL_ZONE = 56.dp
private val EDGE_SCROLL_SPEED = 620.dp
private val FINGER_BAND_HALF = 24.dp
private val LIFTED_CORNER_RADIUS = 18.dp

/**
 * Coordinates in-place drag-to-reorder across pinned shelves in Home's LazyColumn.
 */
@Stable
internal class HomePinnedShelfDrag(
    private val listState: LazyListState,
) {
    var armedItemKey by mutableStateOf<String?>(null)
        private set

    var draggedItemKey by mutableStateOf<String?>(null)
        private set

    var liveOrder by mutableStateOf<List<String>?>(null)
        private set

    var pendingDropOrder by mutableStateOf<List<String>?>(null)
        private set

    var dragOffsetY by mutableFloatStateOf(0f)
        private set

    var autoScrollDir by mutableIntStateOf(0)
        private set

    var autoScrollSpeed = 0f
        private set

    var edgeZonePx = 0f
    var edgeSpeedPx = 0f
    var fingerBandHalfPx = 0f

    var visiblePinnedShelves: List<OrderedHomeShelf> = emptyList()
    var persistedPinnedKeys: List<String> = emptyList()
    var onCommitOrder: ((List<String>) -> Unit)? = null

    private var grabOffsetY = 0f
    private var awaitingSwapKey: String? = null
    private var awaitingExpectedListIndex = -1

    fun effectivePinnedKeys(externalPinned: List<String>): List<String> =
        liveOrder ?: pendingDropOrder ?: externalPinned

    fun arm(itemKey: String, grabLocalY: Float, haptics: Haptics) {
        armedItemKey = itemKey
        draggedItemKey = null
        dragOffsetY = 0f
        grabOffsetY = grabLocalY
        awaitingSwapKey = null
        awaitingExpectedListIndex = -1
        haptics.play(Haptic.Select)
    }

    fun disarm(itemKey: String) {
        if (armedItemKey == itemKey) {
            armedItemKey = null
        }
    }

    fun startDrag(itemKey: String) {
        val currentVisibleKeys = visiblePinnedShelves.map { it.canonicalKey }
        if (currentVisibleKeys.size < 2) {
            armedItemKey = null
            return
        }
        armedItemKey = null
        draggedItemKey = itemKey
        liveOrder = currentVisibleKeys
        pendingDropOrder = null
        dragOffsetY = 0f
        awaitingSwapKey = null
        awaitingExpectedListIndex = -1
    }

    fun dragBy(itemKey: String, deltaY: Float, haptics: Haptics) {
        if (draggedItemKey != itemKey) return
        dragOffsetY += deltaY
        settle(haptics)
    }

    fun scrolled(scrolledPx: Float, haptics: Haptics) {
        if (draggedItemKey == null) return
        dragOffsetY += scrolledPx
        settle(haptics)
    }

    fun endDrag(itemKey: String, commit: Boolean, haptics: Haptics) {
        val wasDragging = draggedItemKey == itemKey
        val wasArmed = armedItemKey == itemKey
        if (!wasDragging && !wasArmed) return

        val finalOrder = liveOrder
        armedItemKey = null
        draggedItemKey = null
        dragOffsetY = 0f
        awaitingSwapKey = null
        awaitingExpectedListIndex = -1
        setAutoScroll(0f)

        if (wasDragging) {
            if (commit && finalOrder != null) {
                val visibleBefore = persistedPinnedKeys.filter { it in finalOrder }
                if (finalOrder != visibleBefore) {
                    // Hold the dropped order briefly so collectAsStateWithLifecycle catches up
                    // without flashing back to the pre-drag order for a frame.
                    pendingDropOrder = finalOrder
                    onCommitOrder?.invoke(finalOrder)
                }
            }
            liveOrder = null
            if (commit) {
                haptics.play(Haptic.Select)
            }
        }
    }

    fun cancelIfDisposed(itemKey: String, haptics: Haptics) {
        if (draggedItemKey == itemKey || armedItemKey == itemKey) {
            endDrag(itemKey, commit = draggedItemKey == itemKey, haptics = haptics)
        }
    }

    fun onExternalPinnedChanged(externalPinned: List<String>) {
        val pending = pendingDropOrder ?: return
        val visibleFromExternal = externalPinned.filter { it in pending }
        if (visibleFromExternal == pending) {
            pendingDropOrder = null
        }
    }

    fun clearPendingDropTimeout() {
        pendingDropOrder = null
    }

    private fun settle(haptics: Haptics) {
        val key = draggedItemKey ?: return
        val info = listState.layoutInfo
        val items = info.visibleItemsInfo
        val dragged = items.firstOrNull { it.key == key } ?: run {
            setAutoScroll(0f)
            return
        }
        val order = liveOrder ?: return
        val entries = visiblePinnedShelves
        val pinnedIndex = entries.indexOfFirst { it.itemKey == key }
        if (pinnedIndex !in entries.indices) return

        if (pinnedIndex == 0) {
            dragOffsetY = dragOffsetY.coerceAtLeast(0f)
        }
        if (pinnedIndex == entries.lastIndex) {
            dragOffsetY = dragOffsetY.coerceAtMost(0f)
        }

        val visibleStart = info.viewportStartOffset + info.beforeContentPadding
        val visibleEnd = info.viewportEndOffset - info.afterContentPadding
        val fingerCenter = dragged.offset + dragOffsetY + grabOffsetY
        val rawSpeed = edgeScrollSpeed(
            top = fingerCenter - fingerBandHalfPx,
            bottom = fingerCenter + fingerBandHalfPx,
            viewportStart = visibleStart,
            viewportEnd = visibleEnd,
            zone = edgeZonePx,
            speed = edgeSpeedPx,
        )
        val blocked = when {
            rawSpeed < 0f -> pinnedIndex == 0 || !listState.canScrollBackward
            rawSpeed > 0f -> pinnedIndex == entries.lastIndex || !listState.canScrollForward
            else -> true
        }
        setAutoScroll(if (blocked) 0f else rawSpeed)

        awaitingSwapKey?.let { waitingKey ->
            if (waitingKey == key && dragged.index != awaitingExpectedListIndex) {
                return
            }
            awaitingSwapKey = null
            awaitingExpectedListIndex = -1
        }

        val nextEntry = entries.getOrNull(pinnedIndex + 1)
        val nextItem = nextEntry?.let { entry -> items.firstOrNull { it.key == entry.itemKey } }
        if (nextItem != null && dragOffsetY > nextItem.size * SWAP_THRESHOLD) {
            val first = listState.firstVisibleItemIndex
            val firstOffset = listState.firstVisibleItemScrollOffset
            liveOrder = order.toMutableList().apply {
                add(pinnedIndex + 1, removeAt(pinnedIndex))
            }
            if (dragged.index == first || nextItem.index == first) {
                listState.requestScrollToItem(first, firstOffset)
            }
            dragOffsetY -= nextItem.size
            awaitingSwapKey = key
            awaitingExpectedListIndex = nextItem.index
            haptics.play(Haptic.Tick)
            return
        }

        val prevEntry = entries.getOrNull(pinnedIndex - 1)
        val prevItem = prevEntry?.let { entry -> items.firstOrNull { it.key == entry.itemKey } }
        if (prevItem != null && dragOffsetY < -prevItem.size * SWAP_THRESHOLD) {
            val first = listState.firstVisibleItemIndex
            val firstOffset = listState.firstVisibleItemScrollOffset
            if (prevItem.index == first && firstOffset > dragged.size) {
                return
            }
            liveOrder = order.toMutableList().apply {
                add(pinnedIndex - 1, removeAt(pinnedIndex))
            }
            if (dragged.index == first || prevItem.index == first) {
                listState.requestScrollToItem(first, firstOffset)
            }
            dragOffsetY += prevItem.size
            awaitingSwapKey = key
            awaitingExpectedListIndex = prevItem.index
            haptics.play(Haptic.Tick)
        }
    }

    private fun setAutoScroll(speed: Float) {
        autoScrollSpeed = speed
        val dir = when {
            speed > 0f -> 1
            speed < 0f -> -1
            else -> 0
        }
        if (autoScrollDir != dir) {
            autoScrollDir = dir
        }
    }
}

@Composable
internal fun rememberHomePinnedShelfDrag(
    listState: LazyListState,
    pinnedShelves: List<String>,
    onReorderPinnedShelves: ((List<String>) -> Unit)?,
    haptics: Haptics,
): HomePinnedShelfDrag {
    val drag = remember(listState) { HomePinnedShelfDrag(listState) }
    drag.persistedPinnedKeys = pinnedShelves
    drag.onCommitOrder = onReorderPinnedShelves
    with(LocalDensity.current) {
        drag.edgeZonePx = EDGE_SCROLL_ZONE.toPx()
        drag.edgeSpeedPx = EDGE_SCROLL_SPEED.toPx()
        drag.fingerBandHalfPx = FINGER_BAND_HALF.toPx()
    }

    LaunchedEffect(pinnedShelves) {
        drag.onExternalPinnedChanged(pinnedShelves)
    }

    val pendingDrop = drag.pendingDropOrder
    LaunchedEffect(pendingDrop) {
        if (pendingDrop != null) {
            delay(250)
            drag.clearPendingDropTimeout()
        }
    }

    val autoScrollDir = drag.autoScrollDir
    LaunchedEffect(drag, autoScrollDir) {
        if (autoScrollDir == 0) return@LaunchedEffect
        listState.scroll {
            var previous = withFrameNanos { it }
            while (drag.draggedItemKey != null && drag.autoScrollDir != 0) {
                val now = withFrameNanos { it }
                val seconds = ((now - previous) / 1_000_000_000f).coerceAtMost(1f / 30f)
                previous = now
                val scrolled = scrollBy(drag.autoScrollSpeed * seconds)
                if (scrolled == 0f) break
                drag.scrolled(scrolled, haptics)
            }
        }
    }

    return drag
}

/**
 * Attaches touch long-press (plus vertical drag-reorder when 2+ sections are pinned)
 * and desktop secondary-click to a pinnable Home shelf header without adding tap ripples.
 */
@Composable
internal fun Modifier.homeShelfHeaderGestures(
    itemKey: String,
    pinnable: Boolean,
    isPinned: Boolean,
    canDragReorder: Boolean,
    dragController: HomePinnedShelfDrag,
    haptics: Haptics,
    onOpenMenu: (() -> Unit)?,
): Modifier {
    if (!pinnable || onOpenMenu == null) return this

    val latestIsPinned by rememberUpdatedState(isPinned)
    val latestCanDragReorder by rememberUpdatedState(canDragReorder)
    val latestOnOpenMenu by rememberUpdatedState(onOpenMenu)
    val density = LocalDensity.current
    val gutterPx = with(density) { PAGE_GUTTER.toPx() }
    val coordsHolder = remember { HeaderCoordinatesHolder() }

    val recordTrimmedBounds = {
        coordsHolder.coordinates?.takeIf { it.isAttached }?.let { coords ->
            val raw = Rect(coords.positionInWindow(), coords.size.toSize())
            val trimmed = if (raw.width > gutterPx * 2f) {
                Rect(raw.left + gutterPx, raw.top, raw.right - gutterPx, raw.bottom)
            } else {
                raw
            }
            LongPressOrigin.recordBounds(trimmed)
        }
    }

    DisposableEffect(itemKey) {
        onDispose {
            dragController.cancelIfDisposed(itemKey, haptics)
        }
    }

    return this
        .onPlaced { coordsHolder.coordinates = it }
        .semantics {
            onLongClick {
                recordTrimmedBounds()
                haptics.play(Haptic.Select)
                latestOnOpenMenu()
                true
            }
        }
        .contextClick {
            latestOnOpenMenu()
        }
        .pointerInput(itemKey) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false)
                if (currentEvent.buttons.isSecondaryPressed) return@awaitEachGesture

                val touchSlop = viewConfiguration.touchSlop
                val longPressed = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
                    while (true) {
                        val event = awaitPointerEvent(PointerEventPass.Main)
                        val change = event.changes.firstOrNull { it.id == down.id }
                            ?: event.changes.firstOrNull()
                            ?: return@withTimeoutOrNull false
                        if (!change.pressed || change.changedToUpIgnoreConsumed() || change.isConsumed) {
                            return@withTimeoutOrNull false
                        }
                        if ((change.position - down.position).getDistance() > touchSlop) {
                            return@withTimeoutOrNull false
                        }
                    }
                    @Suppress("UNREACHABLE_CODE")
                    false
                }
                // withTimeoutOrNull returns null only when the long-press timeout elapsed
                // without finger lift, child consumption, or movement past touchSlop.
                if (longPressed != null) return@awaitEachGesture

                if (!latestIsPinned || !latestCanDragReorder) {
                    recordTrimmedBounds()
                    haptics.play(Haptic.Select)
                    latestOnOpenMenu()
                    return@awaitEachGesture
                }

                dragController.arm(itemKey, down.position.y, haptics)
                var dragging = false
                var cumulativeY = 0f

                while (true) {
                    val event = awaitPointerEvent(PointerEventPass.Main)
                    val change = event.changes.firstOrNull { it.id == down.id }
                        ?: event.changes.firstOrNull()
                    if (change == null) {
                        dragController.endDrag(itemKey, commit = dragging, haptics = haptics)
                        break
                    }
                    if (!change.pressed || change.changedToUpIgnoreConsumed()) {
                        val wasConsumed = change.isConsumed
                        if (dragging) {
                            dragController.endDrag(itemKey, commit = true, haptics = haptics)
                        } else {
                            dragController.disarm(itemKey)
                            if (!wasConsumed) {
                                recordTrimmedBounds()
                                latestOnOpenMenu()
                            }
                        }
                        break
                    }
                    if (change.isConsumed) {
                        dragController.endDrag(itemKey, commit = dragging, haptics = haptics)
                        break
                    }

                    val dy = change.positionChange().y
                    change.consume()
                    cumulativeY += dy

                    if (!dragging && abs(cumulativeY) > touchSlop) {
                        dragging = true
                        dragController.startDrag(itemKey)
                        dragController.dragBy(itemKey, cumulativeY, haptics)
                    } else if (dragging && dy != 0f) {
                        dragController.dragBy(itemKey, dy, haptics)
                    }
                }
            }
        }
}

private class HeaderCoordinatesHolder {
    var coordinates: LayoutCoordinates? = null
}

/**
 * Motion and z-order applied to the LazyColumn item root of a lifted pinned shelf.
 */
@Composable
internal fun Modifier.liftedShelfMotion(
    lifted: Boolean,
    dragging: Boolean,
    offsetY: Float,
    reduceAnimation: Boolean,
): Modifier {
    val targetScale = if (lifted && !reduceAnimation) 1.015f else 1f
    val scale by animateFloatAsState(
        targetValue = targetScale,
        animationSpec = spring(dampingRatio = 0.8f, stiffness = 500f),
        label = "home-shelf-lift-scale",
    )
    val effectiveScale = if (reduceAnimation) 1f else scale

    return this
        .zIndex(if (lifted) 1f else 0f)
        .graphicsLayer {
            translationY = if (dragging) offsetY else 0f
            scaleX = effectiveScale
            scaleY = effectiveScale
        }
}

/**
 * Elevated opaque plate and hairline border applied inside the inter-shelf gap.
 */
@Composable
internal fun Modifier.liftedShelfSurface(
    lifted: Boolean,
    reduceAnimation: Boolean,
): Modifier {
    if (!lifted) return this
    val shape = RoundedCornerShape(LIFTED_CORNER_RADIUS)
    val surfaceColor = MaterialTheme.colorScheme.surfaceVariant
        .copy(alpha = 0.94f)
        .compositeOver(MaterialTheme.colorScheme.background)
    val hairlineColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)

    return this
        .then(if (reduceAnimation) Modifier else Modifier.shadow(12.dp, shape, clip = false))
        .background(surfaceColor, shape)
        .border(0.5.dp, hairlineColor, shape)
}

/**
 * Shared title row for Home/Explore/Library headers with an inline pin badge matching
 * Library's ShelfCard styling.
 */
@Composable
internal fun ShelfTitleWithPin(
    title: String,
    isPinned: Boolean,
    pinHighlighted: Boolean,
    maxLines: Int,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (isPinned) {
            Icon(
                imageVector = BitChordIcons.Pin,
                contentDescription = stringResource(Res.string.pinned),
                tint = if (pinHighlighted) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                },
                modifier = Modifier.size(13.dp),
            )
            Spacer(Modifier.width(5.dp))
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onBackground,
            maxLines = maxLines,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false),
        )
    }
}
