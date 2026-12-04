#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

const errors = [];
const warnings = [];

// 入口文件行数软预警阈值：首次校准时可调整为「当前实际行数 + 50」
const ENTRY_LINE_BUDGET = {
  "src/background/service-worker.js": 1100,
  "src/content/content.js": 470
};

// CONTRACTS.md 中明确保留的 YST 兼容标识白名单
const ALLOWED_YST_TOKENS = new Set([
  "ystCredentialMigrated",
  "ystDeepSeekBudget",
  "ystLogs",
  "yst-translation-cache",
  "ystTranslation",
  "YST_PAGE_BRIDGE",
  "YST_NATIVE_CAPTION_RESPONSE",
  "YST_SETTINGS_PANEL",
  "yst-toggle-settings-panel",
  "YST_NATIVE_CAPTION_CAPTURE_INSTALLED",
  "__ystCapturedCaptions",
  "data-yst-panel-debug",
  "YST_CHROME_BIN"
]);

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function walkJsFiles(relDir) {
  const absDir = path.join(ROOT, relDir);
  if (!fs.existsSync(absDir)) {
    return [];
  }
  const results = [];
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    const childRel = path.posix.join(relDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkJsFiles(childRel));
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      results.push(childRel);
    }
  }
  return results.sort();
}

function stripCommentsPreserveLines(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\r\n]/g, " "))
    .replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

function assertRelativeOrder(list, sequence, label) {
  let prevIndex = -1;
  let prevItem = null;
  for (const item of sequence) {
    const idx = list.indexOf(item);
    if (idx === -1) {
      errors.push(`[加载顺序] ${label} 缺少预期脚本：${item}`);
      continue;
    }
    if (idx <= prevIndex) {
      errors.push(`[加载顺序] ${label} 顺序错误：${item} 必须位于 ${prevItem} 之后`);
    }
    prevIndex = idx;
    prevItem = item;
  }
}

function checkManifestAndContentScripts() {
  const manifest = JSON.parse(readText("manifest.json"));
  const contentScripts = Array.isArray(manifest.content_scripts) ? manifest.content_scripts : [];

  const declaredAll = new Set();
  let mainIsolatedList = null;
  let chatIsolatedList = null;

  for (const entry of contentScripts) {
    const jsList = Array.isArray(entry.js) ? entry.js : [];
    for (const file of jsList) {
      declaredAll.add(file);
    }
    if (jsList.includes("src/content/content.js")) {
      mainIsolatedList = jsList;
    }
    if (jsList.includes("src/content/live-chat-translation.js")) {
      chatIsolatedList = jsList;
    }
  }

  const contentFiles = walkJsFiles("src/content");
  for (const file of contentFiles) {
    if (!declaredAll.has(file)) {
      errors.push(`[Manifest 遗漏] ${file} 未在 manifest.json content_scripts 中声明`);
    }
  }

  if (!mainIsolatedList) {
    errors.push("[Manifest 结构] 未找到包含 src/content/content.js 的 content_scripts 分组");
  } else {
    assertRelativeOrder(
      mainIsolatedList,
      [
        "src/shared/subtitle-appearance.js",
        "src/shared/constants.js",
        "src/shared/messages.js",
        "src/shared/utils.js",
        "src/shared/logger.js"
      ],
      "manifest 普通页 shared 脚本"
    );
    assertRelativeOrder(
      mainIsolatedList,
      [
        "src/content/subtitle-position.js",
        "src/content/subtitle-overlay.js",
        "src/content/subtitle-exporter.js",
        "src/content/translation-controller.js",
        "src/content/subtitle-session.js",
        "src/content/content.js"
      ],
      "manifest 普通页字幕核心链"
    );
    assertRelativeOrder(
      mainIsolatedList,
      ["src/content/player-panel-host.js", "src/content/content.js"],
      "manifest 普通页面板宿主"
    );
    assertRelativeOrder(
      mainIsolatedList,
      ["src/content/draft-composer.js", "src/content/comment-composer-translation.js"],
      "manifest 评论草稿依赖"
    );
    assertRelativeOrder(
      mainIsolatedList,
      [
        "src/content/title-detector.js",
        "src/content/video-title-translation.js",
        "src/content/watch-description-diagnostics.js",
        "src/content/video-description-translation.js",
        "src/content/page-translation-button.js"
      ],
      "manifest 标题、简介与悬浮按钮链"
    );
  }

  if (!chatIsolatedList) {
    errors.push(
      "[Manifest 结构] 未找到包含 src/content/live-chat-translation.js 的 content_scripts 分组"
    );
  } else {
    assertRelativeOrder(
      chatIsolatedList,
      [
        "src/shared/constants.js",
        "src/shared/messages.js",
        "src/shared/utils.js",
        "src/content/draft-composer.js",
        "src/content/local-translator.js",
        "src/content/live-chat-translation.js",
        "src/content/live-chat-receiver-translation.js"
      ],
      "manifest 直播聊天分支"
    );
  }
}

