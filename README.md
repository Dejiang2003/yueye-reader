# 阅页 · 新闻全文提取器

> 把半截文章，变成一张干净的报纸。

**阅页（Yueye）** 是一个 Manifest V3 浏览器扩展，面向《经济学人》《南华早报》等英文新闻网站的读者：它只读取**当前页面已经加载到浏览器里的内容**，把正文从弹窗、遮罩、渐隐和复杂排版中提取出来，在本地重新排成清爽的阅读视图，并把每次识别成功的文章自动保存到**本地知识库**，也可以直接展开页面上的软付费墙遮罩。

> **版权与授权声明**：本项目采用严格的非商业许可，**禁止任何形式的商业使用**，并**禁止任何未获授权的项目访问或使用本项目**，也禁止将本项目用于访问未获授权的网站、系统或项目。完整条款见 [LICENSE](LICENSE) 与 [LEGAL.md](LEGAL.md)。

![阅页阅读视图（纸张主题）](docs/screenshots/reader-paper.png)

## 功能特性

- **一键阅读视图**：点击工具栏图标 →「阅读视图」，在新标签页打开干净的排版，只保留标题、导语、作者、日期、正文、必要的图片与图表。
- **本地知识库（自动保存）**：每次识别出文章（阅读视图、复制正文、右键菜单、展开页面后的提示条）都会自动保存到本地知识库（`chrome.storage.local`）。同一链接再次提取会更新原条目，不会重复堆积；刷新页面或重启浏览器后仍可直接打开历史文章，无需回到原页面重新识别。
- **历史文章入口**：弹窗中有「历史文章」入口，显示已保存篇数，点开后可在弹窗内搜索并选择任意历史文章直接进入阅读视图；即使当前页面不支持提取（如 `chrome://`、扩展页面）也能使用。
- **知识库管理页**：独立的知识库管理页面支持全文搜索、按站点 / 标签 / 收藏筛选、多种排序、收藏、标签与个人笔记、批量收藏 / 取消收藏 / 添加标签 / 导出 / 删除、单篇删除、清空知识库、导出与导入 JSON 备份、清理失效数据，以及本地存储用量显示。
- **全部内置站点均使用专属识别**：32 个内置新闻站点都各自拥有针对性提取器（专属结构化数据解析、专属 DOM 正文容器清理或专属多容器合并），直接按该媒体的页面结构只提取正文，**不再使用统一提取引擎**，也不会回退到 JSON-LD、页面内嵌数据、通用 DOM 评分或页面摘要兜底；页面缺少对应专属正文结构时会明确提示未定位到正文，而不是把导航、推荐、推广等杂项当成正文。统一提取引擎仅保留给未知网站与用户自定义规则站点；完整清单见 [docs/source-extraction.md](docs/source-extraction.md)。
- **展开页面正文（软付费墙）**：隐藏付费墙弹窗与遮罩，解除滚动锁定，恢复被 `max-height`、渐隐、模糊或 `hidden` 截断的正文；页面底部会出现提示条，可一键进入阅读视图。
- **内置 32 个站点规则**：经济学人、南华早报、纽约时报、金融时报、华尔街日报、彭博社、卫报、BBC、路透社、美联社、CNBC、华盛顿邮报、大西洋月刊、日经、TechCrunch、纽约客、法新社（英文版）、CGTN、中国日报（英文）、环球时报（英文）、半岛电视台（英文版）、基督教科学箴言报、福克斯新闻（Fox News），以及加拿大（CBC 新闻、环球邮报、国家邮报、多伦多星报）、澳大利亚（ABC 新闻、悉尼先驱晨报、时代报、澳大利亚人报）与英国天空新闻；其余网站自动使用通用识别引擎。设置页点击任意内置站点可跳转到对应新闻媒体主页；弹窗中也提供「内置站点」选择器，先按国家/地区（美国、英国、加拿大、澳大利亚、中国、中国香港、日本、法国、卡塔尔）筛选，再选择对应的新闻平台（每项前带对应站点的本地小图标），选中即可直接打开其主页。
- **自定义站点规则**：在设置页用 `域名 | CSS 选择器` 为任意网站指定正文容器，自定义规则优先于内置规则。
- **阅读体验**：纸张 / 护眼 / 夜间三种主题（墨青纸张、暖棕护眼、夜间暖金），16–26px 字号调节，窄 / 标准 / 宽 / 超宽四档版心宽度（默认标准版心约 1080px，宽约 1260px，超宽约 1500px，窄约 800px，正文行宽约 708–1406px），首段首字下沉，阅读进度条，约 1–2 分钟读完的轻量排版。
- **10 种阅读字体切换**：阅读视图支持 Calibri、Georgia、Helvetica、Times New Roman、Arial、Cambria、Verdana、Tahoma、Trebuchet MS、Palatino 共 10 种字体，标题与正文同步生效；阅读页顶栏下拉框选择或按 `F` 键循环切换，设置页网格可选并实时预览，默认 Georgia。每种字体都附带中文回退（微软雅黑 / 苹方 / 思源黑体等），均调用系统自带字体，无需联网加载。
- **显示 / 隐藏图片**：阅读页顶栏提供「有图 / 无图」开关（快捷键 `I`），设置页也有「显示图片」偏好，两处实时同步；关闭后隐藏封面图与全部正文配图，只保留纯文字排版，适合专注阅读或节省流量。
- **统一界面字体**：弹窗、设置页、知识库管理页与阅读器工具栏保持 Georgia + 微软雅黑的界面字体，中文回退微软雅黑，保证界面风格一致、阅读舒适。
- **实用工具**：复制 Markdown 全文、下载 `.md` 文件、导出 PDF 文件（阅读视图顶栏「PDF」或文末「导出 PDF」，快捷键 `P`）、打印 / 另存为 PDF、查看原文、阅读视图一键进入知识库、弹窗内复制纯文本、`Alt+Shift+E` 快捷键、右键菜单「用阅页提取本文正文」。
- **不完整内容提示**：页面带有付费墙特征且正文较短时，阅读视图会明确提示「正文可能不完整」，不会假装已经拿到全文。
- **完全本地、最小权限**：不申请任何 `host_permissions`，没有远程代码，不发起网络请求，不上传任何数据。

