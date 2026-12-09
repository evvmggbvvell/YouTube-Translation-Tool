"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { checkI18n } = require("./check-i18n.js");

function createFixture(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ytt-check-i18n-"));
  const write = (rel, content) => {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
  };
  write(
    "manifest.json",
    JSON.stringify(
      overrides.manifest ?? {
        web_accessible_resources: [
          { resources: ["src/locales/zh-CN.json", "src/locales/en.json"] }
        ]
      }
    )
  );
  write("scripts/release.py", overrides.releasePy ?? 'PACKAGE_ROOTS = ("manifest.json", "src")\n');
  for (const [code, content] of Object.entries(overrides.nativeLocales ?? {})) {
    write(`_locales/${code}/messages.json`, content);
  }
  write(
    "src/shared/constants.js",
    'globalThis.YTT = { Constants: { DEFAULT_UI_LANGUAGE: "zh-CN", UI_LANGUAGES: { "zh-CN": "简体中文", en: "English" } } };'
  );
  write(
    "src/shared/ui-language.js",
    overrides.uiLanguageJs ??
      `(function(){
        var legacyAliases = Object.freeze(${JSON.stringify(overrides.legacyAliases ?? {})});
        var SEMANTIC_FALLBACKS = Object.freeze(${JSON.stringify(overrides.fallbacks ?? { "common.ok": "OK" })});
        YTT.UILanguage = Object.freeze({});
      })();`
  );
  write(
    "src/locales/zh-CN.json",
    overrides.zhJson ?? JSON.stringify({ "common.ok": "确定", "common.count": "共 {0} 项" }, null, 2)
  );
  write(
    "src/locales/en.json",
    overrides.enJson ?? JSON.stringify({ "common.ok": "OK", "common.count": "{0} items" }, null, 2)
  );
  write(
    "src/settings/settings.html",
    overrides.html ?? '<button data-i18n="common.ok">确定</button>'
  );
  write(
    "src/settings/settings.js",
    overrides.js ?? 'const locale = YTT.UILanguage; locale.text("common.ok");'
  );
  return dir;
}

test("check-i18n passes on valid fixture and real repository", () => {
  const dir = createFixture();
  try {
    const res = checkI18n(dir);
    assert.equal(res.ok, true, res.errors.join("\n"));
    assert.equal(res.stats.languages, 2);
    assert.equal(res.stats.keys, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const repo = checkI18n(path.resolve(__dirname, ".."));
  assert.equal(repo.ok, true, repo.errors.join("\n"));
  assert.equal(repo.warnings.length, 0, repo.warnings.join("\n"));
  assert.equal(repo.stats.languages, 12);
});

test("check-i18n catches missing, extra, duplicate, empty, non-semantic, and placeholder mismatch errors", () => {
  const cases = [
    ["缺失词条", { enJson: JSON.stringify({ "common.ok": "OK" }) }],
    ["多余词条", { enJson: JSON.stringify({ "common.ok": "OK", "common.count": "{0}", "common.extra": "X" }) }],
    ["重复 Key", { enJson: '{\n  "common.ok": "OK",\n  "common.ok": "OK2",\n  "common.count": "{0}"\n}' }],
    ["空译文", { enJson: JSON.stringify({ "common.ok": "   ", "common.count": "{0}" }) }],
    ["非法语义 Key", { zhJson: JSON.stringify({ "确定": "确定" }), enJson: JSON.stringify({ "确定": "OK" }), fallbacks: {} }],
    ["占位符不一致", { enJson: JSON.stringify({ "common.ok": "OK", "common.count": "No placeholder" }) }],
    ["HTML 未定义 Key", { html: '<span data-i18n="common.missing">x</span>' }],
    ["JS 未定义 Key", { js: 'const locale = YTT.UILanguage; locale.text("common.missing");' }],
    ["JS 未定义 Key", { js: 'const locale = YTT.UILanguage; locale.text(ok ? "common.ok" : "未配置");' }],
    ["无效兼容映射", { legacyAliases: { "旧键": "common.nonexistent" } }],
    ["Manifest 登记缺失", { manifest: { web_accessible_resources: [{ resources: ["src/locales/zh-CN.json"] }] } }]
  ];
  for (const [expectedFragment, overrides] of cases) {
    const dir = createFixture(overrides);
    try {
      const res = checkI18n(dir);
      assert.equal(res.ok, false, `expected failure for ${expectedFragment}`);
      assert(
        res.errors.some((e) => e.includes(expectedFragment)),
        `expected error containing "${expectedFragment}", got: ${res.errors.join("; ")}`
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("check-i18n verifies Chrome messages, locale directories, access and packaging", () => {
  const manifest = {
    name: "__MSG_extensionName__",
    description: "__MSG_extensionDescription__",
    action: { default_title: "__MSG_extensionActionTitle__" },
    default_locale: "en",
    web_accessible_resources: [
      {
        resources: ["src/locales/zh-CN.json", "src/locales/en.json"],
        matches: ["https://www.youtube.com/*"]
      }
    ]
  };
  const message = (description) =>
    JSON.stringify({
      extensionName: { message: "YouTube Translation Tool" },
      extensionDescription: { message: description },
      extensionActionTitle: { message: "YouTube Translation Tool" }
    });
  const nativeLocales = { zh_CN: message("翻译字幕"), en: message("Translate captions") };
  const cases = [
    [null, {}],
    ["Chrome 默认语言", { manifest: { ...manifest, default_locale: "zh-CN" } }],
    ["Chrome 元信息引用", { manifest: { ...manifest, description: "Translate captions" } }],
    ["Chrome 目录无效", { nativeLocales: { en: nativeLocales.en, "zh-CN": nativeLocales.zh_CN } }],
    ["Chrome 资源缺失", { nativeLocales: { en: nativeLocales.en } }],
    ["Chrome 描述过长", { nativeLocales: { ...nativeLocales, en: message("a".repeat(133)) } }],
    ["Chrome 消息缺失", { nativeLocales: { ...nativeLocales, en: message("") } }],
    ["发布打包遗漏", { releasePy: 'PACKAGE_ROOTS = ("manifest.json", "src")' }],
    [
      "语言资源开放范围",
      {
        manifest: {
          ...manifest,
          web_accessible_resources: [
            { ...manifest.web_accessible_resources[0], matches: ["<all_urls>"] }
          ]
        }
      }
    ]
  ];
  for (const [expectedError, overrides] of cases) {
    const dir = createFixture({
      manifest,
      nativeLocales,
      releasePy: 'PACKAGE_ROOTS = ("manifest.json", "src", "_locales")',
      ...overrides
    });
    try {
      const result = checkI18n(dir);
      if (expectedError) {
        assert(
          result.errors.some((error) => error.includes(expectedError)),
          result.errors.join("\n")
        );
      } else {
        assert.equal(result.ok, true, result.errors.join("\n"));
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});