function checkWorkerImports() {
  const workerSource = stripCommentsPreserveLines(readText("src/background/service-worker.js"));
  const imported = [];
  const callRegex = /importScripts\s*\(([\s\S]*?)\)/g;
  let callMatch = callRegex.exec(workerSource);

  while (callMatch !== null) {
    const argsText = callMatch[1];
    const strRegex = /["']([^"']+)["']/g;
    let strMatch = strRegex.exec(argsText);
    while (strMatch !== null) {
      const rawPath = strMatch[1];
      const normalized = rawPath.startsWith("/")
        ? path.posix.normalize(rawPath.slice(1))
        : path.posix.normalize(path.posix.join("src/background", rawPath));
      imported.push(normalized);
      strMatch = strRegex.exec(argsText);
    }
    callMatch = callRegex.exec(workerSource);
  }

  const importedSet = new Set(imported);
  const bgFiles = walkJsFiles("src/background");
  for (const file of bgFiles) {
    if (file === "src/background/service-worker.js") {
      continue;
    }
    if (!importedSet.has(file)) {
      errors.push(`[Worker 遗漏] ${file} 未在 service-worker.js 的 importScripts 中加载`);
    }
  }

  assertRelativeOrder(
    imported,
    [
      "src/shared/subtitle-appearance.js",
      "src/shared/constants.js",
      "src/shared/messages.js",
      "src/shared/utils.js",
      "src/shared/logger.js",
      "src/background/translation-cache.js",
      "src/background/subtitle-cache.js",
      "src/background/deepseek.js"
    ],
    "Worker importScripts 关键顺序"
  );
}

function checkSubdirectoryDocRegistration() {
  const mapText = readText("docs/PROJECT_MAP.md");
  const targets = [...walkJsFiles("src/background"), ...walkJsFiles("src/content")];

  for (const file of targets) {
    const parts = file.split("/");
    // 仅检查子目录文件（depth > 3）；直属文件已由 scripts/check-docs.js 检查
    if (parts.length > 3 && !mapText.includes(file)) {
      errors.push(`[地图漏登] 子目录模块 ${file} 未在 docs/PROJECT_MAP.md 中登记完整路径`);
    }
  }
}

function checkSecurityAndDependencyBoundaries() {
  const pageFiles = [...walkJsFiles("src/content"), ...walkJsFiles("src/injected")];

  for (const file of pageFiles) {
    const raw = readText(file);
    const codeOnly = stripCommentsPreserveLines(raw);

    if (/\bchrome\.storage\b/.test(codeOnly)) {
      errors.push(`[安全红线] ${file} 禁止直接访问 chrome.storage，请走受控 Worker 消息`);
    }
    if (/api\.deepseek\.com/.test(codeOnly)) {
      errors.push(`[安全红线] ${file} 禁止直接引用 DeepSeek API 端点`);
    }
    if (file.startsWith("src/injected/") && /\bchrome\.(runtime|tabs|storage)\b/.test(codeOnly)) {
      errors.push(`[World 隔离] MAIN world 脚本 ${file} 禁止调用扩展特权 API`);
    }
  }

  const idbCode = stripCommentsPreserveLines(readText("src/background/translation-cache.js"));
  if (/\b(SubtitleCache|fetchDeepSeek|apiAttempt)\b/.test(idbCode)) {
    errors.push("[依赖方向] translation-cache.js 禁止反向依赖 SubtitleCache 或模型请求层");
  }

  const subtitleCacheCode = stripCommentsPreserveLines(
    readText("src/background/subtitle-cache.js")
  );
  if (/\b(fetchDeepSeek|apiAttempt|requestComment)\b/.test(subtitleCacheCode)) {
    errors.push("[依赖方向] subtitle-cache.js 禁止调用模型请求层");
  }

  const coordinatorCode = stripCommentsPreserveLines(
    readText("src/background/shared-translation-requests.js")
  );
  if (/\b(BackgroundSettings|chrome\.storage|fetchDeepSeek)\b/.test(coordinatorCode)) {
    errors.push("[依赖方向] shared-translation-requests.js 禁止读取业务设置、存储或直接调用模型");
  }
}

function checkLegacyYstIdentifiers() {
  const allSrcFiles = [
    ...walkJsFiles("src/background"),
    ...walkJsFiles("src/content"),
    ...walkJsFiles("src/injected"),
    ...walkJsFiles("src/shared"),
    ...walkJsFiles("src/panel"),
    ...walkJsFiles("src/settings")
  ];

  const tokenRegex = /(?<![a-zA-Z])(?:__yst|data-yst|yst)[a-zA-Z0-9_-]*/gi;

  for (const file of allSrcFiles) {
    const lines = stripCommentsPreserveLines(readText(file)).split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      tokenRegex.lastIndex = 0;
      let match = tokenRegex.exec(line);
      while (match !== null) {
        const token = match[0];
        const prevChar = match.index > 0 ? line[match.index - 1] : "";
        const isPostPlaceholder = prevChar === "⟦" && /^YST\d*$/i.test(token);

        if (!isPostPlaceholder && !ALLOWED_YST_TOKENS.has(token)) {
          errors.push(
            `[命名泄漏] ${file}:${i + 1} 出现白名单外的旧标识 "${token}"（请改用 YTT/ytt- 或确认是否需登记到 CONTRACTS.md）`
          );
        }
        match = tokenRegex.exec(line);
      }
    }
  }
}

function checkEntryBloatWarnings() {
  for (const [file, maxLines] of Object.entries(ENTRY_LINE_BUDGET)) {
    if (!fs.existsSync(path.join(ROOT, file))) {
      continue;
    }
    const lineCount = readText(file).split(/\r?\n/).length;
    if (lineCount > maxLines) {
      warnings.push(
        `[入口膨胀预警] ${file} 当前 ${lineCount} 行（软阈值 ${maxLines} 行），请确认未向入口文件塞入独立业务逻辑`
      );
    }
  }
}

checkManifestAndContentScripts();
checkWorkerImports();
checkSubdirectoryDocRegistration();
checkSecurityAndDependencyBoundaries();
checkLegacyYstIdentifiers();
checkEntryBloatWarnings();

if (warnings.length > 0) {
  console.warn("架构预警（不阻断，但请人工核对）：");
  for (const w of warnings) {
    console.warn(`  - ${w}`);
  }
}

if (errors.length > 0) {
  console.error("架构红线检查失败：");
  for (const e of errors) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}

console.log("check-architecture: OK");