## 界面预览

| 弹窗（浅色） | 弹窗（深色） |
| --- | --- |
| ![弹窗浅色](docs/screenshots/popup-economist.png) | ![弹窗深色](docs/screenshots/popup-economist-dark.png) |

| 展开页面正文（软付费墙） | 提示条一键进入阅读视图 |
| --- | --- |
| ![展开页面](docs/screenshots/unlock-page.png) | ![展开成功](docs/screenshots/popup-unlock-success.png) |

| 护眼主题 | 夜间主题 |
| --- | --- |
| ![护眼主题](docs/screenshots/reader-sepia.png) | ![夜间主题](docs/screenshots/reader-night.png) |

| 硬付费墙：只拿到导语时明确提示 | 设置页（浅色） |
| --- | --- |
| ![阅读提示](docs/screenshots/reader-warning.png) | ![设置页](docs/screenshots/options-light.png) |

| 弹窗历史文章入口 | 弹窗内选择历史文章 |
| --- | --- |
| ![弹窗历史入口](docs/screenshots/popup-kb-entry.png) | ![弹窗历史列表](docs/screenshots/popup-kb-list.png) |

| 知识库管理页（浅色） | 知识库管理页（深色） |
| --- | --- |
| ![知识库浅色](docs/screenshots/library-light.png) | ![知识库深色](docs/screenshots/library-dark.png) |

设置页深色模式见 [docs/screenshots/options-dark.png](docs/screenshots/options-dark.png)。

## 安装

1. 打开 Edge（`edge://extensions`）或 Chrome（`chrome://extensions`）。
2. 打开右上角 / 左侧的 **开发人员模式**（Developer mode）。
3. 点击 **加载解压缩的扩展**（Load unpacked），选择本项目文件夹 `yueye-reader`。
4. 建议把「阅页」固定到浏览器工具栏，方便随时点击。

首次安装后无需任何配置。打开一篇《经济学人》或《南华早报》文章，点击工具栏中的「阅页」图标即可使用。

## 使用方法

### 弹窗

在新闻文章页面点击「阅页」图标（或按 `Alt+Shift+E`）：

- **阅读视图**：提取当前页面正文，在新标签页打开阅读视图，并自动保存到本地知识库。页面上有付费墙遮罩也不影响提取，因为正文只要已经随页面下发就会被读取。
- **展开页面正文**：直接在原页面隐藏弹窗 / 遮罩、解除滚动锁定、展开被截断或隐藏的正文，并在页面底部显示提示条：
  - 点击「打开阅读视图」可直接进入阅读视图（同样会自动保存到知识库）；
  - 点击 `×` 关闭提示条（20 秒后也会自动消失）。
- **复制正文**：把提取到的正文以纯文本复制到剪贴板，并提示字数和是否可能不完整；复制成功后文章也会自动存入知识库。
- **内置站点主页**：「内置站点」一行先选择国家，再选择该国的新闻平台；每个平台选项前带有该站点的本地小图标，选中任意平台即可直接在新标签页打开对应新闻媒体的主页；当前页面不支持提取时同样可用。
- **历史文章**：点击「历史文章」查看知识库中已保存的文章（带数量角标），在弹窗内搜索标题、作者、站点或标签，点击任意一篇即可在阅读视图中打开，也可以点星标收藏；右上角「管理 →」或底部「打开知识库管理」进入完整的知识库管理页。当前页面不支持提取时，这个入口依然可用。

### 知识库管理

在弹窗历史文章视图点击「管理 →」，在阅读视图顶栏点击「知识库」，或在设置页右上角点击「知识库 →」，都会打开知识库管理页面（`library/library.html`）：

- **概览**：文章数、收藏数、来源站点数、累计阅读时长，以及本地存储用量进度条。
- **搜索与筛选**：搜索支持标题、作者、站点、标签、笔记、摘要以及**正文全文**；可按站点、标签筛选，只看收藏，并支持最近保存 / 最早保存 / 最近更新 / 标题 A–Z / 阅读时长排序。
- **整理**：每篇文章可收藏、编辑标签与个人笔记、查看原文、打开阅读视图或删除；勾选多篇后可批量收藏、取消收藏、添加标签、导出所选或删除所选。
- **备份与维护**：导出全部 / 所选文章为 JSON 备份；导入备份会按链接合并（新增或更新）并恢复收藏、标签、笔记与首次保存时间；「清空知识库」会删除全部文章（操作前会确认）；「清理无效数据」会移除孤立的正文缓存与失效索引。
- **存储位置**：所有文章保存在 `chrome.storage.local`（仅本机浏览器），浏览器重启后仍然保留；数据变更会在弹窗、阅读视图与知识库管理页之间实时同步。

### 右键菜单

在文章页面任意位置右键 → **用阅页提取本文正文**，直接打开阅读视图；如果页面没有足够的正文，会在页面底部给出提示。

### 阅读视图

- 顶栏：切换主题（`T`）、减小 / 增大字号（`-` / `+`）、切换版心宽度（`W`，在窄 / 标准 / 宽 / 超宽之间循环）、切换阅读字体（下拉选择或按 `F` 键在 10 种字体间循环）、切换显示 / 隐藏图片（点击「有图 / 无图」或按 `I` 键）、复制 Markdown、下载 `.md`、导出 PDF（快捷键 `P`）、打印 / 另存为 PDF、打开原文、打开知识库。
- **导出 PDF**：点击顶栏「PDF」或文末「导出 PDF」直接下载 `.pdf` 文件（文件名与标题对应）。PDF 由扩展在本地按 A4 分页排版生成（2 倍分辨率页面，含标题、导语、作者、日期、正文、小标题、引用、列表、图片、页码与原文链接），不依赖网络、第三方库或额外权限；跟随当前阅读字体与「显示图片」设置，主题固定为白底打印样式。为完整还原中文与排版，页面以高清图像形式写入 PDF（文字不可选中）；因跨域限制无法读取的正文图片会自动跳过并在提示中说明。
- 文末：显示提取方式（如「站点专属规则」或「页面内嵌数据」）、字数与阅读时长、知识库保存状态（已保存在本地知识库及保存时间 / 是否收藏），以及复制、下载、导出 PDF、查看原文按钮。
- 文章优先从本地知识库加载（地址栏参数为知识库条目 ID）；知识库中没有时才回退到临时会话缓存。因此刷新阅读视图或重启浏览器后，同一篇文章仍可直接打开。
- 右下角：回到顶部按钮；页面顶部有阅读进度条。
- 主题、字号、版心宽度、阅读字体与「显示图片」偏好保存在 `chrome.storage.sync`，可在设置页调整，下次打开文章自动应用。

