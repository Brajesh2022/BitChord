import {
  PLATFORMS,
  PLATFORM_ORDER,
  detectInitialPlatform,
  formatBytes,
  getCheckSvg,
  getPlatformIconSvg,
  getSpinnerSvg,
} from './platform.js';
import {
  clearSavedDownloads,
  getSavedRecord,
  hasAnySavedDownload,
  saveDownloadRecord,
} from './storage.js';
import {
  RELEASES_PAGE_URL,
  fetchChangelogDiff,
  fetchLatestRelease,
  renderReleaseNotes,
} from './api.js';

const DOWNLOAD_SPINNER_MS = 1150;

const state = {
  platform: detectInitialPlatform(),
  release: null,
  releaseLoading: true,
  releaseError: false,
  downloading: false,
  menuOpen: false,
  diffData: null,
  diffLoading: false,
  lightboxIndex: 0,
};

const el = {
  topbar: document.getElementById('topbar'),
  heroHeader: document.querySelector('.hero-header'),
  splitBtn: document.getElementById('split-btn'),
  primaryBtn: document.getElementById('primary-download-btn'),
  primaryBtnIcon: document.getElementById('primary-btn-icon'),
  primaryBtnLabel: document.getElementById('primary-btn-label'),
  menuBtn: document.getElementById('platform-menu-btn'),
  menu: document.getElementById('platform-menu'),
  menuItems: document.getElementById('platform-menu-items'),
  abiDisclosure: document.getElementById('abi-disclosure'),
  abiItems: document.getElementById('abi-menu-items'),
  abiHint: document.getElementById('abi-summary-hint'),
  statusRow: document.getElementById('status-row'),
  shareBtn: document.getElementById('share-btn'),
  shareBtnLabel: document.getElementById('share-btn-label'),
  specVersion: document.getElementById('spec-version'),
  specSha: document.getElementById('spec-sha'),
  specSize: document.getElementById('spec-size'),
  specSizeSub: document.getElementById('spec-size-sub'),
  specCompat: document.getElementById('spec-compat'),
  specCompatSub: document.getElementById('spec-compat-sub'),
  infoSize: document.getElementById('info-size'),
  infoBuild: document.getElementById('info-build'),
  deviceStripIcons: document.getElementById('device-strip-icons'),
  deviceSizePhone: document.getElementById('device-size-phone'),
  deviceSizeTv: document.getElementById('device-size-tv'),
  deviceSizeWear: document.getElementById('device-size-wear'),
  releaseVersionMeta: document.getElementById('release-version-meta'),
  releaseDateMeta: document.getElementById('release-date-meta'),
  versionHistoryLink: document.getElementById('version-history-link'),
  releaseNotes: document.getElementById('release-notes'),
  diffChangelog: document.getElementById('diff-changelog'),
  diffTitle: document.getElementById('diff-changelog-title'),
  diffSub: document.getElementById('diff-changelog-sub'),
  diffCompareLink: document.getElementById('diff-compare-link'),
  diffCommitList: document.getElementById('diff-commit-list'),
  aboutToggleBtn: document.getElementById('about-toggle-btn'),
  screenshotsTrack: document.getElementById('screenshots-track'),
  carouselPrev: document.getElementById('carousel-prev'),
  carouselNext: document.getElementById('carousel-next'),
  lightbox: document.getElementById('lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxCaption: document.getElementById('lightbox-caption'),
  lightboxCounter: document.getElementById('lightbox-counter'),
  lightboxClose: document.getElementById('lightbox-close'),
  lightboxPrev: document.getElementById('lightbox-prev'),
  lightboxNext: document.getElementById('lightbox-next'),
  toast: document.getElementById('toast'),
};

const screenshotCards = Array.from(document.querySelectorAll('.screenshot-card'));
let toastTimer = null;

function showToast(message) {
  if (!el.toast) return;
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 3600);
}

function formatReleaseDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getPlatformAsset(platform) {
  return state.release?.platforms?.[platform]?.universal || null;
}

/**
 * Evaluates current download button status for the active platform based on
 * saved cookies and latest GitHub release metadata.
 */
