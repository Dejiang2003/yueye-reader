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

const ECON_INFOBOX_PARAGRAPH = 'ECON_INFOBOX: A short box explains why consumption taxes matter more than headline rates suggest, and why a broader base would ease the pressure on local governments.';
const ECON_BOOK_INFO = 'Further reading: <em>The Fiscal Labyrinth</em> by A. Author examines how local governments borrow when land sales collapse.';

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
    {
      type: 'PARAGRAPH',
      text: ECON_FULL_PARAGRAPHS[0],
      textHtml: '<span data-caps="initial">C</span><small>hina’s government</small> has grand ambitions, from leading the next industrial revolution to matching American power, but a surprisingly rickety tax base. Its revenues peaked, relative to <small>GDP</small>, in 2018, and have fallen steadily since. The land sales on which local governments rely have collapsed, leaving provinces to borrow against assets that are worth less each year.'
    },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[1], textHtml: ECON_FULL_PARAGRAPHS[1] },
    { type: 'CROSSHEAD', text: 'A tangled tax base' },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[2], textHtml: ECON_FULL_PARAGRAPHS[2] },
    {
      type: 'IMAGE',
      url: 'https://www.economist.com/content-assets/images/20261219_IRD000.jpg',
      altText: 'A ledger and a calculator on a desk',
      caption: { textHtml: '<p>Where the money no longer comes from</p>' },
      credit: 'Chloe Cushman',
      imageType: 'ILLUSTRATION',
      width: 1280,
      height: 720
    },
    { type: 'PULL_QUOTE', textHtml: '<p>Officials understand the arithmetic better than their public statements suggest.</p>' },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[3], textHtml: ECON_FULL_PARAGRAPHS[3] },
    {
      type: 'INFOBOX',
      components: [
        { type: 'PARAGRAPH', text: ECON_INFOBOX_PARAGRAPH, textHtml: ECON_INFOBOX_PARAGRAPH }
      ]
    },
    {
      type: 'UNORDERED_LIST',
      items: [
        { textHtml: '<p>Land sales have collapsed.</p>' },
        { textHtml: '<p>Consumption tax remains low.</p>' },
        { textHtml: '<p>Property tax is still postponed.</p>' }
      ]
    },
    { type: 'BLOCK_QUOTE', textHtml: '<p>ECON_BLOCK_QUOTE: A newspaper is a subscription business with a public conscience.</p>' },
    { type: 'DIVIDER' },
    { type: 'CROSSHEAD', text: 'The long unwinding' },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[4], textHtml: ECON_FULL_PARAGRAPHS[4] },
    { type: 'AD', adCount: 1 },
    { type: 'GENERIC_EMBED', url: 'https://open.spotify.com/episode/econ-fixture' },
    { type: 'BOOK_INFO', textHtml: '<p>' + ECON_BOOK_INFO + '</p>' },
    { type: 'PARAGRAPH', text: ECON_FULL_PARAGRAPHS[5], textHtml: ECON_FULL_PARAGRAPHS[5] }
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
          <br />GLOBALTIMES_P1: A Chinese analyst said that the decision to escalate strikes at the start of the new year reflected efforts to break a prolonged stalemate and reshape bargaining positions before regional talks resume.<br /><br />GLOBALTIMES_P2: Energy markets and shipping routes have already felt the effects, with insurers raising premiums for vessels passing through nearby waters and airlines rerouting several overnight flights.<br /><br />GLOBALTIMES_P3: Diplomats in the region called for restraint and renewed negotiations, warning that a wider conflict would impose heavy costs on civilians and make post-war reconstruction far more difficult.<br /><br />Global Times<br /><br />
        </div>
        <div class="related_article"><p>RELATED_NOISE: A related headline block that must stay out of the reading view.</p></div>
      </div>
    </div>
  </div>
  <footer><p>Copyright © Global Times. All rights reserved.</p></footer>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 16. 大西洋月刊真实结构：DOM 只渲染试读段落，全文在                     */
/*     __NEXT_DATA__.props.pageProps.urqlState.<id>.data（JSON 字符串）  */
/* ------------------------------------------------------------------ */

const ATLANTIC_PARAGRAPHS = [
  'On a rainy Tuesday morning in Baltimore, a small group of editors gathered around a table to look at the numbers from the past year. The figures were not dramatic, but they pointed in an unusual direction: readers were staying longer on pages that asked them for less, not more, and the quietest layouts were winning the morning.',
  'For a decade, digital publishers treated the front page as a crowded bazaar. Alerts, newsletters, podcasts and short videos all competed for the same exhausted minutes, and every redesign added another banner, another prompt, another box asking the reader to subscribe before the first sentence had even been read.',
  'The editors had spent months arguing about the <em>quietly</em> radical idea at the center of their redesign: that a page which asks for less attention might earn more of it. In practice, the change was simple. They moved the sharpest reporting to the top, cut long introductions, and replaced the <a href="/technology/archive/2026/12/a-narrower-door/">narrower door</a> with something closer to a welcome mat.',
  'Not everyone was convinced. Skeptical colleagues warned that generosity on the open web could erode the habit of paying, and that a reader who is never asked is rarely inclined to give. Yet the experiment continued, and the editors watched closely for signs that the bargain had shifted in their favor.',
  'The results arrived slowly, as they always do in newsrooms. Readers who arrived from search engines still rarely subscribed on their first visit, but those who returned three or four times in a month were far more likely to become paying members than the spreadsheet had predicted.',
  'By the end of the year the team had settled on a short list of rules for the next redesign: show the value of the reporting before asking for money, explain clearly what a subscription supports, and keep the reading experience calm on every screen. The last line of the story, they agreed, belongs to the reader.'
];

const ATLANTIC_ARTICLE = {
  __typename: 'Article',
  id: '689055',
  title: 'The Quiet War Over Your Attention',
  dek: 'Why the calmest rooms in journalism are learning to ask for less.',
  authors: [{ displayName: 'Maya Alvarez' }],
  datePublished: '2026-12-28T10:15:00.000Z',
  primaryCategory: 'Ideas',
  leadArt: {
    image: {
      url: 'https://cdn.theatlantic.com/thumbor/atlantic-hero.jpg',
      altText: 'A reader beside a window in morning light',
      captionText: 'A reader sits beside a window in the morning light.',
      attributionText: 'Hannah Park'
    }
  },
  content: [
    { __typename: 'ArticleParagraphContent', innerHtml: ATLANTIC_PARAGRAPHS[0] },
    { __typename: 'ArticleParagraphContent', innerHtml: ATLANTIC_PARAGRAPHS[1] },
    { __typename: 'ArticleSubheadingContent', tagName: 'H2', innerHtml: 'A narrower door' },
    { __typename: 'ArticleParagraphContent', innerHtml: ATLANTIC_PARAGRAPHS[2] },
    {
      __typename: 'ArticleInlineImage',
      url: 'https://cdn.theatlantic.com/thumbor/atlantic-inline.jpg',
      altText: 'A quiet reading room in Baltimore',
      captionText: 'A quiet reading room in Baltimore.',
      attributionText: 'Hannah Park'
    },
    { __typename: 'ArticleParagraphContent', innerHtml: ATLANTIC_PARAGRAPHS[3] },
    { __typename: 'ArticlePullQuoteContent', tagName: 'BLOCKQUOTE', innerHtml: '“A subscription is a promise, not a toll booth,” one editor says.' },
    { __typename: 'ArticleParagraphContent', innerHtml: ATLANTIC_PARAGRAPHS[4] },
    {
      __typename: 'ArticleListContent',
      tagName: 'UL',
      innerHtml: '<li>Ask at the right moment.</li><li>Explain what the reporting costs.</li><li>Make the reading experience calm.</li>'
    },
    { __typename: 'ArticleParagraphContent', innerHtml: ATLANTIC_PARAGRAPHS[5] },
    { __typename: 'ArticleParagraphContent', innerHtml: null },
    { __typename: 'ArticleParagraphContent', innerHtml: '<iframe src="https://www.youtube.com/embed/atlantic123" title="Video"></iframe>IFRAME_FALLBACK_SHOULD_NOT_APPEAR' },
    { __typename: 'ArticleRelatedLinksContent', innerHtml: 'RELATED_LINK_NOISE: A related story teaser that must stay out of the reading view.' }
  ]
};

const ATLANTIC_LD = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  isAccessibleForFree: false,
  headline: ATLANTIC_ARTICLE.title,
  description: ATLANTIC_ARTICLE.dek,
  datePublished: ATLANTIC_ARTICLE.datePublished,
  articleSection: 'Ideas',
  author: { '@type': 'Person', name: 'Staff Writer' },
  publisher: { '@type': 'Organization', name: 'The Atlantic' }
};

const ATLANTIC_NEXT_DATA = {
  props: {
    pageProps: {
      urqlState: {
        '1781377907': { data: JSON.stringify({ article: ATLANTIC_ARTICLE }) },
        '1842093301': {
          data: JSON.stringify({
            navigation: {
              items: Array.from({ length: 24 }, (_, i) => ({ label: 'Section ' + i, url: '/section-' + i }))
            }
          })
        }
      }
    }
  },
  page: '/[section]/archive/[year]/[month]/[slug]',
  query: {}
};

