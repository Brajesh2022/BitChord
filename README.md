<div align="center">

<br/>
<br/>

<img src="Logo.png" alt="BitChord+ app icon" width="200" />

# BitChord+

### Personal Fork of [BitChord](https://github.com/kushagrasinghx/BitChord) (Aesthetic YouTube Music Client)

<br/>

<a href="https://bitchord-plus.pages.dev">
  <img src="https://img.shields.io/badge/Get_BitChord%2B-Download_for_Android_%2F_TV_%2F_Wear_OS-fa2b43?style=for-the-badge&logo=android&logoColor=white&labelColor=0d1117" alt="Get BitChord+ — Download for Android, Android TV & Wear OS" height="36" />
</a>

<br/>
<br/>

[![License](https://img.shields.io/github/license/Brajesh2022/BitChord?style=for-the-badge&labelColor=0d1117)](https://github.com/Brajesh2022/BitChord/blob/main/LICENSE)
[![Upstream](https://img.shields.io/badge/Upstream-kushagrasinghx%2FBitChord-1f6feb?style=for-the-badge&labelColor=0d1117)](https://github.com/kushagrasinghx/BitChord)
[![Actions](https://img.shields.io/github/actions/workflow/status/Brajesh2022/BitChord/sync-upstream.yml?label=Upstream%20Sync&style=for-the-badge&labelColor=0d1117)](https://github.com/Brajesh2022/BitChord/actions/workflows/sync-upstream.yml)

<br/>

[**Get App**](https://bitchord-plus.pages.dev) · [**What's Different**](#whats-different) · [**Branches & Sync**](#branches-and-sync) · [**Download**](#download) · [**Upstream Features**](#features) · [**License**](#license)

</div>

> [!IMPORTANT]
> **BitChord+** is a personal GPLv3 fork of [kushagrasinghx/BitChord](https://github.com/kushagrasinghx/BitChord). All core app credit belongs to the upstream BitChord author and contributors. BitChord+ is not affiliated with, endorsed by, or connected to YouTube or Google in any way.

---

## <a id="whats-different"></a>What's Different in BitChord+

- **Side-by-side install:** Uses its own package ID (`com.brajesh.bitchord` for phone/Wear OS, `com.brajesh.bitchord.tv` for TV) and app name (`BitChord+`) so it can stay installed alongside the official BitChord app.
- **Quick Picks & Home song shelf queues (#1067):** Tapping any song in Quick picks, Recents, Listen again, or other Home song sections queues all playable tracks from that section in memory starting from the tapped track, with Previous, Next, Repeat, Shuffle, and AutoPlay working naturally. Includes a "Play all" pill button on applicable Home song section headers.
- **Fork update checks & signed builds:** In-app update checks point to `Brajesh2022/BitChord` releases (Automix models continue downloading from upstream), and GitHub Actions signs `prodRelease` builds with this fork's own release keystore.
- **Automated upstream sync:** Pulls updates from `kushagrasinghx/BitChord:main` daily without overwriting BitChord+ customizations.

---

## <a id="branches-and-sync"></a>Branches & Sync Workflow

This repository keeps two permanent branches so upstream contributions never leak BitChord+ branding and upstream syncs never undo BitChord+ changes:

| Branch | Purpose |
| --- | --- |
| **`main`** | Active **BitChord+** branch (`com.brajesh.bitchord`, custom features, this README, fork workflows). |
| **`upstream-main`** | Exact, unmodified mirror of [`kushagrasinghx/BitChord:main`](https://github.com/kushagrasinghx/BitChord). Contains zero BitChord+ changes. |

### How Automated Sync Works ([`sync-upstream.yml`](.github/workflows/sync-upstream.yml))

Runs daily at 06:00 UTC and can also be triggered manually from the **Actions** tab:

1. Fetches `kushagrasinghx/BitChord:main` and fast-forwards **`upstream-main`** so the clean upstream copy is always current.
2. Creates `sync/upstream-main` from `main` and runs a standard 3-way merge (`git merge --no-ff upstream/main`). It never resets or force-pushes `main`, so BitChord+ changes are never undone.
3. If the merge is clean, it opens a pull request into `main` and auto-merges it with a regular merge commit (keeping git's merge-base intact for future syncs).
4. If there is a merge conflict, it aborts cleanly, leaves `main` untouched, and opens an issue listing the conflicting files so you can resolve them manually.

### How to Contribute Upstream Without Breaking BitChord+

Whenever you want to build a feature or fix that should also go as a PR to `kushagrasinghx/BitChord`:

1. **Branch from `upstream-main` (never from `main`):**
   ```bash
   git fetch origin
   git checkout -b feat/my-feature origin/upstream-main
   ```
   Because this branch starts from `upstream-main`, it contains none of the BitChord+ package ID, README, or workflow changes.
2. **Open a clean PR to `kushagrasinghx/BitChord:main`** from `feat/my-feature`.
3. **Also merge `feat/my-feature` into `Brajesh2022/BitChord:main`** via a PR using a normal merge commit (do not delete `feat/my-feature` while the upstream PR is open). Because it uses a 3-way merge, it adds your feature to BitChord+ immediately without undoing any BitChord+ changes.
4. Once upstream merges your PR, the daily sync updates `upstream-main` and merges cleanly into `main` while preserving all BitChord+ customizations.

---

<div align="center">

<img src="Banner.png" alt="BitChord banner" width="100%" />

<h1><a id="features"></a>Upstream BitChord Features</h1>

<table>
  <tr>
    <td width="50%" valign="top">

#### Playback
- **Search, browse and play** anything available on YouTube Music.
- **Hi-Res lossless audio** from a configured module source, with YouTube Music as fallback.
- **Gapless playback with true crossfade**, adjustable 0 to 12s.
- **Automix [Beta]** DJ-style transitions with beat-matching and tempo-stretching.
- **Offline downloads** with embedded metadata.
- **Local music library** integration.
- **Background playback** via a foreground media session.
- **Apple-like lyrics animation**, credit to [binimum](https://github.com/binimum/am-lyrics).

#### Connectivity & Accounts
- **Sign in with your Google account** for personalized content.
- **Spotify integration** to play your playlists and Liked Songs.
- **Discord Rich Presence** with in-app login and live track progress.
- **Scrobbling** to Last.fm and ListenBrainz.
- **Pluggable sources** to add, edit, test and health-check module sources.

    </td>
    <td width="50%" valign="top">

#### Experience
- **Animated album canvas** on the now-playing screen.
- **Word-synced lyrics** from multiple sources.
- **Lyrics providers**, credit to [lrc.red](https://lrc.red), [BiniLyrics](https://github.com/binimum), [BetterLyrics](https://github.com/better-lyrics/better-lyrics), [LyricsPlus](https://github.com/ibratabian17/YouLyPlus), [SimpMusic](https://github.com/maxrave-dev/SimpMusic), [Unison](https://unison.boidu.dev), [Megalobiz](https://www.megalobiz.com), [KuGou](https://www.kugou.com), [LRCLIB](https://lrclib.net) and [Genius](https://genius.com).
- **Dynamic, artwork-driven theming** using Material palette extraction.
- **Frosted-glass UI** via Haze and Material 3 theming.

#### Controls & Tweaks
- **Per-network audio quality** ceilings for Wi-Fi and mobile data.
- **Playback speed control** (0.5x to 2.0x) and **skip silence**.
- **Sleep timer** with fixed presets or "stop after this track".
- **System equalizer** integration.
- **Bit-perfect USB exclusive output** to a USB DAC, thanks to [Mornye](https://github.com/mornyeapp/Mornye) for the reference.
- **Stats for nerds** showing codec, bit depth, sample rate, and more.

    </td>
  </tr>
</table>

</div>

---

<div align="center">

<h1><a id="download"></a>Download</h1>

<p>
  <a href="https://bitchord-plus.pages.dev">
    <img src="https://img.shields.io/badge/Get_BitChord%2B-bitchord--plus.pages.dev-fa2b43?style=for-the-badge&logo=android&logoColor=white&labelColor=0d1117" alt="Download BitChord+ from bitchord-plus.pages.dev" height="36" />
  </a>
</p>

Visit the **[BitChord+ Download Page](https://bitchord-plus.pages.dev)** for one-tap Phone, Android TV, and Wear OS downloads with automatic update checks, or grab signed APKs directly from [GitHub Releases](https://github.com/Brajesh2022/BitChord/releases) / the latest [Android Release APK](https://github.com/Brajesh2022/BitChord/actions/workflows/android.yml) workflow run. For official upstream builds, visit [kushagrasinghx/BitChord/releases](https://github.com/kushagrasinghx/BitChord/releases).

Sideloading requires enabling "Install unknown apps" for whichever app you download it with.

</div>

---

<div align="center">

<h1><a id="disclaimer"></a>Disclaimer & Legal Notice</h1>

BitChord+ is a fork of [BitChord](https://github.com/kushagrasinghx/BitChord), an independent third-party audio player and client. It is **not** associated with Google LLC, YouTube Music, Deezer, Telegram, or any of their parent companies.

* **No Media Hosting:** BitChord+ does not host, upload, or store copyrighted music files. It operates strictly as an interface to scan local device storage or stream media directly from public or user-authenticated APIs.
* **Fair Use & API Usage:** This software is provided for personal and educational use. Users are responsible for complying with local laws and platform Terms of Service.
* **Copyleft:** Licensed under GPLv3. Any distribution must include Corresponding Source under the same license.

</div>

---

<div align="center">

<h1><a id="license"></a>License</h1>

This project is licensed under the **GNU General Public License v3.0 (GPLv3)**. See the [LICENSE](LICENSE) file for details.

Upstream project and original authors: [kushagrasinghx/BitChord](https://github.com/kushagrasinghx/BitChord).

</div>