function evaluateDownloadStatus() {
  if (state.downloading) {
    return { mode: 'downloading', saved: getSavedRecord(state.platform) };
  }

  const saved = getSavedRecord(state.platform);
  const anySaved = hasAnySavedDownload();

  if (state.releaseLoading && anySaved) {
    return { mode: 'checking', saved };
  }

  if (!saved || !state.release) {
    return { mode: 'ready', saved };
  }

  const latestAsset = getPlatformAsset(state.platform);
  const latestSha = state.release.commitSha;
  const savedSha = saved.commitSha;

  const shaChanged = Boolean(savedSha && latestSha && savedSha.toLowerCase() !== latestSha.toLowerCase());
  const fingerprintChanged = Boolean(
    saved.exactPlatform &&
      saved.fingerprint &&
      latestAsset?.fingerprint &&
      saved.fingerprint !== latestAsset.fingerprint
  );
  const tagChanged = Boolean(saved.tag && state.release.tag && saved.tag !== state.release.tag);

  if (fingerprintChanged || shaChanged || tagChanged) {
    return { mode: 'update-available', saved };
  }

  if (saved.exactPlatform) {
    return { mode: 'downloaded', saved };
  }

  // Returning user who downloaded another platform (e.g. phone) and switched to TV on same release
  return { mode: 'ready', saved };
}

function renderSplitButton() {
  const { mode, saved } = evaluateDownloadStatus();
  const cfg = PLATFORMS[state.platform];

  el.splitBtn.dataset.state = mode;
  el.primaryBtn.disabled = mode === 'checking' || mode === 'downloading';

  if (mode === 'checking') {
    el.primaryBtnIcon.innerHTML = getSpinnerSvg(16);
    el.primaryBtnLabel.textContent = 'Checking…';
  } else if (mode === 'downloading') {
    el.primaryBtnIcon.innerHTML = getSpinnerSvg(16);
    el.primaryBtnLabel.textContent = 'Starting…';
  } else if (mode === 'update-available') {
    el.primaryBtnIcon.innerHTML = getPlatformIconSvg(state.platform, 17);
    el.primaryBtnLabel.textContent =
      state.platform === 'phone' ? 'Download Update' : `Update${cfg.buttonSuffix}`;
  } else if (mode === 'downloaded') {
    el.primaryBtnIcon.innerHTML = getCheckSvg(16);
    el.primaryBtnLabel.textContent = 'Download again';
  } else {
    el.primaryBtnIcon.innerHTML = getPlatformIconSvg(state.platform, 17);
    el.primaryBtnLabel.textContent = `Download${cfg.buttonSuffix}`;
  }

  renderStatusRow(mode, saved);
}

function renderStatusRow(mode, saved) {
  el.statusRow.textContent = '';

  if (mode === 'update-available' && saved && state.release) {
    const label = document.createElement('span');
    label.className = 'status-update-label';
    const dot = document.createElement('span');
    dot.className = 'status-dot';
    dot.setAttribute('aria-hidden', 'true');
    label.append(dot, document.createTextNode('Update available'));

    const diffText = document.createElement('span');
    diffText.className = 'status-version-diff';
    const fromLabel =
      saved.tag && saved.tag !== state.release.tag
        ? saved.tag
        : saved.commitSha
          ? saved.commitSha.slice(0, 7)
          : saved.tag || 'previous';
    const toLabel =
      saved.tag && saved.tag !== state.release.tag
        ? state.release.tag
        : state.release.shortSha || state.release.tag;
    diffText.textContent = `${fromLabel} → ${toLabel}`;

    const whatsNewLink = document.createElement('a');
    whatsNewLink.href = '#whats-new';
    whatsNewLink.className = 'status-action-link';
    whatsNewLink.textContent = "See what's new";

    const resetBtn = createResetButton();

    el.statusRow.append(label, diffText, whatsNewLink, resetBtn);
    el.statusRow.hidden = false;
    return;
  }

  if (mode === 'downloaded' && saved) {
    const info = document.createElement('span');
    const shortSha = saved.commitSha ? ` (${saved.commitSha.slice(0, 7)})` : '';
    info.textContent = `Downloaded ${saved.tag || 'latest'}${shortSha}`;
    el.statusRow.append(info, createResetButton());
    el.statusRow.hidden = false;
    return;
  }

  el.statusRow.hidden = true;
}

function createResetButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'status-reset-btn';
  btn.textContent = 'Reset';
  btn.title = 'Clear saved download history from cookies';
  btn.addEventListener('click', () => {
    clearSavedDownloads();
    state.diffData = null;
    el.diffChangelog.hidden = true;
    renderSplitButton();
    showToast('Download history cleared');
  });
  return btn;
}

