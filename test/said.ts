/**
 * Answers as cx wrote them, the card file the extension writes for each, its words as the chat's Markdown (markdown-it) draws them, and
 * what the Inbox shows under the title and gives to 复制 and 引用.
 */
const LINK = (href: string, words: string): string => `<a href="${href}" target="_blank" rel="noopener noreferrer">${words}</a>`;
const CODE = (language: string, code: string): string => `<pre><code class="language-${language}">${code}\n</code></pre>\n`;
const file = (title: string, words: string): string => `---\ntitle: ${JSON.stringify(title)}\n---\n\n${words}\n`;
export const KETTLE = "这款蓝色水壶在美国站有货，售价 $24.10。库存还剩 40 件，按现在的销量够卖一周。[查看美国站商品页](https://www.amazon.com/dp/B0EXAMPLE1)";
type Said = { readonly answer: string; readonly title: string; readonly words: string; readonly drawn: string; readonly shown: string };
/** One answer: its title, the words its file holds (the whole answer, or what follows a first line that is the title as written), and what is drawn. */
const said = (answer: string, title: string, drawn: string, shown: string, words = answer): Said => ({ answer, title, words, drawn, shown });
export const SAID: readonly Said[] = [
  said(KETTLE, "这款蓝色水壶在美国站有货，售价 $24.10。", `<p>这款蓝色水壶在美国站有货，售价 $24.10。库存还剩 40 件，按现在的销量够卖一周。${LINK("https://www.amazon.com/dp/B0EXAMPLE1", "查看美国站商品页")}</p>`, "这款蓝色水壶在美国站有货，售价 $24.10。库存还剩 40 件，按现在的销量够卖一周。查看美国站商品页"),
  said("Ready. Ship now.", "Ready.", "<p>Ready. Ship now.</p>", "Ready. Ship now."),
  said("## 2024. Q4 figures\nSales rose.", "Q4 figures", "<h2>2024. Q4 figures</h2>\n<p>Sales rose.</p>\n", "2024. Q4 figures Sales rose."),
  said("# 2025. Sales are up.", "Sales are up.", "<h1>2025. Sales are up.</h1>\n", "2025. Sales are up."),
  said("Here is the label. [SKU]: B012345678", "Here is the label.", "<p>Here is the label. [SKU]: B012345678</p>", "Here is the label. [SKU]: B012345678"),
  said("See below. [Amazon]: https://example.org/deal", "See below.", `<p>See below. [Amazon]: ${LINK("https://example.org/deal", "https://example.org/deal")}</p>`, "See below. [Amazon]: https://example.org/deal"),
  said("[Open][ref]\n\n[ref]: https://example.org/item", "[Open][ref]", `<p>${LINK("https://example.org/item", "Open")}</p>`, "Open"),
  said("10\n100 units shipped.", "10", "<p>100 units shipped.</p>", "100 units shipped.", "100 units shipped."),
  said("Stock\nStockholm is out.", "Stock", "<p>Stockholm is out.</p>", "Stockholm is out.", "Stockholm is out."),
  said("UK\nUK orders ship today.", "UK", "<p>UK orders ship today.</p>", "UK orders ship today.", "UK orders ship today."),
  said("```sh\nsh report.sh\n```", "sh", CODE("sh", "sh report.sh"), "sh report.sh"),
  said("```js\njson.items.map(item => item.id)\n```", "js", CODE("js", "json.items.map(item =&gt; item.id)"), "json.items.map(item => item.id)"),
  said("```python\npython_version = 3\n```", "python", CODE("python", "python_version = 3"), "python_version = 3"),
  said("```sql\nSELECT 10;\n```", "sql", CODE("sql", "SELECT 10;"), "SELECT 10;"),
  said("```bash\nbash report.sh\n```", "bash", CODE("bash", "bash report.sh"), "bash report.sh"),
  said("```text\ntext message\n```", "text", CODE("text", "text message"), "text message"),
];
/** The card's file as the extension writes it. */
export const cardFile = (one: Said): string => file(one.title, one.words);
