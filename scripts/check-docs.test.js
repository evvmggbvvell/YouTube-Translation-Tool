"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { checkDocumentation } = require("./check-docs.js");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ytt-docs-check-"));
let passed = 0;

function write(filename, text = "") {
  const target = path.join(root, filename);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
}

function check(name, update, expected) {
  fs.rmSync(root, { recursive: true, force: true });
  write("AGENTS.md", "[合同](docs/CONTRACTS.md#中文接口-v1)\n");
  write("docs/CONTRACTS.md", "# 中文接口 `v1`\n# 中文接口 v1\n");
  write("docs/STATUS.md", "[重复标题](CONTRACTS.md#中文接口-v1-1)\n");
  write(
    "docs/PROJECT_MAP.md",
    "# 地图\n## 按任务查找\n`service-worker.js`、`feature.js`、`feature-tests.js`\n## 其他\n"
  );
  write("src/content/feature.js");
  write("src/background/service-worker.js");
  write("tests/feature-tests.js");
  update();
  const result = checkDocumentation(root);
  assert.deepEqual(result.errors.length === 0, !expected, `${name}: ${result.errors.join("; ")}`);
  if (expected) {
    assert(
      result.errors.some((error) => error.includes(expected)),
      name
    );
  }
  passed += 1;
}

try {
  check("有效中文、行内代码和重复标题", () => {});
  check("失效相对文件链接", () => write("AGENTS.md", "[丢失](docs/missing.md)"), "链接文件不存在");
  check(
    "失效章节锚点",
    () => write("AGENTS.md", "[丢失](docs/CONTRACTS.md#missing)"),
    "章节锚点不存在"
  );
  check(
    "失效测试简写",
    () => fs.rmSync(path.join(root, "tests/feature-tests.js")),
    "文件引用不存在"
  );
  check(
    "失效完整源码路径",
    () => fs.appendFileSync(path.join(root, "docs/PROJECT_MAP.md"), "`src/content/missing.js`"),
    "文件引用不存在"
  );
  check(
    "行内命令中的测试路径不能漏检",
    () => fs.appendFileSync(path.join(root, "docs/PROJECT_MAP.md"), "`node tests/missing.js`"),
    "文件引用不存在"
  );
  check("模板和通配符不当作文件", () =>
    fs.appendFileSync(
      path.join(root, "docs/PROJECT_MAP.md"),
      "`node tests/<文件名>.js`、`tests/*-tests.js`、`src/**/*.js`"
    )
  );
  check("新增模块漏登", () => write("src/content/new-feature.js"), "业务模块未在");
  check(
    "其他章节提及不等于功能登记",
    () => {
      write("src/content/new-feature.js");
      fs.appendFileSync(path.join(root, "docs/PROJECT_MAP.md"), "`new-feature.js`");
    },
    "业务模块未在"
  );
  check("同名模块不能靠简写猜测", () => write("src/background/feature.js"), "业务模块未在");
  check("同名模块可用完整路径或相对链接区分", () => {
    write("src/background/feature.js");
    const map = path.join(root, "docs/PROJECT_MAP.md");
    fs.writeFileSync(
      map,
      fs
        .readFileSync(map, "utf8")
        .replace("`feature.js`", "`src/content/feature.js`、[后台](../src/background/feature.js)")
    );
  });
  check("忽略代码围栏和行内代码的示例链接", () =>
    write(
      "AGENTS.md",
      "```md\n[示例](missing.md)\n```\n~~~md\n[示例](missing.md)\n~~~\n`[示例](missing.md)`"
    )
  );
  check("外链不访问", () =>
    write(
      "AGENTS.md",
      "[网络](https://invalid.example/missing#anchor)\n[邮件](mailto:nobody@example.invalid)"
    )
  );
  check(
    "相对链接定义也需校验",
    () => write("AGENTS.md", "[合同][ref]\n[ref]: docs/missing.md"),
    "链接文件不存在"
  );
  check("空格路径和百分号编码锚点", () => {
    write("docs/space name.md", "# 中文标题\n");
    write("AGENTS.md", `[空格](<docs/space name.md#${encodeURIComponent("中文标题")}>)`);
  });
  check("文档缺失不能通过", () => fs.rmSync(path.join(root, "docs/STATUS.md")), "文档不存在");
  console.log(`文档检查器回归通过：${passed} 组临时目录用例。`);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
