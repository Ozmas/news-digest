// ===== State =====
let allArticles = [];
let sitesConfig = [];
let currentSite = 'all';
let digestMode = false;
let autoRefreshTimer = null;
let isLoading = false;
let allRanking = [];
let allCommentRanking = [];
const RANKING_VIEWS = {
  ranking: {
    title: 'Yahoo!ニュース アクセスランキング（総合）',
    url: 'https://news.yahoo.co.jp/ranking/access/news',
    data: () => allRanking,
  },
  comment: {
    title: 'Yahoo!ニュース コメントランキング',
    url: 'https://news.yahoo.co.jp/ranking/comment',
    data: () => allCommentRanking,
  },
};
let currentView = RANKING_VIEWS[localStorage.getItem('detoxView')] ? localStorage.getItem('detoxView') : 'news';
let dataLoaded = false;

// ===== DOM Elements =====
const loadingState = document.getElementById('loadingState');
const errorState = document.getElementById('errorState');
const articlesGrid = document.getElementById('articlesGrid');
const emptyState = document.getElementById('emptyState');
const totalArticlesEl = document.getElementById('totalArticles');
const sitesCountEl = document.getElementById('sitesCount');
const lastUpdatedEl = document.getElementById('lastUpdated');
const btnRefresh = document.getElementById('btnRefresh');
const btnDigestMode = document.getElementById('btnDigestMode');
const autoRefreshToggle = document.getElementById('autoRefresh');
const siteTabs = document.getElementById('siteTabs').querySelector('.tabs-inner');
const toast = document.getElementById('toast');
const rankingView = document.getElementById('rankingView');
const rankingList = document.getElementById('rankingList');
const statsBar = document.querySelector('.stats-bar');
const siteTabsNav = document.getElementById('siteTabs');

// ===== Utility Functions =====
function timeAgo(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date)) return '';
  const now = new Date();
  const diff = Math.floor((now - date) / 1000);
  if (diff < 0) return 'たった今';
  if (diff < 60) return `${diff}秒前`;
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}日前`;
  return date.toLocaleDateString('ja-JP', { month: 'short', day: 'numeric' });
}

function showToast(msg, duration = 3000) {
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), duration);
}

function formatTime(dateStr) {
  if (!dateStr) return '--';
  const d = new Date(dateStr);
  if (isNaN(d)) return '--';
  return d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ===== Fetch Articles =====
async function fetchAllSites() {
  if (isLoading) return;
  isLoading = true;

  loadingState.classList.remove('hidden');
  errorState.classList.add('hidden');
  articlesGrid.classList.add('hidden');
  emptyState.classList.add('hidden');
  rankingView.classList.add('hidden');
  btnRefresh.classList.add('loading');

  try {
    const res = await fetch(`./articles.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Data fetch error: ' + res.status);
    const data = await res.json();

    if (!data.ok || !data.articles) throw new Error('Invalid response');

    allArticles = data.articles;
    sitesConfig = data.sites || [];
    allRanking = data.ranking || [];
    allCommentRanking = data.commentRanking || [];

    if (allArticles.length === 0 && allRanking.length === 0 && allCommentRanking.length === 0) {
      loadingState.classList.add('hidden');
      errorState.classList.remove('hidden');
      return;
    }

    const activeSites = new Set(allArticles.map(a => a.siteId)).size;
    totalArticlesEl.textContent = allArticles.length;
    sitesCountEl.textContent = activeSites;
    lastUpdatedEl.textContent = `最終更新: ${formatTime(data.updatedAt)}`;

    buildTabs(allArticles);

    loadingState.classList.add('hidden');
    dataLoaded = true;
    applyView();
    showToast(`✅ ${allArticles.length}件の記事を取得しました`);

  } catch (err) {
    console.error('Fetch error:', err);
    loadingState.classList.add('hidden');
    errorState.classList.remove('hidden');
  } finally {
    isLoading = false;
    btnRefresh.classList.remove('loading');
  }
}

