# 各来源正文提取策略

本文记录 `lib/sites.js` 中全部 32 个内置站点的页面结构调研结论与对应的正文提取方式。扩展只读取当前页面已经加载到浏览器里的 DOM 与内嵌数据，不发起网络请求，也不绕过登录或服务器端权限控制。

**全部 32 个内置站点都使用各自的专属提取器，不再使用统一提取引擎，也不会回退到 JSON-LD、页面内嵌数据自动扫描、通用 DOM 评分或页面摘要兜底。** 专属提取器没有定位到正文时直接返回「未定位到正文」提示，避免把导航、推荐、广告、导语卡片等非正文内容混入阅读视图。统一提取引擎只保留给未知网站和用户自定义规则站点。

## 分类总览

| 类别 | 数量 | 站点 | 处理方式 |
| --- | --- | --- | --- |
| 专属解析（专属结构化数据 / 专属 DOM 清理） | 31 | 经济学人、南华早报、大西洋月刊、纽约时报、BBC、日经亚洲、华盛顿邮报、环球邮报、彭博社、华尔街日报、金融时报、纽约客、TechCrunch、基督教科学箴言报、澳大利亚广播公司、悉尼先驱晨报、时代报、澳大利亚人报、福克斯新闻、卫报、路透社、美联社、CNBC、法新社、CGTN、中国日报、环球时报、CBC 新闻、国家邮报、多伦多星报、英国天空新闻 | 按站点专属数据路径或专属正文根节点重建正文块并清理该媒体特有的非正文模块（`content/extract.js` 的 `STRUCTURED_EXTRACTORS`） |
| 专属 DOM 合并 | 1 | 半岛电视台 | 按文档顺序合并多个正文容器（`DOM_COMBINERS`） |
| 统一提取引擎 | 0 个内置站点 | — | 仅用于未知网站和用户自定义规则站点：JSON-LD → 页面内嵌数据 → 站点选择器 → 通用 DOM 评分 → 摘要兜底 |

> 纽约客同时保留 DOM 合并（多个 `.body__inner-container`）作为内嵌状态缺失时的回退，因此计入专属解析类；半岛电视台只有专属 DOM 合并。

## 专属解析 / 专属 DOM 清理（31 个）

