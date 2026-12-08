(function () {
  "use strict";

  const fonts = YTT.SubtitleFonts;
  const store = YTT.SubtitleFontStore;
  const t = YTT.UILanguage.text;

  async function reservedNames() {
    const locales = Object.keys(YTT.UILanguage.languages);
    await Promise.all(locales.map((language) => YTT.UILanguage.load?.(language)));
    const names = ["Noto", "Noto Sans", "系统无衬线", "System sans-serif"];
    for (const language of locales) {
      for (const key of ["系统", "衬线", ...fonts.official.map((entry) => entry.label)]) {
        names.push(YTT.UILanguage.textFor(language, key));
      }
    }
    return names;
  }

  async function verify(bytes, expected, signal) {
    signal.throwIfAborted();
    const format = fonts.validateHeader(bytes);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const sha = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (
      expected &&
      (bytes.byteLength !== expected.size || format !== expected.format || sha !== expected.sha)
    ) {
      throw fonts.abortError("integrity");
    }
    try {
      await new FontFace("ytt-font-verification", bytes).load();
    } catch {
      throw fonts.abortError("format");
    }
    signal.throwIfAborted();
    return { format, sha };
  }

  async function download(entry, signal, onProgress) {
    const response = await fetch(entry.url, {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
    const final = new URL(response.url);
    if (
      response.status !== 200 ||
      (response.url !== entry.url &&
        (final.origin !== "https://release-assets.githubusercontent.com" ||
          !final.pathname.startsWith("/github-production-release-asset/"))) ||
      !response.body
    ) {
      await response.body?.cancel().catch(() => {});
      throw fonts.abortError("download");
    }
    const length = Number(response.headers.get("Content-Length")) || null;
    if (length && length !== entry.size) {
      await response.body.cancel().catch(() => {});
      throw fonts.abortError("integrity");
    }
    const reader = response.body.getReader();
    const bytes = new Uint8Array(entry.size);
    let offset = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (offset + value.length > bytes.length) {
          throw fonts.abortError("integrity");
        }
        bytes.set(value, offset);
        offset += value.length;
        onProgress(offset, length);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    if (offset !== bytes.length) {
      throw fonts.abortError("integrity");
    }
    return bytes.buffer;
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) {
      node.textContent = text;
    }
    if (className) {
      node.className = className;
    }
    return node;
  }

  function button(text, action, icon) {
    const node = element("button", icon || t(text), "text-button");
    node.type = "button";
    if (icon) {
      node.setAttribute("aria-label", t(text));
      node.title = t(text);
    }
    node.addEventListener("click", action);
    return node;
  }

  function sizeLabel(size) {
    return (size / (1024 * 1024)).toFixed(2) + " MiB";
  }

  function mount(group, legend, onRefresh, confirmCustomFontRemoval, view) {
    const lifecycle = new AbortController();
    const { signal } = lifecycle;
    const region = view?.region || element("div", null, "ytt-font-manager");
    const toggle = view?.toggle || element("button", t("管理字体"), "text-button");
    if (!view) {
      region.id = "ytt-font-manager";
      toggle.type = "button";
      legend.append(toggle);
      group.after(region);
    }
    region.hidden = true;
    toggle.setAttribute("aria-controls", region.id);
    toggle.setAttribute("aria-expanded", "false");
    toggle.addEventListener(
      "click",
      () => {
        region.hidden = !region.hidden;
        toggle.setAttribute("aria-expanded", String(!region.hidden));
        renderToggle();
        if (!region.hidden) {
          onRefresh();
        }
      },
      { signal }
    );

    const officialTitle = view ? element("h3", null, "subgroup-title") : null;
    const officialList = element("div", null, "ytt-font-manager-list");
    const customList = element("div", null, "ytt-font-manager-list");
    const message = element("div", null, "ytt-font-manager-message");
    message.setAttribute("role", "status");
    const file = element("input");
    file.type = "file";
    file.accept = ".ttf,.otf,.woff,.woff2";
    file.hidden = true;
    const heading = element("div", null, "ytt-font-manager-heading");
    const title = view ? element("h3", null, "subgroup-title") : element("span");
    const choose = button(view ? "导入字体" : "＋ 导入", () => file.click());
    const importProgress = view ? element("progress") : null;
    choose.title = t("请选择有权使用的本地字体");
    heading.append(title);
    if (importProgress) {
      heading.append(importProgress);
    }
    heading.append(choose);
    if (officialTitle) {
      region.append(officialTitle);
    }
    region.append(officialList, heading, customList, file, message);

    const errorLabels = {
      size: "字体文件必须小于或等于 64 MiB",
      format: "字体格式不受支持或文件损坏",
      name: "请输入有效名称（最多 80 个字符）",
      nameTaken: "此字体名称已使用",
      integrity: "下载文件未通过完整性检查",
      permission: "未获得下载权限",
      download: "下载失败，请重试",
      capacity: "字体存储已达到 512 MiB",
      QuotaExceededError: "本机存储空间不足"
    };

    let entries = [];
    let editing = null;
    let active = null;
    let notice = "";

    function feedback(key) {
      if (signal.aborted) {
        return;
      }
      notice = key;
      message.textContent = key ? t(key) : "";
    }

    async function run(id, work) {
      if (active) {
        return;
      }
      const operation = { id, controller: new AbortController(), progress: null, length: null };
      active = operation;
      feedback("");
      render();
      const timeout = id
        ? setTimeout(() => operation.controller.abort(fonts.abortError("download")), 120000)
        : null;
      try {
        await work(operation.controller.signal);
      } catch (error) {
        if (error.name !== "AbortError") {
          feedback(errorLabels[error.code] || errorLabels[error.name] || "字体操作失败，请重试");
        }
      } finally {
        clearTimeout(timeout);
        active = null;
        render();
      }
    }

    async function install(bytes, expected, filename, signal) {
      const { format, sha } = await verify(bytes, expected, signal);
      const id = expected?.id || "custom-" + sha;
      const entry = {
        id,
        sha,
        filename,
        format,
        size: bytes.byteLength,
        name: expected ? null : filename.replace(/\.[^.]+$/, "")
      };
      const saved = await store.install(entry, new Blob([bytes]), await reservedNames(), signal);
      if (saved.duplicate) {
        feedback("此字体已安装");
      }
      await fonts.announce().catch(() => {});
      await onRefresh();
    }

    function startDownload(entry) {
      run(entry.id, async (signal) => {
        const granted = await chrome.permissions.request({ origins: fonts.downloadOrigins });
        signal.throwIfAborted();
        if (!granted) {
          throw fonts.abortError("permission");
        }
        const bytes = await download(entry, signal, (received, length) => {
          active.progress = received;
          active.length = length;
          updateProgress();
        }).catch((error) => {
          signal.throwIfAborted();
          throw error.code ? error : fonts.abortError("download");
        });
        await install(bytes, entry, entry.filename, signal);
      });
    }

    async function remove(id) {
      if (signal.aborted) {
        return;
      }
      try {
        const result = await chrome.runtime.sendMessage({
          type: YTT.Messages.DELETE_SUBTITLE_FONT,
          id
        });
        if (!result?.ok) {
          throw new Error();
        }
        await onRefresh();
        feedback("");
      } catch {
        feedback("字体操作失败，请重试");
      }
    }

    file.addEventListener("change", () => {
      const selected = file.files[0];
      file.value = "";
      if (!selected) {
        return;
      }
      run(null, async (signal) => {
        if (!selected.size || selected.size > fonts.maxBytes) {
          throw fonts.abortError("size");
        }
        await install(await selected.arrayBuffer(), null, selected.name, signal);
      });
    });
    window.addEventListener("pagehide", () => active?.controller.abort(), { signal });

    let progress;
    function updateProgress() {
      if (progress && active?.length) {
        progress.max = active.length;
        progress.value = active.progress;
      }
    }

    function officialRow(entry) {
      const row = element("div", null, "ytt-font-manager-row");
      const name = element("span", t(entry.label));
      const size = element("small", sizeLabel(entry.size));
      const actions = element("div", null, "ytt-font-manager-actions");
      if (entries.some((item) => item.id === entry.id)) {
        actions.append(button("移除", () => remove(entry.id)));
      } else if (active?.id === entry.id) {
        progress = element("progress");
        progress.setAttribute("aria-label", t("下载进度"));
        actions.append(
          progress,
          button("取消", () => active?.controller.abort())
        );
        updateProgress();
      } else if (entry.url) {
        const start = button("下载", () => startDownload(entry));
        start.disabled = Boolean(active);
        actions.append(start);
      } else {
        actions.append(element("small", t("下载尚未接通")));
      }
      row.append(name, size, actions);
      return row;
    }

    function customRow(entry) {
      const row = element("div", null, "ytt-font-manager-row");
      const details = element("div", null, "ytt-font-manager-details");
      const filename = element("small", entry.filename + " · " + sizeLabel(entry.size));
      filename.title = entry.filename;
      const actions = element("div", null, "ytt-font-manager-actions");
      if (editing?.id === entry.id) {
        const form = element("form");
        const input = element("input");
        input.value = editing.value;
        input.setAttribute("aria-label", t("字体名称"));
        input.addEventListener("input", () => {
          editing.value = input.value;
        });
        const save = button("保存", () => {});
        save.type = "submit";
        const cancel = button("取消", () => {
          editing = null;
          feedback("");
          render();
        });
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          save.disabled = true;
          try {
            await store.rename(entry.id, input.value, await reservedNames());
            editing = null;
            feedback("");
            await fonts.announce().catch(() => {});
            await onRefresh();
          } catch (error) {
            feedback(errorLabels[error.code] || "字体操作失败，请重试");
            save.disabled = false;
          }
        });
        form.append(input, save, cancel);
        details.append(form);
      } else {
        const name = element("div", entry.name);
        name.title = entry.name;
        details.append(name);
        actions.append(
          button(
            "重命名",
            () => {
              editing = { id: entry.id, value: entry.name };
              feedback("");
              render();
              customList.querySelector("input")?.select();
            },
            view ? undefined : "✎"
          ),
          button(
            "删除",
            (event) => {
              const removeSelected = () => remove(entry.id);
              if (confirmCustomFontRemoval) {
                confirmCustomFontRemoval({
                  trigger: event.currentTarget,
                  name: entry.name,
                  remove: removeSelected,
                  focusFallback: toggle
                });
              } else {
                void removeSelected();
              }
            },
            view ? undefined : "×"
          )
        );
        const [renameButton, deleteButton] = actions.children;
        renameButton.setAttribute("aria-label", t("重命名"));
        deleteButton.setAttribute("aria-label", t("删除"));
      }
      details.append(filename);
      row.append(details, actions);
      return row;
    }

    function renderToggle() {
      toggle.textContent = t("管理字体");
    }

    function render() {
      if (signal.aborted) {
        return;
      }
      renderToggle();
      if (officialTitle) {
        officialTitle.textContent = t("官方字体");
      }
      if (importProgress) {
        importProgress.hidden = active?.id !== null;
        importProgress.setAttribute("aria-label", t("导入进度"));
      }
      title.textContent = t("自定义字体");
      choose.textContent = t(view ? "导入字体" : "＋ 导入");
      choose.title = t("请选择有权使用的本地字体");
      choose.disabled = Boolean(active);
      progress = null;
      officialList.replaceChildren(...fonts.official.map(officialRow));
      customList.replaceChildren(...entries.filter((entry) => entry.name != null).map(customRow));
      feedback(notice);
    }

    return {
      destroy() {
        lifecycle.abort();
        active?.controller.abort();
        if (view) {
          region.hidden = true;
          region.replaceChildren();
        } else {
          toggle.remove();
          region.remove();
        }
      },
      update(current) {
        entries = current;
        if (editing && !entries.some((entry) => entry.id === editing.id)) {
          editing = null;
        }
        render();
      },
      languageChanged: render
    };
  }

  YTT.SubtitleFontManager = Object.freeze({ mount });
})();
