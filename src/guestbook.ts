import { postGuestbookEntry, toggleGuestbookReaction } from "./api.ts";
import { ALLOWED_REACTIONS, NICK_SWATCHES } from "./data/mock.ts";
import type { GuestbookEntry, GuestbookPayload } from "./types.ts";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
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

export interface GuestbookController {
  render(payload: GuestbookPayload, isMock: boolean): void;
}

export function initGuestbook(
  onRefresh: () => Promise<void>,
  onCountChange?: (totalCount: number) => void,
): GuestbookController {
  const form = document.getElementById("gb-form") as HTMLFormElement | null;
  const nameInput = document.getElementById("gb-name") as HTMLInputElement | null;
  const bodyInput = document.getElementById("gb-body") as HTMLTextAreaElement | null;
  const swatchesWrap = document.getElementById("gb-swatches");
  const customColor = document.getElementById("gb-color-custom") as HTMLInputElement | null;
  const previewName = document.getElementById("gb-preview-name");
  const charCount = document.getElementById("gb-char-count");
  const feedback = document.getElementById("gb-feedback");
  const submitBtn = document.getElementById("gb-submit") as HTMLButtonElement | null;
  const listEl = document.getElementById("gb-list");
  const countEl = document.getElementById("guestbook-count");

  let selectedColor: string = NICK_SWATCHES[0];
  let isDemoMode = false;
  let openReplyForId: number | null = null;
  let currentEntries: GuestbookEntry[] = [];
  let totalRoots = 0;

  const setFeedback = (msg: string, isError = false) => {
    if (!feedback) return;
    feedback.textContent = msg;
    feedback.classList.toggle("is-error", isError);
  };

  const countAll = (): number =>
    currentEntries.reduce((sum, e) => sum + 1 + e.replies.length, 0);

  const syncCounters = () => {
    if (countEl) countEl.textContent = String(totalRoots);
    onCountChange?.(countAll());
  };

  const syncPreview = () => {
    if (!previewName) return;
    previewName.textContent = nameInput?.value.trim() || "anonymous";
    previewName.style.color = selectedColor;
  };

  const renderSwatches = () => {
    if (!swatchesWrap) return;
    swatchesWrap.replaceChildren();
    for (const color of NICK_SWATCHES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swatch";
      btn.style.setProperty("--c", color);
      btn.setAttribute("aria-label", `Цвет ${color}`);
      btn.setAttribute("aria-pressed", String(selectedColor.toLowerCase() === color.toLowerCase()));
      btn.addEventListener("click", () => {
        selectedColor = color;
        if (customColor) customColor.value = color;
        renderSwatches();
        syncPreview();
      });
      swatchesWrap.appendChild(btn);
    }
  };

  renderSwatches();
  syncPreview();

  nameInput?.addEventListener("input", syncPreview);
  customColor?.addEventListener("input", () => {
    if (!customColor) return;
    selectedColor = customColor.value;
    renderSwatches();
    syncPreview();
  });

  bodyInput?.addEventListener("input", () => {
    if (!charCount || !bodyInput) return;
    charCount.textContent = `${bodyInput.value.length}/600`;
  });

  const emptyReactions = () =>
    ALLOWED_REACTIONS.map((emoji) => ({ emoji, count: 0, reacted: false }));

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!bodyInput || !submitBtn) return;

    const body = bodyInput.value.trim();
    if (!body) {
      setFeedback("пусто", true);
      return;
    }

    const hp = (form.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    submitBtn.disabled = true;
    setFeedback("…");

    try {
      if (isDemoMode) {
        const nextId = Math.max(0, ...currentEntries.map((x) => x.id)) + 1;
        currentEntries = [
          {
            id: nextId,
            parentId: null,
            authorName: nameInput?.value.trim() || "anonymous",
            authorColor: selectedColor,
            body,
            doodleFile: null,
            isOwner: false,
            createdAt: new Date().toISOString(),
            reactions: emptyReactions(),
            replies: [],
          },
          ...currentEntries,
        ];
        totalRoots += 1;
        renderEntries();
        syncCounters();
        bodyInput.value = "";
        if (charCount) charCount.textContent = "0/600";
        setFeedback("добавлено (демо)");
      } else {
        await postGuestbookEntry({
          authorName: nameInput?.value.trim() || "anonymous",
          authorColor: selectedColor,
          body,
          website: hp,
        });
        bodyInput.value = "";
        if (charCount) charCount.textContent = "0/600";
        setFeedback("готово");
        await onRefresh();
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "ошибка", true);
    } finally {
      submitBtn.disabled = false;
    }
  });

  const buildActions = (entry: GuestbookEntry, allowReply: boolean): HTMLElement => {
    const bar = el("div", "gb-actions");
    for (const r of entry.reactions) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "react-btn";
      btn.setAttribute("aria-pressed", String(r.reacted));
      const eSpan = el("span", undefined, r.emoji);
      const cSpan = el("span", undefined, String(r.count));
      btn.append(eSpan, cSpan);

      btn.addEventListener("click", async () => {
        if (isDemoMode) {
          r.reacted = !r.reacted;
          r.count = Math.max(0, r.count + (r.reacted ? 1 : -1));
          btn.setAttribute("aria-pressed", String(r.reacted));
          cSpan.textContent = String(r.count);
          return;
        }
        try {
          const updated = await toggleGuestbookReaction(entry.id, r.emoji);
          r.count = updated.count;
          r.reacted = updated.reacted;
          btn.setAttribute("aria-pressed", String(updated.reacted));
          cSpan.textContent = String(updated.count);
        } catch {
          setFeedback("ошибка реакции", true);
        }
      });

      bar.appendChild(btn);
    }

    if (allowReply) {
      const replyBtn = el("button", "btn-text", "ответить");
      replyBtn.type = "button";
      replyBtn.addEventListener("click", () => {
        openReplyForId = openReplyForId === entry.id ? null : entry.id;
        renderEntries();
      });
      bar.appendChild(replyBtn);
    }
    return bar;
  };

  const buildReplyForm = (parentId: number): HTMLElement => {
    const rForm = document.createElement("form");
    rForm.className = "reply-form";

    const rName = document.createElement("input");
    rName.type = "text";
    rName.maxLength = 32;
    rName.placeholder = "ник";
    rName.value = nameInput?.value.trim() || "";

    const rBody = document.createElement("textarea");
    rBody.rows = 2;
    rBody.maxLength = 600;
    rBody.placeholder = `ответ на #${parentId}`;
    rBody.required = true;

    const actions = el("div", "reply-actions");
    const cancelBtn = el("button", "btn-text", "отмена");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", () => {
      openReplyForId = null;
      renderEntries();
    });

    const sendBtn = el("button", "btn-send", "ответить");
    sendBtn.type = "submit";
    actions.append(cancelBtn, sendBtn);
    rForm.append(rName, rBody, actions);

    rForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = rBody.value.trim();
      if (!text) return;
      sendBtn.disabled = true;
      try {
        if (isDemoMode) {
          const parent = currentEntries.find((item) => item.id === parentId);
          parent?.replies.push({
            id: Date.now() % 100000,
            parentId,
            authorName: rName.value.trim() || "anonymous",
            authorColor: selectedColor,
            body: text,
            doodleFile: null,
            isOwner: false,
            createdAt: new Date().toISOString(),
            reactions: emptyReactions(),
            replies: [],
          });
          openReplyForId = null;
          renderEntries();
          syncCounters();
        } else {
          await postGuestbookEntry({
            parentId,
            authorName: rName.value.trim() || "anonymous",
            authorColor: selectedColor,
            body: text,
          });
          openReplyForId = null;
          await onRefresh();
        }
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : "ошибка", true);
        sendBtn.disabled = false;
      }
    });

    return rForm;
  };

  const buildHead = (entry: GuestbookEntry, showNum: boolean): HTMLElement => {
    const head = el("div", "gb-head");
    const wrap = el("span", "gb-author-wrap");
    const author = el("span", "gb-author", entry.authorName);
    author.style.color = entry.authorColor;
    wrap.appendChild(author);
    if (entry.isOwner) {
      wrap.appendChild(el("span", "owner-mark", "[автор]"));
    }
    const meta = showNum
      ? `#${entry.id} · ${formatDate(entry.createdAt)}`
      : formatDate(entry.createdAt);
    head.append(wrap, el("span", "meta", meta));
    return head;
  };

  const renderEntries = () => {
    if (!listEl) return;
    listEl.replaceChildren();

    if (currentEntries.length === 0) {
      listEl.appendChild(el("p", "empty", "пока пусто"));
      return;
    }

    for (const entry of currentEntries) {
      const article = el("article", "gb-entry");
      article.appendChild(buildHead(entry, true));
      article.appendChild(el("p", "gb-text", entry.body));
      article.appendChild(buildActions(entry, true));

      if (entry.replies.length > 0) {
        const box = el("div", "gb-replies");
        for (const reply of entry.replies) {
          const item = el("div", reply.isOwner ? "gb-reply is-owner" : "gb-reply");
          item.appendChild(buildHead(reply, false));
          item.appendChild(el("p", "gb-text", reply.body));
          item.appendChild(buildActions(reply, false));
          box.appendChild(item);
        }
        article.appendChild(box);
      }

      if (openReplyForId === entry.id) {
        article.appendChild(buildReplyForm(entry.id));
      }

      listEl.appendChild(article);
    }
  };

  return {
    render(payload: GuestbookPayload, isMock: boolean) {
      isDemoMode = isMock;
      currentEntries = payload.entries;
      totalRoots = payload.totalRoots;
      syncCounters();
      renderEntries();
    },
  };
}
