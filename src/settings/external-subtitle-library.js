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
        loadState === "loaded" && files.length === 0 ? "暂无外部字幕文件。" : loadState;
      status.textContent = text(notice || (listing === "loaded" ? "" : listing));
      retry.hidden = loadState !== "无法读取外部字幕资料库。";
      list.replaceChildren(...files.map(renderFile));
    }

    function renderFile(file) {
      const row = document.createElement("li");
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent =
        file.bindings.find(({ fileName }) => fileName)?.fileName || text("未命名外部字幕");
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
          video.setAttribute("aria-label", text("打开视频 {0}", videoId));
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
        empty.textContent = text("无视频关联");
        info.append(empty);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn-secondary btn-compact";
      remove.textContent = text("删除");
      remove.setAttribute("aria-label", text("删除外部字幕文件 {0}", title.textContent));
      remove.disabled = busy;
      remove.addEventListener("click", () => {
        confirm(
          remove,
          {
            title: "删除外部字幕文件？",
            description: file.bindings.length
              ? "将永久删除「{0}」、关联视频（{1}）的时间轴校准及对应译文，并解除这些关联。此操作无法撤销。"
              : "将永久删除「{0}」及其对应译文。此操作无法撤销。",
            values: [title.textContent, file.bindings.map(({ videoId }) => videoId).join(", ")],
            confirm: "删除"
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
      loadState = "正在读取外部字幕资料库…";
      render();
      const result = await request(EXTERNAL_SUBTITLE_LIST_FILES).catch(() => null);
      if (current !== revision) {
        return;
      }
      files = result?.ok && Array.isArray(result.files) ? result.files : [];
      loadState = result?.ok ? "loaded" : "无法读取外部字幕资料库。";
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
          ? "删除超时，无法确认结果。"
          : result?.ok
            ? "已删除外部字幕文件。"
            : result?.stale
              ? "外部字幕资料库已更新，请重新确认删除。"
              : "删除外部字幕文件失败。";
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
