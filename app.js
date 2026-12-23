(() => {
  'use strict';

  // =========================================================================
  // STATE & STORAGE
  // =========================================================================
  const STORAGE_FAVS = 'comic_vault_favs_v1';
  const STORAGE_HISTORY = 'comic_vault_history_v1';
  const STORAGE_READ = 'comic_vault_read_v1';
  const PAGE_SIZE = 48;

  const state = {
    catalog: null,
    allSeries: [],
    filteredSeries: [],
    visibleCount: PAGE_SIZE,
    universeFilter: 'all',
    collectionFilter: 'all',
    sortBy: 'alpha',
    searchQuery: '',
    favoritesOnly: false,
    favorites: new Set(loadJSON(STORAGE_FAVS, [])),
    readIssues: new Set(loadJSON(STORAGE_READ, [])),
    history: loadJSON(STORAGE_HISTORY, []), // [{ seriesId, issueIndex, issueId, issueName, seriesTitle, coverId, universe, ts }]

    // Hero spotlight
    spotlight: [],
    spotlightIndex: 0,
    spotlightTimer: null,

    // Active drawer & reader
    drawerSeries: null,
    readerSeries: null,
    readerIssueIndex: 0,
  };

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch { /* ignore quota errors */ }
  }

  // =========================================================================
  // DOM ELEMENTS
  // =========================================================================
  const el = {
    vaultStats: document.getElementById('vault-stats'),
    searchInput: document.getElementById('search-input'),
    btnFavoritesView: document.getElementById('btn-favorites-view'),
    favCount: document.getElementById('fav-count'),
    btnRandom: document.getElementById('btn-random-comic'),
    brandHome: document.getElementById('brand-home'),

    // Hero
    heroBackdrop: document.getElementById('hero-backdrop'),
    heroKicker: document.getElementById('hero-kicker'),
    heroTitle: document.getElementById('hero-title'),
    heroDesc: document.getElementById('hero-desc'),
    heroReadBtn: document.getElementById('hero-read-btn'),
    heroBrowseBtn: document.getElementById('hero-browse-btn'),
    metricSeries: document.getElementById('metric-series'),
    metricIssues: document.getElementById('metric-issues'),
    coverFan: document.getElementById('cover-fan'),
    heroDots: document.getElementById('hero-dots'),

    // Continue reading
    continueSection: document.getElementById('continue-section'),
    continueRow: document.getElementById('continue-row'),
    clearHistoryBtn: document.getElementById('clear-history-btn'),

    // Filters & grid
    universeTabs: document.querySelectorAll('.tab-btn'),
    collectionSelect: document.getElementById('collection-select'),
    sortSelect: document.getElementById('sort-select'),
    resultsCount: document.getElementById('results-count'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    seriesGrid: document.getElementById('series-grid'),
    loadMoreWrap: document.getElementById('load-more-wrap'),
    loadMoreBtn: document.getElementById('load-more-btn'),
    emptyState: document.getElementById('empty-state'),
    emptyResetBtn: document.getElementById('empty-reset-btn'),

    // Drawer
    seriesDrawer: document.getElementById('series-drawer'),
    drawerCoverWrap: document.getElementById('drawer-cover-wrap'),
    drawerBadges: document.getElementById('drawer-badges'),
    drawerTitle: document.getElementById('drawer-title'),
    drawerSub: document.getElementById('drawer-sub'),
    drawerReadFirst: document.getElementById('drawer-read-first'),
    drawerFavBtn: document.getElementById('drawer-fav-btn'),
    drawerFavLabel: document.getElementById('drawer-fav-label'),
    drawerCloseBtn: document.getElementById('drawer-close-btn'),
    issueFilterInput: document.getElementById('issue-filter-input'),
    drawerIssues: document.getElementById('drawer-issues'),

    // Reader
    readerOverlay: document.getElementById('reader-overlay'),
    readerWipe: document.getElementById('reader-wipe'),
    readerCloseBtn: document.getElementById('reader-close-btn'),
    readerSeriesName: document.getElementById('reader-series-name'),
    readerIssueTitle: document.getElementById('reader-issue-title'),
    readerPrevBtn: document.getElementById('reader-prev-btn'),
    readerNextBtn: document.getElementById('reader-next-btn'),
    readerCounter: document.getElementById('reader-counter'),
    readerListBtn: document.getElementById('reader-list-btn'),
    readerFullscreenBtn: document.getElementById('reader-fullscreen-btn'),
    readerDownloadBtn: document.getElementById('reader-download-btn'),
    readerLoader: document.getElementById('reader-loader'),
    readerIframe: document.getElementById('reader-iframe'),
    readerSidebar: document.getElementById('reader-sidebar'),
    readerSidebarClose: document.getElementById('reader-sidebar-close'),
    readerSidebarList: document.getElementById('reader-sidebar-list'),
  };

  // =========================================================================
  // HELPERS
  // =========================================================================
  function thumbUrl(fileId, size = 500) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${size}`;
  }

  function previewUrl(fileId) {
    return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
  }

  function downloadUrl(fileId) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
  }

  function getFormat(name) {
    const low = name.toLowerCase();
    if (low.endsWith('.cbz')) return 'CBZ';
    if (low.endsWith('.cbr')) return 'CBR';
    if (low.endsWith('.pdf')) return 'PDF';
    return 'COMIC';
  }

  function cleanIssueName(name) {
    return name.replace(/\.(pdf|cbz|cbr|zip|rar)$/i, '').trim();
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildFallbackCoverHTML(series) {
    return `
      <div class="cover-fallback u-${escapeHTML(series.universe)}">
        <div class="fallback-top">
          <span>${escapeHTML(series.badge)}</span>
          <span>#${series.count}</span>
        </div>
        <div class="fallback-title">${escapeHTML(series.title)}</div>
        <div class="fallback-foot">${escapeHTML(series.collectionName)}</div>
      </div>
    `;
  }

  function createCoverElement(series, size = 480) {
    const isArchive = /\.(cbz|cbr|zip|rar)$/i.test(
      (series.issues.find(i => i.id === series.coverId)?.name || '')
    );
    if (isArchive) {
      const wrap = document.createElement('div');
      wrap.style.width = '100%';
      wrap.style.height = '100%';
      wrap.innerHTML = buildFallbackCoverHTML(series);
      return wrap;
    }

    const img = document.createElement('img');
    img.className = 'cover-img';
    img.src = thumbUrl(series.coverId, size);
    img.alt = `${series.title} comic cover`;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      const parent = img.parentElement;
      if (parent) {
        const fb = document.createElement('div');
        fb.style.width = '100%';
        fb.style.height = '100%';
        fb.innerHTML = buildFallbackCoverHTML(series);
        img.replaceWith(fb);
      }
    };
    return img;
  }

  function animateCounter(node, target) {
    const duration = 700;
    const start = performance.now();
    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      node.textContent = Math.round(eased * target).toLocaleString();
      if (t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // =========================================================================
  // INITIALIZE CATALOG
  // =========================================================================
  async function init() {
    try {
      const res = await fetch('catalog.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.catalog = data;

      // Flatten series with parent metadata
      const list = [];
      for (const col of data.collections) {
        const opt = document.createElement('option');
        opt.value = col.id;
        opt.textContent = `${col.name} (${col.series.length})`;
        el.collectionSelect.appendChild(opt);

        for (const ser of col.series) {
          list.push({
            ...ser,
            universe: col.universe,
            collectionId: col.id,
            collectionName: col.name,
            badge: col.badge,
            searchBlob: (
              ser.title + ' ' + col.name + ' ' + col.universe + ' ' +
              ser.issues.slice(0, 30).map(i => i.name + ' ' + i.arc).join(' ')
            ).toLowerCase(),
          });
        }
      }
      state.allSeries = list;

      el.vaultStats.textContent = `${data.totalSeries} SERIES · ${data.totalIssues.toLocaleString()} ISSUES`;
      animateCounter(el.metricSeries, data.totalSeries);
      animateCounter(el.metricIssues, data.totalIssues);

      updateFavCount();
      setupSpotlight();
      renderContinueReading();
      applyFilters();
      bindEvents();
    } catch (err) {
      console.error('Failed to load catalog:', err);
      el.seriesGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-badge">ARCHIVE ERROR</div>
          <h3>Could not load comic catalog</h3>
          <p>${escapeHTML(err.message)}</p>
        </div>
      `;
    }
  }

  // =========================================================================
  // HERO SPOTLIGHT (3D FANNED COVERS)
  // =========================================================================
  function setupSpotlight() {
    // Pick up to 5 iconic series with non-CBZ covers across universes
    const hasThumb = s => !/\.(cbz|cbr|zip|rar)$/i.test(
      (s.issues.find(i => i.id === s.coverId)?.name || '')
    );

    const picks = [];
    const universes = ['Marvel', 'X-Men', 'DC'];
    for (const u of universes) {
      const candidates = state.allSeries
        .filter(s => s.universe === u && hasThumb(s) && s.count >= 3)
        .sort((a, b) => b.count - a.count);
      if (candidates[0]) picks.push(candidates[0]);
      if (candidates[2]) picks.push(candidates[2]);
    }
    state.spotlight = picks.slice(0, 5);
    if (state.spotlight.length === 0) {
      state.spotlight = state.allSeries.slice(0, 3);
    }

    renderSpotlight(0);
    startSpotlightTimer();
  }

  function startSpotlightTimer() {
    clearInterval(state.spotlightTimer);
    if (state.spotlight.length <= 1) return;
    state.spotlightTimer = setInterval(() => {
      if (state.readerSeries || state.drawerSeries) return;
      const next = (state.spotlightIndex + 1) % state.spotlight.length;
      renderSpotlight(next);
    }, 6500);
  }

  function renderSpotlight(idx) {
    state.spotlightIndex = idx;
    const total = state.spotlight.length;
    if (!total) return;

    const current = state.spotlight[idx];
    const prev = state.spotlight[(idx - 1 + total) % total];
    const next = state.spotlight[(idx + 1) % total];

    el.heroKicker.textContent = `${current.badge} · ${current.collectionName.toUpperCase()}`;
    el.heroTitle.textContent = current.title.toUpperCase();
    el.heroDesc.textContent = `${current.count} ${current.count === 1 ? 'issue' : 'issues'} ready to read directly in your browser. Jump right into issue #1 or explore every chapter in the archive.`;
    el.heroBackdrop.style.backgroundImage = `url("${thumbUrl(current.coverId, 600)}")`;

    // Render 3 fanned covers
    el.coverFan.innerHTML = '';
    const triplets = [
      { series: prev, cls: 'pos-left', targetIdx: (idx - 1 + total) % total },
      { series: next, cls: 'pos-right', targetIdx: (idx + 1) % total },
      { series: current, cls: 'pos-center', targetIdx: idx },
    ];

    for (const item of triplets) {
      const card = document.createElement('div');
      card.className = `fan-card ${item.cls}`;
      card.title = item.series.title;
      card.appendChild(createCoverElement(item.series, 520));
      card.addEventListener('click', () => {
        if (item.cls === 'pos-center') {
          openSeriesDrawer(item.series);
        } else {
          renderSpotlight(item.targetIdx);
          startSpotlightTimer();
        }
      });
      el.coverFan.appendChild(card);
    }

    // Dots
    el.heroDots.innerHTML = '';
    state.spotlight.forEach((s, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `hero-dot ${i === idx ? 'active' : ''}`;
      dot.setAttribute('aria-label', `Spotlight: ${s.title}`);
      dot.addEventListener('click', () => {
        renderSpotlight(i);
        startSpotlightTimer();
      });
      el.heroDots.appendChild(dot);
    });
  }

  // =========================================================================
  // CONTINUE READING SHELF
  // =========================================================================
  function renderContinueReading() {
    if (!state.history.length) {
      el.continueSection.classList.add('hidden');
      return;
    }
    el.continueSection.classList.remove('hidden');
    el.continueRow.innerHTML = '';

    for (const item of state.history.slice(0, 10)) {
      const series = state.allSeries.find(s => s.id === item.seriesId);
      if (!series) continue;

      const card = document.createElement('div');
      card.className = 'continue-card';
      card.innerHTML = `
        <div class="continue-thumb"></div>
        <div class="continue-info">
          <div class="continue-series">${escapeHTML(series.title)}</div>
          <div class="continue-issue">${escapeHTML(cleanIssueName(item.issueName))}</div>
          <div class="continue-cta">ISSUE ${item.issueIndex + 1} OF ${series.count} · RESUME →</div>
        </div>
      `;
      card.querySelector('.continue-thumb').appendChild(createCoverElement(series, 220));
      card.addEventListener('click', () => openReader(series, item.issueIndex));
      el.continueRow.appendChild(card);
    }
  }

  function recordReading(series, issueIndex) {
    const issue = series.issues[issueIndex];
    if (!issue) return;

    state.readIssues.add(issue.id);
    saveJSON(STORAGE_READ, [...state.readIssues]);

    state.history = state.history.filter(h => h.seriesId !== series.id);
    state.history.unshift({
      seriesId: series.id,
      issueIndex,
      issueId: issue.id,
      issueName: issue.name,
      seriesTitle: series.title,
      coverId: series.coverId,
      universe: series.universe,
      ts: Date.now(),
    });
    state.history = state.history.slice(0, 16);
    saveJSON(STORAGE_HISTORY, state.history);
    renderContinueReading();
  }

  // =========================================================================
  // FILTERING & RENDERING SERIES GRID
  // =========================================================================
  function applyFilters() {
    const q = state.searchQuery.trim().toLowerCase();

    let list = state.allSeries.filter(s => {
      if (state.favoritesOnly && !state.favorites.has(s.id)) return false;
      if (state.universeFilter !== 'all' && s.universe !== state.universeFilter) return false;
      if (state.collectionFilter !== 'all' && s.collectionId !== state.collectionFilter) return false;
      if (q && !s.searchBlob.includes(q)) return false;
      return true;
    });

    if (state.sortBy === 'issues-desc') {
      list.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
    } else if (state.sortBy === 'issues-asc') {
      list.sort((a, b) => a.count - b.count || a.title.localeCompare(b.title));
    } else {
      list.sort((a, b) => a.title.localeCompare(b.title));
    }

    state.filteredSeries = list;
    state.visibleCount = PAGE_SIZE;

    const totalIssuesInView = list.reduce((sum, s) => sum + s.count, 0);
    const prefix = state.favoritesOnly ? 'SAVED · ' : '';
    el.resultsCount.textContent = `${prefix}${list.length} SERIES · ${totalIssuesInView.toLocaleString()} ISSUES`;

    const hasActiveFilter = (
      state.favoritesOnly ||
      state.universeFilter !== 'all' ||
      state.collectionFilter !== 'all' ||
      q.length > 0
    );
    el.resetFiltersBtn.classList.toggle('hidden', !hasActiveFilter);

    renderGrid(true);
  }

  function renderGrid(replace = true) {
    if (replace) {
      el.seriesGrid.innerHTML = '';
    }

    const total = state.filteredSeries.length;
    if (total === 0) {
      el.emptyState.classList.remove('hidden');
      el.loadMoreWrap.classList.add('hidden');
      return;
    }
    el.emptyState.classList.add('hidden');

    const startIdx = replace ? 0 : el.seriesGrid.children.length;
    const endIdx = Math.min(total, state.visibleCount);
    const frag = document.createDocumentFragment();

    for (let i = startIdx; i < endIdx; i++) {
      const series = state.filteredSeries[i];
      const card = createComicCard(series, (i - startIdx) % 18);
      frag.appendChild(card);
    }

    el.seriesGrid.appendChild(frag);
    el.loadMoreWrap.classList.toggle('hidden', endIdx >= total);
    if (endIdx < total) {
      el.loadMoreBtn.textContent = `Load More (${total - endIdx} remaining)`;
    }
  }

  function createComicCard(series, staggerIndex) {
    const card = document.createElement('article');
    card.className = 'comic-card';
    card.style.animationDelay = `${Math.min(staggerIndex * 28, 360)}ms`;

    const shell = document.createElement('div');
    shell.className = 'cover-shell';

    shell.appendChild(createCoverElement(series, 440));

    const sheen = document.createElement('div');
    sheen.className = 'cover-sheen';
    shell.appendChild(sheen);

    const badge = document.createElement('span');
    badge.className = `cover-badge badge-${series.universe}`;
    badge.textContent = series.badge;
    shell.appendChild(badge);

    const count = document.createElement('span');
    count.className = 'cover-count';
    count.textContent = `${series.count} ${series.count === 1 ? 'ISSUE' : 'ISSUES'}`;
    shell.appendChild(count);

    const isFav = state.favorites.has(series.id);
    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = `cover-fav-dot ${isFav ? 'saved' : ''}`;
    favBtn.setAttribute('aria-label', isFav ? 'Remove from saved' : 'Save series');
    favBtn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2">
        <path d="M12 20.5l-1.3-1.2C5.6 14.7 2.5 11.9 2.5 8.4 2.5 5.6 4.7 3.5 7.4 3.5c1.6 0 3.1.7 4.1 1.9 1-1.2 2.5-1.9 4.1-1.9 2.7 0 4.9 2.1 4.9 4.9 0 3.5-3.1 6.3-8.2 10.9L12 20.5z"></path>
      </svg>
    `;
    favBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(series.id);
      const nowSaved = state.favorites.has(series.id);
      favBtn.classList.toggle('saved', nowSaved);
      favBtn.querySelector('svg').setAttribute('fill', nowSaved ? 'currentColor' : 'none');
      if (state.favoritesOnly && !nowSaved) applyFilters();
    });
    shell.appendChild(favBtn);

    // 3D cover tilt + glossy sheen on pointer move
    shell.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const rect = shell.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      const rotY = (x - 0.5) * 14;
      const rotX = (0.5 - y) * 14;
      shell.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(-5px)`;
      sheen.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      sheen.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    });

    shell.addEventListener('pointerleave', () => {
      shell.style.transform = '';
    });

    const meta = document.createElement('div');
    meta.className = 'card-meta';
    meta.innerHTML = `
      <h3 class="card-title">${escapeHTML(series.title)}</h3>
      <div class="card-sub">${escapeHTML(series.collectionName)}</div>
    `;

    card.appendChild(shell);
    card.appendChild(meta);
    card.addEventListener('click', () => openSeriesDrawer(series));

    return card;
  }

  function toggleFavorite(seriesId) {
    if (state.favorites.has(seriesId)) {
      state.favorites.delete(seriesId);
    } else {
      state.favorites.add(seriesId);
    }
    saveJSON(STORAGE_FAVS, [...state.favorites]);
    updateFavCount();
  }

  function updateFavCount() {
    el.favCount.textContent = state.favorites.size;
  }

  // =========================================================================
  // SERIES DETAIL DRAWER
  // =========================================================================
  function openSeriesDrawer(series) {
    state.drawerSeries = series;
    document.body.classList.add('no-scroll');
    el.seriesDrawer.classList.remove('hidden');

    el.drawerCoverWrap.innerHTML = '';
    el.drawerCoverWrap.appendChild(createCoverElement(series, 320));

    el.drawerBadges.innerHTML = `
      <span class="drawer-badge badge-${escapeHTML(series.universe)}">${escapeHTML(series.badge)}</span>
      <span class="drawer-badge">${escapeHTML(series.collectionName)}</span>
    `;
    el.drawerTitle.textContent = series.title;
    el.drawerSub.textContent = `${series.count} ${series.count === 1 ? 'ISSUE' : 'ISSUES'} AVAILABLE TO READ IN-SITE`;

    const lastHist = state.history.find(h => h.seriesId === series.id);
    if (lastHist) {
      el.drawerReadFirst.querySelector('span').textContent = `Resume Issue #${lastHist.issueIndex + 1}`;
      el.drawerReadFirst.dataset.startIndex = String(lastHist.issueIndex);
    } else {
      el.drawerReadFirst.querySelector('span').textContent = 'Start Reading #1';
      el.drawerReadFirst.dataset.startIndex = '0';
    }

    syncDrawerFavButton();
    el.issueFilterInput.value = '';
    renderDrawerIssues(series, '');
  }

  function syncDrawerFavButton() {
    if (!state.drawerSeries) return;
    const saved = state.favorites.has(state.drawerSeries.id);
    el.drawerFavBtn.classList.toggle('saved', saved);
    el.drawerFavLabel.textContent = saved ? 'Saved' : 'Save Series';
    el.drawerFavBtn.querySelector('svg').setAttribute('fill', saved ? 'currentColor' : 'none');
  }

  function renderDrawerIssues(series, filterText) {
    const q = filterText.trim().toLowerCase();
    el.drawerIssues.innerHTML = '';

    const indexed = series.issues.map((iss, idx) => ({ ...iss, idx })).filter(iss => {
      if (!q) return true;
      return iss.name.toLowerCase().includes(q) || iss.arc.toLowerCase().includes(q);
    });

    if (!indexed.length) {
      el.drawerIssues.innerHTML = `<p style="color:var(--text-muted);padding:1.5rem 0;">No issues match "${escapeHTML(filterText)}".</p>`;
      return;
    }

    let currentArc = null;
    const frag = document.createDocumentFragment();

    for (const iss of indexed) {
      if (iss.arc && iss.arc !== currentArc) {
        currentArc = iss.arc;
        const h = document.createElement('div');
        h.className = 'arc-heading';
        h.textContent = currentArc;
        frag.appendChild(h);
      }

      const isRead = state.readIssues.has(iss.id);
      const row = document.createElement('div');
      row.className = `issue-row ${isRead ? 'is-read' : ''}`;
      row.innerHTML = `
        <div class="issue-left">
          <span class="issue-num">#${String(iss.idx + 1).padStart(2, '0')}</span>
          <span class="issue-name" title="${escapeHTML(iss.name)}">${escapeHTML(cleanIssueName(iss.name))}</span>
        </div>
        <div class="issue-right">
          ${isRead ? '<span class="read-pill">READ</span>' : ''}
          <span class="fmt-pill">${getFormat(iss.name)}</span>
        </div>
      `;
      row.addEventListener('click', () => openReader(series, iss.idx));
      frag.appendChild(row);
    }

    el.drawerIssues.appendChild(frag);
  }

  function closeSeriesDrawer() {
    state.drawerSeries = null;
    el.seriesDrawer.classList.add('hidden');
    if (!state.readerSeries) {
      document.body.classList.remove('no-scroll');
    }
  }

  // =========================================================================
  // FULLSCREEN IN-SITE COMIC READER
  // =========================================================================
  function triggerComicWipe() {
    el.readerWipe.classList.remove('animate');
    void el.readerWipe.offsetWidth;
    el.readerWipe.classList.add('animate');
  }

  function openReader(series, issueIndex = 0) {
    state.readerSeries = series;
    state.readerIssueIndex = Math.max(0, Math.min(issueIndex, series.issues.length - 1));

    document.body.classList.add('no-scroll');
    el.readerOverlay.classList.remove('hidden');
    el.readerSidebar.classList.add('hidden');

    loadCurrentReaderIssue(true);
  }

  function loadCurrentReaderIssue(withWipe = true) {
    const series = state.readerSeries;
    const idx = state.readerIssueIndex;
    const issue = series.issues[idx];
    if (!issue) return;

    if (withWipe) triggerComicWipe();

    el.readerSeriesName.textContent = `${series.badge} · ${series.title}${issue.arc ? ' — ' + issue.arc : ''}`;
    el.readerIssueTitle.textContent = cleanIssueName(issue.name);
    el.readerCounter.textContent = `${idx + 1} / ${series.issues.length}`;
    el.readerPrevBtn.disabled = idx <= 0;
    el.readerNextBtn.disabled = idx >= series.issues.length - 1;
    el.readerDownloadBtn.href = downloadUrl(issue.id);

    // Show flipping-page loader until iframe fires load
    el.readerLoader.classList.remove('fade-out');
    el.readerIframe.src = previewUrl(issue.id);

    recordReading(series, idx);
    renderReaderSidebar();

    if (state.drawerSeries && state.drawerSeries.id === series.id) {
      renderDrawerIssues(series, el.issueFilterInput.value);
    }
  }

  function renderReaderSidebar() {
    const series = state.readerSeries;
    if (!series) return;
    el.readerSidebarList.innerHTML = '';
    const frag = document.createDocumentFragment();

    series.issues.forEach((iss, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sidebar-issue-btn ${i === state.readerIssueIndex ? 'current' : ''}`;
      btn.innerHTML = `
        <span style="font-family:var(--font-mono);opacity:0.65;">#${String(i + 1).padStart(2, '0')}</span>
        <span>${escapeHTML(cleanIssueName(iss.name))}</span>
      `;
      btn.addEventListener('click', () => {
        state.readerIssueIndex = i;
        loadCurrentReaderIssue(true);
        el.readerSidebar.classList.add('hidden');
      });
      frag.appendChild(btn);
    });

    el.readerSidebarList.appendChild(frag);
  }

  function closeReader() {
    state.readerSeries = null;
    el.readerOverlay.classList.add('hidden');
    el.readerIframe.src = 'about:blank';
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (!state.drawerSeries) {
      document.body.classList.remove('no-scroll');
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      el.readerOverlay.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  // =========================================================================
  // EVENT BINDING
  // =========================================================================
  function resetAllFilters() {
    state.universeFilter = 'all';
    state.collectionFilter = 'all';
    state.sortBy = 'alpha';
    state.searchQuery = '';
    state.favoritesOnly = false;

    el.searchInput.value = '';
    el.collectionSelect.value = 'all';
    el.sortSelect.value = 'alpha';
    el.btnFavoritesView.classList.remove('active');
    el.universeTabs.forEach(t => {
      const active = t.dataset.filter === 'all';
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    applyFilters();
  }

  function bindEvents() {
    // Search with debounce
    let searchTimer = null;
    el.searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.searchQuery = el.searchInput.value;
        applyFilters();
      }, 150);
    });

    // Brand click resets filters
    el.brandHome.addEventListener('click', (e) => {
      e.preventDefault();
      resetAllFilters();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Universe filter tabs
    el.universeTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        state.universeFilter = tab.dataset.filter;
        state.collectionFilter = 'all';
        el.collectionSelect.value = 'all';
        el.universeTabs.forEach(t => {
          const active = t === tab;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        applyFilters();
      });
    });

    el.collectionSelect.addEventListener('change', () => {
      state.collectionFilter = el.collectionSelect.value;
      applyFilters();
    });

    el.sortSelect.addEventListener('change', () => {
      state.sortBy = el.sortSelect.value;
      applyFilters();
    });

    el.btnFavoritesView.addEventListener('click', () => {
      state.favoritesOnly = !state.favoritesOnly;
      el.btnFavoritesView.classList.toggle('active', state.favoritesOnly);
      applyFilters();
      document.getElementById('catalog-section').scrollIntoView({ behavior: 'smooth' });
    });

    el.btnRandom.addEventListener('click', () => {
      const pool = state.filteredSeries.length ? state.filteredSeries : state.allSeries;
      if (!pool.length) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      openSeriesDrawer(pick);
    });

    el.resetFiltersBtn.addEventListener('click', resetAllFilters);
    el.emptyResetBtn.addEventListener('click', resetAllFilters);

    el.loadMoreBtn.addEventListener('click', () => {
      state.visibleCount += PAGE_SIZE;
      renderGrid(false);
    });

    // Hero buttons
    el.heroReadBtn.addEventListener('click', () => {
      const current = state.spotlight[state.spotlightIndex];
      if (current) openReader(current, 0);
    });
    el.heroBrowseBtn.addEventListener('click', () => {
      const current = state.spotlight[state.spotlightIndex];
      if (current) openSeriesDrawer(current);
    });

    // Clear history
    el.clearHistoryBtn.addEventListener('click', () => {
      state.history = [];
      saveJSON(STORAGE_HISTORY, []);
      renderContinueReading();
    });

    // Drawer events
    el.drawerCloseBtn.addEventListener('click', closeSeriesDrawer);
    el.seriesDrawer.addEventListener('click', (e) => {
      if (e.target === el.seriesDrawer) closeSeriesDrawer();
    });
    el.drawerReadFirst.addEventListener('click', () => {
      if (!state.drawerSeries) return;
      const idx = parseInt(el.drawerReadFirst.dataset.startIndex || '0', 10);
      openReader(state.drawerSeries, idx);
    });
    el.drawerFavBtn.addEventListener('click', () => {
      if (!state.drawerSeries) return;
      toggleFavorite(state.drawerSeries.id);
      syncDrawerFavButton();
      applyFilters();
    });
    el.issueFilterInput.addEventListener('input', () => {
      if (state.drawerSeries) {
        renderDrawerIssues(state.drawerSeries, el.issueFilterInput.value);
      }
    });

    // Reader events
    el.readerCloseBtn.addEventListener('click', closeReader);
    el.readerPrevBtn.addEventListener('click', () => {
      if (state.readerIssueIndex > 0) {
        state.readerIssueIndex--;
        loadCurrentReaderIssue(true);
      }
    });
    el.readerNextBtn.addEventListener('click', () => {
      if (state.readerSeries && state.readerIssueIndex < state.readerSeries.issues.length - 1) {
        state.readerIssueIndex++;
        loadCurrentReaderIssue(true);
      }
    });
    el.readerListBtn.addEventListener('click', () => {
      el.readerSidebar.classList.toggle('hidden');
    });
    el.readerSidebarClose.addEventListener('click', () => {
      el.readerSidebar.classList.add('hidden');
    });
    el.readerFullscreenBtn.addEventListener('click', toggleFullscreen);
    el.readerIframe.addEventListener('load', () => {
      el.readerLoader.classList.add('fade-out');
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement !== el.searchInput && !state.readerSeries && !state.drawerSeries) {
        e.preventDefault();
        el.searchInput.focus();
        return;
      }
      if (e.key === 'Escape') {
        if (state.readerSeries) {
          closeReader();
        } else if (state.drawerSeries) {
          closeSeriesDrawer();
        }
        return;
      }
      if (state.readerSeries) {
        if (e.key === 'ArrowLeft' && state.readerIssueIndex > 0) {
          state.readerIssueIndex--;
          loadCurrentReaderIssue(true);
        } else if (e.key === 'ArrowRight' && state.readerIssueIndex < state.readerSeries.issues.length - 1) {
          state.readerIssueIndex++;
          loadCurrentReaderIssue(true);
        } else if (e.key.toLowerCase() === 'f') {
          toggleFullscreen();
        }
      }
    });
  }

  init();
})();
