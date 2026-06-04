/**
 * FORIDUL - IPTV
 * Premium Dark Smarters Style IPTV Streaming Client
 * Core Logic & Stream Controller
 */

// Application State
const state = {
  allChannels: [],      // Complete channel list (local + custom imports)
  filteredChannels: [], // Filtered channel list based on search/category
  activeCategory: 'All',
  searchQuery: '',
  favorites: [],        // Array of channel URLs
  recentlyWatched: [],  // Array of channel objects
  selectedChannel: null,
  displayedCount: 40,   // Lazy rendering batch size
  scrollObserver: null
};

// Player State
let hlsInstance = null;
let controlsTimeout = null;
const IDLE_CONTROLS_MS = 3000;

// Category mappings definition
const CATEGORY_MAP = {
  'All': () => true,
  'Sports': (ch) => {
    const g = (ch.group || '').toLowerCase();
    return g.includes('sport') || g.includes('sports') || g.includes('cricket') || g.includes('football');
  },
  'News': (ch) => (ch.group || '').toLowerCase().includes('news'),
  'Music': (ch) => (ch.group || '').toLowerCase().includes('music'),
  'Movies': (ch) => {
    const g = (ch.group || '').toLowerCase();
    return g.includes('movie') || g.includes('movies') || g.includes('cinema');
  },
  'Entertainment': (ch) => {
    const g = (ch.group || '').toLowerCase();
    return g.includes('entertainment') || g.includes('english') || g.includes('imported') || g.includes('channels') || g.includes('general');
  },
  'Kids': (ch) => {
    const g = (ch.group || '').toLowerCase();
    return g.includes('kids') || g.includes('kid') || g.includes('cartoon');
  },
  'Bangla': (ch) => (ch.group || '').toLowerCase().includes('bangla'),
  'India': (ch) => {
    const g = (ch.group || '').toLowerCase();
    return g.includes('india') || g.includes('hindi') || g.includes('bangla') && g.includes('indian');
  },
  'International': (ch) => {
    const g = (ch.group || '').toLowerCase();
    return !g.includes('bangla') && !g.includes('hindi') && !g.includes('india') && !g.includes('imported') || g.includes('international') || g.includes('english');
  },
  'Favorites': (ch) => state.favorites.includes(ch.url)
};

// DOM Elements
const elements = {
  logo: document.getElementById('app-logo'),
  searchInput: document.getElementById('search-input'),
  clearSearchBtn: document.getElementById('clear-search-btn'),
  settingsToggleBtn: document.getElementById('settings-toggle-btn'),
  
  // Video Player elements
  video: document.getElementById('iptv-player'),
  videoWrapper: document.getElementById('video-wrapper'),
  idleScreen: document.getElementById('idle-screen'),
  loaderScreen: document.getElementById('loader-screen'),
  loaderText: document.getElementById('loader-text'),
  errorScreen: document.getElementById('error-screen'),
  errorTitle: document.getElementById('error-title'),
  errorMessage: document.getElementById('error-message'),
  retryStreamBtn: document.getElementById('retry-stream-btn'),
  
  // Custom Controls elements
  playerControls: document.getElementById('player-controls'),
  playPauseBtn: document.getElementById('play-pause-btn'),
  muteBtn: document.getElementById('mute-btn'),
  volumeSlider: document.getElementById('volume-slider'),
  pipBtn: document.getElementById('pip-btn'),
  fullscreenBtn: document.getElementById('fullscreen-btn'),
  streamLatency: document.getElementById('stream-latency'),
  
  // Channel Info elements
  currentChannelInfo: document.getElementById('current-channel-info'),
  currentChannelLogo: document.getElementById('current-channel-logo'),
  currentChannelName: document.getElementById('current-channel-name'),
  currentChannelGroup: document.getElementById('current-channel-group'),
  currentChannelStatus: document.getElementById('current-channel-status'),
  favToggleBtn: document.getElementById('fav-toggle-btn'),
  shareBtn: document.getElementById('share-btn'),
  
  // Grid / Lists elements
  recentlyWatchedSection: document.getElementById('recently-watched-section'),
  recentlyWatchedList: document.getElementById('recently-watched-list'),
  clearRecentBtn: document.getElementById('clear-recent-btn'),
  categoryChipsList: document.getElementById('category-chips-list'),
  filterStatus: document.getElementById('filter-status'),
  filterStatusText: document.getElementById('filter-status-text'),
  resetFilterBtn: document.getElementById('reset-filter-btn'),
  channelsDisplayGrid: document.getElementById('channels-display-grid'),
  gridScrollTrigger: document.getElementById('grid-scroll-trigger'),
  emptyState: document.getElementById('empty-state'),
  
  // Settings Modal elements
  settingsModal: document.getElementById('settings-modal'),
  settingsCloseBtn: document.getElementById('settings-close-btn'),
  statTotalChannels: document.getElementById('stat-total-channels'),
  statFavChannels: document.getElementById('stat-fav-channels'),
  exportBackupBtn: document.getElementById('export-backup-btn'),
  importFileInput: document.getElementById('import-file-input'),
  backupStatusMessage: document.getElementById('backup-status-message'),
  customPlaylistUrl: document.getElementById('custom-playlist-url'),
  loadCustomPlaylistBtn: document.getElementById('load-custom-playlist-btn'),
  playlistStatusMessage: document.getElementById('playlist-status-message'),
  resetAppBtn: document.getElementById('reset-app-btn'),
  
  // Notification Toast elements
  toast: document.getElementById('toast'),
  toastIcon: document.getElementById('toast-icon'),
  toastText: document.getElementById('toast-text')
};