function renderSpecs() {
  const cfg = PLATFORMS[state.platform];
  const asset = getPlatformAsset(state.platform);
  const sizeText = asset ? formatBytes(asset.size) : '--';

  el.specCompat.textContent = cfg.compat;
  el.specCompatSub.textContent = cfg.compatSub;
  el.specSize.textContent = sizeText;
  el.specSizeSub.textContent = state.platform === 'wear' ? 'Companion APK' : 'Universal APK';
  el.infoSize.textContent = asset ? `${sizeText} (${cfg.shortLabel})` : '--';

  if (state.release) {
    el.specVersion.textContent = state.release.tag || 'Latest';
    el.specSha.textContent = state.release.shortSha
      ? `Build ${state.release.shortSha}`
      : 'GitHub Release';

    if (el.infoBuild) {
      el.infoBuild.textContent = '';
      if (state.release.commitSha) {
        const a = document.createElement('a');
        a.href = `https://github.com/Brajesh2022/BitChord/commit/${state.release.commitSha}`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'inline-link';
        a.textContent = `${state.release.tag} (${state.release.shortSha})`;
        el.infoBuild.appendChild(a);
      } else {
        el.infoBuild.textContent = state.release.tag || '--';
      }
    }

    const phoneAsset = getPlatformAsset('phone');
    const tvAsset = getPlatformAsset('tv');
    const wearAsset = getPlatformAsset('wear');
    el.deviceSizePhone.textContent = phoneAsset ? formatBytes(phoneAsset.size) : '--';
    el.deviceSizeTv.textContent = tvAsset ? formatBytes(tvAsset.size) : '--';
    el.deviceSizeWear.textContent = wearAsset ? formatBytes(wearAsset.size) : '--';
  }
}

function renderPlatformMenu() {
  el.menuItems.textContent = '';

  for (const id of PLATFORM_ORDER) {
    const cfg = PLATFORMS[id];
    const asset = getPlatformAsset(id);
    const isSelected = state.platform === id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'menu-item';
    btn.setAttribute('role', 'menuitemradio');
    btn.setAttribute('aria-checked', String(isSelected));

    const iconWrap = document.createElement('span');
    iconWrap.className = 'menu-item-icon';
    iconWrap.innerHTML = getPlatformIconSvg(id, 16);

    const textWrap = document.createElement('span');
    textWrap.className = 'menu-item-text';

    const title = document.createElement('span');
    title.className = 'menu-item-title';
    title.textContent = cfg.name;

    const sub = document.createElement('span');
    sub.className = 'menu-item-sub';
    sub.textContent = cfg.subtitle;

    textWrap.append(title, sub);

    const rightWrap = document.createElement('span');
    rightWrap.className = 'menu-item-right';

    if (asset) {
      const sizeSpan = document.createElement('span');
      sizeSpan.className = 'menu-item-size';
      sizeSpan.textContent = formatBytes(asset.size);
      rightWrap.appendChild(sizeSpan);
    }

    if (isSelected) {
      const check = document.createElement('span');
      check.className = 'menu-item-check';
      check.innerHTML = getCheckSvg(16);
      rightWrap.appendChild(check);
    }

    btn.append(iconWrap, textWrap, rightWrap);

    btn.addEventListener('click', () => {
      selectPlatform(id);
      closeMenu();
    });

    el.menuItems.appendChild(btn);
  }

  // Render ABI variants for current platform (or phone if Wear OS has no ABI splits)
  const abiPlatform = state.platform === 'tv' ? 'tv' : 'phone';
  const abis = state.release?.platforms?.[abiPlatform]?.abis || [];

  el.abiItems.textContent = '';
  if (abis.length === 0) {
    el.abiDisclosure.hidden = true;
    return;
  }

  el.abiDisclosure.hidden = false;
  el.abiHint.textContent = abiPlatform === 'tv' ? 'TV APKs' : 'Phone APKs';

  for (const abiAsset of abis) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'abi-item';

    const name = document.createElement('span');
    name.className = 'abi-item-name';
    name.textContent = abiAsset.abiLabel || abiAsset.abi;

    const meta = document.createElement('span');
    meta.className = 'abi-item-meta';
    meta.textContent = formatBytes(abiAsset.size);

    btn.append(name, meta);
    btn.addEventListener('click', () => {
      closeMenu();
      triggerApkDownload(abiPlatform, abiAsset);
    });
    el.abiItems.appendChild(btn);
  }
}