### 设置页

点击弹窗右上角的齿轮，或 `edge://extensions` → 阅页 → 扩展选项：

1. **阅读偏好**：主题、正文字号、版心宽度、阅读字体（10 种字体可选并实时预览）、是否显示图片（与阅读页的「有图 / 无图」开关实时同步）；右侧实时预览会立即反映更改。
2. **自定义站点规则**：为内置规则未覆盖或已改版的站点指定正文容器。
3. **内置站点规则**：查看全部内置站点与域名；点击任意站点会在新标签页打开对应新闻媒体的主页。
4. 点击底部「保存设置」（或 `Ctrl/Cmd + S`）生效；「恢复默认」会同时清空自定义规则。

## 它是如何工作的

扩展不绕过登录、不伪造请求、不访问付费墙服务器，只做三件本地的事情：

### 1. 正文提取（`content/extract.js`）

提取流程按站点是否内置分成两条完全独立的路径：

- **32 个内置站点**：只运行该站点的专属提取器（`STRUCTURED_EXTRACTORS` / `DOM_COMBINERS`），直接解析该媒体的内嵌数据或专属 DOM 正文容器，并清理该媒体特有的视频、广告、推荐、新闻邮件、作者简介、导语卡片、行情芯片等非正文模块。**内置站点不再进入统一提取引擎**，专属提取器没有定位到正文时直接返回「未定位到正文」，不会回退到 JSON-LD、内嵌数据自动扫描、通用 DOM 或摘要兜底。
- **未知网站与用户自定义规则站点**：继续使用统一提取引擎，按可靠性依次收集候选正文，再按长度、段落数、链接密度与来源权重选出最佳结果：

| 顺序 | 来源 | 说明 |
| --- | --- | --- |
| 1 | JSON-LD | 读取 `schema.org` 的 `Article` / `NewsArticle` / `BlogPosting` 等节点中的 `articleBody`，支持 HTML 片段；用 `DOMParser` 解析，不执行其中的脚本。（金融时报等内置站点只在自己的专属提取器中按专属规则读取 JSON-LD。） |
| 2 | 页面内嵌数据 | 解析 `__NEXT_DATA__`、`application/json` 脚本、`window.__INITIAL_STATE__` / `__PRELOADED_STATE__` / `window.APOLLO_STATE` 等赋值，以及 Next.js App Router 的 `self.__next_f.push(...)` flight 数据；递归寻找 `articleBody`、`body`、`content`、`paragraphs` 等正文字段，支持字符串、数组与富文本节点。 |
| 3 | 站点选择器 | 未知/自定义站点使用规则中的 CSS 选择器；用户自定义规则优先。 |
| 4 | 通用正文识别 | 从 `article`、`[itemprop="articleBody"]`、`main` 和常见正文类名中挑选候选容器，遍历段落、标题、列表、引用、图片与图注，过滤导航、推广、推荐、广告、分享、评论等噪声，按文本密度与链接密度评分。 |
| 5 | 页面摘要兜底 | 前四项都失败时使用 `meta description`，但不会当作可用全文，而是提示提取失败或不完整。 |

内置站点的专属提取规则（31 个结构化解析 / 专属容器清理 + 1 个专属 DOM 合并）详见 [docs/source-extraction.md](docs/source-extraction.md)。

同时提取标题、导语、作者、发布日期、栏目、站点名、封面图与规范链接（`og:*`、`meta`、JSON-LD 与 DOM 回退）。

**付费墙的三种形态（说人话版）**

付费墙并不只有「遮一下」和「不给」两种。按正文到底有没有下发到浏览器、以什么形式下发，可以分为三类：

| 类型 | 说人话 | 浏览器里实际拿到什么 | 已实测站点 | 阅页怎么处理 |
| --- | --- | --- | --- | --- |
| 软付费墙（前端遮挡） | 全文已经塞到你手里，只是用遮罩、渐隐或滚动锁只让你看前几段 | 完整正文就在 DOM 或 `__NEXT_DATA__` 等内嵌数据里 | 彭博社：DOM 只渲染前两段，但 `__NEXT_DATA__.story.body` 里是完整正文 AST；南华早报等 | 直接解析内嵌数据 / DOM 还原全文，不登录也能拿全文；「展开页面正文」可在原页面还原 |
| 服务器端截断（注册墙 / 硬墙） | 出版社只把开头几段寄给你，后面的根本没寄 | DOM 与内嵌数据都只有首段或试读；服务器按登录 / 订阅状态决定下发多少 | 经济学人：未登录时 `walled: true`（`walled-regwall`），`content.body` 与 DOM 都只有第一段 + 注册墙；金融时报：未登录只返回 `Subscribe to read` 页面；华盛顿邮报旧版 Arc XP：`restricted` 试读 + `subscribe-cta`；澳大利亚人报：未登录跳转订阅页；南华早报 SCMP Plus：服务器仅下发占位内容 | 干净提取已下发内容，并明确提示「服务器只下发首段」或「正文可能不完整」；登录 / 订阅后服务器下发全文即可完整提取 |
| 加密付费墙 | 全文随页面一起发来了，但锁在密码箱里，钥匙只给订阅用户 | 明文只有题图 + 开头一两段试读；全文在 `encryptedDataHash` 等密文字段里，只有订阅用户的前端能用账号密钥解密 | 华尔街日报：未订阅时 `snippet` 只有试读，付费全文为 `encryptedDataHash` 密文；登录 / 解锁后页面才把完整正文渲染进 DOM | **绝不读取密文字段**（避免把 base64 密文当正文输出乱码），只解析试读块；若登录 / 解锁后页面已把全文渲染进 DOM，则回退读取 DOM 正文并跳过行情芯片等噪声 |

三个已实测平台的直观对比：