| 站点 | 数据位置 / 正文容器 | 正文结构 | 说明 |
| --- | --- | --- | --- |
| 经济学人 The Economist | `__NEXT_DATA__.props.pageProps.content.body`（或 `cp2Content.body`）；没有内嵌状态时只取 `[data-component="ArticleBody"]` 专属 DOM 容器 | `PARAGRAPH` / `CROSSHEAD` / `IMAGE` / `PULL_QUOTE` / `BLOCK_QUOTE` / `UNORDERED_LIST` / `ORDERED_LIST` / `INFOBOX.components` / `BOOK_INFO` / `DIVIDER` 等块数组（行内富文本在 `textHtml`） | 未登录且未订阅时 `walled: true`（注册墙），服务器只下发首段，页面 DOM 也只有这一段与注册墙，其余正文从未到达浏览器；扩展提取首段并明确提示「服务器只下发首段」，登录或订阅后 `content.body` 为全文。没有 `__NEXT_DATA__` 的页面只解析专属 `[data-component="ArticleBody"]` 正文容器并清理 newsletter / related / 分享等挂件，不进入通用引擎；若页面 DOM 中另有完整正文容器（部分软墙变体），则回退读取页面正文。 |
| 南华早报 SCMP | `__NEXT_DATA__.props.pageProps.payload` 中的 `article.body.json`；没有内嵌状态时只取 `[data-qa="ContentBody-ContentBodyContainer"]` 专属 DOM 容器 | Lexical 风格富文本节点；`body.text` 兜底 | 跳过 `inline-ad-slot`、`inline-plus-widget`、iframe 嵌入等挂件。DOM 回退只解析 `ContentBody-ContentBodyContainer` 正文容器，不读取右栏、热门文章或相关推荐。 |
| 大西洋月刊 The Atlantic | `__NEXT_DATA__.props.pageProps.urqlState.<id>.data`（本身是 JSON 字符串）→ `article.content` | `ArticleParagraphContent.innerHtml`、`tagName`；`__typename` 以 `Image` 结尾的图片块 | 页面 DOM 被站点脚本截断为试读段落，urql 缓存仍保留全文；跳过空块、iframe 与相关链接块。 |
| 纽约时报 The New York Times | `window.__preloadedData`（JS 对象字面量，容忍裸 `undefined`）→ `loaderData.data.article.sprinkledBody.content`（或 `initialData`） | `ParagraphBlock` / `HeadingNBlock` / `BlockquoteBlock` / `ListBlock` / `Image` / `GridBlock` 等 | 标题、导语、署名、日期与头图取自 `Header*Block`；跳过 `RelatedLinksBlock`、`EmailSignupBlock`、`Dropzone`、`BylineBlock` 等。Live blog（Apollo `initialState` 缓存）不在此专属路径，页面缺少对应正文结构时不会回退到统一引擎。 |
| BBC | `window.__INITIAL_DATA__`（双重编码的 JSON 字符串）→ `data["article?…"].data.content.model.blocks` | `text`（paragraph / unorderedList / orderedList）、`image`、`subheadline` | 标题取 `article.headline`（或 `metadata.seoHeadline`），署名取 `contributor`；跳过 `video`、`links`、`headline`、`topper` 等。 |
| 日经亚洲 Nikkei Asia | `__NEXT_DATA__.props.pageProps.data.body`（HTML 字符串） | HTML：段落、小标题、图片、引用、列表 | 同层读取 `headline` / `subhead` / `byline` / `primaryTag` / `image` / `fullCaption` / `datePublished`。 |
| 华盛顿邮报 The Washington Post | 旧版：`__NEXT_DATA__.props.pageProps.globalContent.content_elements`（Arc XP ANS）；新版（Astro / Offwhite，无 `__NEXT_DATA__`）：DOM 中 `[data-article-body]` 下的 `[data-article-content]` 正文块 | 旧版 `text` / `header` / `image` / `list` / `quote`；新版为标准 HTML 块（`p` / `h2` / `figure` / `blockquote` / `ul` 等） | 旧版未订阅时 `restricted: true` 且 `content_elements` 只含题图 + 开头一两段试读 + `subscribe-cta`，扩展标明仅试读并提示内容不完整，跳过 `interstitial_link`、`video` 等；新版正文已完整渲染在 DOM 中，只解析 `[data-article-body]` 内的 `[data-article-content]` 块，排除「What others are reading」预览、作者简介与页头署名等噪声。 |
| 环球邮报 The Globe and Mail | 内联脚本 `Fusion.globalContent.content_elements`（Arc XP ANS） | 同上（与华盛顿邮报共用 Arc XP 解析器） | 服务端 HTML 的 `article#content-gate` 正文会被 Zephr 在 hydration 时移除，因此直接读取页面内嵌的 `Fusion.globalContent`。 |
| 彭博社 Bloomberg | `__NEXT_DATA__.props.pageProps.story.body`（文档 AST） | `paragraph` / `heading` / `list` / `blockquote` / `media`（`photo`、`chart`）；行内 `text` / `link` / `entity` | 未订阅时 DOM 只渲染前两段并用占位骨架代替其余内容，内嵌数据中保留全文。按块重建正文并合并行内实体（如人名、股票、内链），跳过 `ad`、`inline-newsletter`、`inline-recirc`、相关阅读表（`tabularData`）与整段推荐卡片。 |
| 华尔街日报 The Wall Street Journal | 优先读取 `__NEXT_DATA__.props.pageProps.articleData` 与 `snippet` / `articleData.flattenedBody`；没有内嵌状态、字段缺失或页面改版时，回退到 WSJ 专属 DOM 正文（`p[data-type="paragraph"]` 或 `[data-testid="article-body"]` / `[itemprop="articleBody"]` / `article#article-contents` 等）；最后可用 WSJ JSON-LD `articleBody` 兜底 | `paragraph` / `hed` / `list` / `blockquote` / `image` / `inset`（`pullquote`、`richtext`）等正文块数组；行内节点通过 `text` 与 `content` / `nested` 组合 | 付费全文以 `encryptedDataHash` 密文下发（仅订阅用户前端可解密），扩展**绝不读取密文**，避免 base64 乱码进入正文。未订阅时 `snippet` 为「题图 + 开头一两段」试读并明确提示；页面没有 `__NEXT_DATA__` / `articleData` / `snippet` 或 DOM 改版时，仍由专属提取器直接解析 WSJ 正文 DOM（跳过视频/音频组件的 `figcaption`，不把视频说明当正文；过滤股票行情芯片、广告、推荐、付费墙、文末 Dow Jones 版权哈希）；仅当所有正文结构都不存在时才返回无正文提示。 |
| 金融时报 Financial Times | JSON-LD `NewsArticle.articleBody` | 段落以 `\n\n` 分隔，`[https://…]` 为正文图片标记 | 方括号图片标记转换为图片块；页面有完整 DOM 时也可由专属解析器读取 `article#article-body` / `.article__content-body` 正文容器。 |
| 纽约客 The New Yorker | 内联脚本 `window.__PRELOADED_STATE__`（从 `<script>` 原文解析）→ `transformed.article.body` | 嵌套元组数组：`["div", child1, child2, …]`，每个子节点为 `[tag, props?, …children]`，文本直接为字符串；支持 `p` / `h2`-`h6` / `blockquote` / `ul` / `ol` / `br` / `inline-embed`（dropcap、feature-large/small、group-2、image、cartoon） | 站点脚本会在加载数秒后把 DOM 中的 `.body__inner-container` 裁剪为只剩试读段，但内嵌状态仍保留全文（含被 `callout:dropcap` 包裹的首段）。解析器跳过 `ad`、`cm-unit`、`journey-inline-newsletter`、`inline-newsletter`、`cneinterlude`、`externallink` 等挂件；标题、导语、署名、日期、栏目与头图取自 `headerProps`。页面缺少内嵌状态时回退到专属 DOM 合并（多个 `.body__inner-container`）。 |
| TechCrunch | DOM `.entry-content`（`.wp-block-post-content` / `.article-content` 兜底） | WordPress 区块 HTML：`p` / `h2`-`h3` / `figure` / `ul` / `ol` / `blockquote` | 只解析 `.entry-content` 正文根节点，跳过广告位（`.ad-unit`）、JW 视频推广、newsletter、社交分享等挂件。TC+ 分析文章外层容器里还混有 Topics 标签、联盟营销声明、作者简介 / 头像与「Latest in …」推荐列表，直接信任正文容器可避免通用候选把这些内容并入正文或盖过正文。 |
| 基督教科学箴言报 CSMonitor | DOM `div[data-field="body"][data-field-type="ezxmltext"]` | HTML：`p` / `h2` / `ul` / `blockquote` / 图片嵌入组件 `[data-view="embed"][data-type="image"]`（`picture` + credit + caption） | 只取 `data-field="body"` 正文容器。图片组件虽带 `trinity-skip-it` 类名（音频朗读版本跳过它），仍先转换为带图注的 `<figure>` 保留；再移除 `editorComment`（「Why we wrote this」）、`aside.injection` Recommended、inbody newsletter 表单、登录 / 订阅提示、megawhy 促销、广告位与 `story-half`。容器外的摘要、Play Pause、署名日期、NEXT UP 列表、Explore 音频与订阅推广不进入正文。 |
| 澳大利亚广播公司 ABC News AU | `__NEXT_DATA__.props.pageProps.document.loaders.articledetail.text.descriptor`（嵌套描述树） | `{ type: 'tagname', key: 'p' / 'h1' / 'pullquote' / 'blockquote' / 'ul' / '@@standfirst' … }` 与 `{ type: 'text' }` 节点；`ImageProxy` 图片嵌入块 | 只按描述树重建正文：导语、段落、文内小标题、引用、列表、图片与图注（`caption` + `attribution` 署名）；跳过 `Article` 相关推荐卡片、`@@embedblock` 推荐列表 / newsletter 挂件与 `Video` 等嵌入。DOM 容器里的署名、Topic、发布时间、推荐卡片不进入正文；标题 / 简介 / 作者 / 发布时间 / 栏目从 `articledetail` 元数据覆盖。 |
| 悉尼先驱晨报 SMH | 内联脚本 `window.APOLLO_STATE` 中的 `ArticleAsset` / `FeatureArticleAsset` → `body.blocks`；直播博客为 `LiveArticleAsset` + 多条 `Post` | `MARKUP`（HTML 段落 / 小标题 / 列表，`<x-placeholder>` 占位符还原为文本）、`IMAGE`（`caption` / `credit` / `mediaId`） | 只解析 `body.blocks`：跳过 `ASSET` 相关文章卡片、`IFRAME` / `VIDEO` / `YOU_TUBE` / `TWITTER` 等嵌入；过滤文末 newsletter 订阅推广、`Read more` 相关阅读标题及其后列表；图片按 `mediaId` 匹配 DOM 已渲染的 `static.ffx.io` 地址并合并图注与署名。直播博客按 `Post.dates.published` 时间顺序合并各条更新的小标题与正文。标题 / 简介 / 作者 / 发布时间 / 栏目从资产元数据恢复。 |
| 时代报 The Age | 与 SMH 共用 Nine 平台 `window.APOLLO_STATE` 正文块解析 | 同上 | 与 SMH 使用同一解析器，仅按站点规则 ID / 站点名称区分；同样只保留 `body.blocks` 中的正文、图片与列表，过滤推广与相关阅读。 |
| 澳大利亚人报 The Australian | DOM `#story-primary` / `.story-body-nodes`（News DNA 模板；旧模板回退 `.article-body` 等） | HTML：`p` / `h3` / `ul` / `.media.image`（`img` + `figcaption`）等 | 只克隆正文容器并清理噪声：移除 `#story-metadata` / `#story-secondary`、`More Coverage` 推荐、广告位、视频 / 音频播放器（`.op-embed-player`、`.vms`、`.media.video`）、newsletter、相关文章卡片等；容器外的页头、导语、署名、播放器与页脚不进入正文。未登录访问付费文章会跳转到 `/subscribe/news/1/?dest=…` 订阅页，解析器识别后返回空正文并提示「当前页面不含文章正文」，不会把订阅套餐价格当成文章内容。 |
| 福克斯新闻 Fox News | DOM `.article-body`（`.article-content` 内） | HTML：`p` / `h2` / `.image-ct`（图片 + 图注） | 只克隆 `.article-body` 清理后解析：移除首屏视频推荐（`.featured-video`）、BeyondWords 朗读提示（`.beyondwords-wrapper`）、广告位（`.ad-container`）、文末作者简介（`.article-meta`）、newsletter / 相关推荐挂件，以及整段只有链接的导流段落（`CLICK HERE TO DOWNLOAD THE FOX NEWS APP`、相关阅读标题链接等）；容器外的署名、推荐与页脚不进入正文。 |
| 卫报 The Guardian | DOM `.article-body-commercial-selector`（`.article-body-viewer-selector` / `[data-gu-name="body"]` 兜底） | HTML：`p` / `h2`-`h6` / `figure`（`picture` + `figcaption`）/ `blockquote`（`aside` 中的引语转为 `blockquote`） | 只克隆正文容器并清理 `gu-island`（新闻邮件、互动与分享挂件）、`#sign-in-gate`、广告、分享、主题标签、`Explore more on these topics`、作者简介列表等；图片放大按钮文字（`View image in fullscreen`）不会进入正文，容器外的页头、主题、分享与页脚不进入正文。 |
| 路透社 Reuters | DOM `[data-testid="ArticleBody"]`（`[data-testid="article-body"]` / `.article-body` 兜底） | HTML：`div[data-testid^="paragraph-"]` 内的段落与富文本 | 只解析正文容器；移除 `.visually-hidden` 无障碍后缀（`, opens new tab`）、`Read Next` 相关推荐、广告、作者 / 分享块，并过滤 `Reporting by …; Editing by …`、`Our Standards`、`The Thomson Reuters Trust Principles` 等文末说明。 |
| 美联社 AP News | DOM `.RichTextStoryBody`（`.RichTextBody` / `[data-key="article"] .RichTextStoryBody` 兜底） | HTML：`p` / `h2` / 列表 / 图片 | 只取 `.RichTextStoryBody`；移除 `.Infobox`（Follow live updates 导流）、`.Advertisement` / `.FreeStar`、`.PageListEnhancementGeneric`（Related Stories）、广告与相关阅读，过滤 `Related coverage` 与 AP 资助说明段落。 |
| CNBC | DOM `.ArticleBody-articleBody`（直播博客 `.LiveBlogBody-postContainer`） | HTML：`.group` 段落 / `h2` / `.InlineImage-imageEmbed` 图片组件 | 只克隆正文容器；移除行情条 `.RelatedQuotes-relatedQuotes`、`.RelatedContent` 新闻邮件、`.MobileAdhesion-container`、`.ArticleBody-googlePreferredSourceContainer`、视频占位、隐藏分享文本与 `InteractiveChart` 图注；图片组件转为 `<figure>` 并合并 caption 与 credit；过滤「A version of this article first appeared in the CNBC … newsletter」等导流句。 |
| 法新社 AFP | DOM `.afp-story-page__body`（旧版 `.article__body` / `.article__content` 兜底） | HTML：`p` / `.afp-story-intertitle` 小标题 | 只取正文容器；`.afp-story-intertitle` 转为 `<h2>` 并去掉装饰性连字符；移除 Latest stories、相关推荐、广告、分享与作者栏等。 |
| CGTN | DOM `#cmsMainContent`（`.m-content` 兜底） | HTML：`.text.en` 段落 / `.paragraph-subtitle` / `.cmsImage`（`img` + `.imageCaption`） | 只解析 `#cmsMainContent`；`.cmsImage` 转为 `<figure>` 并使用可见图注（去除 `.visibility-hide` 重复层）；`.paragraph-subtitle` 转为小标题；移除 `.sourceTextDiv`、评论、相关推荐、分享、订阅与广告。 |
| 中国日报 China Daily | 标准文章 DOM `#Content` / `.Artical_Content`；直播页 `.all.show` 内的 `.list` 更新 | HTML：`p` / `figure.image` + `figcaption` / 粗体小标题；直播页 `.title` + `.zhengwen` | 标准文章只取正文容器并把仅含 `<strong>` 的短段落转为标题；直播页按文档顺序合并各条更新的标题与 `.zhengwen` 正文；移除相关推荐、分享、编辑署名、广告与侧栏。 |
| 环球时报 Global Times | DOM `.article_content` | HTML：`<center><img>` + `p.picture` 图注、`<br><br>` 分段、`<strong>` 小标题 | 只解析 `.article_content`；图片与紧随其后的 `p.picture` 合并为带图注的 `<figure>`；独立 `<strong>` 转为小标题；保留按 `<br>` 分段的段落，过滤文末单独 `Global Times` 署名、相关推荐、分享与广告。 |
| 加拿大广播公司 CBC News | DOM `.detailMainCol .story` / `.story` | HTML：`p` / `h2` / `ul` / `.imageFull`（`figure` + `p.imageCaption`） | 只克隆 `.story`；`.imageFull` / `.html-image` 转为带图注 `<figure>`；仅含 `<strong>` 的短段落转为小标题；移除 `.adContainer`、`.similarLinksContainer` 相关链接、作者简介、分享与页脚，过滤 `With files from…`。 |
| 国家邮报 National Post | DOM `.article-content__content-group` 内的 `.pmd-paywall-full-text`（无全文时取预览容器） | HTML：WordPress 区块 `p` / `h2` / `ul` / `blockquote` | 优先读取页面隐藏的 `.pmd-paywall-full-text` 全文；移除 `Recommended` 标题及其列表、Google 首选来源导流段、作者简介 / 邮箱 / 直接文本节点与广告；若只有截断试读（`.pmd-paywall-trimmed-marker` / `.nxt-preview-terminator`），删除截断残句并标记 `walled` 提示「当前页面仅包含试读片段」。 |
| 多伦多星报 Toronto Star | DOM `#article-body`（`#asset-content` 兜底） | HTML：`.subscriber-preview` / `.subscriber-only` 内的 `p` / `h2` / `figure` | 只解析正文容器并保留 DOM 中 `.subscriber-only` 的完整正文；移除作者栏、`.tncms-region`、`.article-pe-*` 广告 / 视频位、`.inline-article` / `.tnt-inline-relcontent` 内嵌推荐、侧栏、分享与广告；过滤 `With files from…` / `ARTICLE CONTINUES BELOW`；仅剩试读时标记 `walled` 提示。 |
| 英国天空新闻 Sky News | DOM `.sdc-article-body`（`[data-component="article-body"]` 兜底） | HTML：`p` / `h2` / `figure` / `.sdc-article-image` 图片组件 | 只解析 `.sdc-article-body`；非 `<figure>` 的图片组件转为带图注 `<figure>`；仅含 `<strong>` 的短段落转为标题；移除广告、相关推荐、新闻邮件、分享、推广、视频与 `Watch:` / `Read more:` 导流段。 |