/* ==========================================
   INITIALIZATION
   ========================================== */
document.addEventListener('DOMContentLoaded', () => {
  loadLocalStorage();
  setupEventListeners();
  loadLocalDatabase();
  initInfiniteScroll();
});

// Load Favorites & Recently Watched from LocalStorage
function loadLocalStorage() {
  try {
    const favs = localStorage.getItem('iptv_favorites');
    state.favorites = favs ? JSON.parse(favs) : [];

    const recents = localStorage.getItem('iptv_recents');
    state.recentlyWatched = recents ? JSON.parse(recents) : [];
  } catch (e) {
    console.error("Error reading LocalStorage", e);
    showToast("Failed to load saved settings", "error");
  }
}

// Fetch channels.json locally
async function loadLocalDatabase() {
  showLoader("Loading database...");
  try {
    const response = await fetch('./data/channels.json');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    
    // Set initial database
    state.allChannels = data;
    hideLoader();
    showToast(`Loaded ${data.length} channels successfully!`, "success");
    
    // Check if custom M3U playlist was previously loaded
    const savedCustomChannels = localStorage.getItem('iptv_custom_channels');
    if (savedCustomChannels) {
      const parsed = JSON.parse(savedCustomChannels);
      if (parsed.length > 0) {
        state.allChannels = [...state.allChannels, ...parsed];
        showToast(`Merged ${parsed.length} custom channels!`, "success");
      }
    }
    
    // Refresh application layout
    updateStats();
    buildCategoryChips();
    filterChannels();
    renderRecentlyWatched();
    
    // Re-verify icons via Lucide
    lucide.createIcons();
  } catch (error) {
    console.error("Failed to load local channel database:", error);
    hideLoader();
    showError("Database Load Error", "Could not fetch local channels.json database. Please check file placement.");
  }
}

