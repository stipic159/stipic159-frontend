export type ProjectKind = "opensource" | "private";
export type MusicStatus = "active" | "archive" | "disliked";
export type GameStatus = "playing" | "completed" | "dropped" | "wishlist";

export interface Profile {
  displayName: string;
  tagline: string;
  bio: string;
  statusText: string;
  statusMood: string;
  location: string;
  links: Array<{ label: string; url: string; handle?: string }>;
  updatedAt: string;
}

export interface Project {
  id: number;
  slug: string;
  title: string;
  summary: string;
  url: string | null;
  repoUrl: string | null;
  kind: ProjectKind;
  tags: string[];
  sortOrder: number;
  visible: boolean;
  updatedAt: string;
}

export interface MusicItem {
  id: number;
  artist: string;
  title: string;
  genre: string | null;
  note: string | null;
  url: string | null;
  status: MusicStatus;
  updatedAt: string;
}

export interface GameItem {
  id: number;
  title: string;
  status: GameStatus;
  note: string | null;
  rating: number | null;
  updatedAt: string;
}

export interface ReactionCount {
  emoji: string;
  count: number;
  reacted: boolean;
}

export interface GuestbookEntry {
  id: number;
  parentId: number | null;
  authorName: string;
  authorColor: string;
  body: string;
  doodleFile: string | null;
  isOwner: boolean;
  createdAt: string;
  reactions: ReactionCount[];
  replies: GuestbookEntry[];
}

export interface HomePayload {
  profile: Profile;
  projects: Project[];
  music: MusicItem[];
  games: GameItem[];
  stats: {
    guestbookCount: number;
    viewsTotal: number;
  };
}

export interface GuestbookPayload {
  entries: GuestbookEntry[];
  totalRoots: number;
  allowedReactions: string[];
}