## 专属 DOM 合并（1 个）

| 站点 | 正文容器 | 说明 |
| --- | --- | --- |
| 半岛电视台 Al Jazeera | `.wysiwyg` / `.wysiwyg--all-content` × N | 正文分段放在多个 `.wysiwyg` 块中，与导语、推广块混排；合并全部正文容器，容器外的导语、推广与相关推荐不进入正文。 |

> 纽约客的 DOM 合并（多个 `.body__inner-container`）保留为内嵌状态缺失时的回退路径；正常页面优先由 `__PRELOADED_STATE__` 结构化解析器恢复全文。

## 统一提取引擎（仅非内置 / 自定义站点）

统一提取引擎不再参与任何内置站点的提取，只用于 `lib/sites.js` 未收录的网站和用户自定义规则站点：

1. JSON-LD `articleBody`；
2. 页面内嵌数据（`__NEXT_DATA__`、状态赋值、Next.js flight 数据等）；
3. 站点 CSS 选择器（自定义规则优先）；
4. 通用 DOM 评分（语义标签、类名、文本密度、链接密度）；
5. 页面摘要兜底（仅提示不完整，不视为可用全文）。

内置站点在 `extractArticle` 中通过 `isBuiltInSite` 分支直接使用 `STRUCTURED_EXTRACTORS` / `DOM_COMBINERS`，不会构建上述通用候选；专属提取器返回空结果时直接提示「未能在此页面定位到文章正文」。

## 说明

- 付费墙分为软墙与硬墙：软墙的全文已随页面下发（DOM 或内嵌数据中），上述专属解析器可以直接还原；硬墙（服务器端截断、加密或仅返回试读）无法在本地补全，扩展会保留已下发内容并给出「正文可能不完整」提示（国家邮报、多伦多星报、经济学人、华盛顿邮报、华尔街日报、澳大利亚人报等各自有明确的 `walledMessage`）。
- 站点改版后，专属正文路径可能变化。内置站点的专属提取器找不到对应数据时会返回空结果并给出无正文提示，不会回退到统一提取引擎；可更新对应的专属提取器，或在设置页用自定义规则临时覆盖。
