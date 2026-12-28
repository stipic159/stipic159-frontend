import { fetchGuestbook, fetchHome, hasConfiguredApi } from "./api.ts";
import { initGuestbook } from "./guestbook.ts";
import type { GameItem, GameStatus, MusicItem, Project } from "./types.ts";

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
      a.href = m.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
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
  return /^https?:\/\//i.test(value);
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

function initMusic(items: MusicItem[], favorite?: MusicItem): void {
  const ordered = pinnedFirst(items, favorite);
  const limit = 6;
  const more = document.getElementById("more-music");
  if (!more || ordered.length <= limit) {
    renderMusic(ordered, favorite);
    return;
  }
  more.hidden = false;
  const render = (expanded: boolean) => {
    renderMusic(expanded ? ordered : ordered.slice(0, limit), favorite);
    more.setAttribute("aria-expanded", String(expanded));
    more.textContent = expanded ? "свернуть" : `все треки (${ordered.length})`;
  };
  more.addEventListener("click", () => render(more.getAttribute("aria-expanded") !== "true"));
  render(false);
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

  const [homeRes, gbRes] = await Promise.all([fetchHome(), fetchGuestbook()]);
  const { profile, projects, music, games, stats } = homeRes.data;
  allProjects = projects;
  viewsTotal = stats.viewsTotal;

  document.title = profile.displayName;
  setText("intro-title", profile.displayName);
  setText("intro-bio", profile.bio);
  // The profile API uses music:<id> and game:<id> for pinned entries.
  const song = music.find(item => profile.statusText === `music:${item.id}`);
  const game = games.find(item => profile.statusMood === `game:${item.id}`);
  const favorites = document.querySelector<HTMLElement>(".status-box");
  if (favorites) favorites.hidden = !song && !game;
  if (song) showFavorite("mini-music", `${song.artist} — ${song.title}`, song.url);
  if (game) showFavorite("mini-game", game.title);

  setText("music-count", String(music.length));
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
  initMusic(music, song);
  renderGames(pinnedFirst(games, game), game);
  gbController.render(gbRes.data, gbRes.isMock);
}

bootstrap();