- **彭博社**：全文已经在页面内嵌数据里，只是前台不显示 → 不登录也能还原全文。
- **经济学人**：服务器未登录时只下发第一段，页面里根本没有其余正文 → 未登录只能拿到首段并看到明确提示，登录 / 订阅后才能提取全文。
- **华尔街日报**：全文以密文形式下发，明文只有试读 → 未订阅只能拿到试读并看到明确提示；扩展不会去碰密文，登录后页面渲染出完整正文即可提取全文。

> 一句话总结：**软墙是「给了但遮住」，服务器端截断是「压根没给」，加密墙是「给了但锁着」**。阅页只读取浏览器里已经拿到的内容，不联网解密、不伪造登录态，也不会把密文当正文。

**未登录 / 未订阅时完全无法获取完整正文的媒体（32 个内置站点巡检）**

以下按「未登录且未订阅时，浏览器实际拿到的 HTML、DOM 与内嵌数据里是否已经包含完整正文」逐一检查全部 32 个内置站点。只针对各媒体的付费 / 受限文章；同一媒体也可能有不设墙的免费文章。扩展只读取当前页面已下发的内容，不联网、不伪造登录态、不读取加密密文，因此下列媒体的受限文章在未登录 / 未订阅时无法还原全文：

| 媒体 | 墙类型 | 原因（浏览器里实际拿到什么） | 阅页在未登录 / 未订阅时的表现 |
| --- | --- | --- | --- |
| 经济学人 The Economist | 注册墙 + 服务器端截断（硬墙） | 未登录时 `__NEXT_DATA__.props.pageProps.content.body` 只有第一段（`walled: true`、`walled-regwall`），DOM 也只有首段与注册墙；其余正文从未下发到浏览器 | 只提取首段，明确提示「服务器只下发首段」；登录 / 订阅后可提取全文 |
| 金融时报 Financial Times | 注册 / 订阅墙（直接返回 paywall 页面） | 未登录访问受限文章返回 `Subscribe to read` 页面，只有标题、导语与注册引导；页面没有正文 DOM，JSON-LD 也缺少 `articleBody`，服务器未下发正文 | 只能提取到极短的提示文案并给出付费墙提示；注册或订阅后才能读全文 |
| 华尔街日报 The Wall Street Journal | 加密付费墙（硬墙） | 未订阅时 `snippet` 只有题图 + 开头一两段试读；付费全文以 `encryptedDataHash` 密文下发，只有订阅用户前端能用账号密钥解密 | 只解析试读并提示内容不完整；**绝不读取密文**；页面缺少 `__NEXT_DATA__` / 字段变化时仍从 WSJ 专属 DOM 正文提取；订阅后页面渲染全文 / DOM 时回退提取 |
| 华盛顿邮报 The Washington Post | 服务器端试读截断（Arc XP `restricted` + `subscribe-cta`）+ 注册 / 订阅遮罩 | 未订阅的旧版 Arc XP 页面中 `globalContent.content_elements` 只有题图、开头一两段试读和 `subscribe-cta`，其余正文未下发；若文章命中新版 Astro 模板且服务端已渲染完整 DOM，则按页面实际内容提取（视文章而定，不保证所有文章） | 受限文章只提取试读并提示内容不完整；登录 / 订阅后或已渲染全文的新版页面可提取全文 |
| 澳大利亚人报 The Australian | 硬墙 + 未登录跳转订阅页 | 未登录访问付费文章会被重定向到 `/subscribe/news/1/?dest=…` 订阅页，原文章 HTML / 正文未下发，页面只有订阅套餐与价格 | 识别订阅跳转页并提示「当前页面不含文章正文」；登录 / 订阅后从 `#story-primary` 提取全文 |
| 南华早报 SCMP（仅 SCMP Plus 文章） | 服务器端硬墙（占位内容） | 普通 SCMP 付费文章属于软墙：`__NEXT_DATA__.payload.article.body` 仍包含全文，扩展可以还原；只有 SCMP Plus 文章服务器仅下发占位 / 试读内容，未登录无法还原 | 普通文章可提取全文；SCMP Plus 文章只能提取已下发片段并提示内容不完整 |

> 其余内置站点的巡检结论（未登录状态仍可读到完整正文，因此不列入上表）：
> - **本身不设付费墙 / 免费阅读**：卫报、BBC、美联社、法新社、TechCrunch、CGTN、中国日报、环球时报、半岛电视台、CBC、ABC 新闻（澳大利亚）、天空新闻（英国）、福克斯新闻（Fox News）等。
> - **带付费墙 / 计量墙 / 前端遮挡或注册墙弹窗，但完整正文仍随页面下发，扩展可以还原**：彭博社（`__NEXT_DATA__.story.body`）、纽约时报（`__preloadedData` 的 `sprinkledBody`）、路透社（页面有注册墙弹窗与 `restricted` 标记，但 DOM 正文节点仍保留全文）、大西洋月刊（urql 缓存中的 `article.content`）、纽约客（`__PRELOADED_STATE__` 的 `transformed.article.body`）、南华早报普通文章（`__NEXT_DATA__.payload.article.body`）、日经亚洲（`pageProps.data.body` 仍保留全文）、环球邮报（`Fusion.globalContent`）、基督教科学箴言报（`data-field="body"` 容器保留全文）、悉尼先驱晨报 / 时代报（`window.APOLLO_STATE` 的 `body.blocks`）、CNBC（DOM 中用 CSS 做计量预览，正文节点仍在页面里）、多伦多星报（DOM 的 `#article-body` 仍包含全文）等。
> - **前端 / 计量限制导致部分文章可能只剩试读**：国家邮报（Postmedia）等站点会在页面里用 `pmd-paywall-trimmed-marker` 等标记限制显示，部分文章或访问状态只有试读片段；专属提取器会优先读取页面内隐藏的 `.pmd-paywall-full-text` 全文，若全文确实未下发则只提取试读并明确提示「当前页面仅包含试读片段」，不会把截断残句当成正文。

### 2. 展开页面（`content/unlock.js`）