// Set up UI Event Listeners
function setupEventListeners() {
  // Search bar input
  elements.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    if (state.searchQuery.trim() !== '') {
      elements.clearSearchBtn.classList.remove('hidden');
    } else {
      elements.clearSearchBtn.classList.add('hidden');
    }
    state.displayedCount = 40; // reset scroll
    filterChannels();
  });
  
  // Clear search button
  elements.clearSearchBtn.addEventListener('click', () => {
    elements.searchInput.value = '';
    state.searchQuery = '';
    elements.clearSearchBtn.classList.add('hidden');
    state.displayedCount = 40;
    filterChannels();
  });
  
  // Reset filters text button
  elements.resetFilterBtn.addEventListener('click', () => {
    elements.searchInput.value = '';
    state.searchQuery = '';
    elements.clearSearchBtn.classList.add('hidden');
    state.activeCategory = 'All';
    state.displayedCount = 40;
    
    // Update chip active classes
    document.querySelectorAll('.category-chip').forEach(c => {
      c.classList.toggle('active', c.dataset.category === 'All');
    });
    
    filterChannels();
  });

  // Settings panel toggler
  elements.settingsToggleBtn.addEventListener('click', toggleSettingsModal);
  elements.settingsCloseBtn.addEventListener('click', toggleSettingsModal);
  elements.settingsModal.addEventListener('click', (e) => {
    if (e.target === elements.settingsModal) toggleSettingsModal();
  });

  // Custom player triggers
  elements.playPauseBtn.addEventListener('click', togglePlayPause);
  elements.muteBtn.addEventListener('click', toggleMute);
  elements.volumeSlider.addEventListener('input', changeVolume);
  elements.pipBtn.addEventListener('click', togglePictureInPicture);
  elements.fullscreenBtn.addEventListener('click', toggleFullscreen);
  elements.retryStreamBtn.addEventListener('click', () => {
    if (state.selectedChannel) playStream(state.selectedChannel);
  });
  
  // Action buttons
  elements.favToggleBtn.addEventListener('click', toggleFavoriteCurrent);
  elements.shareBtn.addEventListener('click', copyStreamLinkCurrent);
  elements.clearRecentBtn.addEventListener('click', clearRecentlyWatched);
  
  // Video player events (for loaders and auto-hide controls)
  elements.video.addEventListener('play', () => {
    updatePlayPauseIcon(true);
    elements.loaderScreen.classList.add('hidden');
  });
  elements.video.addEventListener('pause', () => {
    updatePlayPauseIcon(false);
  });
  elements.video.addEventListener('waiting', () => {
    showLoader("Buffering stream...");
  });
  elements.video.addEventListener('playing', () => {
    elements.loaderScreen.classList.add('hidden');
    hideError();
  });
  elements.video.addEventListener('error', handleVideoError);
  
  // Controls overlay auto hide listeners
  elements.videoWrapper.addEventListener('mousemove', showControlsWithTimeout);
  elements.videoWrapper.addEventListener('touchstart', showControlsWithTimeout);
  elements.videoWrapper.addEventListener('mouseleave', () => {
    if (!elements.video.paused) {
      elements.videoWrapper.classList.add('controls-hidden');
    }
  });

  // Settings Actions
  elements.exportBackupBtn.addEventListener('click', exportJSONBackup);
  elements.importFileInput.addEventListener('change', importJSONBackup);
  elements.loadCustomPlaylistBtn.addEventListener('click', loadCustomPlaylist);
  elements.resetAppBtn.addEventListener('click', resetApplicationData);
}

/* ==========================================
   ROUTING, FILTERING & GRID RENDER
   ========================================== */

// Filter channels based on Category and Search Query
function filterChannels() {
  const query = state.searchQuery.trim().toLowerCase();
  const categoryFn = CATEGORY_MAP[state.activeCategory];
  
  state.filteredChannels = state.allChannels.filter(channel => {
    // 1. Filter by category function
    const matchesCategory = categoryFn(channel);
    if (!matchesCategory) return false;
    
    // 2. Filter by search query
    if (query !== '') {
      const name = (channel.name || '').toLowerCase();
      const group = (channel.group || '').toLowerCase();
      return name.includes(query) || group.includes(query);
    }
    
    return true;
  });
  
  // Handle empty state
  if (state.filteredChannels.length === 0) {
    elements.channelsDisplayGrid.innerHTML = '';
    elements.emptyState.classList.remove('hidden');
    elements.gridScrollTrigger.classList.add('hidden');
  } else {
    elements.emptyState.classList.add('hidden');
    renderGrid(false); // Render initial batch
  }
  
  // Update matching stats text
  if (query !== '' || state.activeCategory !== 'All') {
    elements.filterStatus.classList.remove('hidden');
    elements.filterStatusText.textContent = `Showing ${state.filteredChannels.length} channels matching filter`;
  } else {
    elements.filterStatus.classList.add('hidden');
  }
}

// Render Grid elements (supports infinite scroll append)
function renderGrid(append = false) {
  if (!append) {
    elements.channelsDisplayGrid.innerHTML = '';
  }
  
  const start = append ? elements.channelsDisplayGrid.children.length : 0;
  const end = Math.min(start + state.displayedCount, state.filteredChannels.length);
  
  const fragment = document.createDocumentFragment();
  
  for (let i = start; i < end; i++) {
    const channel = state.filteredChannels[i];
    const card = document.createElement('div');
    card.className = `channel-card glass-panel btn-hover-neon ${state.selectedChannel && state.selectedChannel.url === channel.url ? 'active' : ''}`;
    card.dataset.url = channel.url;
    
    const isFav = state.favorites.includes(channel.url);
    
    card.innerHTML = `
      <button class="card-fav-btn ${isFav ? 'active' : ''}" data-url="${channel.url}" title="Toggle Favorite">
        <i data-lucide="heart" ${isFav ? 'fill="#ef4444"' : ''}></i>
      </button>
      <div class="card-logo-container">
        <img class="card-logo" src="${channel.logo || ''}" alt="" loading="lazy" onerror="this.src='https://placehold.co/100x100/0d142d/00d2ff?text=TV'">
      </div>
      <div class="card-name">${channel.name}</div>
      <div class="card-badge">${channel.group || 'General'}</div>
    `;
    
    // Play channel on click (excluding clicking favorite heart)
    card.addEventListener('click', (e) => {
      if (e.target.closest('.card-fav-btn')) return;
      playStream(channel);
      
      // Highlight card active state
      document.querySelectorAll('.channel-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
    });
    
    // Attach listener to favorite button on card
    card.querySelector('.card-fav-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(channel, card.querySelector('.card-fav-btn'));
    });
    
    fragment.appendChild(card);
  }
  
  elements.channelsDisplayGrid.appendChild(fragment);
  lucide.createIcons();
  
  // Toggle Scroll trigger visibility
  if (end < state.filteredChannels.length) {
    elements.gridScrollTrigger.classList.remove('hidden');
  } else {
    elements.gridScrollTrigger.classList.add('hidden');
  }
}

