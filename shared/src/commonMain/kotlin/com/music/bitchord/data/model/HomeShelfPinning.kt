package com.music.bitchord.data.model

/** Canonical key for the Home "Recents" shelf across all app locales. */
const val CANONICAL_RECENTS_KEY = "recents"

private const val PREFIX_TITLE = "title:"
private const val PREFIX_SIMILAR_TO = "similar_to:"

/**
 * One shelf in the ordered Home feed alongside its stable LazyColumn key and pin state.
 *
 * [pinnable] is false for blank-titled shelves or duplicate shelves sharing the same
 * canonical key as an earlier shelf in the feed.
 */
data class OrderedHomeShelf(
    val shelf: HomeShelf,
    val canonicalKey: String,
    val itemKey: String,
    val isPinned: Boolean,
    val pinnable: Boolean,
)

/**
 * True when this shelf represents the Home listening history shelf ("Recents"),
 * which always uses the four-row horizontal track pager regardless of position.
 */
fun HomeShelf.isRecentsShelf(): Boolean {
    val trimmed = title.trim()
    if (trimmed.equals("Recents", ignoreCase = true)) return true
    return canonicalHomeShelfKey(trimmed) == CANONICAL_RECENTS_KEY &&
        items.all { it.videoId != null }
}

/**
 * Maps a raw or localized Home shelf title to a stable, language-independent key.
 * Returns an empty string for blank titles.
 */
fun canonicalHomeShelfKey(title: String): String {
    val collapsed = collapseWhitespace(title)
    if (collapsed.isEmpty()) return ""
    val lower = collapsed.lowercase()

    CANONICAL_SHELF_TITLES[lower]?.let { return it }

    extractSimilarToArtist(collapsed)?.let { artist ->
        return "$PREFIX_SIMILAR_TO${artist.lowercase()}"
    }

    if (lower == "shorts" || lower.startsWith("shorts ")) {
        return "shorts"
    }

    return "$PREFIX_TITLE$lower"
}

/**
 * Idempotently normalizes either a raw shelf title or an already-canonical key
 * into a canonical pinned key. Returns an empty string if blank or invalid.
 */
fun normalizePinnedHomeShelfKey(rawKey: String): String {
    val collapsed = collapseWhitespace(rawKey)
    if (collapsed.isEmpty()) return ""
    if (collapsed in KNOWN_CANONICAL_KEYS) return collapsed
    if (collapsed.startsWith(PREFIX_SIMILAR_TO)) {
        val artist = collapseWhitespace(collapsed.removePrefix(PREFIX_SIMILAR_TO))
        return if (artist.isEmpty()) "" else "$PREFIX_SIMILAR_TO${artist.lowercase()}"
    }
    if (collapsed.startsWith(PREFIX_TITLE)) {
        val rawTitle = collapsed.removePrefix(PREFIX_TITLE)
        return canonicalHomeShelfKey(rawTitle)
    }
    return canonicalHomeShelfKey(collapsed)
}

/**
 * Orders [shelves] with pinned shelves at the top in [pinnedKeys] order, followed
 * by unpinned shelves in their original feed order.
 *
 * Item keys are assigned from original feed occurrences so keys remain unique and
 * stable across pin, unpin, and reorder transitions.
 */
fun orderHomeShelves(
    shelves: List<HomeShelf>,
    pinnedKeys: List<String>,
): List<OrderedHomeShelf> {
    if (shelves.isEmpty()) return emptyList()

    val normalizedPins = normalizePinList(pinnedKeys)
    val pinSet = normalizedPins.toSet()

    val seenBaseCounts = HashMap<String, Int>(shelves.size)
    val primaryByCanonical = HashMap<String, OrderedHomeShelf>(shelves.size)
    val entries = ArrayList<OrderedHomeShelf>(shelves.size)

    for (shelf in shelves) {
        val canonical = canonicalHomeShelfKey(shelf.title)
        val base = if (canonical.isEmpty()) "shelf:untitled" else "shelf:$canonical"
        val occurrence = (seenBaseCounts[base] ?: 0) + 1
        seenBaseCounts[base] = occurrence

        val itemKey = if (canonical.isEmpty() || occurrence > 1) "$base#$occurrence" else base
        val pinnable = canonical.isNotEmpty() && occurrence == 1
        val isPinned = pinnable && canonical in pinSet

        val entry = OrderedHomeShelf(
            shelf = shelf,
            canonicalKey = canonical,
            itemKey = itemKey,
            isPinned = isPinned,
            pinnable = pinnable,
        )
        entries.add(entry)
        if (pinnable) {
            primaryByCanonical[canonical] = entry
        }
    }

    if (pinSet.isEmpty()) return entries

    val pinned = ArrayList<OrderedHomeShelf>(normalizedPins.size)
    val unpinned = ArrayList<OrderedHomeShelf>(entries.size)

    for (key in normalizedPins) {
        primaryByCanonical[key]?.let(pinned::add)
    }
    for (entry in entries) {
        if (!entry.isPinned) {
            unpinned.add(entry)
        }
    }

    return pinned + unpinned
}

