import type { GuestbookPayload, HomePayload } from "../types.ts";

export const NICK_SWATCHES = [
  "#69b59d",
  "#70a5c8",
  "#9ec49f",
  "#d4b675",
  "#cf7d76",
  "#dce4e1",
] as const;

export const ALLOWED_REACTIONS = ["👍", "🔥", "❤️", "😮", "😢", "👎", "🎧"];

export const MOCK_HOME: HomePayload = {
  profile: {
    displayName: "stipic159",
    tagline: "code · music rotation · late-night games",
    bio: "Здесь собираю свои проекты, заметки про музыку, которая меняется каждые пару дней, во что сейчас играю и открытую гостевую. Всё на сайте тянется из моего закрытого бэкенда на Deno + SQLite.",
    statusText: "music:2",
    statusMood: "game:1",
    location: "",
    links: [
      { label: "GitHub", url: "https://github.com/stipic159", handle: "@stipic159" },
    ],
    updatedAt: "2026-12-28T15:00:00.000Z",
  },
  music: [
    {
      id: 1,
      artist: "Пример артиста",
      title: "Название трека",
      genre: "hip-hop",
      note: "демо-запись для open-source запуска",
      url: null,
      status: "active",
      updatedAt: "2026-12-28T15:00:00.000Z",
    },
    {
      id: 2,
      artist: "Другой автор",
      title: "Ночной бит",
      genre: "electronic",
      note: "обновляется через личного TG-бота",
      url: null,
      status: "active",
      updatedAt: "2026-12-27T19:00:00.000Z",
    },
  ],
  games: [
    {
      id: 1,
      title: "Тестовая игра",
      status: "playing",
      note: "подставится из SQLite на проде",
      rating: null,
      updatedAt: "2026-12-28T14:00:00.000Z",
    },
    {
      id: 2,
      title: "Что-нибудь пройденное",
      status: "completed",
      note: "пример архива",
      rating: 9,
      updatedAt: "2026-12-20T12:00:00.000Z",
    },
  ],
  projects: [
    {
      id: 1,
      slug: "stipic159-frontend",
      title: "stipic159-frontend",
      summary: "Открытый фронтенд этой визитки на ванильном TypeScript, чистом CSS и Vite.",
      url: null,
      repoUrl: "https://github.com/stipic159/stipic159-frontend",
      kind: "opensource",
      tags: ["typescript", "vite", "css", "deno"],
      sortOrder: 0,
      visible: true,
      updatedAt: "2026-12-28T15:00:00.000Z",
    },
    {
      id: 2,
      slug: "stipic159-backend",
      title: "stipic159-backend",
      summary: "Закрытый сервер на Deno + Hono + SQLite с Telegram-ботом для живых обновлений.",
      url: null,
      repoUrl: null,
      kind: "private",
      tags: ["deno", "hono", "sqlite", "telegram"],
      sortOrder: 1,
      visible: true,
      updatedAt: "2026-12-28T15:00:00.000Z",
    },
  ],
  settings: {
    musicEnabled: true,
    liveEnabled: true,
  },
  stats: {
    guestbookCount: 2,
    viewsTotal: 0,
  },
};

export const MOCK_GUESTBOOK: GuestbookPayload = {
  totalRoots: 1,
  allowedReactions: ALLOWED_REACTIONS,
  entries: [
    {
      id: 1,
      parentId: null,
      authorName: "guest",
      authorColor: "#70a7cb",
      body: "Демо-сообщение: когда подключишь VITE_API_URL, здесь пойдут живые записи из SQLite.",
      doodleFile: null,
      isOwner: false,
      createdAt: "2026-12-28T12:00:00.000Z",
      reactions: ALLOWED_REACTIONS.map((emoji) => ({
        emoji,
        count: emoji === "👍" ? 1 : 0,
        reacted: false,
      })),
      replies: [
        {
          id: 2,
          parentId: 1,
          authorName: "stipic159",
          authorColor: "#68b8a2",
          body: "ага, ответы и реакции тоже будут работать сразу после запуска бэкенда.",
          doodleFile: null,
          isOwner: true,
          createdAt: "2026-12-28T12:05:00.000Z",
          reactions: ALLOWED_REACTIONS.map((emoji) => ({
            emoji,
            count: emoji === "🎧" ? 1 : 0,
            reacted: false,
          })),
          replies: [],
        },
      ],
    },
  ],
};