// Infinite Scroll intersection loader
function initInfiniteScroll() {
  if (state.scrollObserver) {
    state.scrollObserver.disconnect();
  }
  
  state.scrollObserver = new IntersectionObserver((entries) => {
    const trigger = entries[0];
    if (trigger.isIntersecting && state.filteredChannels.length > elements.channelsDisplayGrid.children.length) {
      renderGrid(true);
    }
  }, {
    rootMargin: '150px'
  });
  
  state.scrollObserver.observe(elements.gridScrollTrigger);
}

// Generate the sticky navigation category chips with counts
function buildCategoryChips() {
  elements.categoryChipsList.innerHTML = '';
  
  Object.keys(CATEGORY_MAP).forEach(cat => {
    // Calculate total channels matching category
    const filterFn = CATEGORY_MAP[cat];
    const count = state.allChannels.filter(filterFn).length;
    
    const chip = document.createElement('button');
    chip.className = `category-chip ${state.activeCategory === cat ? 'active' : ''}`;
    chip.dataset.category = cat;
    chip.innerHTML = `${cat} <span>${count}</span>`;
    
    chip.addEventListener('click', () => {
      state.activeCategory = cat;
      document.querySelectorAll('.category-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      
      state.displayedCount = 40; // reset lazy count
      filterChannels();
    });
    
    elements.categoryChipsList.appendChild(chip);
  });
}

// Render Recently Watched list
function renderRecentlyWatched() {
  if (state.recentlyWatched.length === 0) {
    elements.recentlyWatchedSection.classList.add('hidden');
    return;
  }
  
  elements.recentlyWatchedSection.classList.remove('hidden');
  elements.recentlyWatchedList.innerHTML = '';
  
  state.recentlyWatched.forEach(channel => {
    const card = document.createElement('div');
    card.className = 'recent-card glass-panel';
    card.innerHTML = `
      <img class="recent-logo" src="${channel.logo || ''}" alt="" onerror="this.src='https://placehold.co/100x100/0d142d/00d2ff?text=TV'">
      <div class="recent-name">${channel.name}</div>
      <i data-lucide="play-circle" style="width:16px;height:16px;color:#00d2ff;"></i>
    `;
    
    card.addEventListener('click', () => {
      playStream(channel);
      
      // Update grid highlight if element exists
      document.querySelectorAll('.channel-card').forEach(c => {
        c.classList.toggle('active', c.dataset.url === channel.url);
      });
    });
    
    elements.recentlyWatchedList.appendChild(card);
  });
  lucide.createIcons();
}

// Update stats in settings
function updateStats() {
  elements.statTotalChannels.textContent = state.allChannels.length.toLocaleString();
  elements.statFavChannels.textContent = state.favorites.length.toLocaleString();
}

/* ==========================================
   STREAM STREAMING CONTROLLER (HLS.JS)
   ========================================== */

// Plays the HLS stream
function playStream(channel) {
  state.selectedChannel = channel;
  
  // Hide screens
  elements.idleScreen.classList.add('hidden');
  hideError();
  showLoader("Loading HLS source...");
  
  // Update channel metadata visual
  elements.currentChannelInfo.classList.remove('hidden');
  elements.currentChannelLogo.src = channel.logo || '';
  elements.currentChannelName.textContent = channel.name;
  elements.currentChannelGroup.textContent = channel.group || 'General';
  
  // Update favorite toggle button active state
  const isFav = state.favorites.includes(channel.url);
  elements.favToggleBtn.classList.toggle('active', isFav);
  elements.favToggleBtn.querySelector('i').setAttribute('fill', isFav ? '#ef4444' : 'none');
  
  // Destroy previous hls instance
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }
  
  const url = channel.url;
  
  // Native HLS support (Safari, iOS, macOS)
  if (elements.video.canPlayType('application/vnd.apple.mpegurl')) {
    elements.video.src = url;
    elements.video.play().catch(e => {
      console.log("Auto-play blocked by browser. User interaction required.");
    });
    elements.playerControls.classList.remove('hidden');
    elements.streamLatency.textContent = "Native Engine";
  } 
  // HLS.js engine
  else if (Hls.isSupported()) {
    hlsInstance = new Hls({
      enableWorker: true,
      maxBufferLength: 30,
      liveBackBufferLength: 15,
      liveSyncDurationCount: 3
    });
    
    hlsInstance.loadSource(url);
    hlsInstance.attachMedia(elements.video);
    
    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
      elements.video.play().catch(e => {
        console.log("Auto-play blocked by browser. User interaction required.");
      });
      elements.playerControls.classList.remove('hidden');
      elements.loaderScreen.classList.add('hidden');
    });
    
    // Performance & latency reporting
    hlsInstance.on(Hls.Events.FRAG_CHANGED, (event, data) => {
      if (data && data.frag) {
        const level = data.frag.level;
        const details = hlsInstance.levels[level];
        const res = details ? `${details.height}p` : 'Auto';
        elements.streamLatency.textContent = `HLS.js: ${res}`;
      }
    });

    hlsInstance.on(Hls.Events.ERROR, (event, data) => {
      console.warn("HLS.js warning/error:", data);
      
      if (data.fatal) {
        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            console.error("Fatal network error, attempting recovery...");
            hlsInstance.startLoad();
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            console.error("Fatal media error, attempting recovery...");
            hlsInstance.recoverMediaError();
            break;
          default:
            console.error("Unrecoverable playback error.");
            handlePlaybackError("Fatal stream error.");
            break;
        }
      }
    });
  } 
  // Playback unsupported
  else {
    handlePlaybackError("Browser Unsupported", "This browser does not support HLS (.m3u8) video streaming.");
  }
  
  // Add to recently watched
  addToRecentlyWatched(channel);
  
  // Auto-scroll player view into sight on mobile
  if (window.innerWidth < 1024) {
    elements.videoWrapper.scrollIntoView({ behavior: 'smooth' });
  }
}