- 隐藏付费墙 / 订阅弹窗、背景遮罩与页面底部固定订阅条（按类名、ID、角色与层叠上下文判断，保护长正文容器不被误伤）。
- 解除 `html` / `body` 的 `overflow: hidden`、`position: fixed`、锁定类名等滚动锁定。
- 恢复正文容器及其外层的高度、`overflow`、透明度、模糊、遮罩与隐藏属性；展开正文中被 `hidden` / `display:none` 藏起来的段落；隐藏正文中的渐隐层与订阅提示块。
- 通过 Shadow DOM 注入样式隔离的底部提示条。

### 3. 本地知识库（`lib/kb.js`、`library/`）

- **自动保存**：后台 Service Worker 在每次成功识别（`OPEN_READER`、右键菜单、提示条）时调用 `kbStore.save(article)`，写入 `chrome.storage.local`；弹窗「复制正文」通过 `SAVE_TO_KB` 消息保存。`ok === false` 或没有正文的结果不会入库。
- **存储结构**：`kbIndex` 保存元数据数组（标题、站点、作者、摘要、字数、保存时间、收藏、标签、笔记、阅读次数等，按最近保存 / 更新排序）；`kbArticle:<id>` 保存清洗后的完整文章（与提取结果同构，阅读视图可直接渲染）。保存时会清洗字段与链接，只保留 `http/https` 图片地址，未知字段会被丢弃。
- **去重更新**：以规范化后的链接作为去重键（优先 `canonicalUrl`，去掉锚点与 `utm_*`、`fbclid`、`gclid` 等跟踪参数），同一篇文章再次保存会复用原 ID、保留收藏 / 标签 / 笔记 / 阅读次数与首次保存时间，并移到列表最前；没有链接时退回「标题 + 域名」。
- **配额与维护**：`chrome.storage.local` 默认配额约 10 MB，写入超出配额时会提示清理或导出备份；管理页展示用量进度，并提供导出 / 导入 JSON 备份、清理孤立正文与失效索引等维护能力。
- **安全渲染**：知识库管理页与弹窗列表全部使用 `textContent` 与 DOM API 构建界面，不使用 `innerHTML`。

### 4. 阅读视图（`reader/`）

- 优先从本地知识库（`chrome.storage.local` 的 `kbArticle:<id>`）读取文章，没有指定 ID 时默认打开知识库最近保存的一篇；只有知识库未命中时才回退到 `chrome.storage.session` 临时缓存（兼容旧链接与知识库写入失败的情况）。
- 打开知识库文章时会增加阅读次数并记录最近阅读时间。
- 所有文本都通过 `textContent` 写入 DOM，不使用 `innerHTML` 渲染文章内容，避免页面内容注入脚本。
- 图片地址只允许 `http/https`，加载失败时自动隐藏对应图片块。

## 自定义站点规则

在设置页「自定义站点规则」中，每行一条：

```text
# 以 # 或 // 开头的行为注释
example.com | .article-body, .post-content
news.example.org => [data-qa="ArticleBody"]
https://www.example.net/news ｜ .story__content
```

- 分隔符支持 `|`、`｜` 或 `=>`；域名会自动去掉协议、路径与 `www.`，并匹配其子域名。
- 一个域名可以写多条规则；同一域名的规则按从上到下顺序匹配。**自定义规则优先于内置规则**。
- 选择器可用英文逗号分隔多个，括号与引号内的逗号不会被拆开（如 `:is(.a, .b)`）。
- 保存前会校验格式与选择器语法；有错误时会阻止保存并指出行号。
- 域名支持国际化域名（会转换为 punycode，与浏览器地址栏一致）。

**如何找到正文容器的 CSS 选择器？**

1. 在文章页右键正文段落 →「检查」打开开发者工具。
2. 在 Elements 面板向上找包住整篇文章的容器，通常有 `article-body`、`content` 之类的类名或 `data-*` 属性。
3. 右键该元素 → Copy → Copy selector，取其中稳定、简短的一段（例如 `.article-body`）填入规则。
4. 保存后回到文章页重新点击「阅读视图」。

## 支持站点

内置规则（`lib/sites.js`）：

| 站点 | 域名 | 站点 | 域名 |
| --- | --- | --- | --- |
| 经济学人 The Economist | `economist.com` | 南华早报 SCMP | `scmp.com` |
| 纽约时报 NYT | `nytimes.com` | 金融时报 FT | `ft.com` |
| 华尔街日报 WSJ | `wsj.com` | 彭博社 Bloomberg | `bloomberg.com` |
| 卫报 The Guardian | `theguardian.com` | BBC | `bbc.com` / `bbc.co.uk` |
| 路透社 Reuters | `reuters.com` | 美联社 AP News | `apnews.com` |
| CNBC | `cnbc.com` | 华盛顿邮报 | `washingtonpost.com` |
| 大西洋月刊 The Atlantic | `theatlantic.com` | 日经 Nikkei Asia | `asia.nikkei.com` / `nikkei.com` |
| TechCrunch | `techcrunch.com` | 纽约客 The New Yorker | `newyorker.com` |
| 法新社（英文版）AFP | `afp.com` | CGTN | `cgtn.com` |
| 中国日报 China Daily | `chinadaily.com.cn` | 环球时报 Global Times | `globaltimes.cn` |
| 半岛电视台（英文版）Al Jazeera English | `aljazeera.com` | 基督教科学箴言报 The Christian Science Monitor | `csmonitor.com` |
| 加拿大广播公司 CBC News | `cbc.ca` | 环球邮报 The Globe and Mail | `theglobeandmail.com` |
| 国家邮报 National Post | `nationalpost.com` | 多伦多星报 Toronto Star | `thestar.com` |
| 澳大利亚广播公司 ABC News | `abc.net.au` | 悉尼先驱晨报 The Sydney Morning Herald | `smh.com.au` |
| 时代报 The Age | `theage.com.au` | 澳大利亚人报 The Australian | `theaustralian.com.au` |
| 福克斯新闻 Fox News | `foxnews.com` | 英国天空新闻 Sky News | `news.sky.com` |

没有内置规则的网站会自动使用通用识别引擎，通常无需配置。32 个内置站点全部使用各自的专属提取器，**不进入统一提取引擎**：专属提取器找不到对应正文结构时会直接提示未定位到正文，不会把侧栏、推荐或推广内容当成正文。新闻网站会不断改版，若内置站点的页面结构发生变化，可在设置页添加自定义规则覆盖，或更新 `content/extract.js` 中对应的专属提取器。