/**
 * Pins [shelfKeyOrTitle] at index 0 (latest pinned on top), preserving the relative
 * order of any previously pinned sections.
 */
fun pinHomeShelf(pinnedKeys: List<String>, shelfKeyOrTitle: String): List<String> {
    val normalizedCurrent = normalizePinList(pinnedKeys)
    val key = normalizePinnedHomeShelfKey(shelfKeyOrTitle)
    if (key.isEmpty()) return normalizedCurrent
    return listOf(key) + normalizedCurrent.filterNot { it == key }
}

/** Removes [shelfKeyOrTitle] from [pinnedKeys]. */
fun unpinHomeShelf(pinnedKeys: List<String>, shelfKeyOrTitle: String): List<String> {
    val normalizedCurrent = normalizePinList(pinnedKeys)
    val key = normalizePinnedHomeShelfKey(shelfKeyOrTitle)
    if (key.isEmpty()) return normalizedCurrent
    return normalizedCurrent.filterNot { it == key }
}

/**
 * Applies [visibleOrderedKeys] to the corresponding slots in [allPinnedKeys] while
 * keeping any off-feed or hidden pinned keys at their existing relative positions.
 */
fun reorderPinnedHomeShelves(
    allPinnedKeys: List<String>,
    visibleOrderedKeys: List<String>,
): List<String> {
    val normalizedAll = normalizePinList(allPinnedKeys)
    val normalizedVisible = normalizePinList(visibleOrderedKeys)
    if (normalizedAll.isEmpty() || normalizedVisible.isEmpty()) return normalizedAll

    val allSet = normalizedAll.toSet()
    val validVisible = normalizedVisible.filter { it in allSet }
    if (validVisible.isEmpty()) return normalizedAll

    val visibleSet = validVisible.toSet()
    val replacementIter = validVisible.iterator()
    return normalizedAll.map { key ->
        if (key in visibleSet && replacementIter.hasNext()) replacementIter.next() else key
    }
}

/**
 * Index in the ordered shelf list where Find Your Mood should be inserted.
 * Places it right after all pinned shelves when any are pinned, or after the
 * lead shelf otherwise.
 */
fun moodShelfInsertIndex(totalShelves: Int, pinnedCount: Int): Int {
    if (totalShelves <= 0) return 0
    return if (pinnedCount > 0) pinnedCount.coerceAtMost(totalShelves) else 1
}

/** Encodes normalized pinned shelf keys for plain-text SharedPreferences storage. */
fun encodePinnedHomeShelves(keys: List<String>): String =
    normalizePinList(keys).joinToString(separator = "\n", transform = ::escapePinToken)

/** Decodes pinned shelf keys stored by [encodePinnedHomeShelves]. */
fun decodePinnedHomeShelves(raw: String?): List<String> {
    if (raw.isNullOrEmpty()) return emptyList()
    return raw.split('\n')
        .map { normalizePinnedHomeShelfKey(unescapePinToken(it)) }
        .filter { it.isNotEmpty() }
        .distinct()
}

private fun normalizePinList(keys: List<String>): List<String> =
    keys.map(::normalizePinnedHomeShelfKey)
        .filter { it.isNotEmpty() }
        .distinct()

private fun collapseWhitespace(text: String): String {
    val trimmed = text.trim()
    if (trimmed.isEmpty()) return ""
    val sb = StringBuilder(trimmed.length)
    var prevSpace = false
    for (ch in trimmed) {
        if (ch.isWhitespace()) {
            if (!prevSpace) {
                sb.append(' ')
                prevSpace = true
            }
        } else {
            sb.append(ch)
            prevSpace = false
        }
    }
    return sb.toString()
}

private fun escapePinToken(token: String): String {
    val sb = StringBuilder(token.length)
    for (ch in token) {
        when (ch) {
            '%' -> sb.append("%25")
            '\n' -> sb.append("%0A")
            '\r' -> sb.append("%0D")
            else -> sb.append(ch)
        }
    }
    return sb.toString()
}