// Mute / Unmute
function toggleMute() {
  elements.video.muted = !elements.video.muted;
  updateVolumeUI();
}

// Volume slider action
function changeVolume(e) {
  elements.video.volume = e.target.value;
  elements.video.muted = (e.target.value === '0');
  updateVolumeUI();
}

function updateVolumeUI() {
  elements.volumeSlider.value = elements.video.muted ? 0 : elements.video.volume;
  
  const icon = elements.muteBtn.querySelector('i');
  if (elements.video.muted || elements.video.volume === 0) {
    icon.setAttribute('data-lucide', 'volume-x');
  } else if (elements.video.volume < 0.5) {
    icon.setAttribute('data-lucide', 'volume-1');
  } else {
    icon.setAttribute('data-lucide', 'volume-2');
  }
  lucide.createIcons();
}

// Play / Pause toggler
function togglePlayPause() {
  if (elements.video.paused) {
    elements.video.play().catch(err => console.error("Play error:", err));
  } else {
    elements.video.pause();
  }
}

function updatePlayPauseIcon(isPlaying) {
  const icon = elements.playPauseBtn.querySelector('i');
  icon.setAttribute('data-lucide', isPlaying ? 'pause' : 'play');
  lucide.createIcons();
}

// Toggle native full-screen mode on the player container
function toggleFullscreen() {
  if (!document.fullscreenElement) {
    elements.videoWrapper.requestFullscreen().catch(err => {
      showToast("Fullscreen failed", "error");
      console.error(err);
    });
  } else {
    document.exitFullscreen();
  }
}

// Toggle picture-in-picture
function togglePictureInPicture() {
  if (document.pictureInPictureElement) {
    document.exitPictureInPicture().catch(e => console.error(e));
  } else if (elements.video !== document.pictureInPictureElement) {
    elements.video.requestPictureInPicture().catch(err => {
      showToast("Picture in Picture unsupported or disabled", "info");
      console.error(err);
    });
  }
}

// Player Error handling
function handleVideoError(e) {
  console.error("HTMLVideoElement error event:", elements.video.error);
  handlePlaybackError("Stream Connection Failed", "This stream is currently offline, protected, or has failed to connect.");
}