各站点的特异性与对应提取方式（专属结构化解析 / 专属 DOM 清理 / 专属 DOM 合并）见 [docs/source-extraction.md](docs/source-extraction.md)。

> 实测说明：
> - 《南华早报》普通付费文章（页面用 Piano 遮罩限制阅读，但全文随页面 `__NEXT_DATA__` 下发）可以由阅页提取出完整正文（已用线上页面验证）。扩展只解析 `payload` 里的 `article.body`（段落、小标题、引用、列表与正文内图片），**不包含侧边栏、热门排行、相关推荐、广告位、PLUS 挂件和嵌入 iframe**；没有内嵌数据时，DOM 回退只读取 `ContentBody-ContentBodyContainer` 正文容器。SCMP Plus 属于硬付费墙，服务器只下发占位内容，扩展只能提示内容不完整。
> - 《经济学人》正文位于页面 `__NEXT_DATA__` 的 `content.body` 中（已用线上页面验证）：未登录且未订阅时服务器只下发第一段（`walled: true`，注册墙），页面 DOM 也只有这一段和注册墙，其余正文从未到达浏览器，扩展会干净地提取这一段并明确提示「服务器只下发首段」；登录或订阅后 `content.body` 为完整正文，按 `PARAGRAPH` / `CROSSHEAD` / `IMAGE` / `PULL_QUOTE` / `BLOCK_QUOTE` / `UNORDERED_LIST` / `ORDERED_LIST` / `INFOBOX`（嵌套 `components`）/ `BOOK_INFO` / `DIVIDER` 等真实块类型还原为段落、小标题、图片、引用、列表，行内 `textHtml` 中的 `<small>` / `<span>` 不会拆词；若页面的软墙变体在 DOM 中下发了完整正文，也会回退读取页面正文容器。
> - 《大西洋月刊》文章页是 Next.js + urql：完整正文保存在 `__NEXT_DATA__.props.pageProps.urqlState.<id>.data` 中，`data` 本身又是一段 JSON 字符串，解析后为 `article.content`（每块带 `__typename` / `innerHtml`，图片块带 `url`、`captionText`、`attributionText`）。页面加载后站点脚本会把可见 DOM 截断成前几段试读并叠加订阅条，但内嵌数据中的 `article.content` 仍是全文；扩展直接按块重建全文（段落、小标题、引用、列表、正文图片），并跳过空块、iframe 嵌入与相关链接块，不会把订阅墙文案、侧边栏或相关推荐混进阅读视图。若页面的 `article.content` 本身只有极短内容（服务器未下发全文），扩展仍会提取已下发的部分。
> - 《华盛顿邮报》目前有两种页面模板：旧版文章（2026 年及以前）是 Arc XP Next.js，未订阅时 `globalContent.restricted === true`，`content_elements` 只含题图、开头一两段试读和 `subscribe-cta`，扩展提取试读并明确提示仅下发试读内容；新版文章（Astro / Offwhite，无 `__NEXT_DATA__`）正文已完整渲染在 DOM 的 `[data-article-body]` 中，按 `[data-article-content]` 块解析段落、小标题、图片、引用、列表，并排除「What others are reading」预览、作者简介与页头署名。
> - 《纽约客》加载数秒后，站点脚本会把 DOM 里的 `.body__inner-container` 裁剪成只剩试读段，但 `window.__PRELOADED_STATE__.transformed.article.body` 仍保留全文（含 dropcap 包裹的首段、正文图片、引用与列表）。扩展直接从 `<script>` 原文解析该状态（不依赖隔离环境访问页面的 `window`），按元组节点重建全文并跳过 `ad`、`cm-unit`、newsletter、`cneinterlude`、`externallink` 等挂件；标题、导语、署名、日期、栏目与头图取自 `headerProps`。缺少内嵌状态时回退到合并多个 `.body__inner-container`。
> - 《TechCrunch》正文位于 `.entry-content`（WordPress 区块 HTML）。扩展只解析该正文根节点并跳过广告位、JW 视频推广、newsletter 与分享挂件；TC+ 分析页面外层混入的 Topics 标签、联盟营销声明、作者简介 / 头像及「Latest in …」推荐列表不会进入正文，也不会盖过正文容器。
> - 《基督教科学箴言报》正文位于 `div[data-field="body"]`。扩展只取该容器，并把带 `trinity-skip-it` 类名的 `[data-view="embed"][data-type="image"]` 图片组件（含 `picture`、credit 与 caption）转换为正常图片块保留；`editorComment`（「Why we wrote this」）、`aside.injection` 推荐列表、inbody newsletter 表单、登录 / 订阅提示、megawhy 促销、广告位，以及容器外的摘要、Play Pause、署名日期、NEXT UP 列表、Explore 音频与订阅推广都会被过滤。
> - 澳大利亚四站：ABC News 只按 `__NEXT_DATA__.props.pageProps.document.loaders.articledetail.text` 的嵌套描述树重建正文（导语、段落、文内小标题、引用、列表、图片与图注），跳过署名、Topic、发布时间、相关推荐卡片、newsletter 挂件与视频；SMH 与 The Age 从内联脚本 `window.APOLLO_STATE` 的 `ArticleAsset` / `FeatureArticleAsset` 读取 `body.blocks`（直播博客按 `Post.dates.published` 顺序合并 `LiveArticleAsset` 的各条更新），跳过相关文章卡片、嵌入挂件、文末 newsletter 推广与 `Read more` 相关阅读列表；The Australian 只克隆 News DNA 模板的 `#story-primary` 正文容器并清理 `#story-metadata` / 推荐 / 广告 / 播放器 / newsletter 等挂件；未登录访问其付费文章会跳转 `/subscribe/news/1/?dest=…` 订阅页，此时明确提示当前页面不含正文，不会再把订阅套餐当成文章正文。
> - 其余来源同样全部使用各自专属的提取器，按页面结构分类处理（详见 [docs/source-extraction.md](docs/source-extraction.md)）：
>   - **专属结构化解析 / 专属 DOM 清理**：纽约时报 `__preloadedData` 的 `sprinkledBody` 内容块、BBC `__INITIAL_DATA__` 双重编码 JSON、日经亚洲 `__NEXT_DATA__.pageProps.data.body`、华盛顿邮报（旧版 Arc XP `globalContent.content_elements` 与新版 `[data-article-body]` / `[data-article-content]` 正文块）/ 环球邮报 Arc XP `globalContent.content_elements`、彭博社 `__NEXT_DATA__.pageProps.story.body` 文档 AST、华尔街日报 `__NEXT_DATA__.pageProps.articleData` + `snippet` 正文块、金融时报 JSON-LD `articleBody`、纽约客 `__PRELOADED_STATE__` 的 `transformed.article.body`、TechCrunch `.entry-content`、基督教科学箴言报 `data-field="body"`、ABC 澳大利亚 `articledetail.text` 描述树、SMH / The Age `APOLLO_STATE` 正文块、澳大利亚人报 `#story-primary`、Fox News `.article-body`；卫报 `.article-body-commercial-selector`、路透社 `[data-testid="ArticleBody"]`、美联社 `.RichTextStoryBody`、CNBC `.ArticleBody-articleBody`、法新社 `.afp-story-page__body`、CGTN `#cmsMainContent`、中国日报 `#Content`（及直播更新列表）、环球时报 `.article_content`、CBC `.story`、国家邮报 `.article-content__content-group` / `.pmd-paywall-full-text`、多伦多星报 `#article-body`、天空新闻 `.sdc-article-body`；
>   - **专属 DOM 合并**：半岛电视台合并多个 `.wysiwyg` 正文块，避免只取单个容器漏掉段落；纽约客保留合并多个 `.body__inner-container` 作为内嵌状态缺失时的回退；
>   - **统一提取引擎仅用于非内置站点**：未知网站和用户自定义规则站点继续使用「JSON-LD → 页面内嵌数据 → 站点选择器 → 通用 DOM 评分 → 摘要兜底」；内置站点不再回退到这些通用路径，缺少专属正文容器时明确提示未定位到正文。
>   - **华尔街日报**：正文块优先位于 `__NEXT_DATA__.pageProps.snippet` / `articleData.flattenedBody`（`paragraph` / `hed` / `list` / `blockquote` / `image` / `inset` 等，行内节点通过 `text` 与 `content` / `nested` 组合）。若页面没有 `__NEXT_DATA__`、`pageProps` / `articleData` / `snippet` 字段缺失、或站点改版导致 `p[data-type="paragraph"]` 不再存在，专属提取器仍会直接解析 WSJ 专属 DOM 正文（`p[data-type="paragraph"]` 或 `[data-testid="article-body"]` / `[itemprop="articleBody"]` / `article#article-contents` 等），并跳过视频/音频组件的 `figcaption`（不把视频说明当正文）、股票行情芯片、广告、推荐、付费墙与文末 Dow Jones 版权哈希；仅当页面确实没有任何 WSJ 正文结构时才提示未定位到正文。付费全文以 `encryptedDataHash` 密文下发（只有订阅用户的前端能用账号密钥解密）；扩展**绝不读取密文**，避免整段 base64 乱码进入正文，未订阅时解析「题图 + 开头一两段」试读并明确提示仅下发试读内容。经济学人、金融时报、华盛顿邮报（旧版 Arc 模板）、澳大利亚人报、SCMP Plus 等未登录 / 未订阅时拿不到完整正文；扩展不联网解密，只提取已下发内容并如实提示「正文可能不完整」。