function selectPlatform(platformId) {
  if (!PLATFORMS[platformId]) return;
  state.platform = platformId;
  renderSplitButton();
  renderSpecs();
  renderPlatformMenu();
}

function positionPlatformMenu() {
  if (!state.menuOpen) return;
  if (window.innerWidth <= 560) {
    const rect = el.splitBtn.getBoundingClientRect();
    const top = Math.min(rect.bottom + 8, window.innerHeight - 280);
    el.menu.style.top = `${Math.max(12, top)}px`;
  } else {
    el.menu.style.top = '';
  }
}

function openMenu() {
  state.menuOpen = true;
  el.menu.hidden = false;
  el.menuBtn.setAttribute('aria-expanded', 'true');
  renderPlatformMenu();
  positionPlatformMenu();
}

function closeMenu() {
  state.menuOpen = false;
  el.menu.hidden = true;
  el.menu.style.top = '';
  el.menuBtn.setAttribute('aria-expanded', 'false');
}

function toggleMenu() {
  if (state.menuOpen) closeMenu();
  else openMenu();
}

function triggerBrowserFileDownload(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  if (filename) link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function triggerApkDownload(platformId = state.platform, explicitAsset = null) {
  if (state.downloading) return;

  const asset = explicitAsset || getPlatformAsset(platformId);
  if (!asset || !asset.url) {
    window.open(state.release?.htmlUrl || RELEASES_PAGE_URL, '_blank', 'noopener,noreferrer');
    return;
  }

  state.platform = platformId;
  state.downloading = true;
  renderSplitButton();
  renderSpecs();

  // Persist current build version, SHA, and APK fingerprint in cookies + localStorage
  saveDownloadRecord({
    platform: platformId,
    tag: state.release?.tag || '',
    commitSha: state.release?.commitSha || null,
    fingerprint: asset.fingerprint,
    updatedAt: asset.updatedAt || state.release?.updatedAt || '',
    assetName: asset.name,
  });

  // Hide outdated diff changelog now that the user is downloading the latest build
  el.diffChangelog.hidden = true;

  // Kick off actual browser download
  triggerBrowserFileDownload(asset.url, asset.name);

  window.setTimeout(() => {
    state.downloading = false;
    renderSplitButton();
    renderPlatformMenu();
    showToast(`Download started: ${asset.name}`);
  }, DOWNLOAD_SPINNER_MS);
}

async function maybeLoadDiffChangelog() {
  const { mode, saved } = evaluateDownloadStatus();
  if (mode !== 'update-available' || !saved || !state.release) {
    el.diffChangelog.hidden = true;
    return;
  }

  const fromSha = saved.commitSha;
  const toSha = state.release.commitSha;

  if (!fromSha || !toSha || fromSha.toLowerCase() === toSha.toLowerCase()) {
    // Same commit SHA (e.g., manual rebuild): show simple rebuild notice
    el.diffTitle.textContent = 'New build available since your last download';
    el.diffSub.textContent = `${saved.tag || 'Previous'} → ${state.release.tag}`;
    el.diffCommitList.textContent = '';
    const li = document.createElement('li');
    li.className = 'diff-commit-item';
    li.textContent = 'Updated signed APK assets were published for this release.';
    el.diffCommitList.appendChild(li);
    el.diffCompareLink.hidden = true;
    el.diffChangelog.hidden = false;
    return;
  }

  state.diffLoading = true;
  el.diffTitle.textContent = 'Changes since your last download';
  el.diffSub.textContent = `${fromSha.slice(0, 7)} → ${toSha.slice(0, 7)}`;
  el.diffCommitList.textContent = '';
  const loadingLi = document.createElement('li');
  loadingLi.className = 'muted-note';
  loadingLi.textContent = 'Loading changes between builds…';
  el.diffCommitList.appendChild(loadingLi);
  el.diffChangelog.hidden = false;

  try {
    const diff = await fetchChangelogDiff(fromSha, toSha);
    state.diffData = diff;
    el.diffCommitList.textContent = '';

    if (diff && diff.commits && diff.commits.length > 0) {
      el.diffTitle.textContent = `${diff.commits.length} ${
        diff.commits.length === 1 ? 'change' : 'changes'
      } since your last download`;
      el.diffSub.textContent = `${saved.tag || fromSha.slice(0, 7)} (${fromSha.slice(0, 7)}) → ${
        state.release.tag
      } (${toSha.slice(0, 7)})`;

      if (diff.compareUrl) {
        el.diffCompareLink.href = diff.compareUrl;
        el.diffCompareLink.hidden = false;
      }

      for (const commit of diff.commits.slice(0, 15)) {
        const li = document.createElement('li');
        li.className = 'diff-commit-item';

        const msg = document.createElement('span');
        msg.className = 'diff-commit-msg';
        msg.textContent = commit.title;

        const shaLink = document.createElement('a');
        shaLink.className = 'diff-commit-sha';
        shaLink.href = commit.url;
        shaLink.target = '_blank';
        shaLink.rel = 'noopener noreferrer';
        shaLink.textContent = commit.shortSha;

        li.append(msg, shaLink);
        el.diffCommitList.appendChild(li);
      }
    } else {
      const li = document.createElement('li');
      li.className = 'muted-note';
      li.textContent = 'See the latest release notes below for details.';
      el.diffCommitList.appendChild(li);
      if (diff?.compareUrl) {
        el.diffCompareLink.href = diff.compareUrl;
        el.diffCompareLink.hidden = false;
      }
    }
  } catch {
    el.diffChangelog.hidden = true;
  } finally {
    state.diffLoading = false;
  }
}

function renderReleaseSection() {
  if (!state.release) return;

  const { tag, shortSha, updatedAt, publishedAt, htmlUrl, body } = state.release;
  el.releaseVersionMeta.textContent = shortSha
    ? `Version ${tag} · Build ${shortSha}`
    : `Version ${tag}`;
  el.releaseDateMeta.textContent = formatReleaseDate(updatedAt || publishedAt);
  el.versionHistoryLink.href = htmlUrl || RELEASES_PAGE_URL;

  renderReleaseNotes(el.releaseNotes, body);
}

async function initReleaseData() {
  state.releaseLoading = true;
  renderSplitButton();
  renderSpecs();

  try {
    state.release = await fetchLatestRelease();
    state.releaseError = false;
  } catch {
    state.releaseError = true;
    el.releaseVersionMeta.textContent = 'Latest signed builds on GitHub Releases';
    el.releaseNotes.textContent = '';
    const p = document.createElement('p');
    p.className = 'muted-note';
    p.textContent = 'Unable to reach GitHub right now. Use the Download button to open Releases directly.';
    el.releaseNotes.appendChild(p);
  } finally {
    state.releaseLoading = false;
    renderSplitButton();
    renderSpecs();
    renderPlatformMenu();
    renderReleaseSection();
    await maybeLoadDiffChangelog();
  }
}

/* --------------------------------------------------------------------------
   Carousel & Lightbox
   -------------------------------------------------------------------------- */
function updateCarouselButtons() {
  if (!el.screenshotsTrack || !el.carouselPrev || !el.carouselNext) return;
  const { scrollLeft, scrollWidth, clientWidth } = el.screenshotsTrack;
  el.carouselPrev.disabled = scrollLeft <= 4;
  el.carouselNext.disabled = scrollLeft + clientWidth >= scrollWidth - 4;
}

function preloadLightboxNeighbors(index) {
  const count = screenshotCards.length;
  for (const offset of [-1, 1]) {
    const neighborCard = screenshotCards[(index + offset + count) % count];
    const src = neighborCard?.querySelector('img')?.src;
    if (src) {
      const pre = new Image();
      pre.src = src;
    }
  }
}

function setLightboxSlide(index, slideDir = 0) {
  state.lightboxIndex = (index + screenshotCards.length) % screenshotCards.length;
  const card = screenshotCards[state.lightboxIndex];
  const img = card.querySelector('img');

  el.lightboxImg.classList.remove('is-dragging');
  el.lightboxImg.style.transform = '';
  el.lightboxImg.style.opacity = '';

  if (slideDir !== 0) {
    el.lightboxImg.classList.add('is-dragging');
    el.lightboxImg.style.transform = `translate3d(${slideDir > 0 ? 36 : -36}px, 0, 0)`;
    el.lightboxImg.style.opacity = '0.35';
  }

  el.lightboxImg.src = img.src;
  el.lightboxImg.alt = img.alt;
  el.lightboxCaption.textContent = card.dataset.caption || '';
  el.lightboxCounter.textContent = `${state.lightboxIndex + 1} / ${screenshotCards.length}`;

  if (slideDir !== 0) {
    // Force reflow then animate smoothly to center
    void el.lightboxImg.offsetWidth;
    el.lightboxImg.classList.remove('is-dragging');
    el.lightboxImg.style.transform = 'translate3d(0, 0, 0)';
    el.lightboxImg.style.opacity = '1';
  }

  preloadLightboxNeighbors(state.lightboxIndex);
}

function openLightbox(index) {
  setLightboxSlide(index, 0);

  if (!el.lightbox.open) {
    document.documentElement.style.overflow = 'hidden';
    el.lightbox.showModal();
  }
}

function closeLightbox() {
  if (el.lightbox.open) {
    el.lightbox.close();
  }
}

function setupLightboxGestures() {
  const stage = el.lightbox.querySelector('.lightbox-stage');
  if (!stage) return;

  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let axis = null; // 'x' or 'y'
  let dx = 0;
  let dy = 0;
  let activeTouch = false;

  stage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      if (e.target.closest('.lightbox-nav')) return;
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      axis = null;
      dx = 0;
      dy = 0;
      activeTouch = true;
      el.lightboxImg.classList.add('is-dragging');
    },
    { passive: true }
  );

  stage.addEventListener(
    'touchmove',
    (e) => {
      if (!activeTouch || e.touches.length !== 1) return;
      const t = e.touches[0];
      dx = t.clientX - startX;
      dy = t.clientY - startY;

      if (!axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }

      if (axis === 'x') {
        e.preventDefault();
        el.lightboxImg.style.transform = `translate3d(${dx * 0.85}px, 0, 0)`;
        el.lightboxImg.style.opacity = String(Math.max(0.5, 1 - Math.abs(dx) / 520));
      } else if (axis === 'y' && dy > 0) {
        e.preventDefault();
        el.lightboxImg.style.transform = `translate3d(0, ${dy * 0.8}px, 0) scale(${Math.max(0.9, 1 - dy / 1000)})`;
        el.lightboxImg.style.opacity = String(Math.max(0.35, 1 - dy / 340));
      }
    },
    { passive: false }
  );

  const endSwipe = () => {
    if (!activeTouch) return;
    activeTouch = false;
    el.lightboxImg.classList.remove('is-dragging');

    const elapsed = Math.max(1, Date.now() - startTime);
    const velocityX = Math.abs(dx) / elapsed;

    if (axis === 'x' && (Math.abs(dx) > 48 || (Math.abs(dx) > 22 && velocityX > 0.35))) {
      if (dx < 0) {
        setLightboxSlide(state.lightboxIndex + 1, 1);
      } else {
        setLightboxSlide(state.lightboxIndex - 1, -1);
      }
      return;
    }

    if (axis === 'y' && dy > 90) {
      el.lightboxImg.style.transform = '';
      el.lightboxImg.style.opacity = '';
      closeLightbox();
      return;
    }

    // Snap cleanly back to rest
    el.lightboxImg.style.transform = 'translate3d(0, 0, 0)';
    el.lightboxImg.style.opacity = '1';
  };

  stage.addEventListener('touchend', endSwipe, { passive: true });
  stage.addEventListener('touchcancel', endSwipe, { passive: true });
}