const ATLANTIC_STATE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>The Quiet War Over Your Attention - The Atlantic</title>
  <meta property="og:title" content="The Quiet War Over Your Attention">
  <meta property="og:description" content="META_DESCRIPTION_PLACEHOLDER_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="The Atlantic">
  <meta property="og:image" content="https://cdn.theatlantic.com/thumbor/atlantic-hero.jpg">
  <meta property="article:section" content="Ideas">
  <script type="application/ld+json">${JSON.stringify(ATLANTIC_LD).replace(/<\//g, '<\\/')}</script>
  <style>
    body { margin: 0; font-family: Georgia, serif; color: #1c2330; }
    .ArticleBody_root__k9x2p { max-width: 680px; margin: 0 auto; padding: 24px; }
    .Paywall_root__p1x9 { position: fixed; inset: 0; background: rgba(10, 15, 25, .72); color: #111; z-index: 9999; }
  </style>
</head>
<body>
  <header class="SiteHeader_root__q1"><nav><a href="/">The Atlantic</a> <a href="/subscribe">Subscribe</a></nav></header>
  <main id="main-content">
    <article id="main-article" class="ArticleLayout_article__x7k2">
      <header>
        <div class="Rubric_rubric__r2">Ideas</div>
        <h1>The Quiet War Over Your Attention</h1>
        <div class="byline">By Staff Writer</div>
      </header>
      <div itemprop="articleBody" class="ArticleBody_root__k9x2p">
        <p>${ATLANTIC_PARAGRAPHS[0]}</p>
        <p>${ATLANTIC_PARAGRAPHS[1]}</p>
        <div class="Paywall_root__p1x9" role="dialog" aria-modal="true">
          <p>To read this story, sign in, start your free trial, or subscribe today.</p>
          <a href="/subscribe">Subscribe</a>
        </div>
      </div>
      <aside class="ArticleRecirc_inline__q8">
        <p>SIDEBAR_NOISE: A related story teaser that must stay out of the reading view.</p>
      </aside>
    </article>
  </main>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(ATLANTIC_NEXT_DATA).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 17. 纽约时报：window.__preloadedData → sprinkledBody.content          */
/* ------------------------------------------------------------------ */

const NYT_PARAGRAPHS = [
  'For most of the past decade, editors treated the long read as a luxury that fewer and fewer readers had time for. The numbers told a different story. Across a dozen newsrooms, readers who opened a story of more than four thousand words were finishing it at higher rates than those who clicked on a short brief, and they were far more likely to come back the next day.',
  'The revival has been quiet but steady. Newsletters devoted to a single essay now routinely outdraw breaking-news alerts, and podcasts built around one reported feature find audiences that once belonged only to daily shows. Publishers have noticed that depth, when it is well paced, can hold attention rather than compete with it.',
  'In the newsroom, the shift has changed how assignments are handed out. Reporters are given time to follow documents and interview people more than once, and editors are asked to protect the middle of a story rather than cut it for length. The result, several writers said, is work that feels less like a product and more like an argument with a beginning, a middle and an end.',
  'None of this means that short stories are disappearing. Wire updates and quick explainers still pay the bills, and readers still reach for them during a busy morning. But the long read has found a new place in the habits of people who pay for journalism: it is what they save for the weekend, and increasingly what they subscribe to keep.',
  'Whether the trend lasts will depend on whether publishers trust it. A long story cannot be optimized for the same metrics as a headline, and the newsrooms that treat it as a temporary experiment tend to lose the writers who make it possible. The editors who spoke for this article were optimistic, but they were also careful to add one condition: keep the ending worth the walk.'
];

const NYT_PRELOADED = {
  loaderData: {
    data: {
      article: {
        __typename: 'Article',
        firstPublished: '2026-12-27T12:00:00.000Z',
        experimental: '__UNDEFINED_TOKEN__',
        sprinkledBody: {
          __typename: 'DocumentBlock',
          content: [
            {
              __typename: 'HeaderBasicBlock',
              headline: { content: [{ text: 'The Quiet Return of the Long Read' }] },
              summary: { content: [{ text: 'Why slower stories are finding a larger audience again.' }] },
              byline: { bylines: [{ renderedRepresentation: 'By Nora Bennett' }] },
              ledeMedia: [{
                __typename: 'Image',
                crops: [{ renditions: [{ url: 'https://static01.nyt.com/images/2026/12/27/nyt-hero.jpg' }] }],
                altText: 'A reader with a newspaper',
                caption: { content: [{ text: 'A reader in a Brooklyn café.' }] },
                credit: 'Hannah Park'
              }]
            },
            { __typename: 'ParagraphBlock', content: [{ text: NYT_PARAGRAPHS[0] }] },
            { __typename: 'ParagraphBlock', content: [{ text: NYT_PARAGRAPHS[1] }] },
            { __typename: 'Heading2Block', content: [{ text: 'A slower kind of story' }] },
            {
              __typename: 'ParagraphBlock',
              content: [
                { text: 'NYT_RICH: Readers are returning to ' },
                { text: 'long-form reporting', formats: [{ __typename: 'BoldFormat' }] },
                { text: ' because it offers ' },
                { text: 'a calmer rhythm', formats: [{ __typename: 'ItalicFormat' }] },
                { text: ' than the feed, according to ' },
                { text: 'a new industry survey', formats: [{ __typename: 'LinkFormat', url: 'https://www.nytimes.com/2026/12/27/business/media/survey.html' }] },
                { text: '.' }
              ]
            },
            {
              __typename: 'Image',
              crops: [{ renditions: [{ url: 'https://static01.nyt.com/images/2026/12/27/nyt-inline.jpg' }] }],
              altText: 'A reading room in Manhattan',
              caption: { content: [{ text: 'A reading room in Manhattan.' }] },
              credit: 'Hiroko Masuike/The New York Times'
            },
            { __typename: 'ParagraphBlock', content: [{ text: NYT_PARAGRAPHS[2] }] },
            { __typename: 'BlockquoteBlock', content: [{ text: '“A long story is a promise that the ending is worth the walk,” one editor said.' }] },
            {
              __typename: 'ListBlock',
              content: [
                { __typename: 'ListItemBlock', content: [{ __typename: 'ParagraphBlock', content: [{ text: 'Give the opening room to breathe.' }] }] },
                { __typename: 'ListItemBlock', content: [{ __typename: 'ParagraphBlock', content: [{ text: 'Let the reporting carry the pace.' }] }] }
              ]
            },
            { __typename: 'ParagraphBlock', content: [{ text: NYT_PARAGRAPHS[3] }] },
            { __typename: 'RelatedLinksBlock', content: [{ text: 'NYT_RELATED_NOISE: A related story teaser.' }] },
            { __typename: 'EmailSignupBlock', content: [{ text: 'NYT_NEWSLETTER_NOISE: Sign up for our newsletter.' }] },
            { __typename: 'Dropzone', content: [] },
            { __typename: 'ParagraphBlock', content: [{ text: NYT_PARAGRAPHS[4] }] }
          ]
        }
      }
    }
  },
  initialData: { data: {} }
};

const NYT_PRELOADED_SCRIPT = 'window.__preloadedData = ' +
  JSON.stringify(NYT_PRELOADED).replace('"__UNDEFINED_TOKEN__"', 'undefined') +
  ';\nwindow.__preloadedData.checkGate = {"mode":"test"};';

const NYT_LD = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  isAccessibleForFree: false,
  headline: 'The Quiet Return of the Long Read',
  description: 'NYT_LD_DESCRIPTION_SHOULD_BE_REPLACED',
  author: { '@type': 'Person', name: 'Staff Writer' },
  datePublished: '2020-01-01T00:00:00.000Z',
  articleSection: 'Media'
};

const NYT_PRELOADED_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>The Quiet Return of the Long Read - The New York Times</title>
  <meta property="og:title" content="The Quiet Return of the Long Read">
  <meta property="og:description" content="META_DESCRIPTION_PLACEHOLDER_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="The New York Times">
  <meta property="og:image" content="https://static01.nyt.com/images/2026/12/27/nyt-hero.jpg">
  <script type="application/ld+json">${JSON.stringify(NYT_LD).replace(/<\//g, '<\\/')}</script>
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>The Quiet Return of the Long Read</h1>
      <div class="byline">By Staff Writer</div>
      <section name="articleBody" data-testid="article-body">
        <p>${NYT_PARAGRAPHS[0]}</p>
        <p>${NYT_PARAGRAPHS[1]}</p>
        <p role="note">Subscribe to The Times to read as many articles as you like.</p>
      </section>
      <div id="gateway-content" data-testid="gateway-content"><p>Subscribe to continue reading.</p></div>
    </article>
  </main>
  <script>${NYT_PRELOADED_SCRIPT}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 18. BBC：window.__INITIAL_DATA__（双重编码 JSON）中的内容块           */
/* ------------------------------------------------------------------ */

const BBC_PARAGRAPHS = [
  'BBC_P1: When Sheffield’s council approved its latest planting plan, few residents noticed that the document included a promise to put a tree in the ground for every new home built in the city. Two summers later the first saplings are already lining streets that once baked in the afternoon sun, and officials say the change is measurable.',
  'BBC_P2: The programme is part of a wider effort by northern cities to treat shade as public infrastructure rather than decoration. Surveys suggest that streets with mature tree cover can be several degrees cooler on the hottest days, and health officials link the difference to fewer emergency calls during heatwaves.',
  'BBC_P3: Funding remains the hardest part. Councils must pay for watering and pruning for years before a young tree provides any shade, and budget cuts have forced several authorities to rely on volunteers. Even so, the officials behind the Sheffield plan argue that the long wait is the point.',
  'BBC_LAST: Back on the street where the first trees were planted, a shopkeeper said she had already noticed a difference in the afternoons. She was not sure whether it was the shade or simply the sight of something growing, but she had started putting a chair outside the door.'
];

const BBC_ARTICLE = {
  headline: 'Why cities are planting more trees',
  contributor: { title: 'By Lena Morris', subtitle: 'Environment correspondent' },
  metadata: {
    seoHeadline: 'Why cities are planting more trees',
    description: 'Shade, cooler streets and a little patience: how urban forests are growing.'
  },
  firstPublished: '2026-12-26T08:00:00.000Z',
  content: {
    model: {
      blocks: [
        {
          type: 'text',
          model: {
            blocks: [
              { type: 'paragraph', model: { blocks: [{ type: 'fragment', model: { text: BBC_PARAGRAPHS[0], attributes: [] } }] } },
              {
                type: 'paragraph',
                model: {
                  blocks: [
                    { type: 'fragment', model: { text: 'BBC_RICH: Councillors are ' } },
                    { type: 'fragment', model: { text: 'quietly', attributes: ['italic'] } },
                    { type: 'fragment', model: { text: ' backing a plan to ' } },
                    { type: 'urlLink', model: { locator: 'https://www.bbc.com/news/articles/trees-report', text: 'plant a tree for every new home' } },
                    { type: 'fragment', model: { text: ', a policy officials say could cool streets by several degrees.' } }
                  ]
                }
              },
              {
                type: 'unorderedList',
                model: {
                  blocks: [
                    { type: 'listItem', model: { blocks: [{ type: 'fragment', model: { text: 'Plant native species first.' } }] } },
                    { type: 'listItem', model: { blocks: [{ type: 'fragment', model: { text: 'Water young trees for two summers.' } }] } }
                  ]
                }
              }
            ]
          }
        },
        {
          type: 'subheadline',
          model: { blocks: [{ type: 'paragraph', model: { blocks: [{ type: 'fragment', model: { text: 'Cooler streets' } }] } }] }
        },
        {
          type: 'image',
          model: {
            image: {
              originalSrc: 'https://ichef.bbci.co.uk/news/976/cpsprodpb/bbc-tree.jpg',
              src: 'https://ichef.bbci.co.uk/news/660/cpsprodpb/bbc-tree.jpg',
              alt: 'A tree-lined street'
            },
            caption: {
              type: 'text',
              model: { blocks: [{ type: 'paragraph', model: { blocks: [{ type: 'fragment', model: { text: 'Trees along a residential street in Sheffield.' } }] } }] }
            }
          }
        },
        {
          type: 'text',
          model: {
            blocks: [
              { type: 'paragraph', model: { blocks: [{ type: 'fragment', model: { text: BBC_PARAGRAPHS[1] } }] } },
              {
                type: 'orderedList',
                model: {
                  blocks: [
                    { type: 'listItem', model: { blocks: [{ type: 'fragment', model: { text: 'Survey the pavement for underground pipes.' } }] } },
                    { type: 'listItem', model: { blocks: [{ type: 'fragment', model: { text: 'Choose a species that suits the soil.' } }] } }
                  ]
                }
              }
            ]
          }
        },
        { type: 'video', model: { caption: 'BBC_VIDEO_NOISE' } },
        { type: 'links', model: { blocks: [{ type: 'link', model: { text: 'BBC_LINKS_NOISE' } }] } },
        {
          type: 'text',
          model: { blocks: [{ type: 'paragraph', model: { blocks: [{ type: 'fragment', model: { text: BBC_PARAGRAPHS[2] } }] } }] }
        },
        {
          type: 'text',
          model: { blocks: [{ type: 'paragraph', model: { blocks: [{ type: 'fragment', model: { text: BBC_PARAGRAPHS[3] } }] } }] }
        }
      ]
    }
  }
};

const BBC_INITIAL_DATA = { data: { 'article?bbc-test': { data: BBC_ARTICLE }, 'media-experience?x': { data: {} } } };
const BBC_INITIAL_DATA_SCRIPT = 'window.__INITIAL_DATA__=' + JSON.stringify(JSON.stringify(BBC_INITIAL_DATA)) + ';';

const BBC_LD = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  isAccessibleForFree: false,
  headline: 'Why cities are planting more trees',
  description: 'BBC_LD_DESCRIPTION_SHOULD_BE_REPLACED'
};

const BBC_INITIAL_DATA_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Why cities are planting more trees - BBC News</title>
  <meta property="og:title" content="Why cities are planting more trees">
  <meta property="og:description" content="META_DESCRIPTION_PLACEHOLDER_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="BBC News">
  <meta name="author" content="DOM Author">
  <meta property="article:published_time" content="2020-01-01T00:00:00.000Z">
  <script type="application/ld+json">${JSON.stringify(BBC_LD).replace(/<\//g, '<\\/')}</script>
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>Why cities are planting more trees</h1>
      <div data-component="byline-block">By DOM Author</div>
      <div data-component="text-block"><p>${BBC_PARAGRAPHS[0]}</p></div>
      <div data-component="links-block"><p>BBC_DOM_NOISE: More on this story</p></div>
    </article>
  </main>
  <script>${BBC_INITIAL_DATA_SCRIPT}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 19. 日经亚洲：__NEXT_DATA__ pageProps.data.body（HTML）              */
/* ------------------------------------------------------------------ */

const NIKKEI_BODY_HTML = [
  '<p>NIKKEI_P1: Japan’s chipmakers are entering the new year with their fullest order books since the pandemic, as automakers and data-centre operators race to secure supplies of power-management semiconductors. Executives say the recovery is broader than the boom in artificial-intelligence chips that dominated headlines last year.</p>',
  '<p>NIKKEI_RICH: The centre of gravity is shifting to <a href="/Business/2026/12/29/japan-fab-kumamoto">a new fab in Kumamoto</a>, where the company is <em>quietly</em> expanding capacity for the mature chips used in cars and factory robots.</p>',
  '<h2>A new cycle</h2>',
  '<figure><img src="https://www.asia.nikkei.com/images/2026/12/1229/nikkei-inline.jpg" alt="A silicon wafer"><figcaption>A worker inspects a silicon wafer in Kumamoto.</figcaption></figure>',
  '<p>NIKKEI_P3: Analysts caution that the cycle is still young. Equipment orders remain uneven, and export controls continue to complicate planning for companies that sell to both Chinese and American customers, forcing many of them to duplicate production lines.</p>',
  '<blockquote>“The next two years will decide who controls the supply chain,” one executive said.</blockquote>',
  '<ul><li>Wafer capacity is expected to rise by a fifth.</li><li>Equipment orders are recovering.</li><li>Export curbs remain a risk.</li></ul>',
  '<p>NIKKEI_LAST: For the engineers in Kumamoto, the debate in Tokyo feels distant. What matters is that the new line is scheduled to start trial production in the spring, and that the orders for its output already stretch into the following year.</p>'
].join('');

const NIKKEI_NEXT_DATA = {
  props: {
    pageProps: {
      data: {
        headline: 'Japan’s chipmakers bet on a new cycle',
        subhead: 'Export controls and a weak yen are redrawing the supply chain.',
        byline: 'Kenji Watanabe',
        primaryTag: { name: 'Technology' },
        datePublished: '2026-12-29T02:00:00.000Z',
        image: { imageUrl: 'https://www.asia.nikkei.com/images/2026/12/1229/nikkei-hero.jpg' },
        fullCaption: 'A technician checks equipment at a semiconductor plant in Kumamoto.',
        body: NIKKEI_BODY_HTML
      }
    }
  }
};

const NIKKEI_LD = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  isAccessibleForFree: false,
  headline: 'NIKKEI_LD_HEADLINE_SHOULD_BE_REPLACED'
};

const NIKKEI_STATE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Japan’s chipmakers bet on a new cycle - Nikkei Asia</title>
  <meta property="og:title" content="NIKKEI_DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="META_DESCRIPTION_PLACEHOLDER_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="Nikkei Asia">
  <meta name="author" content="DOM Author">
  <script type="application/ld+json">${JSON.stringify(NIKKEI_LD).replace(/<\//g, '<\\/')}</script>
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>NIKKEI_DOM_TITLE_SHOULD_BE_REPLACED</h1>
      <div class="article-body"><p>NIKKEI_DOM_TEASER: Japan’s chipmakers are entering the new year with their fullest order books since the pandemic.</p></div>
      <div class="paywall-overlay"><p>Subscribe to continue reading.</p></div>
    </article>
  </main>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(NIKKEI_NEXT_DATA).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 20. 华盛顿邮报：Arc XP __NEXT_DATA__.props.pageProps.globalContent   */
/* ------------------------------------------------------------------ */

const WAPO_PARAGRAPHS = [
  'WAPO_P1: The Senate stayed in session past midnight on Monday, voting through a short-term funding measure hours before agencies were due to run out of money. The chamber was nearly empty by the time the tally was read, and the handful of senators who remained offered little commentary as they left.',
  'WAPO_P3: Lawmakers from both parties described the vote as a reprieve rather than a solution. The measure keeps the government open through March, but it leaves unresolved the disputes over disaster aid and defense spending that have stalled negotiations since the autumn, and leaders have already begun trading blame for the next deadline.',
  'WAPO_LAST: Outside the Capitol, staffers who had spent the night preparing for a shutdown packed up boxes and went home. One aide, asked whether the deal would hold, said only that the next few weeks would be quieter than the last few hours — and that nobody in the building was treating the calm as settled.'
];

const WAPO_GLOBAL_CONTENT = {
  headlines: { basic: 'The Senate’s long night' },
  description: { basic: 'A late deal ended a shutdown threat, but the fight over the funding bill is far from over.' },
  credits: { by: [{ name: 'Elena Ruiz' }, { name: 'Marcus Lee' }] },
  publish_date: '2026-12-29T23:30:00.000Z',
  primary_section: { name: 'Politics' },
  promo_items: {
    basic: {
      type: 'image',
      url: 'https://www.washingtonpost.com/wp-apps/imrs.php?src=https://arc-anglerfish-washpost-prod-washpost.s3.amazonaws.com/wapo-hero.jpg',
      caption: 'The Capitol at dusk.',
      credits_caption_display: 'The Capitol at dusk. (Alex Brandon/AP)'
    }
  },
  content_elements: [
    { type: 'text', content: WAPO_PARAGRAPHS[0] },
    { type: 'header', level: 2, content: 'A deal at dawn' },
    {
      type: 'text',
      content: 'WAPO_RICH: Negotiators described the agreement as <a href="/politics/2026/12/29/shutdown-deal/">a procedural gambit</a> that would keep agencies funded while talks continue, <em>quietly</em> pushing the hardest votes into the new year.'
    },
    {
      type: 'image',
      url: 'https://www.washingtonpost.com/wp-apps/imrs.php?src=https://arc-anglerfish-washpost-prod-washpost.s3.amazonaws.com/wapo-inline.jpg',
      caption: 'Senators leave the chamber.',
      credits_caption_display: 'Senators leave the chamber. (Photo: Alex Brandon/AP)'
    },
    { type: 'text', content: WAPO_PARAGRAPHS[1] },
    { type: 'quote', content_elements: [{ type: 'text', content: '“We were one vote away from a very different morning,” said one aide.' }] },
    {
      type: 'list',
      list_type: 'unordered',
      items: [
        { content: 'The bill funds agencies through March.' },
        { content: 'A second vote is expected on Friday.' }
      ]
    },
    { type: 'interstitial_link', content: 'WAPO_RELATED_NOISE: Read more about the budget fight' },
    { type: 'video', content: 'WAPO_VIDEO_NOISE' },
    { type: 'text', content: WAPO_PARAGRAPHS[2] }
  ]
};

const WAPO_NEXT_DATA = { props: { pageProps: { globalContent: WAPO_GLOBAL_CONTENT } } };

const WAPO_LD = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  isAccessibleForFree: false,
  headline: 'WAPO_LD_HEADLINE_SHOULD_BE_REPLACED'
};

const WASHINGTONPOST_ARC_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>The Senate’s long night - The Washington Post</title>
  <meta property="og:title" content="WAPO_DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="META_DESCRIPTION_PLACEHOLDER_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="The Washington Post">
  <meta property="og:image" content="https://www.washingtonpost.com/wp-apps/imrs.php?src=https://arc-anglerfish-washpost-prod-washpost.s3.amazonaws.com/wapo-hero.jpg">
  <script type="application/ld+json">${JSON.stringify(WAPO_LD).replace(/<\//g, '<\\/')}</script>
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>WAPO_DOM_TITLE_SHOULD_BE_REPLACED</h1>
      <div class="teaser"><p>WAPO_DOM_TEASER: The Senate stayed in session past midnight on Monday.</p></div>
      <div class="paywall-overlay"><p>Subscribe to continue reading.</p></div>
    </article>
  </main>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(WAPO_NEXT_DATA).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

const WAPO_PREVIEW_GLOBAL_CONTENT = {
  headlines: { basic: 'Iran’s foreign minister says country is primed for more war in 2027' },
  description: { basic: 'President Donald Trump is reportedly weighing a fresh round of military strikes on Iran after 10 months of conflict.' },
  credits: { by: [{ name: 'Cate Cadell' }] },
  publish_date: '2026-12-31T18:14:15.070Z',
  primary_section: { name: 'Middle East' },
  restricted: true,
  content_restrictions: { content_code: 'default' },
  promo_items: {
    basic: {
      type: 'image',
      url: 'https://www.washingtonpost.com/wp-apps/imrs.php?src=https://arc-anglerfish-washpost-prod-washpost.s3.amazonaws.com/wapo-preview-hero.jpg',
      caption: 'Smoke rises over a port city.',
      credits_caption_display: 'Smoke rises over a port city. (Photo: Alex Flynn/The Washington Post)'
    }
  },
  content_elements: [
    {
      type: 'image',
      url: 'https://www.washingtonpost.com/wp-apps/imrs.php?src=https://arc-anglerfish-washpost-prod-washpost.s3.amazonaws.com/wapo-preview-lead.jpg',
      caption: 'WAPO_PREVIEW_IMAGE_CAPTION',
      credits_caption_display: 'WAPO_PREVIEW_IMAGE_CAPTION (Photo: Alex Flynn/The Washington Post)'
    },
    {
      type: 'text',
      content: 'WAPO_PREVIEW_P1: Iran’s top diplomat issued a defiant New Year’s Eve warning to Washington on Thursday, declaring that his country was more prepared for war than ever as media outlets report President Donald Trump is <a href="https://example.com/iran">weighing</a> a fresh round of military strikes.'
    },
    { type: 'subscribe-cta' }
  ]
};

const WASHINGTONPOST_ARC_PREVIEW_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Iran’s foreign minister says country is primed for more war in 2027 - The Washington Post</title>
  <meta property="og:title" content="Iran’s foreign minister says country is primed for more war in 2027">
  <meta property="og:description" content="President Donald Trump is reportedly weighing a fresh round of military strikes on Iran after 10 months of conflict.">
  <meta property="og:site_name" content="The Washington Post">
  <meta property="og:image" content="https://www.washingtonpost.com/wp-apps/imrs.php?src=https://arc-anglerfish-washpost-prod-washpost.s3.amazonaws.com/wapo-preview-hero.jpg">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>Iran’s foreign minister says country is primed for more war in 2027</h1>
      <div class="meteredContent">
        <div class="teaser-content">
          <div class="article-body" data-qa="article-body"><p data-el="text">WAPO_PREVIEW_P1: Iran’s top diplomat issued a defiant New Year’s Eve warning to Washington on Thursday.</p></div>
          <div class="article-body type-subscribe-cta" data-qa="article-body"></div>
        </div>
      </div>
      <div class="paywall"><p>Subscribe to continue reading.</p></div>
    </article>
  </main>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { globalContent: WAPO_PREVIEW_GLOBAL_CONTENT } } }).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 20b. 华盛顿邮报新版页面（Astro / Offwhite）：DOM 正文块，无 __NEXT_DATA__ */
/* ------------------------------------------------------------------ */

const WASHINGTONPOST_MODERN_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Only 22 days in office, Israel’s Eisenkot takes risk of renewed war on Iran - The Washington Post</title>
  <meta property="og:title" content="WAPO_NEW_OG_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="By joining U.S. President Donald Trump in attacking Iran, Gadi Eisenkot risks angering U.S. Democrats and political fractures at home.">
  <meta property="og:site_name" content="The Washington Post">
  <meta name="author" content="Jane Reporter, Tom Editor">
  <meta property="article:published_time" content="2027-01-02T15:21:54.890Z">
  <meta property="article:section" content="Middle East">
  <meta property="og:image" content="https://www.washingtonpost.com/wp-apps/imrs.php?src=https://cloudfront-us-east-1.images.arcpublishing.com/wapo/wapo-modern-hero.jpg">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <article data-wapo-article-id="WAPO-MODERN-1" data-wapo-canonical-url="/world/2027/01/02/modern-template-test/">
    <header>
      <nav data-qa="secondary-nav"><a href="/world/">World</a><a href="/world/middle-east/">Middle East</a></nav>
      <h1>WAPO_NEW_H1: Only 22 days in office, Israel’s Eisenkot takes risk of renewed war on Iran</h1>
      <p class="deck">By joining U.S. President Donald Trump in attacking Iran, Gadi Eisenkot risks angering U.S. Democrats and political fractures at home.</p>
      <wp-date-line><time datetime="2027-01-02T15:21:54.890Z"><span data-article-datetime="2027-01-02T15:21:54.890Z">Today at 10:21 a.m. EST</span></time></wp-date-line>
      <div class="_byline"><span><span>By </span><a href="/people/jane-reporter/">Jane Reporter</a>, <a href="/people/tom-editor/">Tom Editor</a></span></div>
    </header>
    <div class="_xetq0ak3 meteredContent" data-article-body="">
      <div class="_wrap">
        <div data-article-content=""><p>WAPO_NEW_P1: TEL AVIV — Shortly before he became prime minister of Israel on Dec. 10, Gadi Eisenkot told his politically divided country that he saw no urgent need to strike Iran.</p></div>
        <div data-article-content=""><p>WAPO_NEW_P2: On Friday, 22 days after his swearing-in ceremony, Eisenkot joined President Donald Trump to do just that — reigniting a simmering war that since its start 10 months ago has failed to dislodge the Iranian regime or fully disable Tehran’s nuclear program.</p></div>
        <div data-article-content=""><h2>WAPO_NEW_H2: A new template</h2></div>
        <div data-article-content=""><p>WAPO_NEW_RICH: The attack was agreed during a brief <a href="https://www.washingtonpost.com/politics/2026/12/22/meeting/">meeting</a> at Mar-a-Lago on Dec. 22, according to a person familiar with the discussions, who spoke on the condition of anonymity to discuss sensitive operational details.</p></div>
        <div data-article-content=""><figure><img src="https://www.washingtonpost.com/wp-apps/imrs.php?src=https://cloudfront-us-east-1.images.arcpublishing.com/wapo/wapo-modern-inline.jpg&amp;w=1440" alt="A newsroom"><figcaption>WAPO_NEW_CAPTION: Reporters at work. (Photo: Jane Doe/The Washington Post)</figcaption></figure></div>
        <div data-article-content=""><blockquote>WAPO_NEW_QUOTE: The renewed war risks blowback from Democrats who are vowing to use their new control of Congress to stop it.</blockquote></div>
        <div data-article-content=""><ul><li>WAPO_NEW_LI1: Democrats take control of Congress this week.</li><li>WAPO_NEW_LI2: A second vote is expected on Friday.</li></ul></div>
        <div data-article-content=""><div class="_pi8wpihk"><wp-island name="autoRecirc" data-state="waiting"><div></div></wp-island></div></div>
        <div data-article-content=""><p>WAPO_NEW_P3: For Israel’s new leader, the joint operation with the United States has already sparked retaliatory Iranian missile salvoes at Tel Aviv, and sent much of Israel into emergency mode.</p></div>
        <div data-article-content=""><p>WAPO_NEW_LAST: Beyond that, the political repercussions at home and abroad are highly uncertain, especially with Eisenkot leading a fragile minority government coalition.</p></div>
      </div>
    </div>
    <div class="_article-footer">
      <div data-continuous-article-previews="">
        <article data-article-preview="other-1">
          <h2>WAPO_NEW_NOISE: What others are reading</h2>
          <p>WAPO_NEW_NOISE_P: A related story preview that should not enter the article body.</p>
          <a href="/world/other/" data-article-preview-open="">Continue reading · 5 min</a>
        </article>
      </div>
      <p class="_bio">By Jane Reporter Jane Reporter is a reporter covering the Middle East.</p>
    </div>
  </article>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 21. 环球邮报：Arc XP Fusion.globalContent（内联脚本）                 */
/* ------------------------------------------------------------------ */

const GLOBE_PARAGRAPHS = [
  'GLOBE_P1: On the edge of Hudson Bay, a small port that once closed for the long winter is now negotiating for a second railway line. The town’s harbour authority says warmer summers have stretched the shipping season by several weeks, and that the change has attracted interest from mining companies and logistics firms that had long ignored the northern route.',
  'GLOBE_P3: The promise of year-round traffic is still distant, and residents are divided about what it would mean. Supporters point to jobs and investment that have not been seen since the last mine closed, while critics warn that a larger port would bring more ships, more traffic and more pressure on a coastline that is already changing quickly.',
  'GLOBE_LAST: For now, the harbour’s cranes work only a few months a year, and the icebreakers arrive when the ice allows. The town’s mayor said she preferred to think of the port as a bet on a colder future — one in which the north matters more, not less, and where the long wait is part of the plan.'
];

const GLOBE_GLOBAL_CONTENT = {
  headlines: { basic: 'The port city betting on a colder future' },
  description: { basic: 'Icebreakers, cold storage and a new railway are redrawing the map of northern trade.' },
  credits: { by: [{ name: 'Claire Dubois' }] },
  publish_date: '2026-12-30T11:00:00.000Z',
  primary_section: { name: 'Business' },
  promo_items: {
    basic: {
      type: 'image',
      url: 'https://www.theglobeandmail.com/resizer/v2/globe-hero.jpg',
      caption: 'A container ship in a northern harbour.',
      credits_caption_display: 'A container ship in a northern harbour. (Photo: Claire Dubois)'
    }
  },
  content_elements: [
    { type: 'text', content: GLOBE_PARAGRAPHS[0] },
    {
      type: 'text',
      content: 'GLOBE_RICH: The plan depends on a <strong>cold chain</strong> that can move medicine and fresh food to communities that currently wait for flights, and on <a href="/business/article-northern-port/">a second railway</a> that would connect the harbour to the interior.'
    },
    { type: 'header', level: 3, content: 'A colder future' },
    {
      type: 'image',
      url: 'https://www.theglobeandmail.com/resizer/v2/globe-inline.jpg',
      caption: 'Cranes at the harbour.',
      credits_caption_display: 'Cranes at the harbour. (Photo: Evan Mitsui)'
    },
    { type: 'text', content: GLOBE_PARAGRAPHS[1] },
    {
      type: 'list',
      list_type: 'ordered',
      items: [
        { content: 'Extend the icebreaking season.' },
        { content: 'Double cold-storage capacity.' }
      ]
    },
    { type: 'text', content: GLOBE_PARAGRAPHS[2] }
  ]
};

const GLOBE_LD = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  isAccessibleForFree: false,
  headline: 'GLOBE_LD_HEADLINE_SHOULD_BE_REPLACED'
};

const GLOBEANDMAIL_ARC_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>The port city betting on a colder future - The Globe and Mail</title>
  <meta property="og:title" content="GLOBE_DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="META_DESCRIPTION_PLACEHOLDER_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="The Globe and Mail">
  <meta property="og:image" content="https://www.theglobeandmail.com/resizer/v2/globe-hero.jpg">
  <script type="application/ld+json">${JSON.stringify(GLOBE_LD).replace(/<\//g, '<\\/')}</script>
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article id="content-gate"></article>
    <h1>GLOBE_DOM_TITLE_SHOULD_BE_REPLACED</h1>
    <div class="c-paywall"><p>Subscribe to continue reading.</p></div>
  </main>
  <script>window.Fusion = window.Fusion || {}; Fusion.globalContent = ${JSON.stringify(GLOBE_GLOBAL_CONTENT).replace(/<\//g, '<\\/')};</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 22. 彭博社：__NEXT_DATA__.props.pageProps.story.body 文档 AST        */
/* ------------------------------------------------------------------ */

const BLOOMBERG_STORY = {
  headline: 'Copper’s quiet rally',
  summary: '<p>Empty warehouses and falling processing fees point to a tighter market.</p>',
  byline: 'Bloomberg News',
  publishedAt: '2026-12-28T06:00:00.000Z',
  updatedAt: '2026-12-28T09:30:00.000Z',
  site: 'markets',
  label: 'Markets',
  socialImageUrl: 'https://assets.bwbx.io/images/users/iqjWHBFdfxIU/bb-hero.jpg',
  ledeImageUrl: 'https://assets.bwbx.io/images/users/iqjWHBFdfxIU/bb-lede.webp',
  contentAccess: { isMetered: true, registrationWall: false },
  premium: false,
  body: {
    type: 'document',
    data: {},
    content: [
      { type: 'inline-newsletter', data: { position: 'top' }, content: [] },
      {
        type: 'paragraph',
        data: {},
        content: [{
          type: 'text',
          value: 'BB_P1: Copper’s quiet rally began in a warehouse in Rotterdam, where stockpiles have been falling for months without much notice from the wider market. By the time traders in London and Shanghai began to pay attention, the price had already climbed to its highest level in more than a year, and the metal’s usual crowd of momentum funds was still on the sidelines.'
        }]
      },
      {
        type: 'paragraph',
        data: {},
        content: [
          { type: 'text', value: 'BB_SAID: Iran’s Islamic Revolutionary Guard Corps ' },
          {
            type: 'entity',
            subType: 'story',
            data: {
              story: { identifiers: { suid: 'BBSTORY1' } },
              link: { href: 'bbg://news/stories/BBSTORY1', title: 'BB_CARD_SHOULD_BE_SKIPPED', destination: { web: 'https://www.bloomberg.com/news/articles/2026-12-27/bb-card' } }
            },
            content: [{ type: 'text', value: 'said' }],
            meta: { type: 'StoryLink', suid: 'BBSTORY1' }
          },
          { type: 'text', value: ' in a statement that the US had opened the door to attacks on oil refineries and petrochemical infrastructure.' }
        ]
      },
      { type: 'ad', data: { num: 1, pageId: 'article' }, content: [] },
      {
        type: 'paragraph',
        data: {},
        content: [{
          type: 'entity',
          subType: 'story',
          data: {
            story: { identifiers: { suid: 'BBLIVE1' } },
            link: { href: 'bbg://news/stories/BBLIVE1', title: 'BB_CARD_SHOULD_BE_SKIPPED: Follow as US, Israel Launch Strikes Against Iran: TOPLive' }
          },
          content: [{ type: 'text', value: 'BB_CARD_SHOULD_BE_SKIPPED: Follow as US, Israel Launch Strikes Against Iran: TOPLive' }],
          meta: { type: 'StoryLink', suid: 'BBLIVE1' }
        }]
      },
      { type: 'inline-recirc', data: { inlineRecircKey: 'markets' }, content: [] },
      {
        type: 'paragraph',
        data: {},
        content: [
          { type: 'text', value: '“The market is pricing a slower cycle than the Fed is describing,” said ' },
          {
            type: 'entity',
            subType: 'person',
            data: { person: { identifiers: { personId: 123 } }, link: { href: 'bbg://people/profile/123' } },
            content: [{ type: 'text', value: 'BB_PERSON: Claire Jungman' }],
            meta: { type: 'ProfileLink', profile: '123' }
          },
          { type: 'text', value: ', data and analytics firm Vortexa’s head of maritime risk and intelligence.' }
        ]
      },
      { type: 'heading', data: { level: 2 }, content: [{ type: 'text', value: 'A widening spread' }] },
      {
        type: 'paragraph',
        data: {},
        content: [
          { type: 'text', value: 'BB_RICH: What began as ' },
          {
            type: 'link',
            data: { href: 'https://www.bloomberg.com/news/articles/2026-12-30/copper-rally', destination: { web: 'https://www.bloomberg.com/news/articles/2026-12-30/copper-rally' } },
            content: [{ type: 'text', value: 'a series of quiet purchases' }]
          },
          { type: 'text', value: ' has turned into a broader bet on supply, with smelters reporting steady demand from grid operators and builders of data centres.' }
        ]
      },
      {
        type: 'media',
        subType: 'photo',
        data: {
          photo: {
            src: 'https://assets.bwbx.io/images/users/iqjWHBFdfxIU/bb-photo/v1/-1x-1.webp',
            alt: 'Traders on a floor',
            caption: 'Traders on a floor in New York.',
            credit: 'Photographer: Alex Flynn'
          }
        },
        content: []
      },
      {
        type: 'paragraph',
        data: {},
        content: [
          { type: 'text', value: 'Read More: ' },
          {
            type: 'entity',
            subType: 'story',
            data: { story: { identifiers: { suid: 'BBSTORY2' } }, link: { href: 'bbg://news/stories/BBSTORY2', title: 'BB_READMORE_SHOULD_BE_SKIPPED' } },
            content: [{ type: 'text', value: 'BB_READMORE_SHOULD_BE_SKIPPED: Copper Traders See Squeeze' }],
            meta: { type: 'StoryLink', suid: 'BBSTORY2' }
          }
        ]
      },
      {
        type: 'media',
        subType: 'chart',
        data: {
          chart: {
            src: 'https://www.bloomberg.com/toaster/v2/charts/bb-chart',
            fallback: 'https://assets.bwbx.io/images/users/iqjWHBFdfxIU/bb-chart/v3/bb-chart.png',
            alt: '',
            caption: '',
            credit: ''
          },
          attachment: {
            title: 'Copper inventories',
            subtitle: 'Stockpiles are near a five-year low',
            footnote: 'Note: Data are weekly.',
            source: 'Source: BloombergNEF',
            responsiveImages: {
              default: { url: 'https://assets.bwbx.io/images/users/iqjWHBFdfxIU/bb-chart/v3/bb-chart.png' }
            }
          }
        },
        content: []
      },
      {
        type: 'paragraph',
        data: {},
        content: [{
          type: 'text',
          value: 'BB_P3: The tightness is most visible in the market for concentrate, the raw material that smelters turn into refined metal. Processing fees have fallen below zero in some contracts, a sign that mines are struggling to keep pace with the plants that depend on them, and several producers have warned that new capacity will take years to arrive.'
        }]
      },
      {
        type: 'list',
        subType: 'unordered',
        content: [
          { type: 'listItem', data: {}, content: [{ type: 'text', value: 'Demand for copper rose for a third month.' }] },
          { type: 'listItem', data: {}, content: [{ type: 'text', value: 'Shipping rates remain elevated.' }] },
          { type: 'listItem', data: {}, content: [{ type: 'text', value: 'Inventory levels are near a five-year low.' }] }
        ]
      },
      {
        type: 'blockquote',
        data: {},
        content: [{ type: 'text', value: 'BB_QUOTE: “Nobody on the trading floor is calling it a squeeze,” one trader said.' }]
      },
      {
        type: 'tabularData',
        content: [
          { type: 'columns', data: { definitions: [{ dataType: 'text', title: 'Read More About Copper:' }] } },
          {
            type: 'row',
            data: {},
            content: [{
              type: 'cell',
              data: { class: 'news-rsf-table-string' },
              content: [{
                type: 'list',
                subType: 'unordered',
                content: [{
                  type: 'listItem',
                  data: {},
                  content: [{
                    type: 'entity',
                    subType: 'story',
                    content: [{ type: 'text', value: 'BB_TABLE_LINK_SHOULD_BE_SKIPPED' }],
                    meta: { type: 'StoryLink' }
                  }]
                }]
              }]
            }]
          }
        ]
      },
      { type: 'ad', data: { num: 2, pageId: 'article' }, content: [] },
      {
        type: 'paragraph',
        data: {},
        content: [{
          type: 'text',
          value: 'BB_LAST: For now, the rally has stayed orderly, and nobody on the trading floor is calling it a squeeze. But the warehouses are emptier than they were a year ago, the order books are fuller, and the traders who watched the first quiet purchases are no longer dismissing them as noise.'
        }]
      },
      { type: 'inline-newsletter', data: { position: 'bottom' }, content: [] }
    ]
  }
};

const BLOOMBERG_NEXT_DATA = {
  props: { pageProps: { story: BLOOMBERG_STORY } },
  page: '/news/articles/[slug]',
  query: { slug: 'copper-rally' },
  buildId: 'bb-build',
  isFallback: false
};

const BLOOMBERG_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>BB_DOM_TITLE_SHOULD_BE_REPLACED - Bloomberg</title>
  <meta property="og:title" content="BB_DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="BB_DOM_DESCRIPTION_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="Bloomberg">
  <meta name="author" content="DOM Author">
  <meta property="article:published_time" content="2020-01-01T00:00:00.000Z">
  <meta property="og:image" content="https://assets.bwbx.io/images/users/iqjWHBFdfxIU/bb-dom-hero.jpg">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>BB_DOM_TITLE_SHOULD_BE_REPLACED</h1>
      <div class="body-content">
        <p data-component="paragraph">BB_DOM_TEASER: Copper’s quiet rally began in a warehouse in Rotterdam.</p>
        <div class="placeholder-paragraph"><div data-component="placeholder-line"></div></div>
      </div>
      <div class="paywall-overlay"><p>Subscribe to continue reading.</p></div>
    </article>
  </main>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(BLOOMBERG_NEXT_DATA).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 23. 金融时报：JSON-LD articleBody（段落 + 方括号图片标记）            */
/* ------------------------------------------------------------------ */

const FT_BODY = [
  'FT_P1: The truce in the chip war was supposed to last until the spring. Instead, officials on both sides of the Pacific have spent the past week clarifying what the agreement actually covers, and the answers have left investors with more questions than answers about which tools and components remain restricted.',
  'FT_RICH: Negotiators called the deal a <em>fragile</em> understanding rather than a treaty, and lawyers for the largest equipment makers said they were still waiting for guidance on how the rules would apply to shipments already in transit.',
  '[https://www.ft.com/__origami/service/image/v2/images/raw/https%3A%2F%2Fd1e00ek4ebabms.cloudfront.net%2Fproduction%2Fft-inline.jpg?source=next&fit=scale-down&quality=medium&width=600]',
  'FT_P3: The uncertainty has been most acute for suppliers of the mature chips used in cars and industrial machinery, where profit margins are thin and a single delayed licence can idle a production line for weeks. Several companies have quietly begun to duplicate inventory across jurisdictions, a costly hedge that analysts say is likely to persist even if the deal holds.',
  'FT_LAST: For now, the truce has bought time rather than certainty. The next review is scheduled for March, and the officials who negotiated it have already begun to warn that the hardest questions were deferred rather than resolved. Investors who hoped for a clean end to the dispute are likely to be disappointed.'
].join('\n\n');

const FT_LD = {
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  headline: 'A fragile truce in the chip war',
  description: 'Why the latest export deal may hold longer than either side expects.',
  author: [{ '@type': 'Person', name: 'Daniel Okafor' }],
  datePublished: '2026-12-28T06:00:00.000Z',
  articleSection: 'Technology',
  isAccessibleForFree: false,
  articleBody: FT_BODY
};

const FT_JSONLD_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>A fragile truce in the chip war - Financial Times</title>
  <meta property="og:title" content="FT_DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="META_DESCRIPTION_PLACEHOLDER_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="Financial Times">
  <meta property="og:image" content="https://www.ft.com/__origami/service/image/v2/images/raw/ft-hero.jpg">
  <meta name="author" content="DOM Author">
  <meta property="article:published_time" content="2020-01-01T00:00:00.000Z">
  <script type="application/ld+json">${JSON.stringify(FT_LD).replace(/<\//g, '<\\/')}</script>
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>FT_DOM_TITLE_SHOULD_BE_REPLACED</h1>
      <div class="article__body"><p>FT_DOM_TEASER: The truce in the chip war was supposed to last until the spring.</p></div>
      <div class="paywall-overlay"><p>Subscribe to continue reading.</p></div>
    </article>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24. 纽约客：正文拆分为多个 .body__inner-container                    */
/* ------------------------------------------------------------------ */

const NYER_PARAGRAPHS = [
  'NYER_P1: On the first cold night of December, the copy desk of a weekly magazine stayed late to argue about a single comma. The sentence in question described a retired schoolteacher who had spent forty years teaching children in a small town in Maine, and the comma, the editors insisted, changed whether her patience sounded like a virtue or a warning.',
  'NYER_P2: It is the kind of argument that hardly seems to matter in an age of alerts and ten-second reads, yet it sits at the heart of a broader rethinking among editors about what a sentence is for. A sentence, they argue, is not merely a container for information; it is a place where a reader is asked to slow down and stand still.',
  'NYER_RICH: The new generation of <a href="/magazine/2026/12/24/the-cost-of-a-perfect-sentence">long-form editors</a> has learned that the pause is not <em>empty</em> time. It is where a writer earns trust, where a reader notices the shape of an argument, and where a story that could have been a summary becomes something closer to an experience.',
  'NYER_P3: In practice, that has meant fewer pieces published each week and more time spent on each one. Reporters file drafts that are read aloud in the office, and copy editors are invited to the planning meetings where a story is first imagined rather than only at the end, when the comma fights begin.',
  'NYER_LAST: The schoolteacher in Maine never learned that her story had started an argument in a New York office. She had, the reporter noted, always preferred a long letter to a short phone call. The editors kept the comma, and the sentence, and the pause before it, for the same reason: some things are worth waiting for.'
];

const NEWYORKER_SPLIT_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>The Cost of a Perfect Sentence - The New Yorker</title>
  <meta property="og:title" content="The Cost of a Perfect Sentence">
  <meta property="og:description" content="How a generation of editors learned to trust the pause.">
  <meta property="og:site_name" content="The New Yorker">
  <meta name="author" content="Iris Bell">
  <meta property="article:published_time" content="2026-12-24T10:00:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article class="ContentLayout_article__abc">
      <h1>The Cost of a Perfect Sentence</h1>
      <div class="ContentBody_wrapper__x9">
        <div class="body__inner-container">
          <p>${NYER_PARAGRAPHS[0]}</p>
          <p>${NYER_PARAGRAPHS[1]}</p>
        </div>
        <div class="InlineBox_root__q1"><p>NEWYORKER_PROMO_NOISE: The New Yorker app now includes every issue since 1925.</p></div>
        <div class="body__inner-container">
          <p>${NYER_PARAGRAPHS[2]}</p>
          <blockquote>“A sentence is a place to stand still,” one editor said.</blockquote>
        </div>
        <div class="InlineBox_root__q2"><p>NEWYORKER_RELATED_NOISE: A collection of essays from the same issue.</p></div>
        <div class="body__inner-container">
          <p>${NYER_PARAGRAPHS[3]}</p>
          <p>${NYER_PARAGRAPHS[4]}</p>
        </div>
      </div>
      <div class="PaywallBar_root__p"><p>Subscribe to keep reading.</p></div>
    </article>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24b. 纽约客：站点脚本会裁剪 DOM，全文保留在 __PRELOADED_STATE__        */
/* ------------------------------------------------------------------ */

const NEWYORKER_PRELOADED_STATE = {
  transformed: {
    article: {
      id: 'nyr-2026-1227',
      body: [
        'div',
        ['inline-embed', {
          props: { name: 'dropcap', attrs: {}, childTypes: [] },
          ref: '',
          type: 'callout:dropcap'
        }, ['p', { class: 'has-dropcap body dropcap has-dropcap__lead-standard-heading' },
          'NYER_P1: This week, negotiators returned to the table after a long pause, and officials on both sides described the opening session as ',
          ['a', { href: 'https://www.newyorker.com/news/q-and-a/ceasefire-talks', class: 'text link', isExternal: false }, 'cautiously constructive'],
          '. The talks are expected to continue through the winter, with several disputed provisions still unresolved.']],
        ['p', { class: 'paywall' },
          'NYER_P2: Even if an agreement is reached soon, the economic effects of the conflict will linger for years, according to economists who study the region. Shipping routes, insurance markets, and energy contracts have all been rewired since the fighting began.'],
        ['cm-unit'],
        ['journey-inline-newsletter', { newsletterType: 'slim-newsletter', newsletters: [] }],
        ['inline-newsletter', { newsletterType: 'slim-newsletter', newsletters: [] },
          ['p', 'NYER_NEWSLETTER_NOISE: Sign up for our daily newsletter.']],
        ['ad', { position: 'mid-content' }],
        ['inline-embed', { type: 'cneinterlude', props: { brand: 'newyorker', embeddedVideos: [], hasExcludedEmbed: false, isRightRail: false } }],
        ['p', { class: 'paywall' },
          'NYER_RICH: I recently spoke with a former trade official who argued that the ',
          ['strong', 'next six months'],
          ' will determine whether the region settles into a ',
          ['em', ['a', { href: 'https://www.newyorker.com/magazine/2026/12/28/trade', class: 'text link', isExternal: false }, 'fragile equilibrium']],
          ' or returns to open confrontation. She said the difference depends less on rhetoric than on the details of inspection and enforcement.'],
        ['inline-embed', {
          props: {
            dangerousCaption: 'NYER_INLINE_CAPTION: A cargo ship waits outside the port at dusk.',
            dangerousCredit: 'Photograph by Jane Doe for The New Yorker',
            image: {
              id: 'nyr-inline-image',
              altText: 'A cargo ship waits outside a port at dusk.',
              contentType: 'photo',
              sources: {
                sm: { width: 320, url: 'https://media.newyorker.com/photos/nyr-inline/sm.jpg' },
                md: { width: 1024, url: 'https://media.newyorker.com/photos/nyr-inline/md.jpg' },
                lg: { width: 1600, url: 'https://media.newyorker.com/photos/nyr-inline/lg.jpg' }
              }
            }
          },
          level: 'block',
          ref: 'nyr-inline-image',
          type: 'image'
        }],
        ['blockquote', { class: 'paywall' },
          ['p', 'NYER_QUOTE: “The market can live with uncertainty,” she said, “but it cannot live with a promise that nobody is willing to verify.”']],
        ['h2', { class: 'paywall' }, 'NYER_HEADING: The months ahead'],
        ['ul', { class: 'paywall' },
          ['li', 'NYER_LIST_1: Shipping insurers have already raised premiums for the route by forty per cent.'],
          ['li', ['strong', 'NYER_LIST_2: '], 'Energy buyers are extending contracts that once ran for three months to a full year.']],
        ['p', { class: 'paywall' },
          'NYER_LAST: For now, officials say the talks will continue behind closed doors, and both delegations have agreed to meet again next week. Whether that patience holds will depend on events that neither side fully controls.']
      ],
      headerProps: {
        dangerousHed: 'The Cost of Waiting for a Ceasefire',
        dangerousDek: 'Why markets and diplomats are both watching the calendar.',
        publishDate: 'December 27, 2026',
        modifiedDate: '2026-12-27T06:00:00-05:00',
        rubric: { name: 'Q. & A.', url: '/news/q-and-a' },
        contributors: {
          author: {
            items: [{ name: 'Iris Bell' }]
          }
        },
        lede: {
          altText: 'A gas pump at a station.',
          caption: 'NYER_HERO_CAPTION: A gas station at dusk.',
          credit: 'Source photograph by Hero Credit',
          contentType: 'photo',
          sources: {
            sm: { width: 320, url: 'https://media.newyorker.com/photos/nyr-hero/sm.jpg' },
            lg: { width: 1600, url: 'https://media.newyorker.com/photos/nyr-hero/lg.jpg' }
          }
        },
        socialTitle: 'NYER_SOCIAL_TITLE_SHOULD_NOT_BE_USED',
        socialDescription: 'NYER_SOCIAL_DESCRIPTION_SHOULD_NOT_BE_USED',
        isPaywalled: false
      }
    }
  }
};

const NEWYORKER_PRELOADED_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>DOM_TITLE_FALLBACK - The New Yorker</title>
  <meta property="og:title" content="DOM_TITLE_FALLBACK">
  <meta property="og:description" content="DOM_DESCRIPTION_FALLBACK">
  <meta property="og:site_name" content="The New Yorker">
  <meta name="author" content="DOM Author">
  <meta property="article:published_time" content="2020-01-01T00:00:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <article>
      <h1>DOM_TITLE_FALLBACK</h1>
      <div class="body__inner-container">
        <p>NYER_DOM_PREVIEW_ONLY: After a few seconds the site trims the page down to this single preview paragraph.</p>
      </div>
      <div class="PaywallBar_root__p"><p>Subscribe to keep reading.</p></div>
    </article>
  </main>
  <script>window.__PRELOADED_STATE__ = ${JSON.stringify(NEWYORKER_PRELOADED_STATE).replace(/<\//g, '<\\/')};</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24c. 基督教科学箴言报：data-field="body" 正文与噪声过滤                */
/* ------------------------------------------------------------------ */

const CSMONITOR_BODY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>How the economy leans on AI - CSMonitor.com</title>
  <meta property="og:title" content="How the economy leans on AI">
  <meta property="og:description" content="CSM_DESCRIPTION: Economists say AI investment masked weaknesses elsewhere in 2026.">
  <meta property="og:site_name" content="The Christian Science Monitor">
  <meta name="author" content="Laurent Belsie">
  <meta property="article:published_time" content="2026-12-16T22:12:36.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <header class="article-header">
    <p class="article-deck">CSM_DECK_NOISE: Artificial intelligence businesses have provided the economy a big boost this year.</p>
    <div class="audio-player"><button>Play Pause</button></div>
    <div class="byline">By Laurent Belsie , Senior Economics Writer</div>
    <div class="share">CSM_BYLINE_NOISE: @lbelsie Dec. 16, 2026, 5:12 p.m. ET | 4 min read</div>
  </header>
  <article>
    <div data-field="body" data-field-type="ezxmltext" class="trinity-audio-read paid">
      <p>CSM_P1: The artificial intelligence boom helped the United States economy weather a remarkable series of shocks in 2026, including war, soaring oil prices, stubborn inflation, and rising interest rates.</p>
      <p>CSM_P2: Next year will likely again depend largely on AI and the investments being plowed into it, though the prospects of another AI-fueled boom have weakened as borrowing costs climb.</p>
      <div class="editorComment trinity-skip-it">
        <div class="title">Why we wrote this</div>
        <div data-field="editor_comment" data-field-type="ezxmltext"><p>CSM_EDITOR_COMMENT_NOISE: Understanding how much of the economy rests on one industry helps leaders assess its health.</p></div>
      </div>
      <h2>CSM_HEADING: Is the AI bubble bursting?</h2>
      <p>CSM_RICH: On Tuesday, the 2026 boom came to an abrupt end with <em>both</em> the Dow and <a href="https://www.csmonitor.com/Business/2026/1216/ai-economy">tech-heavy Nasdaq</a> losing all their gains for the year.</p>
      <aside class="injection trinity-skip-it anonymous"><ul class="list-unstyled"><li><a href="/World/Americas/2026/1228/cuba">Recommended CSM_ASIDE_NOISE: With attack on Cuba, US crosses a line it held for decades</a></li></ul></aside>
      <div data-view="embed" data-type="image" data-source="278747" class=" trinity-skip-it">
        <div class="position-relative"><picture data-field="images" data-field-type="dam_images"><img src="https://images.csmonitor.com/csm/2026/12/1216_NECON_stock_market.jpg?alias=standard_900x600" alt="Traders on the floor"></picture></div>
        <div class="details"><span data-field="credit" data-field-type="ezstring" class="trinity-skip-it">CSM_CREDIT: Seth Wenig/AP</span><div data-field="caption" data-field-type="eztext" class="trinity-skip-it">CSM_CAPTION: Ed Curran and others work on the floor of the New York Stock Exchange.</div></div>
      </div>
      <p>CSM_P3: The investments to build AI data centers and the power plants to run them remain huge, and Merrill Lynch estimated last month that they would reach a record next year.</p>
      <div data-ad="dynamicAdSlot1" class="lazyload trinity-skip-it"></div>
      <div class="story-half"></div>
      <p>CSM_P4: At the same time, the risks are rising. One problem is that the race to build a world-beating AI is getting expensive, and the loans financing it are growing larger.</p>
      <h2>CSM_HEADING2: Looking ahead</h2>
      <ul>
        <li>CSM_LIST_1: Data-center investment remains concentrated in a handful of companies.</li>
        <li>CSM_LIST_2: Borrowing costs could rise further if the central bank keeps rates high.</li>
      </ul>
      <div class="trinity-skip-it" data-view-extra-identifier="inbody_newsletter_widget">
        <div class="newsletter-email-signup sfmc_newsletter anonymous"><p>CSM_NEWSLETTER_NOISE: Deepen your worldview with Monitor Highlights.</p></div>
        <p class="ad-login text-center">Already a subscriber?</p>
        <p class="login-prompt">Log in to hide ads</p>
      </div>
      <p>CSM_LAST: “We call it the ‘Show Me’ year,” Chris Hyzy, chief investment officer for Merrill and Bank of America Private Bank, said in a video presentation to investors.</p>
      <div class="trinity-skip-it" data-view-extra-identifier="story_above_related_links"><div class="megawhy-block">CSM_PROMO_NOISE: 45% off $110/year → $60/year Subscribe</div></div>
    </div>
  </article>
  <section class="csm-related">
    <p>NEXT UP</p>
    <ul><li>CSM_RELATED_NOISE: With attack on Cuba, US crosses a line it held for decades</li></ul>
    <p>Explore this story in https://www.csmonitor.com/Business/2026/1216/ai-economy</p>
    <p>CSM_SUBSCRIBE_NOISE: Start your subscription today</p>
  </section>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24d. TechCrunch：TC+ 排版外层混入作者简介与推荐，正文只在 .entry-content */
/* ------------------------------------------------------------------ */

const TECHCRUNCH_ENTRY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>AI is coming up with math that even experts find strange - TechCrunch</title>
  <meta property="og:title" content="AI is coming up with math that even experts find strange">
  <meta property="og:description" content="TC_DESCRIPTION: Why mathematicians are rethinking what a proof looks like.">
  <meta property="og:site_name" content="TechCrunch">
  <meta name="author" content="Connie Loizos">
  <meta property="article:published_time" content="2026-12-31T18:00:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } main { max-width: 960px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <div class="wp-block-columns">
      <div class="wp-block-column">
        <div class="entry-content wp-block-post-content is-layout-constrained">
          <p id="speakable-summary" class="wp-block-paragraph">TC_P1: AI might actually be coming up with new ideas now.</p>
          <div class="ad-unit ad-unit--desktop ad-unit--native wp-block-tc-ads-ad-slot"><div class="ad-unit__ad" id="tc-ad-slot"></div></div>
          <p class="wp-block-paragraph">TC_P2: As a new paper notes, researchers turned AI agents loose on a difficult problem in <a href="https://techcrunch.com/2026/12/31/math/">mathematics</a>, and the method grew out of work on the logic circuits inside computer chips.</p>
          <h2 class="wp-block-heading">TC_HEADING: A strange kind of proof</h2>
          <p class="wp-block-paragraph">TC_RICH: What the paper leans into is the fact that even top mathematicians say they <em>don’t yet fully understand</em> the new approach, which looks totally strange to them.</p>
          <figure class="wp-block-image"><img src="https://techcrunch.com/wp-content/uploads/2026/12/tc-inline.jpg" alt="A chalkboard"><figcaption class="wp-element-caption">TC_IMAGE_CAPTION: A chalkboard covered in equations.</figcaption></figure>
          <p class="wp-block-paragraph">TC_P3: Credit where it’s due, though: humans still came up with the big questions, and physics and biology will be tougher for AI because new ideas there have to be tested in the real world.</p>
          <ul class="wp-block-list"><li>TC_LIST_1: The proof was checked by a small team of referees.</li><li>TC_LIST_2: The method is already being applied to other open problems.</li></ul>
          <div class="jw-player-inline-promo wp-block-techcrunch-jw-player-embed"><div id="jwplayer_tc"></div></div>
          <p class="wp-block-paragraph">TC_LAST: As for whether AI is really coming up with new ideas, most ideas are remixes of older ones, and if that remix is useful, then it is a new idea.</p>
        </div>
      </div>
      <div class="wp-block-column tc-sidebar">
        <div class="wp-block-tc23-post-relevant-terms"><p>Topics</p><a href="/category/ai/">AI</a></div>
        <p class="affiliate-disclaimer-text">TC_AFFILIATE_NOISE: When you purchase through links in our articles, we may earn a small commission.</p>
        <div class="author-bio"><img src="https://techcrunch.com/wp-content/uploads/avatar.jpg" alt="Connie Loizos"><p>TC_AUTHOR_IMAGE_ALT: Connie Loizos Editor in Chief &amp; General Manager</p><p>TC_BIO_NOISE: Loizos has been reporting on Silicon Valley since the late ’90s, when she joined the original Red Herring magazine.</p><p>View Bio</p></div>
        <div class="latest-news"><h2>Latest in AI</h2><ul><li>TC_RELATED_NOISE: Another article from TechCrunch</li></ul></div>
      </div>
    </div>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24e. ABC News (Australia)：__NEXT_DATA__ articledetail 描述树         */
/* ------------------------------------------------------------------ */

const ABC_ARTICLE_HTML = `<!doctype html>
<html lang="en-AU">
<head>
  <meta charset="utf-8">
  <title>DOM_TITLE_SHOULD_BE_REPLACED - ABC News</title>
  <meta property="og:title" content="DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="DOM_DESCRIPTION_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="ABC News">
  <meta name="author" content="DOM Author">
  <meta property="article:published_time" content="2020-01-01T00:00:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } main { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main id="content">
    <article>
      <div data-component="ArticleWeb" class="ArticleWeb_article__jRLK1">
        <h1>DOM_TITLE_SHOULD_BE_REPLACED</h1>
        <ul><li>M By ABC_BYLINE_NOISE</li><li>Topic:ABC_TOPIC_NOISE</li></ul>
        <p>Posted Sat 2 Jan 2027 at 2:40pmABC_POSTED_NOISE</p>
        <p>ABC_HERO_CAPTION_NOISE: A hero image outside the body.</p>
        <div class="engagement_target__kiIVK ArticleRender_article__RdZk2">
          <p>ABC_DOM_PREVIEW_NOISE: This DOM copy should not be used.</p>
        </div>
        <section class="ABC_RECIRC_NOISE"><h2>More on ABC_RECIRC_NOISE</h2></section>
        <p>ABC_NEWSLETTER_NOISE: Sign up for our newsletter.</p>
      </div>
    </article>
  </main>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: {
      pageProps: {
        document: {
          docType: 'Article',
          loaders: {
            articledetail: {
              title: 'ABC_TITLE: How orbital data centres are shaping the next space race',
              synopsis: 'ABC_DESCRIPTION: As companies face pushback on land, they look to space for the solution.',
              newsBylinePrepared: {
                authors: [
                  { name: 'Maddie Nixon', role: 'author' },
                  { name: 'Michael Li', role: 'author' }
                ],
                byline: null
              },
              datelinePrepared: {
                publishedDate: '2027-01-02T03:40:27+00:00',
                updatedDate: '2027-01-02T05:10:00+00:00'
              },
              primaryContextPrepared: { to: { title: 'Science', url: 'https://www.abc.net.au/news/science/' } },
              text: {
                descriptor: {
                  type: 'tagname',
                  key: 'div',
                  props: { className: 'engagement_target__kiIVK ArticleRender_article__RdZk2' },
                  children: [
                    { type: 'tagname', key: '@@standfirst', props: {}, children: [
                      { type: 'text', content: 'ABC_STANDFIRST: Orbiting satellites may soon carry the data centres that AI companies cannot build on land.' }
                    ] },
                    { type: 'tagname', key: 'p', props: {}, children: [
                      { type: 'text', content: 'ABC_P1: The prototype satellite is the first orbital AI compute launched by a major technology company, but it will not be the last. ' },
                      { type: 'tagname', key: 'em', props: {}, children: [{ type: 'text', content: 'ABC_RICH_EM: Several rivals are preparing their own demonstrations' }] },
                      { type: 'text', content: ' for the next launch window.' }
                    ] },
                    { type: 'embed', key: 'ImageProxy', props: {
                      imgSrc: 'https://live-production.wcms.abc-cdn.net.au/abc-body-image?impolicy=wcms_crop_resize&width=862',
                      ratio: '3x2',
                      altText: 'ABC_ALT: A satellite orbiting above the Earth.',
                      caption: 'ABC_IMAGE_CAPTION: The prototype satellite during final tests.',
                      attribution: { descriptor: { type: 'tagname', key: 'div', props: {}, children: [
                        { type: 'tagname', key: '@@standfirst', props: {}, children: [{ type: 'text', content: 'Supplied: ABC_CREDIT' }] }
                      ] } }
                    }, children: [] },
                    { type: 'tagname', key: 'h1', props: { tagname: 'h1' }, children: [
                      { type: 'text', content: 'ABC_HEADING: Why go to space?' }
                    ] },
                    { type: 'tagname', key: 'pullquote', props: {}, children: [
                      { type: 'tagname', key: 'p', props: {}, children: [{ type: 'text', content: 'ABC_PULLQUOTE: There is still a great deal to prove before these systems can work at scale.' }] }
                    ] },
                    { type: 'tagname', key: 'p', props: {}, children: [
                      { type: 'text', content: 'ABC_P2: Engineers say the main constraint is cooling, because a vacuum offers no air to carry heat away. They plan to combine ' },
                      { type: 'tagname', key: '@@embed-link', props: { to: 'https://www.abc.net.au/news/2026-12-01/cooling' }, children: [{ type: 'text', content: 'ABC_P2_LINK: heat pipes and radiators' }] },
                      { type: 'text', content: ' in a compact package that can survive launch vibrations.' }
                    ] },
                    { type: 'tagname', key: 'blockquote', props: {}, children: [
                      { type: 'tagname', key: 'p', props: {}, children: [{ type: 'text', content: 'ABC_BLOCKQUOTE: The economics will be decided by how cheaply the next generation of launch vehicles can carry mass into orbit.' }] }
                    ] },
                    { type: 'tagname', key: 'ul', props: {}, children: [
                      { type: 'tagname', key: 'li', props: {}, children: [{ type: 'text', content: 'ABC_LIST_1: Launch costs have fallen sharply over the past decade.' }] },
                      { type: 'tagname', key: 'li', props: {}, children: [{ type: 'tagname', key: 'strong', props: {}, children: [{ type: 'text', content: 'ABC_LIST_2: Cooling hardware remains the hardest engineering problem.' }] }] }
                    ] },
                    { type: 'tagname', key: '@@embedblock', props: { components: [{ name: 'RecirculationRecommendations', props: { title: 'More on ABC_RELATED_NOISE' } }] }, children: [] },
                    { type: 'embed', key: 'Article', props: {
                      linkTo: 'https://www.abc.net.au/news/2026-12-01/related',
                      title: 'ABC_ARTICLE_EMBED_NOISE: A related story card',
                      synopsis: 'ABC_ARTICLE_EMBED_DESC_NOISE: This card is not part of the article body.'
                    }, children: [] },
                    { type: 'embed', key: 'Video', props: {
                      showCaption: true,
                      document: { caption: 'ABC_VIDEO_NOISE: A video player caption.' }
                    }, children: [] },
                    { type: 'tagname', key: 'p', props: {}, children: [
                      { type: 'text', content: 'ABC_LAST: Even if the first tests succeed, regulators and astronomers are still debating how thousands of orbiting data centres should be governed.' }
                    ] }
                  ]
                }
              }
            },
            articlelateststories: { data: [] }
          }
        }
      }
    }
  }).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24f. Nine 平台（SMH / The Age）：window.APOLLO_STATE 正文块            */
/* ------------------------------------------------------------------ */

function buildNineArticleHTML(opts) {
  const p = opts.prefix;
  const mediaId = opts.mediaId;
  const state = {
    'Author:1': { __typename: 'Author', id: 'Author:1', name: opts.authorName },
    'Tag:1': { __typename: 'Tag', displayName: opts.sectionName, name: opts.sectionName },
    'ArticleAsset:1': {
      __typename: 'ArticleAsset',
      headlines: { __typename: 'AssetHeadlines', headline: opts.headline },
      overview: { __typename: 'AssetOverview', about: opts.description },
      byline: [{ __typename: 'AssetBylineAuthor', type: 'AUTHOR', author: { __ref: 'Author:1' } }],
      dates: { __typename: 'AssetDates', firstPublished: '2027-01-02T08:30:00Z', published: '2027-01-02T08:30:00Z' },
      category: null,
      tags: { __typename: 'AssetTags', primary: { __ref: 'Tag:1' }, secondary: [] },
      urls: {
        __typename: 'AssetURLs',
        canonical: { __typename: 'AssetURL', brand: { __typename: 'Brand', key: opts.brandKey }, path: opts.path }
      },
      body: {
        __typename: 'AssetBody',
        blocks: [
          { type: 'MARKUP', markup: `<p>${p}_P1: Students at the school said the new senior space would change lunchtime routines, and the principal <x-placeholder id="ph1"></x-placeholder> a plan that had been debated for months.</p>`, placeholders: [
            { key: 'ph1', text: `${p}_LINK_TEXT: described`, type: 'LINK_ASSET', assetId: 'p5ldtj' }
          ] },
          { type: 'MARKUP', markup: `<p>${p}_P2: The building project was approved after parents raised concerns about overcrowding, and the department agreed to fund a separate space for year 11 and 12 students.</p>` },
          { type: 'IMAGE', image: {
            crop: { zoom: 0.5, width: 756, offsetX: 0, offsetY: 0 },
            type: 'LANDSCAPE_3_2',
            altText: `${p}_ALT: Students gather in the new senior courtyard.`,
            credit: `${p}_CREDIT: Staff Photographer`,
            source: opts.siteName,
            caption: `${p}_IMAGE_CAPTION: Students gather in the new senior courtyard.`,
            mediaId: mediaId,
            mimeType: 'image/jpeg'
          } },
          { type: 'MARKUP', markup: `<p>${p}_RICH: The principal said the design was meant to feel <strong>calm and open</strong>, with <em>quiet corners</em> where older students could study away from the younger cohorts.</p>` },
          { type: 'ASSET', asset: { id: 'p5ldtj' } },
          { type: 'MARKUP', markup: `<ul><li>${p}_LIST_1: The new space opens at the start of term one.</li><li>${p}_LIST_2: Senior students will keep their own entry gate.</li></ul>` },
          { type: 'MARKUP', markup: `<p><strong><em>${p}_NEWSLETTER_NOISE: Get the day’s breaking news and a long read to enjoy. <x-placeholder id="ph2"></x-placeholder>.</em></strong></p>`, placeholders: [
            { key: 'ph2', text: 'Sign up to receive our Evening Edition newsletter', type: 'LINK_ASSET', assetId: 'p5dcw9' }
          ] },
          { type: 'MARKUP', markup: `<p>${p}_P3: Parents said they were pleased the school had listened to their concerns, though some still want clearer details about how the shared facilities will be scheduled.</p>` },
          { type: 'MARKUP', markup: `<h3>Read more of our ${opts.sectionName} coverage:</h3>` },
          { type: 'MARKUP', markup: `<ul><li>${p}_RELATED_NOISE: A related story linked from the body module.</li></ul>` }
        ]
      }
    }
  };
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>DOM_TITLE_SHOULD_BE_REPLACED - ${opts.siteName}</title>
  <meta property="og:title" content="DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="DOM_DESCRIPTION_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="${opts.siteName}">
  <meta name="author" content="DOM Author">
  <meta property="article:published_time" content="2020-01-01T00:00:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main id="content">
    <div class="sc-3f16ee48-9 article paywall">
      <header>
        <h1 data-testid="headline">DOM_TITLE_SHOULD_BE_REPLACED</h1>
        <div data-testid="article-author">${p}_DOM_BYLINE_NOISE</div>
        <div data-testid="article-actions"><p>You have reached your maximum number of saved items.</p><p>Gift iconGift</p><p>Share</p></div>
      </header>
      <div class="sc-c502198b-0 NkURW">
        <p>${p}_DOM_BODY_COPY_SHOULD_NOT_BE_USED: This DOM text should not win over the APOLLO_STATE blocks.</p>
        <figure>
          <img src="https://static.ffx.io/images/$zoom_0.5%2C$multiply_1%2C$ratio_1.5%2C$width_756%2C$x_0%2C$y_0/t_crop_custom/q_86%2Cf_auto/${mediaId}" alt="${p}_ALT">
          <figcaption data-testid="figure-caption">${p}_DOM_CAPTION_NOISE</figcaption>
        </figure>
      </div>
      <aside data-testid="related-story"><h2>RELATED ARTICLE</h2><p>${p}_ASIDE_NOISE: Another related story card.</p></aside>
      <footer data-testid="article-footer">
        <p>License this article</p>
        <a href="/topic/education">${p}_TAG_NOISE: Education</a>
        <span data-testid="author-bio">${p}_BIO_NOISE: The reporter covers education and previously worked at a local newspaper.</span>
      </footer>
    </div>
  </main>
  <script>window.APOLLO_STATE = ${JSON.stringify(state).replace(/<\//g, '<\\/')};</script>
</body>
</html>`;
}

const SMH_ARTICLE_HTML = buildNineArticleHTML({
  prefix: 'SMH',
  brandKey: 'smh',
  siteName: 'The Sydney Morning Herald',
  headline: 'SMH_TITLE: Inside the new senior space at Freshwater',
  description: 'SMH_DESCRIPTION: Students return to a redesigned campus after months of debate.',
  sectionName: 'Education',
  authorName: 'Emily Kowal',
  path: '/national/nsw/smh-fixture-article-20270102-p61obn.html',
  mediaId: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
});

const THEAGE_ARTICLE_HTML = buildNineArticleHTML({
  prefix: 'AGE',
  brandKey: 'theage',
  siteName: 'The Age',
  headline: 'AGE_TITLE: A new senior courtyard opens in Melbourne',
  description: 'AGE_DESCRIPTION: Parents and students tour the rebuilt school facilities.',
  sectionName: 'Victoria',
  authorName: 'Bridie Smith',
  path: '/national/victoria/age-fixture-article-20270102-p61j1n.html',
  mediaId: 'b2c3d4e5f60718293a4b5c6d7e8f9012345678901'
});

const SMH_LIVE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>DOM_TITLE_SHOULD_BE_REPLACED - The Sydney Morning Herald</title>
  <meta property="og:site_name" content="The Sydney Morning Herald">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main id="content">
    <div class="sc-3f16ee48-9 article paywall">
      <header><h1>DOM_TITLE_SHOULD_BE_REPLACED</h1></header>
      <div class="sc-c502198b-0 NkURW"><p>SMH_LIVE_DOM_NOISE: Live blog DOM copy should not be extracted.</p></div>
    </div>
  </main>
  <script>window.APOLLO_STATE = ${JSON.stringify({
    'Author:1': { __typename: 'Author', id: 'Author:1', name: 'Rachel Rasker' },
    'Author:2': { __typename: 'Author', id: 'Author:2', name: 'Sarah McPhee' },
    'Tag:1': { __typename: 'Tag', displayName: 'World', name: 'World' },
    'LiveArticleAsset:1': {
      __typename: 'LiveArticleAsset',
      body: null,
      headlines: { __typename: 'AssetHeadlines', headline: 'SMH_LIVE_TITLE: US attacks Iran live updates' },
      overview: { __typename: 'AssetOverview', about: 'SMH_LIVE_DESCRIPTION: Follow the latest developments as they happen.' },
      byline: [
        { __typename: 'AssetBylineAuthor', type: 'AUTHOR', author: { __ref: 'Author:1' } },
        { __typename: 'AssetBylineAuthor', type: 'AUTHOR', author: { __ref: 'Author:2' } }
      ],
      dates: { __typename: 'AssetDates', firstPublished: '2027-01-02T10:00:00Z', published: '2027-01-02T12:05:00Z' },
      tags: { __typename: 'AssetTags', primary: { __ref: 'Tag:1' }, secondary: [] },
      urls: { __typename: 'AssetURLs', canonical: { __typename: 'AssetURL', brand: { __typename: 'Brand', key: 'smh' }, path: '/world/smh-live-fixture-20270102-p61pie.html' } }
    },
    'Post:2': {
      __typename: 'Post',
      publicId: 'p2',
      dates: { __typename: 'PostDates', published: '2027-01-02T12:00:00Z' },
      headlines: { __typename: 'PostHeadlines', headline: 'SMH_LIVE_POST_LATE: Flights cancelled across the region' },
      body: { blocks: [
        { type: 'MARKUP', markup: '<p>SMH_LIVE_UPDATE_LATE: Airlines cancelled dozens of flights into and out of the region on Saturday afternoon, warning that airspace closures could last through the weekend. Travellers were urged to check with carriers before heading to airports, and several carriers waived change fees for affected bookings.</p>' }
      ] }
    },
    'Post:1': {
      __typename: 'Post',
      publicId: 'p1',
      dates: { __typename: 'PostDates', published: '2027-01-02T10:30:00Z' },
      headlines: { __typename: 'PostHeadlines', headline: 'SMH_LIVE_POST_EARLY: Strikes reported near Tehran' },
      body: { blocks: [
        { type: 'MARKUP', markup: '<p>SMH_LIVE_UPDATE_EARLY: Residents in several districts of Tehran reported hearing explosions before dawn, as state media said air defences had been activated. Officials said the full extent of the damage was still being assessed, and phone lines in parts of the capital were reported to be congested.</p>' },
        { type: 'MARKUP', markup: '<h3>Read more</h3>' },
        { type: 'MARKUP', markup: '<ul><li>SMH_LIVE_READMORE_NOISE: A related story linked from the live blog update.</li></ul>' },
        { type: 'ASSET', asset: { id: 'p5ldtj' } }
      ] }
    }
  }).replace(/<\//g, '<\\/')};</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24g. 澳大利亚人报（News DNA）：#story-primary 与订阅跳转页            */
/* ------------------------------------------------------------------ */

const THEAUSTRALIAN_ARTICLE_HTML = `<!doctype html>
<html lang="en-AU">
<head>
  <meta charset="utf-8">
  <title>TA_TITLE: PM warns of economic pain as conflict escalates - The Australian</title>
  <meta property="og:title" content="TA_TITLE: PM warns of economic pain as conflict escalates">
  <meta property="og:description" content="TA_DESCRIPTION: The Prime Minister warned that the conflict will affect households at home.">
  <meta property="og:site_name" content="The Australian">
  <meta name="author" content="Blair Jackson">
  <meta property="article:published_time" content="2027-01-02T01:34:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } #story-body { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <div id="story-wrapper">
    <div id="story-heading" data-area="heading">
      <h1 id="story-headline">TA_TITLE: PM warns of economic pain as conflict escalates</h1>
      <p id="story-intro">TA_INTRO_META_NOISE: A summary outside the body.</p>
      <div id="story-byline" class="byline">TA_BYLINE_NOISE: By Blair Jackson</div>
    </div>
    <div id="primary-media" class="vms op-embed-player">TA_PLAYER_NOISE: Video Player is loading.</div>
    <div id="story-body" data-area="body">
      <div id="story-metadata" data-area="meta">
        <div class="outbrain-lhc">TA_OUTBRAIN_NOISE: Recommended for you from around the web</div>
      </div>
      <div id="story-primary" class="story-body-nodes ap-container" data-area="story-primary">
        <div class="description g_font-long-format">
          <p>TA_P1: The Prime Minister has warned Australians that the escalating conflict will hit household budgets at home, as fuel and freight costs begin to climb across the region.</p>
        </div>
        <p>TA_RICH: Speaking after an emergency cabinet meeting, she said the government would keep calling for de-escalation and urged Iran to <strong>halt attacks on commercial shipping</strong> and reopen the Strait of Hormuz.</p>
        <div class="media image">
          <div class="responsive-img"><img src="https://content.api.news/v3/images/bin/ta-inline-image?width=650" width="1024" height="768" alt="TA_ALT: The Prime Minister at a press conference."></div>
          <figcaption class="media-caption g_font-body-s">TA_IMAGE_CAPTION: The Prime Minister speaks in Sydney. Picture: NewsWire</figcaption>
        </div>
        <h3>TA_HEADING: Oil prices jump</h3>
        <p>TA_P2: Energy analysts said crude prices could rise further if shipping through the gulf remains disrupted, adding to pressure on inflation and interest rates.</p>
        <ul>
          <li>TA_LIST_1: Freight insurers have raised premiums for the route.</li>
          <li>TA_LIST_2: Airlines are rerouting flights around closed airspace.</li>
        </ul>
        <div id="ad-hybrid-banner-1" class="ad ad-block ad-custom">TA_AD_NOISE: Advertisement</div>
        <div class="more-coverage-v2" data-personalisation-placement-header="Recommended for you"><h4>More Coverage</h4><p>TA_MORE_COVERAGE_NOISE: Another story you might like.</p></div>
        <div class="media video">TA_VIDEO_NOISE: Video Player is loading. Playing on Chromecast 0:00 / 00:00</div>
        <div class="newsletter-signup">TA_NEWSLETTER_NOISE: Sign up for our Morning Edition newsletter.</div>
        <aside class="related-story">TA_RELATED_NOISE: Related coverage from The Australian.</aside>
        <p>TA_LAST: The opposition said it would support emergency measures but demanded a clearer plan for protecting supply chains through the holiday period.</p>
      </div>
      <div id="story-secondary" data-area="bodysecondary">
        <p>TA_SECONDARY_NOISE: Secondary column content.</p>
      </div>
    </div>
    <footer>TA_FOOTER_NOISE: Copyright and related links.</footer>
  </div>
</body>
</html>`;

const THEAUSTRALIAN_SUBSCRIBE_HTML = `<!doctype html>
<html lang="en-AU">
<head>
  <meta charset="utf-8">
  <title>Subscribe to The Australian | Newspaper home delivery, website, iPad, iPhone &amp; Android apps</title>
  <meta property="og:title" content="TA_TARGET_TITLE: PM warns of economic pain as conflict escalates">
  <meta property="og:description" content="TA_TARGET_DESCRIPTION: The Prime Minister warned that the conflict will affect households at home.">
  <meta property="og:site_name" content="The Australian">
  <style>body { margin: 0; font-family: Georgia, serif; } main { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main>
    <h1>All your summer news at a great price</h1>
    <h2>Digital Access</h2>
    <p>TA_SUBSCRIBE_PROMO_NOISE: What’s included</p>
    <ul><li>Unlimited access on app &amp; web</li><li>Subscriber-exclusive newsletters</li></ul>
    <p>TA_SUBSCRIBE_PRICE_NOISE: $4 for the first month. Then $47 charged monthly.</p>
    <p>TA_SUBSCRIBE_NOISE: Start your subscription today.</p>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 24h. Fox News：.article-body 正文与视频/朗读/导流段落清理             */
/* ------------------------------------------------------------------ */

const FOXNEWS_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>FOX_TITLE: Trump warns conflict is far from over - Fox News</title>
  <meta property="og:title" content="FOX_TITLE: Trump warns conflict is far from over">
  <meta property="og:description" content="FOX_DESCRIPTION: The U.S. dropped a massive bomb on an Iranian island as the conflict escalated.">
  <meta property="og:site_name" content="Fox News">
  <meta name="author" content="Morgan Phillips">
  <meta property="article:published_time" content="2027-01-02T03:29:27.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <article class="article">
    <header>
      <h1>FOX_TITLE: Trump warns conflict is far from over</h1>
      <div class="byline">FOX_BYLINE_NOISE: By Morgan Phillips</div>
      <div class="article-header-meta">FOX_HEADER_NOISE: Fox News Flash top headlines</div>
    </header>
    <div class="article-content">
      <div class="article-body">
        <div class="featured featured-video video-ct">
          <div class="info"><div class="caption"><h4 class="title">FOX_VIDEO_NOISE: Trump warns Iran over buried nuclear site</h4><p>FOX_VIDEO_DESC_NOISE: The Fox &amp; Friends Weekend panel discusses the strikes.</p></div></div>
        </div>
        <div class="beyondwords-wrapper" id="beyondwords-wrapper"><div class="info">FOX_AUDIO_NOISE: NEW You can now listen to Fox News articles!</div></div>
        <p class="speakable">FOX_P1: The U.S. dropped a Massive Ordnance Air Blast bomb, known as the "mother of all bombs" or MOAB, on an Iranian island during a renewed military campaign that officials said is far from finished.</p>
        <div class="ad-container tablet ad-h-50 ad-w-300"><div class="ad gam">FOX_AD_NOISE: Advertisement</div></div>
        <p>FOX_RICH: The strike came as <a href="https://www.foxnews.com/category/person/donald-trump">President Donald Trump</a> warned that the campaign would continue for a long time, and officials described it as <strong>FOX_STRONG: a dramatic escalation</strong> in the conflict.</p>
        <div class="image-ct inline">
          <div class="m"><picture><img src="https://a57.foxnews.com/static/foxnews.com/content/uploads/fox-inline.jpg" alt="FOX_ALT: An infographic of the MOAB weapon"></picture></div>
          <div class="info"><div class="caption">FOX_IMAGE_CAPTION: An infographic of the GBU-43/B Massive Ordnance Air Blast bomb.</div></div>
        </div>
        <h2>FOX_HEADING: What happens next</h2>
        <p>FOX_P2: U.S. Central Command said the bomb was dropped during the first hour of the operation on an island used by Iran's Islamic Revolutionary Guard Corps to threaten shipping in the Strait of Hormuz.</p>
        <div class="ad-container mobile ad-h-250 ad-w-300"><div class="ad gam">FOX_AD_NOISE_2: Advertisement</div></div>
        <p><a href="https://www.foxnews.com/politics/democrats-plot-massive-spending-spree"><strong>FOX_RELATED_LINK_NOISE: DEMOCRATS PLOT MASSIVE SPENDING SPREE AFTER MIDTERM ROUT</strong></a></p>
        <p><a href="https://foxnews.onelink.me/xLDS"><strong>CLICK HERE TO DOWNLOAD THE FOX NEWS APP</strong></a></p>
        <p>FOX_P3: Analysts said the air-blast weapon is distinct from the deeper bunker-buster used against buried nuclear sites, and that the MOAB could damage tunnel entrances but is not designed to penetrate deep underground.</p>
        <div class="article-meta">FOX_AUTHOR_BIO_NOISE: Morgan Phillips is a politics reporter for Fox News Digital.</div>
      </div>
    </div>
    <aside class="related-content">FOX_ASIDE_NOISE: More from Fox News</aside>
    <footer>FOX_FOOTER_NOISE: Related stories and copyright.</footer>
  </article>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 25. 半岛电视台：正文拆分为多个 .wysiwyg 块                            */
/* ------------------------------------------------------------------ */

const AJ_PARAGRAPHS = [
  'AJ_P1: On the southern edge of the city, where new apartment blocks meet the old irrigation canals, residents have started keeping a careful record of the water that arrives each week. The ledger is not official. It is kept by a retired teacher, and it has become the closest thing the neighbourhood has to a shared account of a shortage that everyone can feel.',
  'AJ_RICH: The canal that once carried water to the orchards is now <em>mostly</em> dry, and the families who depend on it have learned to <a href="/news/2026/12/30/water-shortage-new-normal">ration what remains</a> with a precision that surprises visitors. Tanks are filled at night, gardens are watered before dawn, and arguments over a leaking pipe can last for days.',
  'AJ_P3: Officials say the shortage is the result of a dry winter and a growing population, and they have promised new wells and a repaired pumping station by next summer. Residents have heard similar promises before. What they notice now is that the repairs are happening, slowly, and that the water arrives a little more often than it did last year.',
  'AJ_LAST: The retired teacher still keeps her ledger, and she reads it aloud at the weekly meeting. The numbers are not good, she says, but they are honest, and they are shared. For now, that is enough to keep the neighbourhood talking to itself rather than at itself, one week at a time.'
];

const ALJAZEERA_SPLIT_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Water shortage becomes a new normal - Al Jazeera</title>
  <meta property="og:title" content="Water shortage becomes a new normal">
  <meta property="og:description" content="Residents of a southern district are keeping their own ledger as the canals run low.">
  <meta property="og:site_name" content="Al Jazeera">
  <meta name="author" content="Samira Haddad">
  <meta property="article:published_time" content="2026-12-30T09:00:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main id="main-content-area">
    <article class="Article_root__a">
      <h1>Water shortage becomes a new normal</h1>
      <div class="ArticleStandfirst_dek__x"><p>Residents of a southern district are keeping their own ledger as the canals run low.</p></div>
      <div class="ArticleBody_root__b">
        <div class="Wysiwyg_root__w"><div class="wysiwyg wysiwyg--all-content"><p>${AJ_PARAGRAPHS[0]}</p></div></div>
        <div class="InlineBox_root__p1"><p>ALJAZEERA_PROMO_NOISE: Get the latest news alerts on your phone.</p></div>
        <div class="Wysiwyg_root__w"><div class="wysiwyg wysiwyg--all-content">
          <p>${AJ_PARAGRAPHS[1]}</p>
          <blockquote>“The water is not gone, it is just harder to reach,” the retired teacher said.</blockquote>
        </div></div>
        <div class="InlineBox_root__p2"><p>ALJAZEERA_RELATED_NOISE: More from the region.</p></div>
        <div class="Wysiwyg_root__w"><div class="wysiwyg wysiwyg--all-content">
          <p>${AJ_PARAGRAPHS[2]}</p>
          <ul><li>Fill tanks at night.</li><li>Repair leaking pipes first.</li><li>Share the weekly ledger.</li></ul>
          <p>${AJ_PARAGRAPHS[3]}</p>
        </div></div>
      </div>
    </article>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 26. 路透社：统一引擎 + 隐藏的无障碍文本清理                          */
/* ------------------------------------------------------------------ */

const REUTERS_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Oil steady as traders weigh supply - Reuters</title>
  <meta property="og:title" content="Oil steady as traders weigh supply">
  <meta property="og:description" content="Crude held near recent highs as traders weighed tighter inventories against weaker demand.">
  <meta property="og:site_name" content="Reuters">
  <meta name="author" content="Marta Silva">
  <meta property="article:published_time" content="2026-12-30T14:00:00.000Z">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <main id="main-content">
    <article>
      <h1>Oil steady as traders weigh supply</h1>
      <div data-testid="ArticleBody">
        <div data-testid="paragraph-0"><p>REUTERS_P1: Crude prices held near their highest level in a month on Tuesday as traders weighed falling inventories in <a href="/markets/oil/">the US Gulf Coast</a><span class="visually-hidden">, opens new tab</span> against signs of softer demand in Asia.</p></div>
        <div data-testid="paragraph-1"><p>REUTERS_P2: Refiners in northern Europe have trimmed runs after maintenance work, while several trading houses reported that floating storage had started to build again, a signal that the physical market is loosening after a tight autumn.</p></div>
        <div data-testid="paragraph-2"><p>REUTERS_LAST: Analysts said the market was likely to stay range-bound until the next meeting of producers, with <a href="/markets/opec/">the cartel</a><span class="visually-hidden">, opens new tab</span> expected to keep output steady through the winter.</p></div>
      </div>
      <div class="related-stories"><p>RELATED_NOISE: Oil prices in 2026, charted</p></div>
    </article>
  </main>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 27. 华尔街日报：__NEXT_DATA__ snippet / articleData 正文块            */
/* ------------------------------------------------------------------ */

const WSJ_PREVIEW_IMAGE = {
  __typename: 'ImageArticleBody',
  altText: 'Traders on the floor of the New York Stock Exchange.',
  type: 'image',
  caption: 'Traders on the floor of the New York Stock Exchange.',
  richTextCaption: { nested: [{ text: 'Traders on the floor of the New York Stock Exchange.', decorationType: 'DEFAULT' }] },
  credit: 'Photographer: Alex Flynn for WSJ',
  src: { imageId: 'im-wsj-lead', path: 'im-wsj-lead', baseUrl: 'https://images.wsj.net/', size: '1.499' },
  properties: { __typename: 'ImageArticleProperties', location: 'https://images.wsj.net/im-wsj-lead?width=1280&size=1.499', imPhotoId: 'im-wsj-lead' },
  mediaType: 'Photo'
};

const WSJ_PREVIEW_BODY = [
  WSJ_PREVIEW_IMAGE,
  {
    __typename: 'ParagraphArticleBody',
    type: 'paragraph',
    content: [
      { text: 'WSJ_P1: Stocks closed the year within a few points of their record, capping a rally that few strategists expected in January. ' },
      { text: 'The S&P 500', type: 'index', phraseType: 'index' },
      { text: ' finished the session little changed, and traders are preparing for a calmer stretch.' }
    ]
  },
  {
    __typename: 'ParagraphArticleBody',
    type: 'paragraph',
    content: [{ text: 'WSJ_P2: The calm may not last. Several portfolio managers said they were watching the first week of trading for signs that investors are taking profits after the strong run.' }]
  }
];

const WSJ_PREVIEW_ARTICLE_DATA = {
  headline: { text: 'Markets brace for a quieter January' },
  standFirst: { content: { text: 'Traders are looking past the year-end rally toward a calendar light on earnings.' } },
  authors: [{ id: 'wsj-1', text: 'WSJ Staff' }],
  byline: [{ text: 'By ' }, { type: 'author', text: 'WSJ Staff' }],
  publishedDateTimeUtc: '2026-12-31T16:00:00.000Z',
  updatedDateTimeUtc: '2026-12-31T18:00:00.000Z',
  sectionName: 'Markets',
  sectionType: 'Markets',
  canonicalUrl: 'https://www.wsj.com/articles/markets-brace-for-a-quieter-january-abc123',
  flattenedBody: WSJ_PREVIEW_BODY,
  articleBodyImages: [WSJ_PREVIEW_IMAGE],
  product: 'WSJ.com',
  type: 'article'
};

const WSJ_GARBLED_HASH = {
  content: 'WSJ_GARBLED_SHOULD_NOT_APPEAR' + 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo='.repeat(40),
  iv: 'AAAAAAAAAAAAAAAAAAAAAA=='
};

function buildWsjNextData(pageProps) {
  return {
    props: { pageProps: pageProps },
    page: '/articles/[slug]',
    query: { slug: 'markets-brace-for-a-quieter-january' },
    buildId: 'wsj-build',
    isFallback: false
  };
}

const WSJ_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>WSJ_DOM_TITLE_SHOULD_BE_REPLACED - WSJ</title>
  <meta property="og:title" content="WSJ_DOM_TITLE_SHOULD_BE_REPLACED">
  <meta property="og:description" content="WSJ_DOM_DESCRIPTION_SHOULD_BE_REPLACED">
  <meta property="og:site_name" content="The Wall Street Journal">
  <meta name="author" content="DOM Author">
  <meta property="article:published_time" content="2020-01-01T00:00:00.000Z">
  <meta property="og:image" content="https://images.wsj.net/im-dom-hero.jpg">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <article>
    <h1>WSJ_DOM_TITLE_SHOULD_BE_REPLACED</h1>
    <section>
      <figure><img src="https://images.wsj.net/im-wsj-lead?width=1280&amp;size=1.499" alt="Traders"><figcaption><span>WSJ_DOM_CAPTION_SHOULD_NOT_BE_USED</span></figcaption></figure>
      <p data-type="paragraph">WSJ_DOM_P1: Stocks closed the year near their record.</p>
    </section>
    <p class="css-16aepit">Copyright ©2027 Dow Jones &amp; Company, Inc. All Rights Reserved. 87990cbe856818d5eddac44c7b1cdeb8</p>
    <div class="paywall"><p>Continue reading your article with a WSJ subscription</p></div>
  </article>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(buildWsjNextData({
    articleData: WSJ_PREVIEW_ARTICLE_DATA,
    snippet: WSJ_PREVIEW_BODY,
    encryptedDataHash: WSJ_GARBLED_HASH,
    isSnippetView: true,
    isServerUnlockedContent: false,
    isFreeArticle: false,
    isPreviewArticle: false,
    serverCacheVariation: 'nonsub',
    paywallIndex: 3
  })).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

const WSJ_FULL_SECOND_IMAGE = {
  __typename: 'ImageArticleBody',
  altText: 'A trading screen showing Treasury yields.',
  type: 'image',
  caption: 'A trading screen showing Treasury yields.',
  richTextCaption: { nested: [{ text: 'A trading screen showing Treasury yields.', decorationType: 'DEFAULT' }] },
  credit: 'Photo: Jane Doe for WSJ',
  properties: { location: 'https://images.wsj.net/im-wsj-inline?width=1280&size=1.499', imPhotoId: 'im-wsj-inline' },
  mediaType: 'Photo'
};

const WSJ_FULL_BODY = [
  WSJ_PREVIEW_IMAGE,
  {
    __typename: 'ParagraphArticleBody',
    type: 'paragraph',
    content: [
      { text: 'WSJ_FULL_P1: Stocks closed the year within a few points of their record, capping a rally that few strategists expected in January. ' },
      { text: 'WSJ_FULL_CO', type: 'company', phraseType: 'company' },
      { text: ' finished the session little changed, and traders are preparing for a calmer stretch with a light calendar of earnings and a Federal Reserve meeting that is widely expected to leave rates unchanged.' }
    ]
  },
  { type: 'hed', hedType: 'h2', content: [{ text: 'A calmer stretch' }] },
  {
    __typename: 'ParagraphArticleBody',
    type: 'paragraph',
    content: [{ text: 'WSJ_FULL_P2: The calm may not last. Several portfolio managers said they were watching the first week of trading for signs that investors are taking profits after the strong run, and options markets are pricing in a larger swing than usual around the next inflation report.' }]
  },
  {
    type: 'list',
    ordered: false,
    content: [
      { type: 'listitem', content: [{ text: 'Treasury yields held steady.' }] },
      { type: 'listitem', content: [{ text: 'Energy shares lagged the broader market.' }] },
      { type: 'listitem', content: [{ text: 'Earnings season starts next week.' }] }
    ]
  },
  {
    type: 'blockquote',
    content: [{ text: 'WSJ_BLOCKQUOTE: Positions are steady, but the market is watching the first week of January closely.' }]
  },
  {
    type: 'inset',
    insetType: 'pullquote',
    data: {
      content: [
        { content: [{ text: 'WSJ_PULLQUOTE: Investors are treating the new year as a waiting game.' }] },
        { content: [{ text: 'A Portfolio Manager' }] }
      ]
    }
  },
  WSJ_FULL_SECOND_IMAGE,
  { type: 'hed', hedType: 'h3', content: [{ text: 'What to watch' }] },
  {
    __typename: 'ParagraphArticleBody',
    type: 'paragraph',
    content: [{ text: 'WSJ_FULL_P3: For now, the mood is cautiously quiet. Investors are expected to keep their positions steady through the winter, betting that the economy can hold up without another jolt from policy.' }]
  },
  { type: 'ad', properties: { adKey: 'AD_INLINE_1' } },
  {
    __typename: 'ParagraphArticleBody',
    type: 'paragraph',
    content: [{ text: 'WSJ_FULL_LAST: Traders will get a fresh reading on inflation and consumer demand in the coming weeks, and several desks said they would wait for those reports before adding to risk.' }]
  }
];

const WSJ_FULL_ARTICLE_DATA = {
  headline: { text: 'Markets brace for a quieter January' },
  standFirst: { content: { text: 'Traders are looking past the year-end rally toward a calendar light on earnings.' } },
  authors: [{ id: 'wsj-2', text: 'Jane Reporter' }],
  byline: [{ text: 'By ' }, { type: 'author', text: 'Jane Reporter' }],
  publishedDateTimeUtc: '2026-12-31T16:00:00.000Z',
  updatedDateTimeUtc: '2026-12-31T18:00:00.000Z',
  sectionName: 'Markets',
  sectionType: 'Stocks',
  canonicalUrl: 'https://www.wsj.com/articles/markets-brace-for-a-quieter-january-full',
  flattenedBody: WSJ_FULL_BODY,
  articleBodyImages: [WSJ_PREVIEW_IMAGE, WSJ_FULL_SECOND_IMAGE],
  product: 'WSJ.com',
  type: 'article'
};

const WSJ_FULL_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Markets brace for a quieter January - WSJ</title>
  <meta property="og:site_name" content="The Wall Street Journal">
  <meta property="og:image" content="https://images.wsj.net/im-wsj-lead?width=1280&amp;size=1.499">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <article>
    <section>
      <p data-type="paragraph">WSJ_FULL_DOM_PREVIEW: Stocks closed the year near their record.</p>
    </section>
  </article>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(buildWsjNextData({
    articleData: WSJ_FULL_ARTICLE_DATA,
    snippet: WSJ_FULL_BODY,
    encryptedDataHash: WSJ_GARBLED_HASH,
    isSnippetView: false,
    isServerUnlockedContent: true,
    isFreeArticle: false,
    isPreviewArticle: false,
    serverCacheVariation: 'unlocked',
    paywallIndex: 0
  })).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

const WSJ_DOM_FULL_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Markets brace for a quieter January - WSJ</title>
  <meta property="og:site_name" content="The Wall Street Journal">
  <meta name="author" content="Jane Reporter">
  <meta property="og:image" content="https://images.wsj.net/im-wsj-dom.jpg">
  <style>body { margin: 0; font-family: Georgia, serif; } article { max-width: 720px; margin: 0 auto; padding: 24px; }</style>
</head>
<body>
  <article>
    <section>
      <h2>WSJ_DOM_HEADING: A calmer stretch</h2>
      <figure><img src="https://images.wsj.net/im-wsj-dom.jpg" alt="Traders"><figcaption><span>WSJ_DOM_CAPTION</span> <span>Photo: DOM Credit</span></figcaption></figure>
      <p data-type="paragraph">WSJ_DOM_P1: Stocks closed the year within a few points of their record, capping a rally that few strategists expected in January. <a data-type="company" href="/market-data/stock/meta">WSJ_DOM_CO</a> <a class="css-1fr2kw9-ChicletStyle" href="/market-data/stock/meta">META 0.91%<span class="css-1q7p60h-ArrowHiddenLabel">increase; up pointing triangle</span></a> is getting creative to fund its massive investments in artificial intelligence, while traders prepare for a calmer stretch.</p>
      <p data-type="paragraph">WSJ_DOM_P2: The calm may not last. Several portfolio managers said they were watching the first week of trading for signs that investors are taking profits after the strong run, and options markets are pricing in a larger swing than usual around the next inflation report.</p>
      <blockquote>WSJ_DOM_QUOTE: Positions are steady, but the market is watching the first week of January closely.</blockquote>
      <ul><li>WSJ_DOM_LI1: Treasury yields held steady.</li><li>WSJ_DOM_LI2: Energy shares lagged the broader market.</li></ul>
      <p data-type="paragraph">WSJ_DOM_P3: For now, the mood is cautiously quiet. Investors are expected to keep their positions steady through the winter, betting that the economy can hold up without another jolt from policy.</p>
      <p data-type="paragraph">WSJ_DOM_LAST: Traders will get a fresh reading on inflation and consumer demand in the coming weeks, and several desks said they would wait for those reports before adding to risk. Copyright ©2027 Dow Jones &amp; Company, Inc. All Rights Reserved. 87990cbe856818d5eddac44c7b1cdeb8</p>
    </section>
    <p class="css-copyright">Copyright ©2027 Dow Jones &amp; Company, Inc. All Rights Reserved. 87990cbe856818d5eddac44c7b1cdeb8</p>
  </article>
  <script id="__NEXT_DATA__" type="application/json">${JSON.stringify(buildWsjNextData({
    articleData: WSJ_PREVIEW_ARTICLE_DATA,
    snippet: WSJ_PREVIEW_BODY,
    encryptedDataHash: WSJ_GARBLED_HASH,
    isSnippetView: true,
    isServerUnlockedContent: false,
    isFreeArticle: false,
    isPreviewArticle: false,
    serverCacheVariation: 'nonsub',
    paywallIndex: 3
  })).replace(/<\//g, '<\\/')}</script>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 32-39. 其余内置站点专属 DOM 提取测试页（卫报/美联社/CNBC/法新社/     */
/*        CBC/国家邮报/多伦多星报/天空新闻）                             */
/* ------------------------------------------------------------------ */

const GUARDIAN_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>How cities are redesigning the morning commute | The Guardian</title>
  <meta name="description" content="From bus lanes to school streets, cities are testing quieter ways to move people through the morning rush." />
  <meta property="og:title" content="How cities are redesigning the morning commute">
  <meta property="og:site_name" content="The Guardian">
  <meta name="author" content="Alex Example">
  <meta property="article:published_time" content="2027-01-01T08:00:00.000Z">
  <meta property="article:section" content="Cities">
</head>
<body>
  <header class="dcr-header"><nav><a href="/">The Guardian</a></nav></header>
  <main>
    <div data-gu-name="headline"><h1>How cities are redesigning the morning commute</h1></div>
    <div data-gu-name="body">
      <div class="article-body-commercial-selector article-body-viewer-selector dcr-18aq">
        <p>GUARDIAN_P1: Before sunrise, the first buses begin rolling down a redesigned avenue where parked cars once filled the curb lane, and the city says the change has already made the morning journey more predictable for thousands of commuters.</p>
        <div id="sign-in-gate"></div>
        <p>GUARDIAN_P2: Transport planners say the experiment combines <a href="/politics/buses">bus priority lanes</a>, safer crossings and timed school streets, giving residents a clearer picture of how streets can work when private cars are not given priority.</p>
        <figure>
          <picture><img src="/img/photo.png" width="800" height="450" alt="A city bus on a redesigned avenue" /></picture>
          <div class="dcr-1t7hdmw"><a class="open-lightbox"><button>View image in fullscreen</button></a></div>
          <figcaption>GUARDIAN_CAPTION: Photograph: Test Photographer/The Guardian</figcaption>
        </figure>
        <aside class="dcr-sllalt"><svg><path></path></svg><blockquote>GUARDIAN_QUOTE: The quietest change can sometimes be the one that lasts.</blockquote></aside>
        <h2>GUARDIAN_H2: A new rhythm for the school run</h2>
        <figure class="newsletter-figure"><gu-island><div><a>skip past newsletter promotion</a><div><aside>GUARDIAN_NEWSLETTER_NOISE: Sign up to our daily newsletter for more stories like this.</aside></div></div></gu-island></figure>
        <p>GUARDIAN_P3: Parents at three primary schools said the temporary closures had cut traffic outside the gates and encouraged more families to walk or cycle, although some businesses have asked for more loading bays.</p>
        <p>GUARDIAN_P4: The council will review traffic counts in the spring and publish a full consultation report before deciding whether to make the changes permanent across the wider district.</p>
        <ul><li><p>Alex Example is a Guardian foreign affairs commentator</p></li></ul>
      </div>
      <gu-island><div>GUARDIAN_SHARE_ISLAND_NOISE</div></gu-island>
      <div class="dcr-swayiu"><span>Explore more on these topics</span><ul><li>Cities</li><li>Transport</li></ul><div>Share Reuse this content</div></div>
    </div>
  </main>
  <footer><p>© Guardian News &amp; Media Limited</p></footer>
</body>
</html>`;

const AP_NEWS_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Storm prompts widespread travel warnings | AP News</title>
  <meta name="description" content="A powerful winter storm disrupted flights and rail service across several states, prompting officials to urge residents to stay off the roads." />
  <meta property="og:title" content="Storm prompts widespread travel warnings">
  <meta property="og:site_name" content="AP News">
  <meta name="author" content="Cara Test">
  <meta property="article:published_time" content="2027-01-02T15:00:00.000Z">
  <meta property="article:section" content="Weather">
</head>
<body>
  <main>
    <article data-key="article">
      <h1>Storm prompts widespread travel warnings</h1>
      <div class="RichTextStoryBody RichTextBody">
        <div class="Infobox"><div class="Infobox-items"><p>▶Follow live updates on winter weather across the region</p></div></div>
        <p>AP_P1: A powerful winter storm swept across the plains overnight, dumping heavy snow on major highways and forcing airlines to cancel hundreds of flights before the morning rush.</p>
        <div class="FreeStar Advertisement"><div class="fs-feed-ad">AP_AD_NOISE: Sponsored message</div></div>
        <p>AP_P2: Forecasters warned that blowing snow would make travel difficult through the afternoon, and several school districts announced that classes would be held remotely.</p>
        <h2>AP_H2: Crews race to clear roads</h2>
        <div class="PageListEnhancementGeneric Enhancement"><div class="Enhancement-item"><div class="PageListStandardB"><span>Related Stories</span><p>AP_RELATED_NOISE: A related weather story teaser</p></div></div></div>
        <p>AP_P3: State crews deployed more than a thousand plows and salt trucks, urging drivers to delay trips until the worst of the storm had passed and highways were cleared.</p>
        <p>The Associated Press receives support from the Test Foundation for its weather coverage. AP_FUNDING_NOISE: This story is part of a funded project.</p>
        <p>AP_P4: Utilities reported scattered power outages affecting thousands of customers, while warming centers opened in community halls across the region.</p>
        <p>Related coverage → AP_RELATED_LINE_NOISE: More storm updates</p>
      </div>
    </article>
    <aside><p>AP_SIDEBAR_NOISE: Another story teaser</p></aside>
  </main>
  <footer><p>© The Associated Press</p></footer>
</body>
</html>`;

const CNBC_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Housing market faces a cooler spring | CNBC</title>
  <meta name="description" content="Mortgage rates are easing slightly, but economists say affordability remains the defining challenge for buyers in 2027." />
  <meta property="og:title" content="Housing market faces a cooler spring">
  <meta property="og:site_name" content="CNBC">
  <meta name="author" content="Diana Test">
  <meta property="article:published_time" content="2027-01-02T12:00:00.000Z">
  <meta property="article:section" content="Real Estate">
</head>
<body>
  <main>
    <article>
      <h1>Housing market faces a cooler spring</h1>
      <div class="ArticleBody-articleBody" id="TestArticle-ArticleBody-5">
        <span class="HighlightShare-hidden">CNBC_SHARE_NOISE</span>
        <div class="RelatedQuotes-relatedQuotes"><p>In this article @LCO.1 @CL.1 Follow your favorite stocks CREATE FREE ACCOUNT</p></div>
        <div class="InlineImage-imageEmbed" id="ArticleBody-InlineImage-1">
          <div class="InlineImage-wrapper">
            <div data-test="InlineImage-pictureContainer"><picture><img src="/img/photo.png" width="1200" height="675" alt="CNBC housing photo" /></picture></div>
            <div>
              <div class="InlineImage-imageEmbedCaption">CNBC_IMAGE_CAPTION: A residential street in spring</div>
              <div class="InlineImage-imageEmbedCredit">Test Credit | Getty Images</div>
            </div>
          </div>
        </div>
        <div class="group">
          <p>CNBC_P1: Mortgage rates have eased slightly from their autumn highs, but economists say a shortage of affordable listings will keep the spring housing market cooler than many buyers had hoped.</p>
          <p>A version of this article first appeared in the CNBC Test Property newsletter with the author. CNBC_NEWSLETTER_INTRO_NOISE</p>
          <p>CNBC_P2: Builders are offering incentives and rate buy-downs, yet first-time buyers remain squeezed by rising insurance costs and property taxes in many metro areas.</p>
        </div>
        <div class="InlineImage-imageEmbed"><div class="InlineImage-wrapper"><div class="InlineImage-imagePlaceholder"></div><div class="InlineImage-imageEmbedCaption">CNBC_LAZY_CAPTION_NOISE</div></div></div>
        <div class="group"><p>CNBC_P3: Analysts expect inventory to improve modestly as more homeowners list properties, though they caution that any pickup in demand could quickly push prices higher again.</p></div>
        <h2>CNBC_H2: What comes next</h2>
        <div class="RelatedContent-relatedContent"><h2>Get Test Property directly to your inbox</h2><p>CNBC_RELATED_NOISE: Newsletter promotion</p></div>
        <div class="MobileAdhesion-container">CNBC_AD_NOISE</div>
        <div class="ArticleBody-googlePreferredSourceContainer"><a href="https://www.google.com/preferences/source">Choose CNBC as your preferred source on Google and never miss a moment from the most trusted name in business news. CNBC_PREFERRED_NOISE</a></div>
      </div>
    </article>
  </main>
  <footer><p>© CNBC</p></footer>
</body>
</html>`;

const AFP_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Carmaker reports record deliveries | AFP.com</title>
  <meta name="description" content="The electric vehicle maker said it delivered a record number of cars worldwide in 2026 after two difficult years." />
  <meta property="og:title" content="Carmaker reports record deliveries">
  <meta property="og:site_name" content="AFP">
  <meta property="article:published_time" content="2027-01-02T10:30:00.000Z">
</head>
<body>
  <main class="afp-story-page-main">
    <article class="afp-story-page">
      <h1>Carmaker reports record deliveries</h1>
      <div class="afp-story-page__body">
        <p>AFP_P1: The electric vehicle maker said on Saturday that it sold a record number of vehicles worldwide in 2026, recovering from two consecutive years of falling deliveries.</p>
        <p>AFP_P2: Full-year deliveries reached 1.8 million vehicles, the company announced, topping the previous record despite intense competition in Europe and Asia.</p>
        <p class="afp-story-intertitle">- A new chapter -</p>
        <p>AFP_P3: Analysts said the result reflected lower prices, new models and stronger demand in several overseas markets, though they warned that margins would remain under pressure.</p>
      </div>
      <section class="afp-story-page__latest"><p>AFP_RELATED_NOISE: Latest stories carousel</p></section>
    </article>
  </main>
  <footer><p>© 2027 AFP</p></footer>
</body>
</html>`;

const CBC_NEWS_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Tax changes to watch in 2027 | CBC News</title>
  <meta name="description" content="New federal measures change filing deadlines, savings rules and credits for Canadian taxpayers." />
  <meta property="og:title" content="Tax changes to watch in 2027">
  <meta property="og:site_name" content="CBC News">
  <meta name="author" content="Peter Test">
  <meta property="article:published_time" content="2027-01-02T09:00:00.000Z">
  <meta property="article:section" content="Politics">
</head>
<body>
  <div data-cy="storyWrapper">
    <div class="detailMainCol">
      <h1>Tax changes to watch in 2027</h1>
      <div class="story storybook-theme-news-light">
        <p class="paragraph-b3GxD html-paragraph">CBC_P1: This year brings several changes to Canada's tax rules, including a significant break for certain business investments and the first steps toward simpler filing for many households.</p>
        <div class="adContainer-F11hw in-read-double storyAd"><div class="advertisement">CBC_AD_NOISE: Advertisement</div></div>
        <p class="paragraph-b3GxD html-paragraph">CBC_P2: Accountants say the simplification effort is welcome, but the real test will be whether the changes save time and money for ordinary taxpayers.</p>
        <h2 class="h2-WTv89 html-heading">CBC_H2: Main changes</h2>
        <p class="paragraph-b3GxD html-paragraph"><strong>Filing date</strong></p>
        <p class="paragraph-b3GxD html-paragraph">CBC_P3: Budget 2026 moves the personal income tax return filing and balance-due dates to May 15 for all individuals, including the self-employed, starting with the 2027 tax year.</p>
        <div class="imageFull-tVo_A html-image">
          <figure class="imageMedia-IspZw imageMedia image full"><div class="placeholder-cWBmZ placeholder"><picture><img src="/img/photo.png" width="800" height="450" alt="Students on campus" /></picture></div></figure>
          <p class="imageCaption-oOSXz">CBC_IMAGE_CAPTION: Students walk through a university campus in Montreal.</p>
        </div>
        <ul class="unorderedList-PD3nO listDepth1 html-list"><li>CBC_LI1: Keep receipts for medical expenses.</li><li>CBC_LI2: Check the new savings limits.</li></ul>
        <ul class="similarLinksContainer-JxEul"><li><a href="/news/story">CBC_RELATED_NOISE: What Ottawa's savings plan means for seniors</a></li></ul>
        <p class="paragraph-b3GxD html-paragraph">CBC_P4: Taxpayers with complex trusts or foreign assets should consult a professional before the spring deadline, the agency said.</p>
        <p class="paragraph-b3GxD html-paragraph">With files from the CBC News test desk</p>
      </div>
      <div class="authorprofile"><h2>About the author</h2><p>CBC_AUTHOR_NOISE: Peter Test is a senior writer for CBC News.</p></div>
    </div>
  </div>
  <footer>CBC_FOOTER_NOISE</footer>
</body>
</html>`;

const NATIONALPOST_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Province outlines new plan for hospitals | National Post</title>
  <meta name="description" content="The province says the plan will shorten wait times and improve staffing across emergency departments." />
  <meta property="og:title" content="Province outlines new plan for hospitals">
  <meta property="og:site_name" content="National Post">
  <meta name="author" content="Jordan Test">
  <meta property="article:published_time" content="2027-01-01T18:00:00.000Z">
</head>
<body>
  <main>
    <article>
      <h1>Province outlines new plan for hospitals</h1>
      <div class="article-three-column__content">
        <div class="article-three-column__body article-content__content-group">
          <p class="wp-block-paragraph">NP_PREVIEW_P1: The province says the plan will shorten wait times and improve staffing across emergency departments…</p>
          <div class="pmd-paywall-trimmed-marker" data-pmd-paywall-trimmed="1"></div>
          <div class="pmd-paywall-full-text" hidden aria-hidden="true">
            <p class="wp-block-paragraph">NP_P1: The province says the plan will shorten wait times and improve staffing across emergency departments, with new funding tied to measurable targets.</p>
            <h2>NP_H2: What happens next</h2>
            <p class="wp-block-paragraph">NP_P2: Hospital leaders welcomed the announcement but said the details would matter, especially how quickly new nurses and technicians can be recruited and trained.</p>
            <h2>Recommended</h2>
            <ul><li><a href="/news/related">NP_RECOMMENDED_NOISE: A related headline</a></li><li><a href="/news/related-2">NP_RECOMMENDED_NOISE: Another headline</a></li></ul>
            <p class="wp-block-paragraph">NP_P3: Opposition critics said they wanted a clearer timetable for opening the new beds and for reporting progress to the public every quarter.</p>
            <p class="wp-block-paragraph"><br><strong><em>Take control of your search results.</em></strong> <a href="https://www.google.com/preferences/source">Make National Post a preferred source</a> <em>on Google and see verified local reporting first. NP_GOOGLE_NOISE</em></p>
            <a href="https://nationalpost.com/author/test"></a>
            <a href="https://nationalpost.com/author/test">Test Author</a>
            NP_AUTHOR_BIO_NOISE: I'm a features writer for the National Post and previously worked as an editor.
            <a href="mailto:test@example.com">test@example.com</a>
          </div>
        </div>
      </div>
    </article>
  </main>
  <footer>NP_FOOTER_NOISE</footer>
</body>
</html>`;

const NATIONALPOST_TRIMMED_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Premier defends trade strategy | National Post</title>
  <meta name="description" content="The premier defended the government's trade strategy after new tariff threats from Washington." />
  <meta property="og:title" content="Premier defends trade strategy">
  <meta property="og:site_name" content="National Post">
  <meta name="author" content="Jordan Test">
  <meta property="article:published_time" content="2027-01-01T18:00:00.000Z">
</head>
<body>
  <main>
    <article>
      <h1>Premier defends trade strategy</h1>
      <div class="article-three-column__content">
        <div class="article-three-column__body article-content__content-group to-be-masked">
          <p class="wp-block-paragraph">NP_TRIM_P1: The premier defended the government's trade strategy on Thursday after new tariff threats from Washington, telling business leaders that the province would keep working with partners to protect local jobs.</p>
          <p class="wp-block-paragraph">The <span class="nxt-preview-terminator">...</span></p>
          <div class="pmd-paywall-trimmed-marker" data-pmd-paywall-trimmed="1"></div>
          <div class="pmd-paywall-full-text"></div>
        </div>
      </div>
    </article>
  </main>
</body>
</html>`;

const TORONTOSTAR_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Mayor calls for ceasefire after strikes | Toronto Star</title>
  <meta name="description" content="The mayor called for an immediate ceasefire after renewed strikes in the region." />
  <meta property="og:title" content="Mayor calls for ceasefire after strikes">
  <meta property="og:site_name" content="Toronto Star">
  <meta name="author" content="Adshayah Test">
  <meta property="article:published_time" content="2027-01-02T11:00:00.000Z">
</head>
<body>
  <main>
    <article class="asset article-default">
      <h1>Mayor calls for ceasefire after strikes</h1>
      <div class="tsArticle" id="asset-content">
        <div class="asset-body">
          <div class="article-pe-author-detail-container">By Adshayah Test Staff Reporter</div>
          <div class="tncms-region hidden-print"><div class="article-pe-video-wrapper">ARTICLE CONTINUES BELOW</div></div>
          <div class="asset-content subscriber-premium" id="article-body">
            <div class="subscriber-preview"><p>TS_P1: The mayor called for an immediate ceasefire after renewed strikes in the region, saying the city's communities are deeply worried about relatives and friends overseas.</p></div>
            <div class="subscriber-preview"><p>TS_P2: In a statement issued on Saturday morning, the mayor urged all parties to exercise restraint and protect civilians from further harm.</p></div>
            <div class="tncms-region"><div class="article-pe-billboard-wrapper"><div class="adLabelWrapperManual">TS_AD_LABEL_NOISE: ARTICLE CONTINUES BELOW</div></div></div>
            <div class="subscriber-only">
              <div class="inline-asset inline-article subscriber-hide tnt-inline-asset tnt-inline-relcontent"><article><a href="/news/related">TS_RELATED_NOISE: A related article card with a long headline that must not enter the reading view.</a></article></div>
              <p>TS_P3: The mayor also said the city would reach out to local community groups to offer support and share accurate information about consular services and travel advisories.</p>
              <p>TS_P4: Councillors from several wards said they would host meetings with residents this week, while the city's emergency management office said it was monitoring developments.</p>
              <p>With files from the Test News desk</p>
            </div>
          </div>
          <aside class="related-sidebar subscriber-hide"><p>TS_SIDEBAR_NOISE: Sidebar teaser</p></aside>
        </div>
      </div>
    </article>
  </main>
  <footer>TS_FOOTER_NOISE</footer>
</body>
</html>`;

const SKYNEWS_ARTICLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Stocks slip as investors weigh central bank outlook | Sky News</title>
  <meta name="description" content="European markets opened lower after cautious comments from central bank officials." />
  <meta property="og:title" content="Stocks slip as investors weigh central bank outlook">
  <meta property="og:site_name" content="Sky News">
  <meta name="author" content="Sky Test">
  <meta property="article:published_time" content="2027-01-02T08:30:00.000Z">
</head>
<body>
  <main>
    <article>
      <h1>Stocks slip as investors weigh central bank outlook</h1>
      <div class="sdc-article-body sdc-article-body--lead" data-component="article-body">
        <p class="sdc-article-body__paragraph">SKY_P1: European stocks opened lower on Friday as investors weighed cautious comments from central bank officials about the path of interest rates this year.</p>
        <h2 class="sdc-article-body__heading">SKY_H2: Markets react</h2>
        <p class="sdc-article-body__paragraph">SKY_P2: Banking shares led the decline in early trading, while government bond yields edged higher ahead of a closely watched inflation report expected next week.</p>
        <figure class="sdc-article-image"><img src="/img/photo.png" width="800" height="450" alt="Trading screens" /><figcaption>SKY_IMAGE_CAPTION: Trading screens in London</figcaption></figure>
        <div class="sdc-article-image" data-component="image-block"><img src="/img/hero.png" width="800" height="450" alt="Market chart" /><div class="sdc-article-image__caption">SKY_IMAGE2_CAPTION: A market chart on a desk</div></div>
        <div class="sdc-article-body__advert">SKY_AD_NOISE: Advertisement</div>
        <div class="sdc-article-related"><p>SKY_RELATED_NOISE: Related business story teaser</p></div>
        <div data-component="newsletter"><p>SKY_NEWSLETTER_NOISE: Sign up for the business newsletter</p></div>
        <aside class="sdc-article-promo"><p>SKY_ASIDE_NOISE: Promotion</p></aside>
        <p>Watch: SKY_PROMO_NOISE: Video promo</p>
        <p>Read more: SKY_READMORE_NOISE: Another story</p>
        <p class="sdc-article-body__paragraph">SKY_P3: Analysts said the market remained sensitive to any signal from policymakers, with investors likely to stay cautious until the next round of economic data arrives.</p>
      </div>
    </article>
  </main>
  <footer>SKY_FOOTER_NOISE</footer>
</body>
</html>`;

const GUARDIAN_FALLBACK_TRAP_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Generic fallback trap | The Guardian</title>
  <meta property="og:title" content="Generic fallback trap">
  <meta name="description" content="This page deliberately has no Guardian body container, so the dedicated extractor should refuse to use the unified engine." />
  <meta property="og:site_name" content="The Guardian">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"Generic fallback trap","articleBody":"GUARDIAN_TRAP_JSONLD_NOISE: This JSON-LD body must never be used for a built-in Guardian page. It is long enough to look like a valid article body to the unified extraction engine."}</script>
</head>
<body>
  <article>
    <h1>Generic fallback trap</h1>
    <p>GUARDIAN_TRAP_GENERIC_NOISE: This generic article paragraph is long enough for the unified engine to extract, but a built-in site must never fall back to it.</p>
    <p>GUARDIAN_TRAP_GENERIC_NOISE_2: Another paragraph that should be ignored because Guardian has a dedicated extractor and no unified fallback is allowed.</p>
  </article>
</body>
</html>`;

/* ------------------------------------------------------------------ */
/* 40-41. 华尔街日报无 __NEXT_DATA__ / 改版 DOM 回退测试页               */
/* ------------------------------------------------------------------ */

const WSJ_DOM_ONLY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Factories rethink the winter supply chain - WSJ</title>
  <meta name="description" content="Manufacturers are rewriting their winter logistics plans after a season of port delays and sudden freight surcharges." />
  <meta property="og:title" content="Factories rethink the winter supply chain">
  <meta property="og:description" content="Manufacturers are rewriting their winter logistics plans after a season of port delays and sudden freight surcharges." />
  <meta property="og:site_name" content="The Wall Street Journal">
  <meta name="author" content="Rebecca Test">
  <meta property="article:published_time" content="2027-01-02T16:00:00.000Z">
  <meta property="article:section" content="Business">
  <style>body { margin: 0; font-family: Georgia, serif; }</style>
</head>
<body>
  <header class="site-header"><nav><a href="/">WSJ</a> <a href="/business">Business</a></nav></header>
  <main>
    <article class="css-155101i">
      <div class="article-header">
        <h1>Factories rethink the winter supply chain</h1>
        <div class="byline">By Rebecca Test</div>
      </div>
      <div class="article-body-tools"><button>Save</button><button>Share</button></div>
      <section>
        <div data-type="video" class="media-layout css-13plya0">
          <figure class="css-wgssxl-Figure"><div id="videoTest" class="css-11r2c2u"></div><figcaption>WSJ_VIDEO_CAPTION_NOISE: A video caption about port delays that must never become body text in the reading view.</figcaption></figure>
        </div>
        <p data-type="paragraph">WSJ_DOM_ONLY_P1: Manufacturers across the Midwest are rewriting their winter logistics plans after a season of port delays, sudden freight surcharges and scarce rail capacity forced many plants to hold far more inventory than usual.</p>
        <p data-type="paragraph">WSJ_DOM_ONLY_P2: Executives said the disruptions had made planning harder, with some companies booking warehouse space months earlier than in previous years and splitting shipments between competing carriers to reduce risk.</p>
        <h2>WSJ_DOM_ONLY_H2: A new playbook for freight</h2>
        <figure><img src="/img/photo.png" width="800" height="450" alt="A freight train at a warehouse" /><figcaption>WSJ_DOM_ONLY_CAPTION: A freight train waiting outside a warehouse in Ohio</figcaption></figure>
        <blockquote><p>WSJ_DOM_ONLY_QUOTE: The cheapest route is no longer the most reliable route.</p></blockquote>
        <ul><li>WSJ_DOM_ONLY_LI1: Book rail capacity earlier.</li><li>WSJ_DOM_ONLY_LI2: Split freight across carriers.</li></ul>
        <p data-type="paragraph">WSJ_DOM_ONLY_P3: Analysts expect the changes to raise costs modestly in the first quarter, but they said the extra flexibility could protect deliveries when the next winter storm closes a major hub or slows a key port.</p>
        <div class="related-content"><p>WSJ_DOM_RELATED_NOISE: Related article teaser that must not enter the reading view.</p></div>
        <div class="paywall"><p>Continue reading your article with a WSJ subscription. WSJ_PAYWALL_NOISE</p></div>
      </section>
    </article>
  </main>
  <footer><p>Copyright ©2027 Dow Jones &amp; Company, Inc. All Rights Reserved.</p></footer>
</body>
</html>`;

const WSJ_PLAIN_DOM_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Retailers trim holiday discounts - WSJ</title>
  <meta name="description" content="Retailers are holding back deeper holiday discounts as shipping costs and lean inventories reshape the final weeks of the season." />
  <meta property="og:title" content="Retailers trim holiday discounts">
  <meta property="og:site_name" content="The Wall Street Journal">
  <meta name="author" content="Jane Test">
  <style>body { margin: 0; font-family: Georgia, serif; }</style>
</head>
<body>
  <main>
    <article>
      <h1>Retailers trim holiday discounts</h1>
      <div data-testid="article-body">
        <p>WSJ_PLAIN_P1: Retailers are holding back deeper holiday discounts this season, betting that lean inventories and steady demand will protect margins even as shoppers wait longer for markdowns.</p>
        <h2>WSJ_PLAIN_H2: What shoppers will notice</h2>
        <p>WSJ_PLAIN_P2: Store managers said the biggest promotions are concentrated on a smaller group of products, while shipping surcharges and higher wages have made broad storewide sales harder to sustain.</p>
        <figure><img src="/img/photo.png" width="800" height="450" alt="Shoppers in a store" /><figcaption>WSJ_PLAIN_CAPTION: Shoppers browse a department store</figcaption></figure>
        <div class="article-related"><p>WSJ_PLAIN_RELATED_NOISE: A related story about holiday shopping that must be excluded.</p></div>
      </div>
    </article>
  </main>
</body>
</html>`;

const WSJ_JSONLD_ONLY_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Ports test new inspection rules - WSJ</title>
  <meta property="og:title" content="Ports test new inspection rules">
  <meta property="og:site_name" content="The Wall Street Journal">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"Ports test new inspection rules","description":"Port operators are testing faster inspection procedures for container shipments.","articleBody":"WSJ_JSONLD_P1: Port operators are testing faster inspection procedures for container shipments, hoping to cut delays that have rippled through factories and retailers over the past year.\\n\\nWSJ_JSONLD_P2: Officials said the pilot program would use new scanning equipment and shared schedules, though labor groups have asked for clearer safety rules before it expands to more terminals."}</script>
</head>
<body>
  <main>
    <article>
      <h1>Ports test new inspection rules</h1>
      <p>WSJ_JSONLD_DOM_SHORT: A short visible teaser that is too brief to be the full body.</p>
    </article>
  </main>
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
  ATLANTIC_STATE_HTML,
  NYT_PRELOADED_HTML,
  BBC_INITIAL_DATA_HTML,
  NIKKEI_STATE_HTML,
  WASHINGTONPOST_ARC_HTML,
  WASHINGTONPOST_ARC_PREVIEW_HTML,
  WASHINGTONPOST_MODERN_HTML,
  GLOBEANDMAIL_ARC_HTML,
  BLOOMBERG_ARTICLE_HTML,
  FT_JSONLD_HTML,
  NEWYORKER_SPLIT_HTML,
  NEWYORKER_PRELOADED_HTML,
  CSMONITOR_BODY_HTML,
  TECHCRUNCH_ENTRY_HTML,
  ABC_ARTICLE_HTML,
  SMH_ARTICLE_HTML,
  THEAGE_ARTICLE_HTML,
  SMH_LIVE_HTML,
  THEAUSTRALIAN_ARTICLE_HTML,
  THEAUSTRALIAN_SUBSCRIBE_HTML,
  FOXNEWS_ARTICLE_HTML,
  ALJAZEERA_SPLIT_HTML,
  REUTERS_ARTICLE_HTML,
  WSJ_ARTICLE_HTML,
  WSJ_FULL_ARTICLE_HTML,
  WSJ_DOM_FULL_HTML,
  GUARDIAN_ARTICLE_HTML,
  AP_NEWS_ARTICLE_HTML,
  CNBC_ARTICLE_HTML,
  AFP_ARTICLE_HTML,
  CBC_NEWS_ARTICLE_HTML,
  NATIONALPOST_ARTICLE_HTML,
  NATIONALPOST_TRIMMED_HTML,
  TORONTOSTAR_ARTICLE_HTML,
  SKYNEWS_ARTICLE_HTML,
  GUARDIAN_FALLBACK_TRAP_HTML,
  WSJ_DOM_ONLY_HTML,
  WSJ_PLAIN_DOM_HTML,
  WSJ_JSONLD_ONLY_HTML,
  buildFlightHTML
};