// ===== Build Tabs =====
function buildTabs(articles) {
  const existingTabs = siteTabs.querySelectorAll('[data-site]:not([data-site="all"])');
  existingTabs.forEach(t => t.remove());

  const siteGroups = {};
  articles.forEach(a => {
    if (!siteGroups[a.siteId]) siteGroups[a.siteId] = { count: 0, article: a };
    siteGroups[a.siteId].count++;
  });

  Object.values(siteGroups).forEach(({ count, article }) => {
    const conf = sitesConfig.find(s => s.id === article.siteId);
    const gradient = conf ? conf.gradient : 'linear-gradient(135deg, #a78bfa, #60a5fa)';

    const btn = document.createElement('button');
    btn.className = 'tab-btn';
    btn.dataset.site = article.siteId;
    btn.innerHTML = `
      <span class="tab-dot" style="background: ${gradient}"></span>
      ${article.siteShortName}
      <span class="tab-count">${count}</span>
    `;
    btn.addEventListener('click', () => selectTab(article.siteId));
    siteTabs.appendChild(btn);
  });

  const allTab = siteTabs.querySelector('[data-site="all"]');
  if (allTab) {
    allTab.innerHTML = `
      <span class="tab-dot" style="background: linear-gradient(135deg, #a78bfa, #60a5fa)"></span>
      すべて
      <span class="tab-count">${articles.length}</span>
    `;
  }
}

// ===== Select Tab =====
function selectTab(siteId) {
  currentSite = siteId;
  siteTabs.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.site === siteId);
  });
  renderArticles();
}

// ===== Render Articles =====
function renderArticles() {
  const filtered = currentSite === 'all'
    ? allArticles
    : allArticles.filter(a => a.siteId === currentSite);

  let displayed = filtered;
  if (digestMode) {
    if (currentSite === 'all') {
      const counts = {};
      displayed = filtered.filter(a => {
        counts[a.siteId] = (counts[a.siteId] || 0) + 1;
        return counts[a.siteId] <= 3;
      });
    } else {
      displayed = filtered.slice(0, 10);
    }
  }

  if (displayed.length === 0) {
    articlesGrid.classList.add('hidden');
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  articlesGrid.classList.remove('hidden');
  articlesGrid.innerHTML = '';

  displayed.forEach((article, i) => {
    const card = buildCard(article, i);
    articlesGrid.appendChild(card);
  });

  articlesGrid.classList.toggle('digest-mode', digestMode);
}

// ===== Build Card =====
function buildCard(article, index) {
  const card = document.createElement('div');
  card.className = 'article-card';
  card.style.animationDelay = `${Math.min(index * 0.035, 0.5)}s`;

  const conf = sitesConfig.find(s => s.id === article.siteId);
  const gradient = conf?.gradient || article.siteGradient || 'linear-gradient(135deg, #a78bfa, #60a5fa)';
  const color = conf?.color || article.siteColor || '#a78bfa';
  const bgAlpha = conf?.bgAlpha || article.siteBgAlpha || 'rgba(167,139,250,0.12)';

  const thumbnailHtml = article.thumbnail
    ? `<div class="card-thumbnail-container"><img src="${escapeHtml(article.thumbnail)}" class="card-thumbnail" loading="lazy" alt=""></div>`
    : '';

  card.innerHTML = `
    <div class="card-site-bar" style="background: ${gradient}"></div>
    ${thumbnailHtml}
    <div class="card-body">
      <div class="card-meta">
        <span class="card-site-badge" style="background: ${bgAlpha}; color: ${color};">
          <span class="card-site-dot" style="background: ${color}"></span>
          ${escapeHtml(article.siteShortName)}
        </span>
        <span class="card-time">${timeAgo(article.pubDate)}</span>
      </div>
      <h2 class="card-title">${escapeHtml(article.title)}</h2>
      ${article.description ? `<p class="card-description">${escapeHtml(article.description)}</p>` : ''}
    </div>
  `;

  card.addEventListener('click', () => {
    if (article.link) window.open(article.link, '_blank', 'noopener,noreferrer');
  });

  return card;
}

// ===== View Switch (ニュース / ランキング) =====
function applyView() {
  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === currentView);
  });
  const isRanking = currentView in RANKING_VIEWS;
  statsBar.classList.toggle('hidden', isRanking);
  siteTabsNav.classList.toggle('hidden', isRanking);
  if (!dataLoaded) return;

  if (isRanking) {
    articlesGrid.classList.add('hidden');
    emptyState.classList.add('hidden');
    renderRanking();
    rankingView.classList.remove('hidden');
  } else {
    rankingView.classList.add('hidden');
    renderArticles();
  }
}