/* --------------------------------------------------------------------------
   Event Listeners & Boot
   -------------------------------------------------------------------------- */
function bindEvents() {
  // Device strip icons (Phone, Tablet, TV, Watch)
  if (el.deviceStripIcons) {
    el.deviceStripIcons.innerHTML = [
      getPlatformIconSvg('phone', 15),
      getPlatformIconSvg('tablet', 15),
      getPlatformIconSvg('tv', 15),
      getPlatformIconSvg('wear', 15),
    ].join('');
  }

  // Primary download & split dropdown
  el.primaryBtn.addEventListener('click', () => triggerApkDownload(state.platform));
  el.menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });

  document.addEventListener('click', (e) => {
    if (state.menuOpen && !el.menu.contains(e.target) && !el.menuBtn.contains(e.target)) {
      closeMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.menuOpen) {
      closeMenu();
      el.menuBtn.focus();
    }
  });

  // Quick download links inside Supported Devices accordion
  document.querySelectorAll('[data-quick-download]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetPlatform = btn.dataset.quickDownload;
      triggerApkDownload(targetPlatform);
    });
  });

  // Scroll-reveal topbar: hidden at top of page so hero isn't duplicated, revealed on scroll
  function setupScrollHeader() {
    if (!el.topbar) return;
    const setVisible = (visible) => {
      el.topbar.classList.toggle('is-visible', visible);
      el.topbar.setAttribute('aria-hidden', String(!visible));
    };

    if ('IntersectionObserver' in window && el.heroHeader) {
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          setVisible(!entry.isIntersecting && window.scrollY > 24);
        },
        { threshold: 0.1 }
      );
      observer.observe(el.heroHeader);
    } else {
      const onScroll = () => setVisible(window.scrollY > 120);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
  }
  setupScrollHeader();

  // Share button: shares with Banner image when supported (Android/mobile Web Share Level 2),
  // falling back to URL share (with absolute og:image Banner card) or clipboard copy on desktop.
  let cachedBannerFile = null;
  async function getShareBannerFile() {
    if (cachedBannerFile) return cachedBannerFile;
    const res = await fetch('/assets/og-banner.jpg');
    if (!res.ok) return null;
    const blob = await res.blob();
    cachedBannerFile = new File([blob], 'BitChord-Banner.jpg', { type: 'image/jpeg' });
    return cachedBannerFile;
  }

  el.shareBtn.addEventListener('click', async () => {
    const shareUrl = window.location.origin + window.location.pathname;
    const baseText = 'Download BitChord+ for Android, Android TV & Wear OS';

    if (navigator.share) {
      try {
        let payload = {
          title: 'BitChord+',
          text: baseText,
          url: shareUrl,
        };

        if (typeof navigator.canShare === 'function') {
          try {
            const bannerFile = await getShareBannerFile();
            if (bannerFile && navigator.canShare({ files: [bannerFile] })) {
              payload = {
                title: 'BitChord+',
                text: `${baseText}\n${shareUrl}`,
                url: shareUrl,
                files: [bannerFile],
              };
            }
          } catch {
            // Fall back cleanly to URL-only native share
          }
        }

        await navigator.share(payload);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      el.shareBtnLabel.textContent = 'Copied';
      showToast('Link copied to clipboard');
      window.setTimeout(() => {
        el.shareBtnLabel.textContent = 'Share';
      }, 2000);
    } catch {
      showToast(shareUrl);
    }
  });

  // About 'more' toggle
  el.aboutToggleBtn.addEventListener('click', () => {
    const extras = document.querySelectorAll('.about-extra');
    const expanded = el.aboutToggleBtn.getAttribute('aria-expanded') === 'true';
    const next = !expanded;
    extras.forEach((node) => {
      node.hidden = !next;
    });
    el.aboutToggleBtn.setAttribute('aria-expanded', String(next));
    el.aboutToggleBtn.textContent = next ? 'less' : 'more';
  });

  // Carousel scroll controls
  el.carouselPrev?.addEventListener('click', () => {
    el.screenshotsTrack.scrollBy({ left: -280, behavior: 'smooth' });
  });
  el.carouselNext?.addEventListener('click', () => {
    el.screenshotsTrack.scrollBy({ left: 280, behavior: 'smooth' });
  });
  el.screenshotsTrack?.addEventListener('scroll', updateCarouselButtons, { passive: true });
  window.addEventListener(
    'resize',
    () => {
      updateCarouselButtons();
      positionPlatformMenu();
    },
    { passive: true }
  );
  window.addEventListener('scroll', positionPlatformMenu, { passive: true });
  updateCarouselButtons();

  // Screenshot lightbox + touch swipe gestures
  screenshotCards.forEach((card, index) => {
    card.addEventListener('click', () => openLightbox(index));
  });
  el.lightboxClose.addEventListener('click', closeLightbox);
  el.lightboxPrev.addEventListener('click', () => setLightboxSlide(state.lightboxIndex - 1, -1));
  el.lightboxNext.addEventListener('click', () => setLightboxSlide(state.lightboxIndex + 1, 1));
  el.lightbox.addEventListener('click', (e) => {
    if (e.target === el.lightbox || e.target.classList.contains('lightbox-stage')) {
      closeLightbox();
    }
  });
  el.lightbox.addEventListener('close', () => {
    document.documentElement.style.overflow = '';
    el.lightboxImg.style.transform = '';
    el.lightboxImg.style.opacity = '';
  });
  el.lightbox.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') setLightboxSlide(state.lightboxIndex - 1, -1);
    if (e.key === 'ArrowRight') setLightboxSlide(state.lightboxIndex + 1, 1);
  });
  setupLightboxGestures();
}

bindEvents();
initReleaseData();
