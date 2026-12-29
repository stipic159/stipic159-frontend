import { fetchGuestbook, fetchHome, fetchSharedTracks, hasConfiguredApi } from "./api.ts";
import { initGuestbook } from "./guestbook.ts";
import { initLive } from "./live.ts";
import type { GameItem, GameStatus, LiveSnapshot, MusicItem, Project, SharedTrackItem } from "./types.ts";

type Filter = "all" | "opensource" | "private";

const GAME_STATUS: Record<GameStatus, { label: string; cls: string }> = {
  playing: { label: "", cls: "is-playing" },
  completed: { label: "прошёл", cls: "is-completed" },
  wishlist: { label: "в планах", cls: "" },
  dropped: { label: "дропнул", cls: "is-dropped" },
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderProjects(items: Project[]): void {
  const list = document.getElementById("projects-container");
  if (!list) return;
  list.replaceChildren();

  if (items.length === 0) {
    list.appendChild(el("li", "empty", "ничего нет"));
    return;
  }

  for (const p of items) {
    const li = el("li", "proj-item");
    const top = el("div", "proj-top");
    top.appendChild(el("span", "proj-title", p.title));

    const links = el("div", "proj-links");
    if (p.repoUrl && isWebUrl(p.repoUrl)) {
      const a = document.createElement("a");
      a.href = p.repoUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "github";
      links.appendChild(a);
    }
    if (p.url && isWebUrl(p.url)) {
      const a = document.createElement("a");
      a.href = p.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "сайт";
      links.appendChild(a);
    }
    top.appendChild(links);
    li.appendChild(top);

    li.appendChild(el("p", "proj-desc", p.summary));
    const meta = [p.kind === "private" ? "private" : "open", ...p.tags].join(" · ");
    li.appendChild(el("div", "proj-foot", meta));
    list.appendChild(li);
  }
}

function renderMusic(items: MusicItem[], favorite?: MusicItem): void {
  const list = document.getElementById("music-list");
  if (!list) return;
  list.replaceChildren();

  if (items.length === 0) {
    list.appendChild(el("li", "empty", "пока пусто"));
    return;
  }

  for (const m of items) {
    const li = el("li", "side-item");
    if (m === favorite) li.classList.add("favorite");
    const top = el("div", "side-top");
    const text = `${m.artist} — ${m.title}`;
    if (m.url && isWebUrl(m.url)) {
      const a = document.createElement("a");
      a.className = "side-title";
      if (/\/t\/[a-zA-Z0-9_-]{6,32}/.test(m.url)) {
        a.classList.add("is-local-track");
        a.href = m.url;
      } else {
        a.href = m.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      a.textContent = text;
      top.appendChild(a);
    } else {
      top.appendChild(el("span", "side-title", text));
    }
    if (m.genre) top.appendChild(el("span", "side-tag", m.genre));
    li.appendChild(top);
    if (m.note) li.appendChild(el("span", "side-note", m.note));
    list.appendChild(li);
  }
}

function renderGames(items: GameItem[], favorite?: GameItem): void {
  const list = document.getElementById("games-list");
  if (!list) return;
  list.replaceChildren();

  if (items.length === 0) {
    list.appendChild(el("li", "empty", "пока пусто"));
    return;
  }

  for (const g of items) {
    const li = el("li", "side-item");
    if (g === favorite) li.classList.add("favorite");
    const top = el("div", "side-top");
    top.appendChild(el("span", "side-title", g.title));
    const st = GAME_STATUS[g.status];
    const tag = g.rating ? `${st.label} ${g.rating}/10` : st.label;
    if (tag) top.appendChild(el("span", `side-tag ${st.cls}`, tag.trim()));
    li.appendChild(top);
    if (g.note) li.appendChild(el("span", "side-note", g.note));
    list.appendChild(li);
  }
}

function isWebUrl(value: string): boolean {
  return /^(https?:\/\/|\/t\/)/i.test(value);
}

function showFavorite(id: string, text: string, url?: string | null): void {
  const field = document.getElementById(id);
  if (!field?.parentElement) return;
  field.parentElement.hidden = false;
  if (url && isWebUrl(url)) {
    const link = el("a", "", text);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    field.replaceChildren(link);
  } else {
    field.textContent = text;
  }
}

function pinnedFirst<T>(items: T[], favorite?: T): T[] {
  return favorite ? [favorite, ...items.filter(item => item !== favorite)] : items;
}

function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const total = Math.round(sec);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function renderSharedTracks(items: SharedTrackItem[]): void {
  const list = document.getElementById("uploads-list");
  if (!list) return;
  list.replaceChildren();

  if (items.length === 0) {
    list.appendChild(el("li", "empty", "пока нет загруженных треков"));
    return;
  }

  for (const t of items) {
    const li = el("li", "side-item");
    if (t.pinned) li.classList.add("favorite");
    const top = el("div", "side-top");
    const a = el("a", "side-title", `${t.artist} — ${t.title}`);
    a.href = t.pageUrl;
    top.appendChild(a);
    const dur = fmtDuration(t.durationSec);
    if (dur) top.appendChild(el("span", "side-tag", dur));
    li.appendChild(top);
    const meta = [
      t.origin === "share" ? "share" : "эфир",
      t.codec ? t.codec.toUpperCase() : "",
      t.playCount > 0 ? `${t.playCount} просл.` : "",
    ].filter(Boolean).join(" · ");
    if (meta) li.appendChild(el("span", "side-note meta", meta));
    list.appendChild(li);
  }
}

function initMusicTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-music-tab]"));
  const favList = document.getElementById("music-list");
  const upList = document.getElementById("uploads-list");
  const moreMusic = document.getElementById("more-music");
  const moreUploads = document.getElementById("more-uploads");
  if (!tabs.length || !favList || !upList) return;

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      const target = tab.dataset.musicTab;
      const showUploads = target === "uploads";
      for (const b of tabs) {
        const active = b === tab;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      }
      favList.hidden = showUploads;
      upList.hidden = !showUploads;
      if (moreMusic) {
        moreMusic.hidden = showUploads || moreMusic.dataset.needed !== "1";
      }
      if (moreUploads) {
        moreUploads.hidden = !showUploads || moreUploads.dataset.needed !== "1";
      }
    });
  }
}

