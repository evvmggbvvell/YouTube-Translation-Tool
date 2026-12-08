#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SEMANTIC_KEY_RE = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;

// 第三阶段 3A 已补齐历史缺键并清空例外列表。
const KNOWN_PHASE3_MISSING_CALLS = new Set();

function extractJsonTopLevelKeys(rawText) {
  const keys = [];
  const duplicates = [];
  const seen = new Set();
  // 扫描顶层 JSON 字符串键（支持转义引号，不依赖 JSON.parse 去重）
  let depth = 0;
  let inString = false;
  let escaped = false;
  let current = "";
  let stringStartDepth = -1;
  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    if (inString) {
      if (escaped) {
        current += ch;
        escaped = false;
      } else if (ch === "\\") {
        current += ch;
        escaped = true;
      } else if (ch === '"') {
        inString = false;
        if (stringStartDepth === 1) {
          // 查看后续首个非空白字符是否为 ':'
          let j = i + 1;
          while (j < rawText.length && /\s/.test(rawText[j])) j++;
          if (rawText[j] === ":") {
            let decoded;
            try {
              decoded = JSON.parse(`"${current}"`);
            } catch {
              decoded = current;
            }
            if (seen.has(decoded)) {
              duplicates.push(decoded);
            }
            seen.add(decoded);
            keys.push(decoded);
          }
        }
        current = "";
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      current = "";
      stringStartDepth = depth;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
    }
  }
  return { keys, duplicates };
}

function placeholderCounts(text) {
  const counts = {};
  for (const m of String(text).matchAll(/\{(\d+|[a-zA-Z_][\w]*)\}/g)) {
    const token = m[0];
    counts[token] = (counts[token] || 0) + 1;
  }
  return counts;
}

function sameCounts(a, b) {
  const aKeys = Object.keys(a).sort();
  const bKeys = Object.keys(b).sort();
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((k, i) => k === bKeys[i] && a[k] === b[k]);
}

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function loadUiMetadata(rootDir, errors) {
  const constantsPath = path.join(rootDir, "src/shared/constants.js");
  const uiLangPath = path.join(rootDir, "src/shared/ui-language.js");
  if (!fs.existsSync(constantsPath)) {
    errors.push(`[缺失文件] ${constantsPath}`);
    return null;
  }
  if (!fs.existsSync(uiLangPath)) {
    errors.push(`[缺失文件] ${uiLangPath}`);
    return null;
  }
  const sb = {
    globalThis: null,
    document: { documentElement: { lang: "" }, head: {}, body: {} },
    chrome: { storage: { onChanged: { addListener() {} }, local: { get: async () => ({}) } } }
  };
  sb.globalThis = sb;
  vm.runInNewContext(fs.readFileSync(constantsPath, "utf8"), sb);
  const uiSrc = fs.readFileSync(uiLangPath, "utf8");
  const instrumented = uiSrc.replace(
    "YTT.UILanguage = Object.freeze({",
    "YTT.__I18N_META = { legacyAliases, SEMANTIC_FALLBACKS }; YTT.UILanguage = Object.freeze({"
  );
  vm.runInNewContext(instrumented, sb);
  return {
    languages: Object.keys(sb.YTT.Constants.UI_LANGUAGES || {}),
    legacyAliases: sb.YTT.__I18N_META?.legacyAliases || {},
    semanticFallbacks: sb.YTT.__I18N_META?.SEMANTIC_FALLBACKS || {}
  };
}

