"use strict";

YTT.ExternalSubtitleLibrary = Object.freeze({
  mount({ toggle, region, status, list, retry, text, request, timeout, confirm, onDelete }) {
    const { EXTERNAL_SUBTITLE_LIST_FILES, EXTERNAL_SUBTITLE_DELETE_FILE } = YTT.Messages;
    let active = false;
    let busy = false;
    let revision = 0;
    let files = [];
    let notice = "";
    let loadState = "";

    function render() {
      const listing =
        loadState === "loaded" && files.length === 0 ? "externalSubtitles.library.noExternalSubtitleFilesYet" : loadState;
      status.textContent = text(notice || (listing === "loaded" ? "" : listing));
      retry.hidden = loadState !== "externalSubtitles.library.couldNotLoadExternalSubtitle";
      list.replaceChildren(...files.map(renderFile));
    }

    function renderFile(file) {
      const row = document.createElement("li");
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent =
        file.bindings.find(({ fileName }) => fileName)?.fileName || text("externalSubtitles.library.unnamedExternalSubtitle");
      info.append(title);

      const bindings = document.createElement("ul");
      for (const { videoId, fileName } of file.bindings) {
        const item = document.createElement("li");
        const valid = /^[\w-]{11}$/.test(videoId);
        const video = document.createElement(valid ? "a" : "span");
        video.textContent = videoId;
        if (valid) {
          video.href = "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId);
          video.target = "_blank";
          video.rel = "noopener noreferrer";
          video.setAttribute("aria-label", text("externalSubtitles.library.openVideo", videoId));
        }
        item.append(video);
        if (fileName && fileName !== title.textContent) {
          item.append(document.createTextNode(" · " + fileName));
        }
        bindings.append(item);
      }
      if (file.bindings.length) {
        info.append(bindings);
      } else {
        const empty = document.createElement("p");
        empty.textContent = text("externalSubtitles.library.noLinkedVideos");
        info.append(empty);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn-secondary btn-compact";
      remove.textContent = text("common.action.delete");
      remove.setAttribute("aria-label", text("externalSubtitles.library.deleteExternalSubtitleFile", title.textContent));
      remove.disabled = busy;
      remove.addEventListener("click", () => {
        confirm(
          remove,
          {
            title: "externalSubtitles.library.deleteExternalSubtitleFileQuestion",
            description: file.bindings.length
              ? "externalSubtitles.library.thisPermanentlyDeletesTimingAdjustments"
              : "externalSubtitles.library.thisPermanentlyDeletesTranslationsCannot",
            values: [title.textContent, file.bindings.map(({ videoId }) => videoId).join(", ")],
            confirm: "common.action.delete"
          },
          () => deleteFile(file),
          toggle
        );
      });
      row.append(info, remove);
      return row;
    }

    async function refresh() {
      if (!active || region.hidden) {
        return;
      }
      const current = ++revision;
      files = [];
      loadState = "externalSubtitles.library.loadingTheExternalSubtitleLibrary";
      render();
      const result = await request(EXTERNAL_SUBTITLE_LIST_FILES).catch(() => null);
      if (current !== revision) {
        return;
      }
      files = result?.ok && Array.isArray(result.files) ? result.files : [];
      loadState = result?.ok ? "loaded" : "externalSubtitles.library.couldNotLoadExternalSubtitle";
      render();
    }

    async function deleteFile({ fileHash, selection }) {
      busy = true;
      const result = await request(EXTERNAL_SUBTITLE_DELETE_FILE, { fileHash, selection }).catch(
        () => null
      );
      busy = false;
      notice =
        result === timeout
          ? "externalSubtitles.library.deletionTimedOutOutcomeUnconfirmed"
          : result?.ok
            ? "externalSubtitles.library.externalSubtitleFileDeleted"
            : result?.stale
              ? "externalSubtitles.library.theLibraryChangedReviewFile"
              : "externalSubtitles.library.couldNotDeleteExternalSubtitle";
      onDelete();
      void refresh();
    }

    toggle.addEventListener("click", () => {
      region.hidden = !region.hidden;
      toggle.setAttribute("aria-expanded", String(!region.hidden));
      if (region.hidden) {
        revision++;
      } else {
        notice = "";
        void refresh();
      }
    });
    retry.addEventListener("click", () => {
      notice = "";
      void refresh();
    });

    return {
      render,
      refresh,
      setActive(value) {
        if (active !== value) {
          active = value;
          revision++;
          if (active) {
            void refresh();
          }
        }
      }
    };
  }
});