function initCollapsible(
  items: unknown[],
  buttonId: string,
  renderSlice: (expanded: boolean) => void,
  startHidden = false,
): void {
  const limit = 6;
  const more = document.getElementById(buttonId);
  if (!more || items.length <= limit) {
    if (more) {
      more.dataset.needed = "0";
      more.hidden = true;
    }
    renderSlice(true);
    return;
  }
  more.dataset.needed = "1";
  more.hidden = startHidden;
  const update = (expanded: boolean) => {
    renderSlice(expanded);
    more.setAttribute("aria-expanded", String(expanded));
    more.textContent = expanded ? "свернуть" : `все треки (${items.length})`;
  };
  more.addEventListener("click", () => update(more.getAttribute("aria-expanded") !== "true"));
  update(false);
}

function initMusic(items: MusicItem[], favorite?: MusicItem): void {
  const ordered = pinnedFirst(items, favorite);
  initCollapsible(ordered, "more-music", (expanded) => {
    renderMusic(expanded ? ordered : ordered.slice(0, 6), favorite);
  });
}

function initUploads(items: SharedTrackItem[]): void {
  initCollapsible(items, "more-uploads", (expanded) => {
    renderSharedTracks(expanded ? items : items.slice(0, 6));
  }, true);
}

async function bootstrap(): Promise<void> {
  const setText = (id: string, value: string) => {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  };

  setText("footer-year", String(new Date().getFullYear()));

  let allProjects: Project[] = [];
  let filter: Filter = "all";
  let viewsTotal = 0;

  const updateStats = (gbTotal: number) => {
    setText("footer-stats", `просмотров ${viewsTotal} · записей ${gbTotal}`);
  };

  const refreshGuestbook = async () => {
    const gb = await fetchGuestbook();
    gbController.render(gb.data, gb.isMock);
  };

  const gbController = initGuestbook(refreshGuestbook, updateStats);

  const filterBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-filter]"));
  const applyFilter = () => {
    const list = filter === "all" ? allProjects : allProjects.filter((p) => p.kind === filter);
    renderProjects(list);
  };

  for (const btn of filterBtns) {
    btn.addEventListener("click", () => {
      const f = btn.dataset.filter as Filter | undefined;
      if (!f) return;
      filter = f;
      for (const b of filterBtns) b.classList.toggle("is-active", b === btn);
      applyFilter();
    });
  }

  const [homeRes, gbRes] = await Promise.all([
    fetchHome(),
    fetchGuestbook(),
  ]);
  const { profile, projects, music, games, stats, settings } = homeRes.data;
  const musicEnabled = settings?.musicEnabled ?? true;
  const liveEnabled = settings?.liveEnabled ?? true;
  const uploadsRes = musicEnabled ? await fetchSharedTracks(30) : { items: [], total: 0 };

  allProjects = projects;
  viewsTotal = stats.viewsTotal;

  document.title = profile.displayName;
  setText("intro-title", profile.displayName);
  setText("intro-bio", profile.bio);
  // The profile API uses music:<id> and game:<id> for pinned entries.
  const song = musicEnabled ? music.find(item => profile.statusText === `music:${item.id}`) : undefined;
  const game = games.find(item => profile.statusMood === `game:${item.id}`);
  const favorites = document.querySelector<HTMLElement>(".status-box");
  const updateStatusVisibility = (hasLive: boolean) => {
    if (favorites) favorites.hidden = !hasLive && !song && !game;
  };
  updateStatusVisibility(false);
  if (song) showFavorite("mini-music", `${song.artist} — ${song.title}`, song.url);
  if (game) showFavorite("mini-game", game.title);

  const musicSection = document.getElementById("music");
  if (musicSection) musicSection.hidden = !musicEnabled;
  const liveSection = document.getElementById("live");
  if (liveSection) liveSection.hidden = !liveEnabled;

  setText("music-count", String(music.length));
  setText("uploads-count", String(uploadsRes.total));
  setText("games-count", String(games.length));

  const linksEl = document.getElementById("intro-links");
  if (linksEl) {
    linksEl.replaceChildren();
    for (const link of profile.links) {
      if (!isWebUrl(link.url)) continue;
      const a = document.createElement("a");
      a.href = link.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = link.handle ? `${link.label} (${link.handle})` : link.label;
      linksEl.appendChild(a);
    }
  }

  const noteEl = document.getElementById("data-mode-note");
  if (noteEl && homeRes.isMock) {
    noteEl.hidden = false;
    noteEl.textContent = hasConfiguredApi() ? "api недоступен — демо" : "демо-данные";
  }

  applyFilter();
  if (musicEnabled) {
    initMusic(music, song);
    initUploads(uploadsRes.items);
    initMusicTabs();
  }
  renderGames(pinnedFirst(games, game), game);
  gbController.render(gbRes.data, gbRes.isMock);

  if (liveEnabled) {
    const onLiveSnapshot = (snap: LiveSnapshot) => {
      const miniLive = document.getElementById("mini-live");
      if (!miniLive?.parentElement) return;
      if (snap.disabled) {
        if (liveSection) liveSection.hidden = true;
        miniLive.parentElement.hidden = true;
        miniLive.textContent = "";
        updateStatusVisibility(false);
        return;
      }
      if (snap.online && snap.track) {
        miniLive.parentElement.hidden = false;
        const prefix = snap.context.label ? `${snap.context.label} · ` : "";
        const label = `${prefix}${snap.track.artist} — ${snap.track.title}`;
        if (snap.track.shareId) {
          const a = el("a", "", label);
          a.href = `/t/${encodeURIComponent(snap.track.shareId)}`;
          miniLive.replaceChildren(a);
        } else {
          miniLive.textContent = label;
        }
        updateStatusVisibility(true);
      } else {
        miniLive.parentElement.hidden = true;
        miniLive.textContent = "";
        updateStatusVisibility(false);
      }
    };
    initLive(onLiveSnapshot);
  }
}

bootstrap();