function checkI18n(rootDir = path.resolve(__dirname, "..")) {
  const errors = [];
  const warnings = [];
  const stats = {
    languages: 0,
    keys: 0,
    htmlBindings: 0,
    jsCalls: 0
  };

  const meta = loadUiMetadata(rootDir, errors);
  if (!meta) {
    return { ok: false, errors, warnings, stats };
  }
  const { languages, legacyAliases, semanticFallbacks } = meta;
  stats.languages = languages.length;

  // 1. 检查 manifest.json 与 release.py 的资源登记一致性
  const manifestPath = path.join(rootDir, "manifest.json");
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const webAccessible = (manifest.web_accessible_resources || []).flatMap((r) => r.resources || []);
    for (const lang of languages) {
      const rel = `src/locales/${lang}.json`;
      if (!webAccessible.includes(rel)) {
        errors.push(`[Manifest 登记缺失] manifest.json web_accessible_resources 缺少 ${rel}`);
      }
    }
  }
  const releasePath = path.join(rootDir, "scripts/release.py");
  if (fs.existsSync(releasePath)) {
    const releaseSrc = fs.readFileSync(releasePath, "utf8");
    if (!/PACKAGE_ROOTS\s*=.*"src"/.test(releaseSrc)) {
      errors.push(`[发布打包遗漏] scripts/release.py PACKAGE_ROOTS 未包含 "src"`);
    }
  }

  // 2. 检查 src/locales/*.json 资源文件完整性、重复键、命名规范、空译文与占位符
  const localesDir = path.join(rootDir, "src/locales");
  if (!fs.existsSync(localesDir)) {
    errors.push("[资源目录缺失] 缺少 src/locales 目录");
    return { ok: false, errors, warnings, stats };
  }
  const existingJson = fs
    .readdirSync(localesDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""));
  for (const code of existingJson) {
    if (!languages.includes(code)) {
      errors.push(`[未注册语言文件] src/locales/${code}.json 未在 UI_LANGUAGES 中登记`);
    }
  }

  const bundles = {};
  for (const lang of languages) {
    const rel = `src/locales/${lang}.json`;
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) {
      errors.push(`[缺失语言资源] ${rel} 不存在`);
      continue;
    }
    const raw = fs.readFileSync(abs, "utf8");
    const { duplicates } = extractJsonTopLevelKeys(raw);
    for (const dup of duplicates) {
      errors.push(`[重复 Key] ${rel}: 重复定义 "${dup}"`);
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      errors.push(`[JSON 格式错误] ${rel}: ${err.message}`);
      continue;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      errors.push(`[JSON 结构错误] ${rel}: 根节点必须为对象`);
      continue;
    }
    bundles[lang] = parsed;
  }

  const baseLocale = bundles["zh-CN"] ? "zh-CN" : Object.keys(bundles)[0];
  const canonicalKeys = baseLocale ? new Set(Object.keys(bundles[baseLocale])) : new Set();
  stats.keys = canonicalKeys.size;

  for (const key of canonicalKeys) {
    if (!SEMANTIC_KEY_RE.test(key)) {
      errors.push(`[非法语义 Key] src/locales/${baseLocale}.json: "${key}" 不符合语义 Key 命名规范`);
    }
  }

  for (const [lang, bundle] of Object.entries(bundles)) {
    const rel = `src/locales/${lang}.json`;
    const keys = new Set(Object.keys(bundle));
    for (const key of canonicalKeys) {
      if (!keys.has(key)) {
        errors.push(`[缺失词条] ${rel}: 缺少 "${key}"`);
      }
    }
    for (const key of keys) {
      if (!canonicalKeys.has(key)) {
        errors.push(`[多余词条] ${rel}: 多余 "${key}"`);
      }
      if (!SEMANTIC_KEY_RE.test(key)) {
        errors.push(`[非法语义 Key] ${rel}: "${key}" 不符合语义 Key 命名规范`);
      }
      const val = bundle[key];
      if (typeof val !== "string" || !val.trim()) {
        errors.push(`[空译文] ${rel}: "${key}" 译文为空或仅含空白`);
      } else if (baseLocale && Object.hasOwn(bundles[baseLocale], key)) {
        const basePh = placeholderCounts(bundles[baseLocale][key]);
        const curPh = placeholderCounts(val);
        if (!sameCounts(basePh, curPh)) {
          errors.push(
            `[占位符不一致] ${rel}: "${key}" 占位符 ${JSON.stringify(curPh)} 与基准 ${JSON.stringify(basePh)} 不一致`
          );
        }
      }
    }
  }

  // 3. 检查 legacyAliases 与 SEMANTIC_FALLBACKS 有效性
  for (const [oldKey, targetKey] of Object.entries(legacyAliases)) {
    if (oldKey === targetKey || Object.hasOwn(legacyAliases, targetKey)) {
      errors.push(`[循环兼容映射] src/shared/ui-language.js: "${oldKey}" -> "${targetKey}"`);
    }
    if (!canonicalKeys.has(targetKey)) {
      errors.push(
        `[无效兼容映射] src/shared/ui-language.js: "${oldKey}" -> "${targetKey}" 目标不存在`
      );
    }
  }
  for (const fallbackKey of Object.keys(semanticFallbacks)) {
    if (!canonicalKeys.has(fallbackKey)) {
      errors.push(
        `[无效内置回退 Key] src/shared/ui-language.js: SEMANTIC_FALLBACKS["${fallbackKey}"] 不存在`
      );
    }
  }

  // 4. 检查 HTML 显式 data-i18n* 绑定
  const htmlFiles = walkFiles(path.join(rootDir, "src"), [".html"]);
  for (const abs of htmlFiles) {
    const rel = path.relative(rootDir, abs).replace(/\\/g, "/");
    const lines = fs.readFileSync(abs, "utf8").split("\n");
    for (let i = 0; i < lines.length; i++) {
      for (const m of lines[i].matchAll(
        /data-i18n(?:-(?:title|aria-label|placeholder))?="([^"]+)"/g
      )) {
        const key = m[1].trim();
        stats.htmlBindings++;
        if (!canonicalKeys.has(key) && !Object.hasOwn(legacyAliases, key)) {
          errors.push(`[HTML 未定义 Key] ${rel}:${i + 1}: "${key}"`);
        }
      }
    }
  }

  // 5. 检查 JS 中可静态确定的国际化调用
  const jsFiles = walkFiles(path.join(rootDir, "src"), [".js"]).filter(
    (f) => !f.endsWith("ui-language.js")
  );
  const callPatterns = [
    /UILanguage\.text\(\s*"((?:[^"\\]|\\.)+)"/g,
    /UILanguage\.textFor\(\s*[^,]+,\s*"((?:[^"\\]|\\.)+)"/g,
    /\blocale\.text\(\s*"((?:[^"\\]|\\.)+)"/g,
    /\blocale\.textFor\(\s*[^,]+,\s*"((?:[^"\\]|\\.)+)"/g,
    /(?:^|[^\w.$])(?:t|label|uiText)\(\s*"((?:[^"\\]|\\.)+)"/g
  ];
  const ternaryCallPatterns = [
    /(?:UILanguage|locale)\.text\(\s*(?:[^;()]|\([^;()]*\))*?\?\s*"((?:[^"\\]|\\.)+)"\s*:\s*"((?:[^"\\]|\\.)+)"\s*(?:,|\))/g,
    /(?:UILanguage|locale)\.textFor\(\s*[^,;()]+,\s*(?:[^;()]|\([^;()]*\))*?\?\s*"((?:[^"\\]|\\.)+)"\s*:\s*"((?:[^"\\]|\\.)+)"\s*(?:,|\))/g,
    /(?:^|[^\w.$])(?:t|label|uiText)\(\s*(?:[^;()]|\([^;()]*\))*?\?\s*"((?:[^"\\]|\\.)+)"\s*:\s*"((?:[^"\\]|\\.)+)"\s*(?:,|\))/gm
  ];
  function validateJsKey(rel, lineNumber, rawKey) {
    let key;
    try {
      key = JSON.parse(`"${rawKey}"`);
    } catch {
      return;
    }
    stats.jsCalls++;
    if (canonicalKeys.has(key) || Object.hasOwn(legacyAliases, key)) {
      return;
    }
    const knownId = `${rel}:${key}`;
    if (KNOWN_PHASE3_MISSING_CALLS.has(knownId)) {
      warnings.push(`[待第三阶段补齐] ${rel}:${lineNumber}: "${key}"`);
    } else {
      errors.push(`[JS 未定义 Key] ${rel}:${lineNumber}: "${key}"`);
    }
  }
  for (const abs of jsFiles) {
    const rel = path.relative(rootDir, abs).replace(/\\/g, "/");
    const src = fs.readFileSync(abs, "utf8");
    if (!src.includes("UILanguage")) continue;
    const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (b) => b.replace(/[^\n]/g, " "));
    const stripped = noBlock.replace(/(^|[^:\\])\/\/.*$/gm, "$1");
    const lines = noBlock.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].replace(/(^|[^:\\])\/\/.*$/, "$1");
      for (const re of callPatterns) {
        for (const m of line.matchAll(re)) {
          validateJsKey(rel, i + 1, m[1]);
        }
      }
    }
    for (const re of ternaryCallPatterns) {
      for (const m of stripped.matchAll(re)) {
        const lineNumber = stripped.slice(0, m.index).split("\n").length;
        validateJsKey(rel, lineNumber, m[1]);
        validateJsKey(rel, lineNumber, m[2]);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings, stats };
}

if (require.main === module) {
  const result = checkI18n();
  if (result.warnings.length) {
    console.log("国际化待处理警告（不阻断，第三阶段处理）：");
    for (const w of result.warnings) {
      console.log("  - " + w);
    }
  }
  if (!result.ok) {
    console.error("国际化检查失败：");
    for (const e of result.errors) {
      console.error("  - " + e);
    }
    process.exit(1);
  }
  console.log(
    `国际化检查通过：${result.stats.languages} 种语言，${result.stats.keys} 个语义 Key，${result.stats.htmlBindings} 处 HTML 显式绑定，${result.stats.jsCalls} 处静态 JS 调用，${result.warnings.length} 项待处理警告。`
  );
}

module.exports = { checkI18n, extractJsonTopLevelKeys };
