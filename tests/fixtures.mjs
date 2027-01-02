/**
 * 本地测试站点使用的 HTML 夹具。
 * 它们模拟真实新闻站点的几种典型结构：
 *   - 软付费墙：全文已在 DOM 中，但被遮罩、渐隐与滚动锁定挡住（经济学人风格）
 *   - 内嵌数据：DOM 只有导语，全文在 __NEXT_DATA__ 里（南华早报风格）
 *   - JSON-LD、通用 DOM、Next.js flight、硬付费墙、无正文页面、自定义规则页面
 */

const photoImg = '<img src="/img/photo.png" width="800" height="450" alt="A quiet reading room">';

/* ------------------------------------------------------------------ */
/* 1. 经济学人风格：DOM 软付费墙                                        */
/* ------------------------------------------------------------------ */

const ECON_PARAGRAPHS = [
  'The reading room on Fleet Street opens before dawn, and the first light catches the rows of folded newspapers waiting for their readers. For most of the past decade, the ritual has moved from ink and paper to glass and pixels, yet the essential bargain has not changed: someone must pay for the reporting that fills the page, and someone must decide how much of it can be read for free.',
  'Executives once assumed that a metered model was a temporary compromise, a polite way of asking casual visitors to leave while loyal readers stayed. The numbers tell a subtler story. Readers who arrive from a search engine rarely subscribe on their first visit, but those who return three or four times in a month are far more likely to become paying members than the spreadsheet ever predicted.',
  'The attention recession has made every front page a crowded marketplace. Alerts, newsletters, podcasts and short videos all compete for the same exhausted minutes, and publishers have discovered that a wall which appears too early drives away the very audience they hope to convert. The quiet experiment now under way in newsrooms is less about building higher walls than about designing better doors.',
  'Consider the reader who arrives from a search engine at lunchtime with ten minutes to spare. A paragraph that explains why the story matters is worth more than a pop-up that demands a credit card before the second sentence. Editors have responded by trimming introductions, moving the sharpest detail higher and treating the first screen as a promise rather than a sales pitch.',
  'Not everyone is convinced. Skeptical editors argue that generosity on the open web can erode the habit of paying, and that a reader who is never asked is rarely inclined to give. The evidence so far is mixed, but one pattern recurs across markets: publications that explain their value clearly, and ask at the right moment, retain more subscribers than those that simply turn the page into a maze of overlays.',
  'Yet the most durable change is cultural rather than technical. Newsrooms that once measured success by page views now watch how many readers return within a week, finish an article, or open a newsletter the next morning. The daily habit, not the single viral hit, has become the metric that matters in the morning conference and on the balance sheet alike.',
  'The oldest tools of the trade remain the most powerful. A clear headline, a well-reported paragraph and a photograph that earns its place still persuade readers to stay. Everything else, from the meter to the membership desk, is scaffolding around that simple exchange between a writer and a reader.',
  'At the end of the day the presses, digital or otherwise, fall silent, and the question repeats itself: what is journalism worth, and who will pay for it? The answer is being written one reader at a time, in the small decisions that turn a stranger into a subscriber and a subscription into a habit.'
];