function handlePlaybackError(title, msg) {
  elements.loaderScreen.classList.add('hidden');
  elements.playerControls.classList.add('hidden');
  
  elements.errorScreen.classList.remove('hidden');
  elements.errorTitle.textContent = title || "Connection Error";
  elements.errorMessage.textContent = msg || "Check stream source or retry connection.";
}

function hideError() {
  elements.errorScreen.classList.add('hidden');
}

// Loader UI toggle
function showLoader(msg = "Connecting...") {
  elements.loaderScreen.classList.remove('hidden');
  elements.loaderText.textContent = msg;
}

function hideLoader() {
  elements.loaderScreen.classList.add('hidden');
}

// Fade in player controls, auto-fade out after timeout
function showControlsWithTimeout() {
  elements.videoWrapper.classList.remove('controls-hidden');
  
  clearTimeout(controlsTimeout);
  
  if (!elements.video.paused) {
    controlsTimeout = setTimeout(() => {
      elements.videoWrapper.classList.add('controls-hidden');
    }, IDLE_CONTROLS_MS);
  }
}

/* ==========================================
   FAVORITES AND RECENTS HISTORY
   ========================================== */

// Favorite toggle inside grid cards
function toggleFavorite(channel, btnEl) {
  const index = state.favorites.indexOf(channel.url);
  let isFavNow = false;
  
  if (index === -1) {
    state.favorites.push(channel.url);
    isFavNow = true;
    showToast(`Added ${channel.name} to Favorites`, "success");
  } else {
    state.favorites.splice(index, 1);
    showToast(`Removed ${channel.name} from Favorites`, "info");
  }
  
  // Persist
  localStorage.setItem('iptv_favorites', JSON.stringify(state.favorites));
  
  // Render visual states
  btnEl.classList.toggle('active', isFavNow);
  btnEl.querySelector('i').setAttribute('fill', isFavNow ? '#ef4444' : 'none');
  lucide.createIcons();
  
  // Sync details action button if this is currently playing
  if (state.selectedChannel && state.selectedChannel.url === channel.url) {
    elements.favToggleBtn.classList.toggle('active', isFavNow);
    elements.favToggleBtn.querySelector('i').setAttribute('fill', isFavNow ? '#ef4444' : 'none');
    lucide.createIcons();
  }
  
  // Redraw chips counts & update grid if active category is Favorites
  updateStats();
  buildCategoryChips();
  if (state.activeCategory === 'Favorites') {
    filterChannels();
  }
}

// Favorite toggle of currently playing channel
function toggleFavoriteCurrent() {
  if (!state.selectedChannel) return;
  
  const index = state.favorites.indexOf(state.selectedChannel.url);
  let isFavNow = false;
  
  if (index === -1) {
    state.favorites.push(state.selectedChannel.url);
    isFavNow = true;
    showToast(`Added ${state.selectedChannel.name} to Favorites`, "success");
  } else {
    state.favorites.splice(index, 1);
    showToast(`Removed ${state.selectedChannel.name} from Favorites`, "info");
  }
  
  localStorage.setItem('iptv_favorites', JSON.stringify(state.favorites));
  
  // Visual sync of button
  elements.favToggleBtn.classList.toggle('active', isFavNow);
  elements.favToggleBtn.querySelector('i').setAttribute('fill', isFavNow ? '#ef4444' : 'none');
  lucide.createIcons();
  
  // Sync the matching grid card if loaded
  document.querySelectorAll('.channel-card').forEach(card => {
    if (card.dataset.url === state.selectedChannel.url) {
      const favBtn = card.querySelector('.card-fav-btn');
      favBtn.classList.toggle('active', isFavNow);
      favBtn.querySelector('i').setAttribute('fill', isFavNow ? '#ef4444' : 'none');
      lucide.createIcons();
    }
  });
  
  updateStats();
  buildCategoryChips();
  if (state.activeCategory === 'Favorites') {
    filterChannels();
  }
}

// Add channel to Recently watched history
function addToRecentlyWatched(channel) {
  // Remove existing occurrence to place it on top
  state.recentlyWatched = state.recentlyWatched.filter(ch => ch.url !== channel.url);
  
  // Insert at front
  state.recentlyWatched.unshift(channel);
  
  // Cap at 10 items
  if (state.recentlyWatched.length > 10) {
    state.recentlyWatched.pop();
  }
  
  localStorage.setItem('iptv_recents', JSON.stringify(state.recentlyWatched));
  renderRecentlyWatched();
}

function clearRecentlyWatched() {
  state.recentlyWatched = [];
  localStorage.removeItem('iptv_recents');
  renderRecentlyWatched();
  showToast("Recent history cleared", "info");
}