function switchView(view) {
  if (view === currentView) return;
  currentView = view;
  localStorage.setItem('detoxView', view);
  applyView();
  window.scrollTo({ top: 0 });
}

// ===== Render Yahoo! Ranking =====
function renderRanking() {
  const conf = RANKING_VIEWS[currentView];
  if (!conf) return;
  document.getElementById('rankingTitle').textContent = conf.title;
  document.getElementById('rankingSource').href = conf.url;
  const list = conf.data();

  rankingList.innerHTML = '';
  if (list.length === 0) {
    rankingList.innerHTML = '<li class="ranking-empty">ランキングを取得できませんでした</li>';
    return;
  }
  list.forEach((item, i) => {
    const li = document.createElement('li');
    li.className = 'ranking-item' + (item.rank <= 3 ? ` top top-${item.rank}` : '');
    li.style.animationDelay = `${Math.min(i * 0.02, 0.4)}s`;
    const posts = Number(item.hourlyPosts);
    const badges = [
      currentView === 'comment' && posts > 0
        ? `<span class="ranking-badge comment" title="直近1時間のコメント数">💬 ${posts.toLocaleString()}件/時</span>` : '',
      item.hasVideo ? '<span class="ranking-badge">▶ 動画</span>' : '',
      item.isPay ? '<span class="ranking-badge pay">有料</span>' : '',
    ].join('');
    li.innerHTML = `
      <span class="ranking-rank">${item.rank}</span>
      <div class="ranking-body">
        <p class="ranking-headline">${escapeHtml(item.title)}</p>
        <p class="ranking-media">${escapeHtml(item.media)}</p>
        <div class="ranking-meta">
          <span class="ranking-date">${escapeHtml(item.date || '')}</span>
          ${badges}
        </div>
      </div>
      ${item.thumbnail ? `<img class="ranking-thumb" src="${escapeHtml(item.thumbnail)}" loading="lazy" alt="">` : ''}
    `;
    li.addEventListener('click', () => {
      window.open(item.link, '_blank', 'noopener,noreferrer');
    });
    rankingList.appendChild(li);
  });
}

// ===== Event Listeners =====
document.querySelectorAll('.view-btn').forEach(btn => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});
btnRefresh.addEventListener('click', fetchAllSites);
document.getElementById('btnRetry').addEventListener('click', fetchAllSites);

btnDigestMode.addEventListener('click', () => {
  digestMode = !digestMode;
  btnDigestMode.classList.toggle('active', digestMode);
  renderArticles();
  showToast(digestMode ? '⚡ ダイジェストモード ON' : '📋 通常モードに切り替えました');
});

autoRefreshToggle.addEventListener('change', () => {
  if (autoRefreshToggle.checked) {
    autoRefreshTimer = setInterval(fetchAllSites, 5 * 60 * 1000);
    showToast('🔄 5分ごとに自動更新します');
  } else {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
    showToast('自動更新をオフにしました');
  }
});

document.getElementById('tab-all').addEventListener('click', () => selectTab('all'));

// ===== Initial Load =====
applyView();
fetchAllSites();
