"use strict";

const fs = require("node:fs");
const path = require("node:path");

const documents = ["AGENTS.md", "docs/PROJECT_MAP.md", "docs/CONTRACTS.md", "docs/STATUS.md"];
const businessDirectories = ["src/background", "src/content"];
const lookupDirectories = [
  ...businessDirectories,
  "src/shared",
  "src/injected",
  "src/panel",
  "src/settings",
  "tests"
];

// 只处理项目当前使用的简单 Markdown；保留空行以便诊断仍指向原行号。
function withoutFences(text) {
  let fence = null;
  return text
    .split("\n")
    .map((line) => {
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (!fence && marker) {
        fence = marker[1];
        return "";
      }
      if (fence) {
        if (
          marker &&
          marker[1][0] === fence[0] &&
          marker[1].length >= fence.length &&
          !marker[2].trim()
        ) {
          fence = null;
        }
        return "";
      }
      return line;
    })
    .join("\n");
}

function headingAnchors(text) {
  const anchors = new Set();
  for (const line of withoutFences(text).split("\n")) {
    const match = line.match(/^#{1,6}\s+(.+?)(?:\s+#+\s*)?$/);
    if (!match) {
      continue;
    }
    const base = match[1]
      .trim()
      .toLowerCase()
      .replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/[^\p{L}\p{N}\p{M}_\-\s]/gu, "")
      .replace(/\s/g, "-");
    let anchor = base;
    let suffix = 0;
    while (anchors.has(anchor)) {
      suffix += 1;
      anchor = `${base}-${suffix}`;
    }
    anchors.add(anchor);
  }
  return anchors;
}

function fileExists(filename) {
  try {
    return fs.statSync(filename).isFile();
  } catch {
    return false;
  }
}

function checkDocumentation(root) {
  const errors = [];
  const texts = new Map();
  const anchors = new Map();
  let links = 0;
  function report(document, line, message) {
    errors.push(`${document}:${line}: ${message}`);
  }

  function checkLink(document, line, raw) {
    if (/^(?:[a-z][\w+.-]*:|\/)/i.test(raw)) {
      return;
    }
    links += 1;
    let target;
    let fragment;
    try {
      const hash = raw.indexOf("#");
      const pathname = (hash < 0 ? raw : raw.slice(0, hash)).split("?")[0];
      target = pathname
        ? path.resolve(root, path.dirname(document), decodeURIComponent(pathname))
        : path.resolve(root, document);
      fragment = hash < 0 ? "" : decodeURIComponent(raw.slice(hash + 1));
    } catch {
      report(document, line, `链接编码无效：${raw}`);
      return;
    }
    if (!fileExists(target)) {
      report(document, line, `链接文件不存在：${raw}`);
    } else if (fragment && path.extname(target).toLowerCase() === ".md") {
      if (!anchors.has(target)) {
        anchors.set(target, headingAnchors(fs.readFileSync(target, "utf8")));
      }
      if (!anchors.get(target).has(fragment)) {
        report(document, line, `章节锚点不存在：${raw}`);
      }
    }
  }

  for (const document of documents) {
    if (!fileExists(path.join(root, document))) {
      report(document, 1, "文档不存在");
      continue;
    }
    const text = withoutFences(fs.readFileSync(path.join(root, document), "utf8"));
    texts.set(document, text);
    text.split("\n").forEach((line, index) => {
      const prose = line.replace(/`+[^`\n]*`+/g, "");
      const inline = /!?\[[^\]\n]*\]\((<[^>\n]+>|[^\s()]+)(?:\s+"[^"\n]*")?\)/g;
      const definition = /^ {0,3}\[[^\]\n]+\]:\s*(<[^>\n]+>|\S+)/g;
      for (const match of [...prose.matchAll(inline), ...prose.matchAll(definition)]) {
        checkLink(document, index + 1, match[1].replace(/^<|>$/g, ""));
      }
    });
  }

  const mapName = "docs/PROJECT_MAP.md";
  const map = texts.get(mapName) || "";
  const registered = new Set();
  let inTasks = false;
  let references = 0;
  map.split("\n").forEach((line, index) => {
    if (line.startsWith("## ")) {
      inTasks = line === "## 按任务查找";
    }
    for (const code of line.matchAll(/`([^`\n]+)`/g)) {
      const files = /(?<![\w./*?<>-])[\w./-]+\.(?:js|mjs|css|html|json|svg|py)(?![\w./*?<>-])/g;
      for (const match of code[1].matchAll(files)) {
        const name = match[0];
        references += 1;
        const candidates = name.includes("/")
          ? [name]
          : [name, ...lookupDirectories.map((directory) => `${directory}/${name}`)];
        const existing = candidates.filter((candidate) => fileExists(path.join(root, candidate)));
        if (!existing.length) {
          report(mapName, index + 1, `文件引用不存在：${name}`);
        }
        // 简写遇到同名文件时不猜测归属；须用完整路径或相对链接登记。
        if (inTasks && existing.length === 1) {
          registered.add(existing[0]);
        }
      }
    }
    if (inTasks) {
      const prose = line.replace(/`+[^`\n]*`+/g, "");
      for (const match of prose.matchAll(/\]\(([^\s()]+)\)/g)) {
        const filename = match[1].split("#")[0];
        registered.add(path.relative(root, path.resolve(root, "docs", filename)));
      }
    }
  });

  let modules = 0;
  for (const directory of businessDirectories) {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".js")) {
        continue;
      }
      modules += 1;
      const filename = `${directory}/${entry.name}`;
      if (!registered.has(filename)) {
        report(mapName, 1, `业务模块未在「按任务查找」登记：${filename}`);
      }
    }
  }
  return {
    errors,
    documents: texts.size,
    links,
    references,
    modules
  };
}

if (require.main === module) {
  try {
    const result = checkDocumentation(path.resolve(__dirname, ".."));
    if (result.errors.length) {
      console.error(result.errors.join("\n"));
      process.exitCode = 1;
    } else {
      console.log(
        `文档检查通过：${result.documents} 份文档，${result.links} 个本地链接，` +
          `${result.references} 处地图文件引用，${result.modules} 个直属业务 JS 模块登记。`
      );
      console.log("仅核验路径、简单 ATX 锚点及登记；不验证职责、接口语义或加载关系。");
    }
  } catch (error) {
    console.error(`文档检查失败：${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { checkDocumentation };