private fun unescapePinToken(token: String): String {
    val sb = StringBuilder(token.length)
    var i = 0
    while (i < token.length) {
        if (token[i] == '%' && i + 2 < token.length) {
            when (token.substring(i + 1, i + 3).uppercase()) {
                "25" -> {
                    sb.append('%')
                    i += 3
                    continue
                }
                "0A" -> {
                    sb.append('\n')
                    i += 3
                    continue
                }
                "0D" -> {
                    sb.append('\r')
                    i += 3
                    continue
                }
            }
        }
        sb.append(token[i])
        i++
    }
    return sb.toString()
}

private fun extractSimilarToArtist(title: String): String? {
    val lower = title.lowercase()

    for ((prefix, suffix) in SIMILAR_TO_INFIXES) {
        if (lower.startsWith(prefix) && lower.endsWith(suffix) &&
            title.length > prefix.length + suffix.length
        ) {
            val artist = collapseWhitespace(title.substring(prefix.length, title.length - suffix.length))
            if (artist.isNotEmpty()) return artist
        }
    }

    for (prefix in SIMILAR_TO_PREFIXES) {
        if (lower.startsWith(prefix) && title.length > prefix.length) {
            val artist = collapseWhitespace(title.substring(prefix.length))
            if (artist.isNotEmpty()) return artist
        }
    }

    for (suffix in SIMILAR_TO_SUFFIXES) {
        if (lower.endsWith(suffix) && title.length > suffix.length) {
            val artist = collapseWhitespace(title.substring(0, title.length - suffix.length))
            if (artist.isNotEmpty()) return artist
        }
    }

    return null
}

private val SIMILAR_TO_PREFIXES = listOf(
    "similar to ",
    "tương tự như ",
    "similar a ",
    "similaire à ",
    "ähnlich wie ",
    "podobne do ",
    "semelhante a ",
    "mirip dengan ",
    "simile a ",
    "похоже на ",
    "דומה ל-",
    "דומה ל",
)

private val SIMILAR_TO_SUFFIXES = listOf(
    " benzeri",
    " के समान",
    " に似ている曲",
    " 느낌 음악",
)

private val SIMILAR_TO_INFIXES = listOf(
    "与 " to " 类似",
    "與 " to " 類似",
)