const ECONOMIST_SOFT_PAYWALL_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Why the world is rereading the news | The Economist</title>
  <meta property="og:title" content="Why the world is rereading the news">
  <meta property="og:description" content="A quiet revolution in how readers pay for journalism.">
  <meta property="og:site_name" content="The Economist">
  <meta property="og:image" content="/img/hero.png">
  <meta property="article:published_time" content="2026-12-18T09:30:00Z">
  <meta property="article:section" content="International">
  <style>
    body { margin: 0; font-family: Georgia, serif; color: #1c2330; background: #f5f0e5; }
    .site-header { padding: 16px 24px; border-bottom: 1px solid #ddd; }
    .site-header a { color: #b9482a; font-weight: 700; text-decoration: none; margin-right: 14px; }
    article { max-width: 720px; margin: 0 auto; padding: 32px 24px 80px; }
    .paywall-gradient { max-height: 96px; overflow: hidden; position: relative; }
    .newsletter-promo { border: 1px solid #ddd; padding: 12px; margin-top: 20px; }
  </style>
</head>
<body class="locked overflow-hidden" style="overflow: hidden;">
  <header class="site-header">
    <nav>
      <a href="/">The Economist</a>
      <a href="/sections">Sections</a>
      <a href="/subscribe">Subscribe</a>
      <a href="/login">Log in</a>
    </nav>
  </header>

  <main>
    <article data-component="Article">
      <header>
        <h1 data-component="ArticleHeadline">Why the world is rereading the news</h1>
        <p data-component="ArticleStandfirst">A quiet revolution in how readers pay for journalism.</p>
        <div data-component="Byline">By A. Correspondent</div>
      </header>

      <section data-component="ArticleBody">
        <p>${ECON_PARAGRAPHS[0]}</p>
        <p>${ECON_PARAGRAPHS[1]}</p>
        <h2>The meter turns</h2>
        <p>${ECON_PARAGRAPHS[2]}</p>
        <figure>${photoImg}<figcaption>A reading room in London</figcaption></figure>
        <p>${ECON_PARAGRAPHS[3]}</p>
        <div class="paywall-gradient" style="max-height: 96px; overflow: hidden;">
          <p>${ECON_PARAGRAPHS[4]}</p>
          <p>${ECON_PARAGRAPHS[5]}</p>
          <blockquote>“A newspaper is a subscription business with a public conscience,” says one veteran editor.</blockquote>
          <p>${ECON_PARAGRAPHS[6]}</p>
          <p>${ECON_PARAGRAPHS[7]}</p>
        </div>
        <p id="hidden-epilogue" hidden>The hidden epilogue adds one more quiet observation: readers who are treated with respect tend to come back, and they bring their friends with them.</p>
        <div class="newsletter-promo">
          <p>Sign up to our daily newsletter for more analysis.</p>
        </div>
        <div class="related-content">
          <p>Related: The next crisis in slow motion</p>
        </div>
      </section>
    </article>
  </main>

  <div id="paywall-modal" role="dialog" aria-modal="true" style="position:fixed;inset:0;background:rgba(10,15,25,.72);display:flex;align-items:center;justify-content:center;z-index:9999;">
    <div class="paywall-card" style="background:#fff;padding:32px;border-radius:12px;max-width:440px;font-family:sans-serif;">
      <h2>Subscribe to continue reading</h2>
      <p>Already a subscriber? Sign in to unlock this article and enjoy unlimited access.</p>
      <button>Subscribe now</button>
    </div>
  </div>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 2. 南华早报风格：__NEXT_DATA__ 内嵌全文                              */
/* ------------------------------------------------------------------ */

const SCMP_PARAGRAPHS = [
  'On the ninth floor of a converted warehouse in Kwun Tong, a dozen engineers are testing a battery-cooling system that its founders believe could cut the charging time of electric buses in half. The prototype looks unremarkable, but the laboratory around it tells a larger story about the quietly changing shape of Hong Kong technology.',
  'For years the city was known chiefly as a place where bankers closed deals and traders moved goods through one of the busiest ports in the world. The new generation of founders is less interested in replicating that model than in selling specialised hardware and software to manufacturers across the Greater Bay Area and beyond.',
  'Investors have noticed. Venture funding for local hardware start-ups rose for a third consecutive year, according to figures compiled by a trade body, with most of the money going to companies working on energy storage, robotics and advanced materials. The sums remain small by regional standards, but the direction is clear.',
  'The shift has been helped by a deeper pool of engineering talent. Several universities have expanded programmes in microelectronics and mechanical design, and a growing number of graduates who once left for Silicon Valley are choosing to build their first products closer to home.',
  'Challenges remain. Industrial rents are high, the local market is small, and founders often have to look abroad for their first paying customers. Yet the companies that survive tend to be unusually capital-efficient, a habit born of necessity that investors now regard as a strength rather than a limitation.',
  'Back in Kwun Tong, the team is preparing for a pilot with a bus operator later this year. If the trial goes well, the next step will be a small production line in the New Territories. The founders are careful not to promise too much, but they allow themselves one prediction: the next decade will surprise people who still think of the city as only a financial centre.'
];

const SCMP_NEXT_DATA = {
  props: {
    pageProps: {
      article: {
        id: 'scmp-2026-12-19-tech',
        headline: "Hong Kong's quiet tech renaissance",
        summary: 'Inside the workshops and laboratories remaking the city as a hardware hub.',
        author: { name: 'Jane Cheung' },
        publishedAt: '2026-12-19T08:00:00+08:00',
        section: 'Tech',
        body: SCMP_PARAGRAPHS
      }
    }
  }
};

const SCMP_NEXT_DATA_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Hong Kong's quiet tech renaissance | South China Morning Post</title>
  <meta property="og:title" content="Hong Kong's quiet tech renaissance">
  <meta property="og:description" content="Inside the workshops and laboratories remaking the city as a hardware hub.">
  <meta property="og:site_name" content="South China Morning Post">
  <meta property="og:image" content="/img/hero.png">
  <meta name="author" content="Jane Cheung">
  <meta property="article:published_time" content="2026-12-19T08:00:00+08:00">
  <meta property="article:section" content="Tech">
  <style>
    body { margin: 0; font-family: Georgia, serif; color: #1c2330; }
    header { padding: 16px 24px; border-bottom: 1px solid #ddd; }
    .article-body { max-width: 680px; margin: 0 auto; padding: 24px; max-height: 240px; overflow: hidden; }
    .paywall-overlay { position: fixed; inset: 0; background: rgba(10, 15, 25, .72); display: flex; align-items: center; justify-content: center; z-index: 9999; color: #111; }
    .paywall-overlay > div { background: #fff; padding: 28px; border-radius: 12px; max-width: 420px; font-family: sans-serif; }
  </style>
</head>
<body>
  <header><strong>South China Morning Post</strong></header>
  <main>
    <h1>Hong Kong's quiet tech renaissance</h1>
    <div class="byline">By Jane Cheung</div>
    <div class="article-body">
      <p>${SCMP_PARAGRAPHS[0]}</p>
      <p>${SCMP_PARAGRAPHS[1]}</p>
    </div>
  </main>
  <div class="paywall-overlay" role="dialog" aria-modal="true">
    <div>
      <h2>Subscribe to continue reading</h2>
      <p>This article is for subscribers only. Already a subscriber? Sign in to unlock the full story.</p>
    </div>
  </div>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(SCMP_NEXT_DATA).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 3. 通用页面：JSON-LD 全文                                            */
/* ------------------------------------------------------------------ */

const JSONLD_HTML_BODY = [
  '<p>Every morning, millions of people open a news site and read the first few paragraphs before a window slides across the screen. The ritual has become so familiar that few stop to ask what it costs, not in money, but in the quiet erosion of the reading habit that serious journalism depends upon.</p>',
  '<h2>A different kind of bargain</h2>',
  '<p>Publishers have experimented with hard walls, soft meters and membership schemes, yet the most interesting results come from newsrooms that treat the opening paragraphs as an invitation rather than a teaser. When readers can see the shape of an argument, they are more willing to pay for its conclusion.</p>',
  '<blockquote><p>A good paywall should feel like a door held open, not a window slammed shut.</p></blockquote>',
  '<p>That insight has practical consequences. Editors now place the most consequential reporting near the top, cut throat-clearing introductions and use clear typography that respects a reader’s time. None of these changes is expensive, but together they rebuild trust with an audience that has learned to expect interruption.</p>',
  '<ul><li>Show the value of the reporting before asking for money.</li><li>Explain clearly what a subscription supports.</li><li>Make the reading experience calm on every screen.</li></ul>',
  '<p>The lesson is simple enough to fit on a postcard: attention is borrowed, never owned, and the publications that remember this are the ones readers choose to keep.</p>'
].join('');

const JSONLD_PAGE = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  headline: 'The quiet economics of reading',
  description: 'Why attention is the scarcest resource in news, and how calm design earns it back.',
  datePublished: '2026-12-20T12:00:00Z',
  author: [{ '@type': 'Person', name: 'Elena Marsh' }],
  articleSection: 'Culture',
  image: { '@type': 'ImageObject', url: '/img/hero.png' },
  articleBody: JSONLD_HTML_BODY
};

const JSON_LD_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Daily Example</title>
  <script type="application/ld+json">${JSON.stringify(JSONLD_PAGE).replace(/<\//g, '<\\/')}</script>
  <style>body { font-family: Georgia, serif; margin: 0; } header, footer { padding: 18px; background: #f1ede4; } article { max-width: 700px; margin: 24px auto; padding: 0 20px; }</style>
</head>
<body>
  <header><a href="/">Daily Example</a> <a href="/world">World</a> <a href="/culture">Culture</a> <a href="/subscribe">Subscribe</a></header>
  <main>
    <article>
      <h1>The quiet economics of reading</h1>
      <p>This teaser paragraph is all that appears in the visible page.</p>
    </article>
  </main>
  <footer>© Daily Example. All rights reserved.</footer>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 4. 通用页面：纯 DOM 正文                                             */
/* ------------------------------------------------------------------ */

const GENERIC_DOM_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>How a small city redesigned its mornings - The Civic Review</title>
  <style>
    body { margin: 0; font-family: Georgia, serif; color: #1c2330; }
    .site-header, .site-footer { padding: 18px 24px; background: #f1ede4; }
    article { max-width: 700px; margin: 24px auto; padding: 0 20px 48px; }
    aside { max-width: 700px; margin: 0 auto 24px; padding: 12px 20px; background: #f7f1e3; }
  </style>
</head>
<body>
  <header class="site-header">
    <nav><a href="/">Home</a> <a href="/local">Local</a> <a href="/transport">Transport</a> <a href="/subscribe">Subscribe</a> <a href="/login">Log in</a></nav>
  </header>
  <aside class="promo-banner"><p>Get the morning briefing delivered to your inbox.</p></aside>
  <main>
    <article>
      <header>
        <h1>How a small city redesigned its mornings</h1>
        <p class="standfirst">A experiment in buses, bikes and school bells offers lessons for larger places.</p>
        <div class="byline">By Marcus Webb</div>
        <time datetime="2026-12-21T07:15:00Z">December 21, 2026</time>
      </header>
      <p>At seven o'clock on a Tuesday, the first express bus pulls out of a depot on the edge of town carrying fewer than a dozen passengers. A year ago the same route left half empty at eight, stuck behind a line of cars waiting to turn into the primary school.</p>
      <p>The change began with a modest decision: the city moved the start of the school day fifteen minutes later and shifted two bus routes to match. Planners expected a small improvement in punctuality. Instead, average journey times fell by nearly a fifth within a term.</p>
      <h2>Small levers, large effects</h2>
      <p>Officials are careful to call the result a promising start rather than a triumph. The trial covered only four schools and twelve buses, and the busiest commercial streets were left untouched. Still, the early numbers persuaded the council to extend the timetable to every school in the district next autumn.</p>
      <blockquote>“We stopped asking people to change their habits and started changing the timetable around them,” says the city’s transport director.</blockquote>
      <div class="plain-paragraph">Residents have noticed in quieter ways as well. Parents report less frantic starts to the day, shopkeepers on the high street see a steadier stream of customers after eight, and the local cycling group says morning rides feel less exposed on the main road.</div>
      <ul>
        <li>School start times moved fifteen minutes later.</li>
        <li>Twelve bus routes were retimed to match.</li>
        <li>Average morning journey times fell by nearly 20%.</li>
      </ul>
      <figure>${photoImg}<figcaption>An express bus leaves the depot at seven o'clock.</figcaption></figure>
      <p>Not every experiment has worked. A trial of on-demand minibuses in the northern suburbs was quietly shelved after six months because the software struggled to group requests efficiently, and a proposed bike lane on the riverside road is still waiting for funding.</p>
      <div class="rest-of-story" style="display: none;">
        <p>Yet the wider lesson is hard to miss. Cities rarely change because of one grand project; more often they change when a dozen small schedules begin to fit together, and residents discover that the morning no longer has to feel like a race.</p>
        <p>For now, the extra fifteen minutes are the most tangible result, a reminder that public policy can sometimes be measured in the space between a school bell and a bus door closing.</p>
      </div>
      <div class="newsletter-signup"><p>Sign up for our weekly newsletter to get stories like this in your inbox.</p></div>
      <div class="related-links"><a href="/other">Related: Ten ways to fix the commute</a></div>
      <div class="ad-slot"><p>Advertisement: Discover our new season collection today.</p></div>
    </article>
  </main>
  <footer class="site-footer">© The Civic Review · Privacy policy · Terms of service</footer>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 5. Next.js App Router flight 数据                                    */
/* ------------------------------------------------------------------ */

const FLIGHT_PARAGRAPHS = [
  'The lighthouse has stood at the northern tip of the island for a hundred and forty years, and for most of that time its keepers relied on a simple routine of oil, wicks and patience. Today the lamp is a bank of light-emitting diodes, yet the daily logbook is still filled in by hand.',
  'Visitors often assume that automation has emptied the station, and in a sense they are right: the last resident keeper left in 2019, and the routine now passes through a small control room on the mainland. But the building itself refuses to become a museum piece, because every few weeks a different kind of work brings people back to the rock.',
  'Engineers arrive by boat to inspect the solar array and the backup generators, ornithologists come to count the migrating seabirds that use the tower as a landmark, and a local carpenter spends two weeks each spring repairing the wooden walkways that the winter storms tear loose from the cliff.',
  'The islanders who run the ferry service say the lighthouse remains the most reliable thing on their timetable. When fog closes the harbour, its horn still sounds every thirty seconds, a low and patient note that residents claim to hear in their sleep long after they have moved to the city.',
  'Plans to add a small visitor centre were debated for years and finally approved last winter. The design is deliberately modest: a single room with thick walls, a roof of local slate and windows positioned so that the beam never shines inward. Building work is expected to begin once the nesting season ends.'
];

function buildFlightHTML() {
  const payload =
    '0:{"article":{"headline":"The lighthouse that refuses to retire","body":' +
    JSON.stringify(FLIGHT_PARAGRAPHS) +
    ',"section":"Coast"}}\n';
  const cut = Math.floor(payload.length / 2);
  const chunk1 = payload.slice(0, cut);
  const chunk2 = payload.slice(cut);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>The lighthouse that refuses to retire | Harbour Daily</title>
  <meta property="og:title" content="The lighthouse that refuses to retire">
  <meta property="og:description" content="Automation emptied the station, but the work never stopped.">
  <meta property="og:site_name" content="Harbour Daily">
  <style>body { font-family: Georgia, serif; margin: 0; } main { max-width: 680px; margin: 28px auto; padding: 0 20px; }</style>
</head>
<body>
  <main>
    <h1>The lighthouse that refuses to retire</h1>
    <p class="article-teaser">The lighthouse has stood at the northern tip of the island for a hundred and forty years.</p>
  </main>
  <script>self.__next_f=self.__next_f||[];self.__next_f.push([1,${JSON.stringify(chunk1)}])</script>
  <script>self.__next_f.push([1,${JSON.stringify(chunk2)}])</script>
</body>
</html>`;
}

/* ------------------------------------------------------------------ */
/* 6. 硬付费墙：页面只下发导语                                          */
/* ------------------------------------------------------------------ */

const HARD_PAYWALL_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>A hard paywall, in plain sight | The Ledger</title>
  <style>
    body { margin: 0; font-family: Georgia, serif; }
    .article-body { max-width: 680px; margin: 28px auto; padding: 0 20px; }
    .paywall-overlay { position: fixed; inset: 0; background: rgba(10, 15, 25, .74); display: flex; align-items: center; justify-content: center; z-index: 9999; }
    .paywall-overlay > div { background: #fff; padding: 28px; border-radius: 12px; max-width: 420px; font-family: sans-serif; }
  </style>
</head>
<body>
  <main>
    <h1>A hard paywall, in plain sight</h1>
    <div class="article-body">
      <p>Only the opening paragraph of this story was ever sent to the browser. The rest remains on the publisher's server, behind a door that no amount of page styling can open.</p>
      <p>This second short paragraph exists so the page still looks like an article.</p>
    </div>
  </main>
  <div class="paywall-overlay" role="dialog" aria-modal="true">
    <div>
      <h2>Subscribe to continue reading</h2>
      <p>This article is for subscribers only. Already a subscriber? Sign in to unlock the full story.</p>
    </div>
  </div>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 7. 没有正文的页面                                                    */
/* ------------------------------------------------------------------ */

const NO_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="description" content="Search">
  <title>Search results | Daily Example</title>
  <style>body { font-family: sans-serif; margin: 24px; }</style>
</head>
<body>
  <header><nav><a href="/">Home</a> <a href="/world">World</a> <a href="/business">Business</a></nav></header>
  <main>
    <h1>Search</h1>
    <form><input type="search" placeholder="Search articles"><button type="submit">Go</button></form>
    <ul>
      <li><a href="/world/story-1">World story one</a></li>
      <li><a href="/world/story-2">World story two</a></li>
      <li><a href="/business/story-3">Business story three</a></li>
    </ul>
  </main>
  <footer><a href="/privacy">Privacy</a> <a href="/terms">Terms</a></footer>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 8. 自定义规则：正文在非语义容器里                                    */
/* ------------------------------------------------------------------ */

const CUSTOM_RULE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>The archive that keeps its own time | Local Chronicle</title>
  <style>body { font-family: Georgia, serif; margin: 0; } main { max-width: 720px; margin: 24px auto; padding: 0 20px; }</style>
</head>
<body>
  <header><nav><a href="/">Local Chronicle</a> <a href="/archive">Archive</a> <a href="/subscribe">Subscribe</a></nav></header>
  <main>
    <h1>The archive that keeps its own time</h1>
    <div class="editor-note">
      <p>Editor's note: This year's reading survey was conducted across twelve neighbourhood libraries, and the findings will be discussed at a public meeting next month in the old town hall.</p>
    </div>
    <div class="my-custom-body">
      <p>In a basement two streets behind the station, a small team of volunteers is cataloguing a century of local newspapers, one fragile page at a time. The oldest issue in the collection dates from the spring of 1898, and its paper has turned the colour of strong tea.</p>
      <p>The work is slow because every page must be photographed, checked against the index and stored in acid-free folders. A single edition can take an afternoon, and the volunteers admit that the backlog will outlast most of them.</p>
      <p>What keeps them going is the response from readers. Families searching for a great-grandparent's wedding notice, students tracing the history of a street, and amateur historians comparing rainfall records all send questions that only the archive can answer.</p>
      <p>Funding comes from a small council grant and from donations left by readers in their wills. Last year the team raised enough to buy a second scanner, which cut the waiting list for requests from three months to five weeks.</p>
      <p>By next summer the volunteers hope to put the first decade online, searchable and free to anyone with a library card. Until then, the basement lights stay on late, and the tea keeps flowing.</p>
    </div>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 9. 纯文本 articleBody：一行一段 + 小标题（南华早报真实结构）          */
/* ------------------------------------------------------------------ */

const PLAIN_BODY_PARAGRAPHS = [
  'China is rushing to contain a surging wave of artificial intelligence-assisted cyberattacks spreading beyond financial systems, prompting Beijing to urge businesses to pull the plug on breached networks before the damage spreads further.',
  'Experts warned that mainland Chinese firms lagged behind their Western peers in cybersecurity spending and remained ill-prepared, leaving them exposed to steep financial losses and reputational damage when incident response plans were tested in practice.',
  'One of the country’s largest cybersecurity firms said it had detected similar attacks targeting business systems beyond the mainstream enterprise software implicated over the weekend, according to an expert who briefed clients on the findings.',
  'Emergency response requests over the past two months had far exceeded the total recorded in the first half of the year, the expert added, with software services, finance and public institutions bearing the brunt of the intrusions.',
  'The findings came as the public security ministry issued an advisory warning businesses that hackers were using AI to compromise payment links at multiple institutions and steal corporate funds, according to a notice reviewed by reporters.',
  'The ministry urged organisations to immediately cut off affected network connections and unplug authentication devices if they detected unusual activity, adding that early containment remained the most effective defence available to smaller firms.',
  'The wave of breaches also underscores the trade-off between digital speed and financial resilience in one of the world’s largest economies, where companies are under pressure to adopt new tools faster than their security teams can adapt.',
  '“In the past, humans searched for vulnerabilities,” one security researcher said. “Now AI is doing so too, and the defenders have to shorten the time between detection and response.”'
];

const PLAIN_TEXT_ARTICLE_BODY = [
  PLAIN_BODY_PARAGRAPHS.slice(0, 4).join('\n'),
  'A standalone subheading',
  PLAIN_BODY_PARAGRAPHS.slice(4).join('\n')
].join('\n\n');

const PLAIN_TEXT_BODY_PAGE = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  headline: 'Different structured headline',
  description: 'Experts warn that corporate defences are struggling to keep pace.',
  datePublished: '2026-12-30T07:00:07Z',
  author: [{ '@type': 'Person', name: 'Chong Ming Lee' }],
  articleSection: 'Policy',
  articleBody: PLAIN_TEXT_ARTICLE_BODY
};

const PLAIN_TEXT_BODY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Visible page headline | Daily Example</title>
  <meta property="og:title" content="Different social title">
  <meta property="og:description" content="Experts warn that corporate defences are struggling to keep pace.">
  <meta property="og:site_name" content="Daily Example">
  <meta property="og:image" content="/sites/default/files/hero.png">
  <meta name="author" content="Chong Ming Lee">
  <meta property="article:section" content="Policy">
  <script type="application/ld+json">${JSON.stringify(PLAIN_TEXT_BODY_PAGE).replace(/<\//g, '<\\/')}</script>
  <style>body { font-family: Georgia, serif; margin: 0; } article { max-width: 700px; margin: 24px auto; padding: 0 20px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>Visible page headline</h1>
      <p>This teaser is all that appears in the visible page body.</p>
    </article>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 10. 经济学人 __NEXT_DATA__ content.body（未登录仅首段 / 有权限全文）    */
/* ------------------------------------------------------------------ */

const ECON_FULL_PARAGRAPHS = [
  'China’s government has grand ambitions, from leading the next industrial revolution to matching American power, but a surprisingly rickety tax base. Its revenues peaked, relative to GDP, in 2018, and have fallen steadily since. The land sales on which local governments rely have collapsed, leaving provinces to borrow against assets that are worth less each year.',
  'The country is suffering from what one author calls “fiscal decay”. Revenue from consumption taxes remains far below the level of richer economies, and repeated cuts to value-added tax rates have narrowed the base further. Property taxes, long discussed and repeatedly postponed, would touch a market already weakened by a multi-year slump.',
  'Officials understand the arithmetic better than their public statements suggest. A package of targeted relief for small firms sits alongside quiet instructions to local governments to trim bonuses and delay construction projects. The result is a patchwork of measures that keeps the deficit manageable without addressing the structural gap underneath.',
  'Economists who study the system point to the balance between central and local authority. Beijing collects most of the revenue but delegates much of the spending, so provinces turn to land sales and off-budget borrowing. When those channels close, the pressure appears in unpaid bills to contractors and delayed salaries for public employees.',
  'The government fears autonomy and accountability in equal measure. A broader property tax would give local authorities a steadier income stream, yet it would also create a new line of complaint from homeowners and a new reason for officials to be held responsible for collection and spending alike.',
  'For now, the most likely path is incremental: pilot programmes in a handful of cities, tweaks to consumption tax rebates, and a slow restructuring of hidden local debt. None of these steps is dramatic enough to dominate a headline, but together they may determine whether the fiscal base stabilises before the next downturn arrives.'
];

const ECONOMIST_STATE_CONTENT = {
  headline: 'Taxing is hard. Even in China',
  rubric: 'The government fears autonomy and accountability',
  flyTitle: 'The dragon’s hiss',
  section: { name: 'Leaders', url: '/leaders' },
  datePublished: '2026-12-30T11:56:46.000Z',
  authors: [],
  byline: null,
  leadComponent: {
    type: 'IMAGE',
    url: 'https://www.economist.com/content-assets/images/20270102_LDD501.jpg',
    altText: 'Illustration of a yellow percentage sign on a red background with cracked stars in the place of 0s.',
    imageType: 'ILLUSTRATION',
    credit: 'Rose Wong',
    caption: { textHtml: '' }
  },
  body: [{ type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[0] }]
};

const ECONOMIST_FULL_CONTENT = {
  headline: 'Taxing is hard. Even in China',
  rubric: 'The government fears autonomy and accountability',
  flyTitle: 'The dragon’s hiss',
  section: { name: 'Leaders', url: '/leaders' },
  datePublished: '2026-12-30T11:56:46.000Z',
  authors: [{ name: 'Elena Marsh' }],
  byline: null,
  leadComponent: ECONOMIST_STATE_CONTENT.leadComponent,
  body: [
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[0] },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[1] },
    { type: 'HEADING', text: 'A tangled tax base' },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[2] },
    {
      type: 'IMAGE',
      url: 'https://www.economist.com/content-assets/images/20261219_IRD000.jpg',
      altText: 'A ledger and a calculator on a desk',
      caption: { textHtml: '<p>Where the money no longer comes from</p>' },
      credit: 'Chloe Cushman'
    },
    { type: 'PULL_QUOTE', text: 'Officials understand the arithmetic better than their public statements suggest.' },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[3] },
    { type: 'BULLET_LIST', items: ['Land sales have collapsed.', 'Consumption tax remains low.', 'Property tax is still postponed.'] },
    { type: 'SUBHEADING', text: 'The long unwinding' },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[4] },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[5] }
  ]
};

function buildEconomistStateHTML(content, { walled }) {
  const nextData = { props: { pageProps: { walled, content } }, page: '/article/[id]', query: {} };
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    isAccessibleForFree: false,
    headline: content.headline,
    description: content.rubric,
    datePublished: content.datePublished,
    articleSection: content.section.name,
    author: { '@type': 'NewsMediaOrganization', name: 'The Economist' },
    publisher: { '@type': 'NewsMediaOrganization', name: 'The Economist' }
  };
  const regwall = walled
    ? `<div id="tp-regwall" data-testid="regwall" class="tp-regwall-box"><div id="regwall-contents"><span>Already have an account?</span> <a href="/login">Log in</a><h2>Save 50%: New Year sale</h2><a href="/subscribe">Subscribe</a></div></div>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${content.headline} | The Economist</title>
  <meta property="og:title" content="${content.headline}">
  <meta property="og:description" content="${content.rubric}">
  <meta property="og:site_name" content="The Economist">
  <meta property="og:image" content="${content.leadComponent.url}">
  <meta property="article:published_time" content="${content.datePublished}">
  <meta property="article:section" content="${content.section.name}">
  <script type="application/ld+json">${JSON.stringify(ld).replace(/<\//g, '<\\/')}</script>
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main role="main" id="content">
    <article data-testid="Article" id="new-article-template">
      <div data-testid="standard-article-template">
        <h1>${content.headline}</h1>
        <h2>${content.rubric}</h2>
        <div class="article-body">
          <p data-component="paragraph">${ECON_FULL_PARAGRAPHS[0]}</p>
          ${regwall}
        </div>
        <div class="newsletter-signup"><p>Sign up to our daily newsletter for more analysis.</p></div>
        <section class="more-on-this">
          <h3>An “AI Chernobyl” looks horrifyingly plausible</h3>
          <p>Governments are dangerously unprepared</p>
          <p>5 min read</p>
        </section>
        <button data-testid="article-share-btn" type="button">Share</button>
        <p>Reuse this content</p>
      </div>
    </article>
  </main>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;
}

const ECONOMIST_WALLED_STATE_HTML = buildEconomistStateHTML(ECONOMIST_STATE_CONTENT, { walled: true });
const ECONOMIST_FULL_STATE_HTML = buildEconomistStateHTML(ECONOMIST_FULL_CONTENT, { walled: false });

/* ------------------------------------------------------------------ */
/* 11. 南华早报真实结构：__NEXT_DATA__ article.body + 页面侧边栏噪声     */
/* ------------------------------------------------------------------ */

const SCMP_STATE_ARTICLE = {
  __typename: 'Article',
  entityId: '3379901',
  headline: 'Hong Kong’s container port finds a second wind',
  subHeadline: { text: 'Cargo volumes are rising again, but the waterfront is changing faster than the cranes.\n' },
  summary: { text: 'Cargo volumes are rising again, but the waterfront is changing faster than the cranes.' },
  authors: [{ name: 'Jane Cheung' }, { name: 'Tom Wong' }],
  publishedDate: Date.UTC(2026, 11, 30, 8, 0, 0),
  updatedDate: Date.UTC(2026, 11, 30, 9, 0, 0),
  contentLock: true,
  paywallTypes: [{ entityUuid: 'a847a765-95e0-444a-a4df-76b85c9d089b' }],
  sectionsV2: [{ value: [{ name: 'News' }, { name: 'Hong Kong' }, { name: 'Society' }] }],
  topics: [{ name: 'Hong Kong' }, { name: 'Ports' }],
  images: [
    {
      landscape: { url: 'https://cdn.i-scmp.com/sites/default/files/d8/images/canvas/2026/12/30/scmp-hero.jpg' },
      url: 'https://cdn.i-scmp.com/sites/default/files/d8/images/canvas/2026/12/30/scmp-hero.jpg',
      title: 'Container cranes at Kwai Chung terminal. Photo: May Tse'
    }
  ],
  body: {
    text: 'PLACEHOLDER_TEXT',
    json: [
      { type: 'track-viewed-percentage', attribs: { percentage: '0' } },
      { type: 'p', children: [
        { type: 'text', data: 'Hong Kong’s container terminals handled more cargo in 2026 than in any year since the pandemic, as shipping lines rerouted goods through the city during a turbulent stretch for global trade. The recovery has surprised analysts who had written off the port as a relic of an older economy.' }
      ] },
      { type: 'p', children: [
        { type: 'text', data: 'Yet the waterfront tells a more complicated story. Automated cranes now lift boxes in near silence, while the warehouses behind them have been converted into studios, cold-storage hubs and e-commerce depots serving buyers across the border in Shenzhen.' }
      ] },
      { type: 'div', attribs: { class: 'image-inline-container' }, children: [
        { type: 'img', attribs: {
          src: 'https://cdn.i-scmp.com/sites/default/files/d8/images/canvas/2026/12/30/photo-inline.jpg',
          title: 'A container ship docks at Kwai Chung. Photo: Sam Tsang',
          alt: 'A container ship docks at Kwai Chung. Photo: Sam Tsang',
          width: '2000', height: '1333'
        }, children: [] }
      ] },
      { type: 'inline-ad-slot', attribs: { tag: '0' } },
      { type: 'h3', children: [{ type: 'text', data: 'A changing waterfront' }] },
      { type: 'p', children: [
        { type: 'text', data: 'Operators say the busiest berths are those closest to ' },
        { type: 'a', attribs: { href: '/topics/kwai-chung' }, children: [{ type: 'text', data: 'Kwai Chung' }] },
        { type: 'text', data: ', where a ' },
        { type: 'strong', children: [{ type: 'text', data: 'record year' }] },
        { type: 'text', data: ' for transshipment volumes has eased fears of a sustained decline, ' },
        { type: 'em', children: [{ type: 'text', data: 'despite the trade war' }] },
        { type: 'text', data: '.' }
      ] },
      { type: 'inline-plus-widget' },
      { type: 'blockquote-quote', attribs: { class: 'blockquote' }, children: [
        { type: 'text', data: 'The port has always been more than a place to load boxes; it is where the city negotiates with the world. — A veteran shipping executive' }
      ] },
      { type: 'div', attribs: { class: 'methode-html-wrapper oembed-wrapper' }, children: [
        { type: 'iframe', attribs: { src: 'https://www.youtube.com/embed/abc123', title: 'Port video' }, children: [] },
        { type: 'text', data: 'IFRAME_FALLBACK_SHOULD_NOT_APPEAR' }
      ] },
      { type: 'p', children: [
        { type: 'text', data: 'Planners are betting that the next phase of growth will come from high-value logistics rather than raw throughput. A new cold-chain facility on the site of a former car park is already handling temperature-sensitive medicines and premium seafood bound for markets in the Greater Bay Area.' }
      ] },
      { type: 'ul', children: [
        { type: 'li', children: [{ type: 'text', data: 'Transshipment volumes reached a record high.' }] },
        { type: 'li', children: [{ type: 'text', data: 'Cold-chain storage capacity doubled.' }] },
        { type: 'li', children: [{ type: 'text', data: 'Warehouse rents rose for a fourth year.' }] }
      ] },
      { type: 'track-viewed-percentage', attribs: { percentage: '50' } },
      { type: 'inline-ad-slot', attribs: { tag: '1' } },
      { type: 'p', children: [
        { type: 'text', data: 'For the crane operators who still climb into their cabins before dawn, the debate about the port’s future feels abstract. What matters is that the ships keep calling, the shifts stay full, and the city on the hills above remains a place where goods, ideas and people continue to arrive.' }
      ] }
    ]
  }
};
SCMP_STATE_ARTICLE.body.text = [
  SCMP_STATE_ARTICLE.body.json[1].children[0].data,
  SCMP_STATE_ARTICLE.body.json[2].children[0].data,
  'A changing waterfront',
  SCMP_STATE_ARTICLE.body.json[6].children.map((c) => c.data || (c.children || []).map((x) => x.data).join('')).join(''),
  SCMP_STATE_ARTICLE.body.json[8].children[0].data,
  SCMP_STATE_ARTICLE.body.json[10].children[0].data,
  'Transshipment volumes reached a record high.\nCold-chain storage capacity doubled.\nWarehouse rents rose for a fourth year.',
  SCMP_STATE_ARTICLE.body.json[14].children[0].data
].join('\n');

const SCMP_STATE_NEXT_DATA = {
  props: {
    pageProps: {
      payload: {
        json: { data: { article: SCMP_STATE_ARTICLE } },
        data: { article: SCMP_STATE_ARTICLE }
      }
    }
  },
  page: '/article/[id]',
  query: {}
};

const SCMP_STATE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Hong Kong’s container port finds a second wind | South China Morning Post</title>
  <meta property="og:title" content="Hong Kong’s container port finds a second wind">
  <meta property="og:description" content="Cargo volumes are rising again, but the waterfront is changing faster than the cranes.">
  <meta property="og:site_name" content="South China Morning Post">
  <meta property="og:image" content="https://cdn.i-scmp.com/sites/default/files/d8/images/canvas/2026/12/30/scmp-hero.jpg">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 1100px; margin: 0 auto; padding: 20px; }</style>
</head>
<body>
  <article class="article-list" data-qa="ArticlePage-Article">
    <div data-qa="GenericArticle-Content">
      <section data-qa="ContentBody-ContentBodyContainer">
        <p>Hong Kong’s container terminals handled more cargo in 2026 than in any year since the pandemic.</p>
        <div class="piano-metering__paywall-container"><p>Subscribe to continue reading</p></div>
      </section>
    </div>
    <div data-qa="RightRail-Container" class="right-rail">
      <h2>Most popular</h2>
      <p>SIDEBAR_NOISE_1: A completely separate story about property prices that should never enter the reading view.</p>
      <p>SIDEBAR_NOISE_2: Another popular story about weekend hiking trails and the best places to watch the sunrise.</p>
      <p>SIDEBAR_NOISE_3: A third teaser about a celebrity chef opening a restaurant in Central next spring.</p>
    </div>
    <div class="widgets-bottom">
      <p>RELATED_NOISE: Related story teaser that sits below the article and must be excluded.</p>
    </div>
  </article>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(SCMP_STATE_NEXT_DATA).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

const SCMP_DOM_ONLY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Inside the new logistics hubs of the Greater Bay Area | South China Morning Post</title>
  <meta property="og:title" content="Inside the new logistics hubs of the Greater Bay Area">
  <meta property="og:description" content="How warehouses, robots and cold chains are reshaping trade in southern China.">
  <meta property="og:site_name" content="South China Morning Post">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 1100px; margin: 0 auto; padding: 20px; }</style>
</head>
<body>
  <main data-qa="App-renderLayout-Content">
    <article class="article-list" data-qa="ArticlePage-Article">
      <div data-qa="GenericArticle-Content">
        <h1>Inside the new logistics hubs of the Greater Bay Area</h1>
        <section data-qa="ContentBody-ContentBodyContainer">
          <p>DOM_ONLY_P1: On the western edge of the Pearl River Delta, a vast new warehouse complex is testing robots that sort parcels before sunrise, when the first trucks arrive from factories further inland.</p>
          <p>DOM_ONLY_P2: The project is one of dozens built to serve a generation of online shoppers who expect next-day delivery even for fresh food and medicine, forcing logistics firms to rethink how goods move through the region.</p>
          <figure><img src="/img/photo.png" width="800" height="450" alt="A modern logistics hub at dawn"><figcaption>A modern logistics hub at dawn</figcaption></figure>
          <h3>Robots in the aisles</h3>
          <p>DOM_ONLY_P3: Inside the main hall, autonomous forklifts glide between towering racks while a small team of engineers monitors the flow of parcels on a wall of screens. Managers say the system has cut error rates sharply.</p>
        </section>
      </div>
      <div data-qa="RightRail-Container" class="right-rail">
        <h2>Most popular</h2>
        <p>SIDEBAR_NOISE_1: A separate story about office vacancies in Kowloon East that should never enter the reading view, no matter how long the teaser text happens to be.</p>
        <p>SIDEBAR_NOISE_2: Another popular story about the best hiking trails in Sai Kung and what to bring on a day trip to the countryside.</p>
        <p>SIDEBAR_NOISE_3: A third teaser about a new exhibition at the Palace Museum that opens next month with rare artefacts.</p>
      </div>
      <div class="widgets-bottom">
        <p>RELATED_NOISE: Related story teaser that sits below the article and must be excluded from the reading view.</p>
      </div>
    </article>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 12. 通用列表/页面：用于弹窗与设置页测试                              */
/* ------------------------------------------------------------------ */

const INDEX_HTML = `<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>阅页测试站点</title></head>
<body>
  <h1>阅页 · 本地测试站点</h1>
  <ul>
    <li><a href="/economist">经济学人风格（软付费墙）</a></li>
    <li><a href="/scmp">南华早报风格（内嵌数据）</a></li>
    <li><a href="/jsonld">JSON-LD 文章</a></li>
    <li><a href="/generic">通用 DOM 文章</a></li>
    <li><a href="/next-flight">Next.js flight 文章</a></li>
    <li><a href="/hard-paywall">硬付费墙</a></li>
    <li><a href="/no-article">无正文页面</a></li>
    <li><a href="/custom-rule">自定义规则页面</a></li>
  </ul>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 13. CGTN 风格：无 article/main，正文在 #cmsMainContent .text 中       */
/* ------------------------------------------------------------------ */

const CGTN_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Open-source AI models gain ground in 2026 - CGTN</title>
  <meta name="description" content="Open-source artificial intelligence models developed in China gained wider adoption in 2026, according to industry reports and developers." />
  <meta name="author" content="CGTN">
  <meta property="og:title" content="Open-source AI models gain ground in 2026">
  <meta property="og:description" content="Open-source artificial intelligence models developed in China gained wider adoption in 2026, according to industry reports and developers.">
  <meta property="og:site_name" content="CGTN">
  <meta property="og:image" content="/img/hero.png">
  <meta property="article:published_time" content="2026-12-31T23:11:39+08:00">
  <meta property="article:section" content="Technology">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"ReportageNewsArticle","headline":"Open-source AI models gain ground in 2026"}</script>
  <style>body { font-family: Arial, sans-serif; margin: 0; } .cg-main-container { max-width: 1100px; margin: 0 auto; }</style>
</head>
<body>
  <header class="ng-header-v4-topbar"><nav><a href="/">CGTN</a> <a href="/news">News</a> <a href="/subscribe">Subscribe</a></nav></header>
  <div class="new-detailWrap-v3 cg-share-page js-share" data-id="1TkTestId" data-apiprefix="https://api.cgtn.com/website">
    <div class="cg-main-container">
      <div class="cg-detail-mainWrap">
        <div class="cg-detail-left J_detail-left">
          <div class="m-top-title news-top-title">
            <h1 class="news-title">Open-source AI models gain ground in 2026</h1>
            <div class="news-section-date news-text"><span class="section">Technology</span><span class="date">23:11, 31-Dec-2026</span></div>
            <div class="news-author-updtime"><p class="J_news-statistics news-author-name">CGTN</p></div>
          </div>
          <div id="cmsMainContent" class="m-content" data-id="1TkTestId">
            <div class="cmsImage">
              <img src="/img/photo.png" width="1024" height="576" alt="A developer tests an open-source AI model at a lab in Beijing. /CFP" />
              <div class="imageCaption">
                <div class="title visibility-hide">A developer tests an open-source AI model at a lab in Beijing. /CFP</div>
                <div class="wrapper-visible"><p class="title">A developer tests an open-source AI model at a lab in Beijing. /CFP</p></div>
              </div>
            </div>
            <div class="text  en">
              <p>CGTN_P1: Open-source artificial intelligence models released by Chinese teams attracted a rapidly growing community of developers over the past year, according to industry reports published this week.</p>
              <p>CGTN_P2: Downloads of several widely used model families climbed sharply on global hosting platforms, with smaller versions finding their way into laptops, phones and classroom projects.</p>
              <p>CGTN_P3: Researchers said the shift has been driven by transparent licensing, detailed technical documentation and tools that make it easier for small companies to adapt models to local languages.</p>
              <p>CGTN_P4: At a developer conference in Shanghai, engineers demonstrated how a compact model could answer questions and summarize documents on a device without sending data to a remote server.</p>
            </div>
            <div class="cmsImage">
              <img src="/img/hero.png" width="1024" height="576" alt="Visitors try a robot dog at a technology expo in Shanghai. /Xinhua" />
              <div class="imageCaption">
                <div class="title visibility-hide">Visitors try a robot dog at a technology expo in Shanghai. /Xinhua</div>
                <div class="title">Visitors try a robot dog at a technology expo in Shanghai. /Xinhua</div>
              </div>
            </div>
            <div class="text  en">
              <p>CGTN_P5: Analysts cautioned that open weights alone do not guarantee lasting success, pointing to the cost of computing power, security reviews and the steady maintenance that production systems demand.</p>
              <p>CGTN_P6: Several universities have added courses built around open models, allowing students to inspect training code and experiment with fine-tuning on modest hardware budgets.</p>
              <p>CGTN_P7: For the coming year, developers said they expect more attention to safety evaluations, multilingual benchmarks and clear rules for how model weights may be reused commercially.</p>
            </div>
            <div class="sourceTextDiv"></div>
          </div>
          <div class="comment_con comment_con1TkTestId"><iframe src="about:blank"></iframe></div>
        </div>
        <div class="cg-detail-right">
          <div class="relatedStories">
            <p>RELATED_NOISE: A related story teaser about semiconductors that must stay out of the reading view.</p>
          </div>
        </div>
      </div>
    </div>
    <div class="newsletterSub J-china-sub">
      <div class="newsletterSubChinaTitle">CHINA NEWS</div>
      <div class="newsletterSubChinaDes">Keep up to date with all the top trends and developments from China with our daily newsletter.</div>
    </div>
  </div>
  <footer><p>Copyright © CGTN. All rights reserved.</p></footer>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 14. China Daily 风格：正文在 .Artical_Content#Content 中               */
/* ------------------------------------------------------------------ */

const CHINADAILY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Cultural tourism gains momentum across China - China Daily</title>
  <meta name="description" content="Theme parks, museums and festivals are drawing visitors across China as travel increasingly centers on participation and shared experiences." />
  <meta name="author" content="GENG FEIFEI" />
  <meta property="og:site_name" content="China Daily">
  <meta property="article:published_time" content="2027-01-02T09:00:00+08:00">
  <style>body { font-family: Arial, sans-serif; margin: 0; }</style>
</head>
<body>
  <header class="site-header"><nav><a href="/">China Daily</a> <a href="/china">China</a></nav></header>
  <div class="main-wrap">
    <div class="Artical_Left Artical_Left_Article">
      <h1>Cultural tourism gains momentum across China</h1>
      <div class="info"><span>By GENG FEIFEI</span><span>2027-01-02 09:00</span></div>
      <div class="Artical_Content" id="Content">
        <p>CHINADAILY_P1: Theme parks and scenic areas across China attracted visitors with interactive performances over the past year, turning museum visits into cross-city journeys and drawing larger crowds during public holidays.</p>
        <p>CHINADAILY_P2: Performers costumed as mythical and historical characters welcomed visitors with warm smiles, pausing for photos and playing casual games that made traditional stories easier for younger audiences to enjoy.</p>
        <p>CHINADAILY_P3: Local tourism authorities said ticket bundles and evening shows helped extend stays, while festivals combining food, music and craft markets brought new spending to smaller cities and rural counties.</p>
      </div>
    </div>
    <aside class="related-news"><p>RELATED_NOISE: A sidebar teaser about shopping festivals that must stay out of the reading view.</p></aside>
  </div>
  <footer><p>Copyright 1995-2027 China Daily. All rights reserved.</p></footer>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 15. Global Times 风格：正文在 .article_content 中，用 <br><br> 分段    */
/* ------------------------------------------------------------------ */

const GLOBALTIMES_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Expert warns of wider regional fallout - Global Times</title>
  <meta name="description" content="A Chinese expert warned that escalating strikes could reshape security calculations across the wider region in the coming months." />
  <meta name="author" content="Xia Wenxin" />
  <meta property="og:site_name" content="Global Times">
  <style>body { font-family: Arial, sans-serif; margin: 0; }</style>
</head>
<body>
  <div class="container article_section">
    <div class="article_page">
      <div class="article">
        <div class="article_top">
          <div class="article_column">WORLD / MID-EAST</div>
          <div class="article_title">Expert warns of wider regional fallout</div>
          <div class="author_share"><span class="author_name">Xia Wenxin</span></div>
        </div>
        <div class="article_content">
          <center><img src="/img/photo.png" alt="Photo: Xinhua" /></center>
          <p class="picture">A missile is seen in the sky over the West Bank city of Hebron. Photo: Xinhua</p>
          <br />GLOBALTIMES_P1: A Chinese analyst said that the decision to escalate strikes at the start of the new year reflected efforts to break a prolonged stalemate and reshape bargaining positions before regional talks resume.<br /><br />GLOBALTIMES_P2: Energy markets and shipping routes have already felt the effects, with insurers raising premiums for vessels passing through nearby waters and airlines rerouting several overnight flights.<br /><br />GLOBALTIMES_P3: Diplomats in the region called for restraint and renewed negotiations, warning that a wider conflict would impose heavy costs on civilians and make post-war reconstruction far more difficult.<br /><br />
        </div>
        <div class="related_article"><p>RELATED_NOISE: A related headline block that must stay out of the reading view.</p></div>
      </div>
    </div>
  </div>
  <footer><p>Copyright © Global Times. All rights reserved.</p></footer>
</body>
</html>`;

export {
  ECONOMIST_SOFT_PAYWALL_HTML,
  SCMP_NEXT_DATA_HTML,
  JSON_LD_HTML,
  GENERIC_DOM_HTML,
  HARD_PAYWALL_HTML,
  NO_ARTICLE_HTML,
  CUSTOM_RULE_HTML,
  PLAIN_TEXT_BODY_HTML,
  ECONOMIST_WALLED_STATE_HTML,
  ECONOMIST_FULL_STATE_HTML,
  SCMP_STATE_HTML,
  SCMP_DOM_ONLY_HTML,
  INDEX_HTML,
  CGTN_HTML,
  CHINADAILY_HTML,
  GLOBALTIMES_HTML,
  buildFlightHTML
};
