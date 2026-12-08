(function () {
  "use strict";

  function mount(root) {
    const toggle = root.querySelector("#yttLivePreviewToggle");
    const region = root.querySelector("#yttLivePreview");
    const sample = region.querySelector("span");
    const prefs = YTT.SubtitleAppearance;
    const locale = YTT.UILanguage;
    let current = prefs.defaults;
    let availableFont = prefs.defaults.font;
    const loader = YTT.SubtitleFonts.createLoader(
      async (id) => (await YTT.SubtitleFontStore.blob(id))?.arrayBuffer(),
      paint,
      { retryFailed: false }
    );

    function paint() {
      if (!toggle.checked) {
        return;
      }
      sample.lang = document.documentElement.lang;
      sample.textContent = locale.text("这是字幕外观预览。");
      const appearance = loader.appearance(current.enabled ? current : prefs.defaults);
      Object.assign(sample.style, prefs.style(appearance, sample.lang.split("-")[0]));
    }

    function render() {
      region.hidden = !toggle.checked;
      loader.select(toggle.checked && current.enabled ? availableFont : null);
      paint();
    }

    toggle.checked = false;
    toggle.addEventListener("change", render);
    const stopLanguageListener = locale.onChange(paint);

    return {
      update(appearance, font) {
        current = appearance;
        availableFont = font;
        render();
      },
      destroy() {
        toggle.removeEventListener("change", render);
        stopLanguageListener();
        loader.select(null);
        toggle.checked = false;
        region.hidden = true;
      }
    };
  }

  YTT.SubtitleAppearancePreview = Object.freeze({ mount });
})();
