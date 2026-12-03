# 图标来源

| 文件 | 来源及修改 |
| --- | --- |
| `player-translate.svg` | Google Material Symbols Outlined 的 **Translate**，24px 默认变体。路径从上游 960 单位坐标改为 24 单位，以白色填充。 |
| `../src/panel/panel.html` | 字幕翻译行的内嵌字形复用同一条 24px 路径，沿用面板配色。 |
| `translate_32dp_FFFFFF_FILL0_wght400_GRAD0_opsz40.svg` | 同一个 Google 符号的 40px 默认变体。按实际 SVG 路径和 40 单位视口核对，以白色填充。 |
| `icon.svg` | YTT 品牌图的矢量稿。字形路径与 24px 播放器图标相同，添加了红色圆角底和镂空字形。扩展运行引用四个 PNG，发布脚本随 `icons/` 一并收录此矢量稿。仓库未登记从 SVG 生成 PNG 的命令。 |
| `icon16.png`、`icon32.png`、`icon48.png`、`icon128.png` | 扩展实际使用的 YTT 品牌位图。初次公开前由项目所有者确认品牌图整体的分发权。 |

Google 字形及其衍生图形适用 [Apache License 2.0](Material-Symbols-APACHE-2.0.txt)。参见 [Google 字体说明](https://developers.google.com/fonts/docs/material_symbols)、[24px 原图](https://fonts.gstatic.com/s/i/short-term/release/materialsymbolsoutlined/translate/default/24px.svg)和 [40px 原图](https://fonts.gstatic.com/s/i/short-term/release/materialsymbolsoutlined/translate/default/40px.svg)。
