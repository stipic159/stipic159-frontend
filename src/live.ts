import { getLiveStreamUrl, hasConfiguredApi, resolveApiUrl, updateLivePresence } from "./api.ts";
import type { LiveEvent, LiveListener, LiveSnapshot } from "./types.ts";

const NICK_KEY = "stipic159.live.nick";
const ID_KEY = "stipic159.live.id";
const VOLUME_KEY = "stipic159.volume";
const MUTED_KEY = "stipic159.muted";
const DRIFT_LIMIT_SEC = 2.0;

function loadVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null) return 0.7;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.7;
  } catch {
    return 0.7;
  }
}

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

function saveVolumeState(volume: number, muted: boolean): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
    localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

function loadOrCreateId(): string {
  try {
    const existing = sessionStorage.getItem(ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,48}$/.test(existing)) return existing;
    const fresh = (typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 16);
    sessionStorage.setItem(ID_KEY, fresh);
    return fresh;
  } catch {
    return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 8)}`;
  }
}

function loadNick(): string {
  try {
    return localStorage.getItem(NICK_KEY)?.trim().slice(0, 32) || "";
  } catch {
    return "";
  }
}

function saveNick(value: string): void {
  try {
    if (value) localStorage.setItem(NICK_KEY, value);
    else localStorage.removeItem(NICK_KEY);
  } catch {
    // ignore storage errors
  }
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtClock(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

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

export interface LiveController {
  onStatusChange?: (snap: LiveSnapshot) => void;
}

export function initLive(onSnapshot?: (snap: LiveSnapshot) => void): void {
  const badgeEl = document.getElementById("live-badge");
  const contextEl = document.getElementById("live-context");
  const trackEl = document.getElementById("live-track");
  const progressWrap = document.getElementById("live-progress-wrap");
  const progressBar = document.getElementById("live-progress-bar");
  const progressFill = document.getElementById("live-progress-fill");
  const timeEl = document.getElementById("live-time");
  const listenBtn = document.getElementById("live-listen-btn") as HTMLButtonElement | null;
  const muteBtn = document.getElementById("live-mute-btn") as HTMLButtonElement | null;
  const volumeEl = document.getElementById("live-volume") as HTMLInputElement | null;
  const volumeValEl = document.getElementById("live-volume-val");
  const nickInput = document.getElementById("live-nick") as HTMLInputElement | null;
  const noteEl = document.getElementById("live-note");
  const listenersEl = document.getElementById("live-listeners");
  const eventsEl = document.getElementById("live-events");

  if (!badgeEl || !trackEl || !listenBtn) return;

  if (!hasConfiguredApi()) {
    badgeEl.textContent = "демо";
    trackEl.textContent = "эфир доступен на проде";
    listenBtn.hidden = true;
    return;
  }

  const clientId = loadOrCreateId();
  let currentNick = loadNick();
  if (nickInput) nickInput.value = currentNick;

  const audio = new Audio();
  audio.preload = "none";
  let savedVolume = loadVolume();
  let muted = loadMuted();
  const applyVolume = () => {
    audio.volume = muted ? 0 : savedVolume;
    audio.muted = muted;
    if (volumeEl) volumeEl.value = String(savedVolume);
    if (volumeValEl) volumeValEl.textContent = muted ? "0%" : `${Math.round(savedVolume * 100)}%`;
    if (muteBtn) {
      muteBtn.textContent = muted ? "тихо" : "звук";
      muteBtn.classList.toggle("is-muted", muted);
      muteBtn.setAttribute("aria-pressed", String(muted));
    }
  };
  applyVolume();

  let listening = false;
  let loadedAudioUrl = "";
  let pendingMetaHandler: (() => void) | null = null;
  let snapshot: LiveSnapshot | null = null;
  let clockOffsetMs = 0;
  let events: LiveEvent[] = [];
  let source: EventSource | null = null;
  let reconnectTimer: number | null = null;
  let reconnectDelayMs = 1500;

  const clearPendingMeta = () => {
    if (pendingMetaHandler) {
      audio.removeEventListener("loadedmetadata", pendingMetaHandler);
      pendingMetaHandler = null;
    }
  };

  audio.addEventListener("error", () => {
    if (listening && loadedAudioUrl) {
      setNote("не удалось загрузить аудио потока — пробую снова при обновлении", true);
    }
  });

  const setNote = (text: string, isError = false) => {
    if (!noteEl) return;
    noteEl.textContent = text;
    noteEl.hidden = !text;
    noteEl.classList.toggle("is-error", isError);
  };

  const expectedPositionSec = (): number => {
    if (!snapshot || !snapshot.online || !snapshot.track) return 0;
    const serverNow = Date.now() + clockOffsetMs;
    const elapsed = snapshot.paused ? 0 : Math.max(0, serverNow - snapshot.updatedAtMs) / 1000;
    const pos = snapshot.positionMs / 1000 + elapsed;
    const dur = snapshot.track.durationSec;
    return dur > 0 ? Math.min(pos, dur) : pos;
  };

  const renderProgress = () => {
    if (!progressWrap || !progressFill || !timeEl) return;
    if (!snapshot || !snapshot.online || !snapshot.track) {
      progressWrap.hidden = true;
      return;
    }
    const dur = snapshot.track.durationSec;
    const pos = expectedPositionSec();
    progressWrap.hidden = false;
    const pct = dur > 0 ? Math.max(0, Math.min(100, (pos / dur) * 100)) : 0;
    progressFill.style.width = `${pct.toFixed(1)}%`;
    if (progressBar) progressBar.setAttribute("aria-valuenow", String(Math.round(pct)));
    timeEl.textContent = dur > 0 ? `${fmtTime(pos)} / ${fmtTime(dur)}` : fmtTime(pos);
  };

  const renderListeners = (listeners: LiveListener[]) => {
    if (!listenersEl) return;
    listenersEl.replaceChildren();
    if (listeners.length === 0) {
      listenersEl.textContent = "в эфире: 0";
      return;
    }
    const names = listeners.slice(0, 8).map((l) => (l.listening ? `▶ ${l.nick}` : l.nick));
    const tail = listeners.length > 8 ? ` +${listeners.length - 8}` : "";
    listenersEl.textContent = `в эфире: ${listeners.length} · ${names.join(", ")}${tail}`;
  };

  const renderEvents = () => {
    if (!eventsEl) return;
    eventsEl.replaceChildren();
    const recent = events.slice(-4).reverse();
    if (recent.length === 0) {
      eventsEl.hidden = true;
      return;
    }
    eventsEl.hidden = false;
    for (const ev of recent) {
      const li = el("li", "live-event-item");
      li.appendChild(el("span", "live-event-time", fmtClock(ev.ts)));
      li.appendChild(el("span", "live-event-text", ev.text));
      eventsEl.appendChild(li);
    }
  };

  const syncAudio = async () => {
    if (!listening) return;
    if (!snapshot || !snapshot.online || !snapshot.track || !snapshot.track.audioUrl) {
      clearPendingMeta();
      audio.pause();
      if (snapshot?.online && snapshot.track && !snapshot.track.audioUrl) {
        loadedAudioUrl = "";
      }
      setNote(
        snapshot?.online ? "аудио трека ещё загружается на сервер…" : "сейчас ничего не играет",
        false,
      );
      return;
    }

    const absUrl = resolveApiUrl(snapshot.track.audioUrl);
    const shouldPause = snapshot.paused;
    const seekIfDrifted = () => {
      const desired = expectedPositionSec();
      if (
        Number.isFinite(desired) &&
        !audio.seeking &&
        audio.readyState >= 1 &&
        Math.abs(audio.currentTime - desired) > DRIFT_LIMIT_SEC
      ) {
        try {
          audio.currentTime = desired;
        } catch {
          // ignore
        }
      }
    };
    const tryPlay = async () => {
      if (!listening || !snapshot || !snapshot.online || snapshot.paused) return;
      if (loadedAudioUrl !== absUrl) return;
      try {
        await audio.play();
        setNote("");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setNote("браузер заблокировал автозапуск — нажми «слушать эфир» ещё раз", true);
      }
    };

    if (loadedAudioUrl !== absUrl) {
      clearPendingMeta();
      loadedAudioUrl = absUrl;
      audio.src = absUrl;
      pendingMetaHandler = () => {
        pendingMetaHandler = null;
        if (!listening || loadedAudioUrl !== absUrl) return;
        seekIfDrifted();
        if (snapshot && !snapshot.paused) {
          void tryPlay();
        }
      };
      audio.addEventListener("loadedmetadata", pendingMetaHandler, { once: true });
      audio.load();
      if (shouldPause) {
        audio.pause();
        setNote("ведущий поставил на паузу");
      } else {
        setNote("");
      }
      return;
    }

    if (audio.readyState >= 1) {
      clearPendingMeta();
      seekIfDrifted();
    } else if (!pendingMetaHandler) {
      pendingMetaHandler = () => {
        pendingMetaHandler = null;
        if (!listening || loadedAudioUrl !== absUrl) return;
        seekIfDrifted();
        if (snapshot && !snapshot.paused && audio.paused) {
          void tryPlay();
        }
      };
      audio.addEventListener("loadedmetadata", pendingMetaHandler, { once: true });
    }

    if (shouldPause) {
      audio.pause();
      setNote("ведущий поставил на паузу");
      return;
    }

    if (audio.paused && !audio.ended) {
      await tryPlay();
    } else if (!audio.paused) {
      setNote("");
    }
  };

  const renderSnapshot = (snap: LiveSnapshot) => {
    snapshot = snap;
    if (snap.disabled) {
      clearPendingMeta();
      audio.pause();
      if (onSnapshot) onSnapshot(snap);
      disconnect();
      return;
    }
    if (snap.serverTimeMs) {
      clockOffsetMs = snap.serverTimeMs - Date.now();
    }

    badgeEl.classList.toggle("is-online", snap.online && !snap.paused);
    badgeEl.classList.toggle("is-paused", snap.online && snap.paused);
    badgeEl.textContent = snap.online ? (snap.paused ? "пауза" : "live") : "офлайн";

    if (contextEl) {
      if (snap.online && snap.context.label) {
        contextEl.textContent = snap.context.label;
        contextEl.hidden = false;
      } else {
        contextEl.textContent = "";
        contextEl.hidden = true;
      }
    }

    trackEl.replaceChildren();
    if (snap.online && snap.track) {
      const label = `${snap.track.artist} — ${snap.track.title}`;
      if (snap.track.shareId) {
        const a = el("a", "side-title", label);
        a.href = `/t/${encodeURIComponent(snap.track.shareId)}`;
        trackEl.appendChild(a);
      } else if (snap.track.sourceUrl && /^https?:\/\//i.test(snap.track.sourceUrl)) {
        const a = el("a", "side-title", label);
        a.href = snap.track.sourceUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        trackEl.appendChild(a);
      } else {
        trackEl.appendChild(el("span", "side-title", label));
      }
      listenBtn.disabled = false;
    } else {
      trackEl.appendChild(el("span", "side-title live-offline", "сейчас эфир выключен"));
      listenBtn.disabled = !listening;
    }

    renderProgress();
    renderListeners(snap.listeners);
    if (onSnapshot) onSnapshot(snap);
    void syncAudio();
  };

  const pushPresence = async () => {
    const ok = await updateLivePresence({ id: clientId, nick: currentNick || "anonymous", listening });
    if (!ok && (!source || source.readyState === EventSource.CLOSED)) {
      connect();
    }
  };

  listenBtn.addEventListener("click", () => {
    listening = !listening;
    listenBtn.classList.toggle("is-active", listening);
    listenBtn.textContent = listening ? "отключиться" : "слушать эфир";
    listenBtn.setAttribute("aria-pressed", String(listening));
    void pushPresence();
    if (listening) {
      void syncAudio();
    } else {
      clearPendingMeta();
      audio.pause();
      setNote("");
    }
  });

  if (volumeEl) {
    const onVolumeInput = () => {
      const next = Math.max(0, Math.min(1, Number(volumeEl.value)));
      savedVolume = Number.isFinite(next) ? next : 0.7;
      if (savedVolume > 0 && muted) muted = false;
      saveVolumeState(savedVolume, muted);
      applyVolume();
    };
    volumeEl.addEventListener("input", onVolumeInput);
    volumeEl.addEventListener("change", onVolumeInput);
  }

  if (muteBtn) {
    muteBtn.addEventListener("click", () => {
      muted = !muted;
      saveVolumeState(savedVolume, muted);
      applyVolume();
    });
  }

  let nickTimer: number | null = null;
  if (nickInput) {
    nickInput.addEventListener("input", () => {
      const val = nickInput.value.trim().slice(0, 32);
      currentNick = val;
      saveNick(val);
      if (nickTimer !== null) window.clearTimeout(nickTimer);
      nickTimer = window.setTimeout(() => {
        void pushPresence();
      }, 450);
    });
  }

  const connect = () => {
    if (source) {
      source.close();
      source = null;
    }
    const url = getLiveStreamUrl({
      id: clientId,
      nick: currentNick || "anonymous",
      listening,
    });
    if (!url) return;

    const es = new EventSource(url);
    source = es;

    es.addEventListener("open", () => {
      reconnectDelayMs = 1500;
    });

    es.addEventListener("state", (ev) => {
      try {
        renderSnapshot(JSON.parse((ev as MessageEvent).data) as LiveSnapshot);
      } catch {
        // ignore malformed event
      }
    });

    es.addEventListener("presence", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { listeners: LiveListener[]; listenerCount: number };
        if (snapshot) {
          snapshot.listeners = data.listeners;
          snapshot.listenerCount = data.listenerCount;
        }
        renderListeners(data.listeners);
      } catch {
        // ignore
      }
    });

    es.addEventListener("events", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { items: LiveEvent[] };
        events = Array.isArray(data.items) ? data.items : [];
        renderEvents();
      } catch {
        // ignore
      }
    });

    es.addEventListener("activity", (ev) => {
      try {
        const item = JSON.parse((ev as MessageEvent).data) as LiveEvent;
        if (events.some((e) => e.id === item.id)) return;
        events.push(item);
        if (events.length > 20) events = events.slice(-20);
        renderEvents();
      } catch {
        // ignore
      }
    });

    es.onerror = () => {
      es.close();
      if (source === es) source = null;
      if (reconnectTimer !== null) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        reconnectDelayMs = Math.min(15_000, Math.round(reconnectDelayMs * 1.6));
        connect();
      }, reconnectDelayMs);
    };
  };

  const disconnect = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (source) {
      source.close();
      source = null;
    }
  };

  window.addEventListener("storage", (ev) => {
    if (ev.key !== NICK_KEY) return;
    const next = loadNick();
    if (next === currentNick) return;
    currentNick = next;
    if (nickInput) nickInput.value = next;
    void pushPresence();
  });

  window.setInterval(renderProgress, 500);
  window.addEventListener("beforeunload", disconnect);
  window.addEventListener("pagehide", disconnect);

  connect();
}