// Copy stream link to clipboard
function copyStreamLinkCurrent() {
  if (!state.selectedChannel) return;
  
  navigator.clipboard.writeText(state.selectedChannel.url).then(() => {
    showToast("Stream link copied to clipboard!", "success");
  }).catch(err => {
    console.error("Clipboard copy failed:", err);
    showToast("Failed to copy link", "error");
  });
}

/* ==========================================
   SETTINGS ACTIONS, BACKUP IMPORT & EXPORT
   ========================================== */

function toggleSettingsModal() {
  elements.settingsModal.classList.toggle('hidden');
  updateStats();
}

// Export backup to JSON file
function exportJSONBackup() {
  try {
    const backupData = {
      favorites: state.favorites,
      recentlyWatched: state.recentlyWatched,
      customChannels: JSON.parse(localStorage.getItem('iptv_custom_channels') || '[]'),
      exportDate: new Date().toISOString(),
      appName: "FORIDUL-IPTV"
    };
    
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `foridul_iptv_backup_${new Date().toISOString().slice(0,10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    
    showToast("Backup exported successfully", "success");
    showStatusMessage(elements.backupStatusMessage, "Backup exported successfully!", "success");
  } catch (e) {
    console.error("Backup export failed:", e);
    showToast("Backup export failed", "error");
    showStatusMessage(elements.backupStatusMessage, "Backup creation failed.", "error");
  }
}

// Import backup from JSON file
function importJSONBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const data = JSON.parse(evt.target.result);
      
      // Simple verification
      if (!data.favorites || !Array.isArray(data.favorites)) {
        throw new Error("Invalid backup format: Favorites list missing.");
      }
      
      // Load favorites
      state.favorites = data.favorites;
      localStorage.setItem('iptv_favorites', JSON.stringify(state.favorites));
      
      // Load recents
      if (data.recentlyWatched && Array.isArray(data.recentlyWatched)) {
        state.recentlyWatched = data.recentlyWatched;
        localStorage.setItem('iptv_recents', JSON.stringify(state.recentlyWatched));
      }
      
      // Load custom channels
      if (data.customChannels && Array.isArray(data.customChannels)) {
        localStorage.setItem('iptv_custom_channels', JSON.stringify(data.customChannels));
        
        // Merge into display state by filtering out standard ones first
        const localOnly = state.allChannels.filter(c => !data.customChannels.some(cc => cc.url === c.url));
        state.allChannels = [...localOnly, ...data.customChannels];
      }
      
      showToast("Backup imported successfully!", "success");
      showStatusMessage(elements.backupStatusMessage, "Backup data imported successfully! App is re-rendering...", "success");
      
      // Reload stats and views
      updateStats();
      buildCategoryChips();
      filterChannels();
      renderRecentlyWatched();
      
      // Clear file input
      elements.importFileInput.value = '';
      
      // Close modal after 1.5s
      setTimeout(toggleSettingsModal, 1500);
    } catch (err) {
      console.error("JSON Import failed:", err);
      showToast("Failed to parse JSON backup", "error");
      showStatusMessage(elements.backupStatusMessage, `Error importing file: ${err.message}`, "error");
    }
  };
  reader.readAsText(file);
}

// M3U Playlist Parser and Importer
async function loadCustomPlaylist() {
  const url = elements.customPlaylistUrl.value.trim();
  if (url === '') {
    showStatusMessage(elements.playlistStatusMessage, "Please enter a valid M3U playlist URL.", "error");
    return;
  }
  
  showStatusMessage(elements.playlistStatusMessage, "Fetching playlist data...", "success");
  
  try {
    // Standard bypass CORS policy using allorigins JSON proxy if URL doesn't have CORS headers
    // Using a direct fetch, if fails, we try AllOrigins
    let text = "";
    try {
      const directRes = await fetch(url);
      text = await directRes.text();
    } catch(err) {
      console.log("Direct fetch blocked by CORS, trying CORS proxy fallback...");
      const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
      const proxyRes = await fetch(proxyUrl);
      if (!proxyRes.ok) throw new Error("CORS proxy lookup failed");
      const json = await proxyRes.json();
      text = json.contents;
    }
    
    if (!text || text.trim() === '') {
      throw new Error("No data fetched from URL.");
    }
    
    // Parse M3U
    const customChannels = parseM3U(text);
    if (customChannels.length === 0) {
      throw new Error("No valid channels discovered inside M3U file format.");
    }
    
    // Merge into local storage custom channels list
    let existingCustom = JSON.parse(localStorage.getItem('iptv_custom_channels') || '[]');
    // Filter duplicates based on url
    const mergedCustom = [...existingCustom, ...customChannels].reduce((acc, current) => {
      const x = acc.find(item => item.url === current.url);
      if (!x) return acc.concat([current]);
      return acc;
    }, []);
    
    localStorage.setItem('iptv_custom_channels', JSON.stringify(mergedCustom));
    
    // Merge into running state
    // We rebuild state.allChannels to consist of local channels (which we re-fetch/hold) + merged custom channels
    // Since we want to merge, let's load local db again, but first do a quick local append
    state.allChannels = [...state.allChannels.filter(c => !customChannels.some(cc => cc.url === c.url)), ...customChannels];
    
    showToast(`Successfully imported ${customChannels.length} channels!`, "success");
    showStatusMessage(elements.playlistStatusMessage, `Imported ${customChannels.length} channels from playlist!`, "success");
    
    // Update Layouts
    updateStats();
    buildCategoryChips();
    filterChannels();
    
    // Clear input
    elements.customPlaylistUrl.value = '';
    
    setTimeout(() => {
      elements.playlistStatusMessage.classList.add('hidden');
    }, 3000);
  } catch (err) {
    console.error("Playlist load failed:", err);
    showStatusMessage(elements.playlistStatusMessage, `Failed to load playlist: ${err.message}`, "error");
    showToast("Playlist import failed", "error");
  }
}

// Custom M3U Parser logic
function parseM3U(text) {
  const lines = text.split('\n');
  const parsedChannels = [];
  let currentObj = null;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    if (line.startsWith('#EXTINF:')) {
      currentObj = {};
      
      // Parse Logo URL: tvg-logo="url"
      const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
      if (logoMatch && logoMatch[1]) {
        currentObj.logo = logoMatch[1];
      }
      
      // Parse Group Title: group-title="group"
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      if (groupMatch && groupMatch[1]) {
        currentObj.group = groupMatch[1];
      } else {
        currentObj.group = "Custom Import";
      }
      
      // Parse name (characters after last comma)
      const commaIdx = line.lastIndexOf(',');
      if (commaIdx !== -1) {
        currentObj.name = line.substring(commaIdx + 1).trim();
      } else {
        currentObj.name = `Custom TV Channel ${parsedChannels.length + 1}`;
      }
    } else if (line.startsWith('http') && currentObj) {
      currentObj.url = line;
      
      // Set fallbacks
      if (!currentObj.logo) currentObj.logo = "";
      
      parsedChannels.push(currentObj);
      currentObj = null;
    }
  }
  
  return parsedChannels;
}

// Reset Local Settings Data
function resetApplicationData() {
  const confirmReset = confirm("Are you sure you want to reset all data? This deletes favorites, history, and custom loaded playlists.");
  if (!confirmReset) return;
  
  try {
    localStorage.clear();
    showToast("Application data reset completed.", "success");
    setTimeout(() => {
      window.location.reload();
    }, 1000);
  } catch (e) {
    showToast("Reset failed.", "error");
  }
}

/* ==========================================
   NOTIFICATION TOAST & HELPER FUNCTIONS
   ========================================== */

function showToast(message, type = "info") {
  elements.toastText.textContent = message;
  
  // Set icons
  const icon = elements.toastIcon;
  if (type === "success") {
    icon.setAttribute('data-lucide', 'check-circle-2');
    elements.toast.className = 'toast toast-success';
  } else if (type === "error") {
    icon.setAttribute('data-lucide', 'alert-circle');
    elements.toast.className = 'toast toast-error';
  } else {
    icon.setAttribute('data-lucide', 'info');
    elements.toast.className = 'toast';
  }
  lucide.createIcons();
  
  // Show toast
  elements.toast.classList.remove('hidden');
  
  // Trigger layout trigger to allow transition
  void elements.toast.offsetWidth;
  
  // Fade out
  setTimeout(() => {
    elements.toast.classList.add('hidden');
  }, 3500);
}

function showStatusMessage(element, message, type) {
  element.textContent = message;
  element.className = `status-msg ${type}`;
  element.classList.remove('hidden');
}

function showError(title, msg) {
  elements.idleScreen.classList.add('hidden');
  elements.loaderScreen.classList.add('hidden');
  elements.playerControls.classList.add('hidden');
  
  elements.errorScreen.classList.remove('hidden');
  elements.errorTitle.textContent = title;
  elements.errorMessage.textContent = msg;
}