private val CANONICAL_SHELF_TITLES: Map<String, String> = buildMap {
    fun register(canonical: String, vararg titles: String) {
        for (title in titles) {
            put(title.lowercase(), canonical)
        }
    }

    register(
        CANONICAL_RECENTS_KEY,
        "Recents", "Recently played", "Gần đây", "Ostatnie", "Recentes", "Recenti",
        "Recientes", "Récents", "Son dinlenenler", "Terbaru", "Zuletzt gehört",
        "Недавние", "אחרונים", "हाल ही के", "最近", "最近播放", "최근",
    )
    register(
        "playlists",
        "Playlists", "Danh sách phát", "Listas de reproducción", "Playlist", "Playlisty",
        "Çalma listeleri", "Плейлисты", "פלייליסטים", "प्लेलिस्ट", "เพลย์ลิสต์",
        "プレイリスト", "再生リスト", "播放列表", "재생목록",
    )
    register(
        "albums",
        "Albums", "Album", "Alben", "Albumy", "Albümler", "Álbumes", "Álbuns",
        "Альбомы", "אלבומים", "एल्बम", "อัลบั้ม", "アルバム", "专辑", "專輯", "앨범",
    )
    register(
        "artists",
        "Artists", "Artis", "Artistas", "Artistes", "Artisti", "Artyści", "Künstler",
        "Nghệ sĩ", "Sanatçılar", "Исполнители", "אמנים", "कलाकार", "ศิลปิน",
        "アーティスト", "艺人", "藝人", "아티스트",
    )
    register(
        "subscriptions",
        "Subscriptions", "Abonelikler", "Abonnements", "Abos", "Inscrições",
        "Iscrizioni", "Langganan", "Subskrypcje", "Suscripciones", "Đã đăng ký",
        "Подписки", "מנויים", "सदस्यताएं", "登録チャンネル", "訂閱", "订阅", "구독",
    )
    register(
        "trending_community_playlists",
        "Trending community playlists",
        "Danh sách phát cộng đồng thịnh hành",
        "Danh sách phát thịnh hành trong cộng đồng người dùng",
        "Beliebte Community-Playlists",
        "Listas populares de la comunidad",
        "Playlist komunitas populer",
        "Playlist popolari della community",
        "Playlists communautaires tendances",
        "Playlists em alta da comunidade",
        "Popularne playlisty społeczności",
        "Popüler topluluk çalma listeleri",
        "Популярные плейлисты сообщества",
        "פלייליסטים קהילתיים פופולריים",
        "ट्रेंडिंग कम्युनिटी प्लेलिस्ट",
        "急上昇のコミュニティ再生リスト",
        "热门社区播放列表",
        "熱門社群播放列表",
        "인기 급상승 커뮤니티 재생목록",
    )
    register(
        "featured_playlists_for_you",
        "Featured playlists for you",
        "Danh sách phát đề xuất cho bạn",
        "Danh sách phát nổi bật dành cho bạn",
        "Empfohlene Playlists für dich",
        "Listas destacadas para ti",
        "Playlist in primo piano per te",
        "Playlist pilihan untuk Anda",
        "Playlists em destaque para você",
        "Playlists recommandées pour vous",
        "Polecane playlisty dla Ciebie",
        "Sizin için öne çıkan çalma listeleri",
        "Рекомендуемые плейлисты",
        "פלייליסטים מומלצים עבורך",
        "आपके लिए चुनिंदा प्लेलिस्ट",
        "おすすめの再生リスト",
        "为你推荐的播放列表",
        "為你推薦的播放列表",
        "나를 위한 추천 재생목록",
    )
    register(
        "quick_picks",
        "Quick picks",
        "Lựa chọn nhanh",
        "Chọn nhanh đài phát",
        "Escolhas rápidas",
        "Hızlı seçimler",
        "Pilihan cepat",
        "Scelte rapide",
        "Schnellauswahl",
        "Selección rápida",
        "Szybki wybór",
        "Sélection rapide",
        "Быстрый выбор",
        "בחירות מהירות",
        "त्वरित चयन",
        "クイック ミックス",
        "快速选择",
        "快速選擇",
        "빠른 선곡",
    )
    register(
        "listen_again",
        "Listen again",
        "Nghe lại",
        "Ascolta di nuovo",
        "Dengarkan lagi",
        "Erneut anhören",
        "Escuchar de nuevo",
        "Ouvir novamente",
        "Posłuchaj ponownie",
        "Réécouter",
        "Tekrar dinle",
        "Послушайте снова",
        "האזן שוב",
        "फिर से सुनें",
        "もう一度聴く",
        "再次收听",
        "再次收聽",
        "다시 듣기",
    )
    register(
        "mixed_for_you",
        "Mixed for you",
        "Dành riêng cho bạn",
        "Campuran untuk Anda",
        "Für dich gemixt",
        "Mix per te",
        "Mix pour vous",
        "Mixes para ti",
        "Mixes para você",
        "Mixy dla Ciebie",
        "Sizin için karışık",
        "Миксы для вас",
        "מיקסים עבורך",
        "आपके लिए मिक्स",
        "ミックス",
        "为你精选",
        "為你精選",
        "맞춤 믹스",
    )
    register(
        "forgotten_favorites",
        "Forgotten favorites",
        "Giai điệu quen thuộc",
        "Favoris oubliés",
        "Favorit terlupakan",
        "Favoritas esquecidas",
        "Favoritos olvidados",
        "Preferiti dimenticati",
        "Unutulmuş favoriler",
        "Vergessene Favoriten",
        "Zapomniane ulubione",
        "Забытые любимые треки",
        "מועדפים שנשכחו",
        "पुराने पसंदीदा",
        "よく聴いたお気に入りの曲",
        "被遗忘的最爱",
        "被遺忘的最愛",
        "잊고 있던 좋은 음악",
    )
    register(
        "recommended_music_videos",
        "Recommended music videos",
        "Video âm nhạc đề xuất",
        "Clipes recomendados",
        "Clips recommandés",
        "Empfohlene Musikvideos",
        "Polecane teledyski",
        "Video musicali consigliati",
        "Video musik yang direkomendasikan",
        "Vídeos musicales recomendados",
        "Önerilen müzik videoları",
        "Рекомендуемые клипы",
        "קליפים מומלצים",
        "अनुशंसित संगीत वीडियो",
        "おすすめのミュージック ビデオ",
        "推荐音乐视频",
        "推薦音樂影片",
        "추천 뮤직비디오",
    )
    register(
        "from_your_library",
        "From your library",
        "Từ thư viện của bạn",
        "Aus deiner Mediathek",
        "Da sua biblioteca",
        "Dalla tua raccolta",
        "Dari perpustakaan Anda",
        "De tu biblioteca",
        "De votre bibliothèque",
        "Kitaplığınızdan",
        "Z Twojej biblioteki",
        "Из вашей медиатеки",
        "מהספרייה שלך",
        "आपकी लाइब्रेरी से",
        "ライブラリから",
        "來自你的媒體庫",
        "来自你的媒体库",
        "내 라이브러리",
    )
    register(
        "charts",
        "Charts",
        "Bảng xếp hạng",
        "Classements",
        "Classifiche",
        "Listas de éxitos",
        "Listeler",
        "Listy przebojów",
        "Paradas",
        "Tangga lagu",
        "Чарты",
        "מצעדים",
        "चार्ट्स",
        "チャート",
        "排行榜",
        "차트",
    )
    register(
        "new_releases",
        "New releases",
        "Bản phát hành mới",
        "Lançamentos",
        "Neuerscheinungen",
        "Nouveautés",
        "Novedades",
        "Nowości",
        "Nuove uscite",
        "Rilisan baru",
        "Yeni çıkanlar",
        "Новинки",
        "יציאות חדשות",
        "नई रिलीज़",
        "最新リリース",
        "最新发行",
        "最新發行",
        "최신 음악",
    )
    register(
        "top_music_videos",
        "Top music videos",
        "Video âm nhạc hàng đầu",
        "En popüler müzik videoları",
        "Meilleurs clips vidéo",
        "Migliori video musicali",
        "Najlepsze teledyski",
        "Principais clipes de música",
        "Top-Musikvideos",
        "Video musik teratas",
        "Vídeos musicales principales",
        "Лучшие клипы",
        "קליפים מובילים",
        "शीर्ष संगीत वीडियो",
        "人気のミュージック ビデオ",
        "热门音乐视频",
        "熱門音樂影片",
        "인기 뮤직비디오",
    )
    register(
        "for_you",
        "For you",
        "Dành cho bạn",
        "Dla Ciebie",
        "Für dich",
        "Para ti",
        "Para você",
        "Per te",
        "Pour vous",
        "Sizin için",
        "Untuk Anda",
        "Для вас",
        "עבורך",
        "आपके लिए",
        "あなたへのおすすめ",
        "为你推荐",
        "為你推薦",
        "추천",
    )
    register(
        "hits_today",
        "Hits today",
        "Today's Hits",
        "Bản hit hôm nay",
        "Dzisiejsze hity",
        "Günün hitleri",
        "Heutige Hits",
        "Hit di oggi",
        "Hits hari ini",
        "Sucessos de hoje",
        "Tubes du moment",
        "Éxitos de hoy",
        "Хиты сегодняшнего дня",
        "הלהיטים של היום",
        "आज के हिट्स",
        "今日のヒット曲",
        "今日热门",
        "今日熱門",
        "오늘의 히트곡",
    )
    register(
        "artists_on_the_rise",
        "Artists on the rise",
        "Nghệ sĩ đang lên",
        "Artis pendatang baru",
        "Artistas em ascensão",
        "Artistas en ascenso",
        "Artistes émergents",
        "Artisti emergenti",
        "Aufstrebende Künstler",
        "Wschodzący artyści",
        "Yükselen sanatçılar",
        "Набирающие популярность",
        "אמנים בצמיחה",
        "उभरते कलाकार",
        "新星艺人",
        "新星藝人",
        "注目のアーティスト",
        "떠오르는 아티스트",
    )
    register(
        "concerts",
        "Concerts",
        "Buổi hòa nhạc",
        "Concerti",
        "Conciertos",
        "Koncerty",
        "Konser",
        "Konserler",
        "Konzerte",
        "Shows",
        "Концерты",
        "הופעות",
        "कॉन्सर्ट्स",
        "コンサート",
        "演唱会",
        "演唱會",
        "콘서트",
    )
    register(
        "shorts",
        "Shorts",
        "Shorts nổi bật",
        "Shorts 精彩短影片",
        "Shorts 精彩短视频",
        "ショート",
    )
    register(
        "trending",
        "Trending",
        "Thịnh hành",
        "Em alta",
        "Sedang tren",
        "Tendances",
        "Tendencias",
        "Tendenze",
        "Trendler",
        "Trends",
        "Trendy",
        "В тренде",
        "פופולרי עכשיו",
        "ट्रेंडिंग",
        "急上昇",
        "热门趋势",
        "熱門趨勢",
        "인기 급상승",
    )
}

private val KNOWN_CANONICAL_KEYS: Set<String> = CANONICAL_SHELF_TITLES.values.toSet()