## 权限与隐私

`manifest.json` 只申请以下权限，**没有 `host_permissions`、没有后台内容脚本、没有远程代码**：

| 权限 | 用途 |
| --- | --- |
| `activeTab` | 仅在你点击扩展图标、使用快捷键或右键菜单时，临时访问当前标签页的 URL 并注入提取脚本。 |
| `scripting` | 在用户触发后，把提取 / 展开脚本注入当前页面。 |
| `storage` | `storage.sync` 保存阅读偏好与自定义规则；`storage.local` 持久保存本地知识库；`storage.session` 保留最近提取文章的临时兜底缓存。 |
| `contextMenus` | 提供右键菜单「用阅页提取本文正文」。 |
| `clipboardWrite` | 把正文或 Markdown 写入剪贴板。 |

- 不收集、不上传、不统计任何数据；所有解析、知识库保存、备份导出导入都在本地浏览器内完成。
- 提取脚本只读取页面 DOM 与内嵌数据，不执行页面脚本，也不向任何服务器发送请求。
- 仅在 `http` / `https` 页面可用；`chrome://`、`edge://`、扩展商店、本地文件与 PDF 阅读器页面会被禁用并说明原因。

## 项目结构

```text
yueye-reader/
├── manifest.json               # Manifest V3 配置（最小权限）
├── background.js               # Service Worker：自动保存知识库、打开阅读视图、右键菜单
├── lib/
│   ├── sites.js                # 站点规则、自定义规则解析、默认设置（经典脚本）
│   ├── format.js               # Markdown / 纯文本 / 日期 / 文件名格式化
│   ├── pdf.js                  # 本地 PDF 导出：A4 分页排版、Canvas 渲染与 PDF 组装
│   └── kb.js                   # 本地知识库：清洗、去重、索引、检索、导入导出、维护
├── content/
│   ├── extract.js              # 正文提取引擎
│   └── unlock.js               # 展开页面正文（软付费墙）与提示条
├── popup/                      # 工具栏弹窗（含历史文章入口与选择视图）
├── reader/                     # 阅读视图（优先读取知识库，三种主题、排版控制、复制/下载/导出 PDF/打印）
├── library/                    # 知识库管理页（搜索筛选、收藏标签笔记、批量操作、备份维护）
├── options/                    # 设置页（偏好、实时预览、自定义规则）
├── icons/                      # SVG 与 16/32/48/128 PNG 图标；sites/ 为内置站点本地小图标
├── scripts/
│   ├── generate-icons.mjs      # 用无头浏览器把 SVG 渲染成 PNG 图标
│   └── generate-fixture-photo.mjs  # 生成测试用文章配图
├── tests/
│   ├── fixtures.mjs            # 模拟真实站点结构的测试页面夹具
│   ├── unit.test.mjs           # 共享库、格式化、安全与项目完整性测试
│   ├── e2e.mjs                 # 无头 Edge/Chrome 端到端测试（含截图）
│   └── assets/                 # 测试配图与本地 HTTPS 证书
├── docs/
│   ├── source-extraction.md    # 32 个内置来源的页面结构与提取策略说明
│   └── screenshots/            # 文档截图
```

## 开发与测试

环境要求：Node.js 22+、本机安装 Edge 或 Chrome（可用环境变量 `EDGE_PATH` / `CHROME_PATH` 指定路径）。

```bash
# 单元测试：规则解析、格式化、权限与安全静态检查
npm test

# 端到端测试：启动无头浏览器 + 本地 HTTPS 测试站点，覆盖全部核心流程
npm run test:e2e

# 重新生成图标 / 测试配图（需要本机 Edge 或 Chrome）
npm run build:icons
npm run build:photo
```

端到端测试覆盖：

- 提取引擎：经济学人风格软付费墙、南华早报风格 `__NEXT_DATA__`、JSON-LD（含不执行内嵌脚本）、纯 DOM（过滤推广 / 推荐 / 广告、提取 `display:none` 正文）、Next.js flight、硬付费墙警告、无正文页面、自定义规则。
- 真实弹窗流程：打开弹窗 → 提取 → 阅读视图；切换主题 / 字号、复制 Markdown、下载 `.md`、导出 PDF、滚动进度、快捷键；展开页面 → 提示条 → 阅读视图；复制纯文本；硬付费墙提示；不支持页面。
- 本地知识库：每次识别自动保存与同链接去重更新；清空会话缓存后从知识库打开阅读视图、刷新页面恢复；阅读视图 / 设置页进入知识库；管理页概览与存储用量、正文全文搜索、站点 / 标签 / 收藏筛选、排序、收藏、标签与笔记、批量收藏 / 加标签 / 删除、单篇删除、导出备份、清空、导入恢复、清理孤立正文与失效索引；弹窗历史文章数量、搜索、收藏与直接打开；不支持页面上历史文章入口可用。
- 设置页：实时预览、规则校验（错误行阻止保存）、保存与持久化、设置对阅读视图生效、恢复默认。
- 运行期无未捕获异常、无 `console.error`。

> 说明：无头自动化无法真正点击浏览器工具栏按钮，因此拿不到 `activeTab` 临时授权。`tests/e2e.mjs` 会在临时目录复制一份扩展，仅在其测试用 `manifest.json` 中额外加入 `tabs` 与 `<all_urls>` 权限来模拟已授权的页面访问；扩展源码、界面与正式 `manifest.json` 完全不变（正式清单的最小权限由单元测试锁定）。

测试输出（截图与下载文件）位于 `tests/.artifacts/`（已加入 `.gitignore`）；文档截图位于 `docs/screenshots/`。

## 已知限制

- **硬付费墙无法凭空补全**：如果服务器没有把正文发给浏览器，本工具无法获取剩余内容，只会显示已下发的部分并提示可能不完整。
- 站点改版可能导致内置选择器失效；通用引擎、JSON-LD 与内嵌数据解析通常仍可兜底，也可以用自定义规则精确指定。
- 阅读视图保留段落、标题、引用、列表、图片与图注，但会丢弃行内超链接、加粗 / 斜体等行内样式，换取干净统一的排版。
- 图片由原站 CDN 直接加载；部分站点可能限制外链图片或需要登录，此时图片加载失败会自动隐藏，不影响文字阅读。
- 浏览器内部页面、扩展商店、本地文件、PDF 阅读器以及带严格 CSP 的特殊页面可能无法注入脚本。
- 知识库保存在本地 `chrome.storage.local`，默认配额约 10 MB，可容纳数百篇纯文字文章；空间不足时请导出备份后清理旧文章。知识库不会随浏览器账号同步。
- 设置通过 `chrome.storage.sync` 同步，需要浏览器已登录同步账号；未登录时仅保存在本机。

## 使用声明

本项目仅供个人学习、研究与阅读排版体验改进使用。请遵守目标网站的服务条款、版权声明与所在地区法律法规，不要将提取到的内容用于转载、传播或商业用途。如果你喜欢某家媒体的报道，请订阅并支持它——好的新闻需要有人为之付费。

本项目采用**严格的非商业许可**：**禁止任何形式的商业使用**，**禁止任何未获授权的项目访问或使用本项目**，也禁止将本项目用于访问未获授权的网站、系统或项目。完整授权条款见 [LICENSE](LICENSE) 与 [LEGAL.md](LEGAL.md)。

---

## 许可证与法律声明

本项目由 Dejiang2003 创作并享有全部著作权（© 2026-2027 Dejiang2003，保留所有权利），采用**严格的非商业许可**，并附有单独的法律声明：

- **禁止商用**：未经版权人事先书面授权，不得将本项目（含源代码、提取规则、阅读视图、本地知识库、图标、文档、截图及衍生作品）的全部或任何部分用于任何商业用途，包括出售、出租、付费分发、捆绑或嵌入商业产品/服务、广告变现、在企业经营活动中使用等；提取、展开、保存或导出的文章与图片内容亦不得用于转载、传播、出版或任何商业用途。
- **禁止访问未授权项目**：未经版权人事先书面授权，任何未授权项目（任何未获书面授权的个人、组织、产品、服务、平台或项目）不得以任何方式访问、使用、复制、修改、合并、发布或分发本项目；使用者也不得将本项目用于访问、抓取、绕过、干扰或攻击任何未经合法授权的网站、系统、账号、数据或其他项目。
- **唯一允许的用途**：仅限个人、非公开、非商业的本地阅读、学习、研究与技术评估，且须完整保留所有版权、许可与法律声明。任何超出该范围的用途均须事先取得版权人的书面授权。
- **免责声明**：本项目按“现状”提供，不附带任何明示或默示担保；文章、图片等提取内容的一切权利归原媒体、作者或其他权利人所有；因使用本项目产生的一切风险与责任由使用者自行承担。

完整条款以 [LICENSE](LICENSE) 为准，并请同时阅读 [LEGAL.md](LEGAL.md)（法律声明）。如需授权，请联系版权人：GitHub [@Dejiang2003](https://github.com/Dejiang2003) 或邮箱 zhangdejiang2021@163.com。
