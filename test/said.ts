/**
 * Answers as cx wrote them, the card file the extension writes for each, its words as the chat's Markdown (markdown-it) draws them, and
 * what the Inbox shows under the title and gives to 复制 and 引用.
 */
const LINK = (href: string, words: string): string => `<a href="${href}" target="_blank" rel="noopener noreferrer">${words}</a>`;
const CODE = (language: string, code: string): string => `<pre><code class="language-${language}">${code}\n</code></pre>\n`;
const file = (title: string, words: string, asked?: string): string => `---\n${asked === undefined ? "" : `asked: ${JSON.stringify([asked])}\n`}title: ${JSON.stringify(title)}\n---\n\n${words}\n`;
export const KETTLE = "这款蓝色水壶在美国站有货，售价 $24.10。库存还剩 40 件，按现在的销量够卖一周。[查看美国站商品页](https://www.amazon.com/dp/B0EXAMPLE1)";
type Said = { readonly answer: string; readonly title: string; readonly words: string; readonly drawn: string; readonly shown: string; readonly asked?: string };
/**
 * One answer: its title, the words its file holds (the whole answer, or what follows the title where the title opens it as written), and
 * what is drawn; where the answer opens with code, what the seller asked, which is its title.
 */
const said = (answer: string, title: string, drawn: string, shown: string, words = answer, asked?: string): Said => ({ answer, title, words, drawn, shown, ...(asked === undefined ? {} : { asked }) });
/** What the seller asked of each answer that is code alone. */
export const ASKED_CODE = "Show me the command.";
const code = (answer: string, drawn: string, shown: string): Said => said(answer, ASKED_CODE, drawn, shown, answer, ASKED_CODE);
export const SAID: readonly Said[] = [
  said(KETTLE, "这款蓝色水壶在美国站有货，售价 $24.10。", `<p>库存还剩 40 件，按现在的销量够卖一周。${LINK("https://www.amazon.com/dp/B0EXAMPLE1", "查看美国站商品页")}</p>`, "库存还剩 40 件，按现在的销量够卖一周。查看美国站商品页", "库存还剩 40 件，按现在的销量够卖一周。[查看美国站商品页](https://www.amazon.com/dp/B0EXAMPLE1)"),
  said("Ready. Ship now.", "Ready.", "<p>Ship now.</p>", "Ship now.", "Ship now."),
  said("## 2024. Q4 figures\nSales rose.", "Q4 figures", "<h2>2024. Q4 figures</h2>\n<p>Sales rose.</p>\n", "2024. Q4 figures Sales rose."),
  said("# 2025. Sales are up.", "Sales are up.", "<h1>2025. Sales are up.</h1>\n", "2025. Sales are up."),
  said("Here is the label. [SKU]: B012345678", "Here is the label.", "<p>Here is the label. [SKU]: B012345678</p>", "Here is the label. [SKU]: B012345678"),
  said("See below. [Amazon]: https://example.org/deal", "See below.", `<p>See below. [Amazon]: ${LINK("https://example.org/deal", "https://example.org/deal")}</p>`, "See below. [Amazon]: https://example.org/deal"),
  said("[Open][ref]\n\n[ref]: https://example.org/item", "[Open][ref]", `<p>${LINK("https://example.org/item", "Open")}</p>`, "Open"),
  said("10\n100 units shipped.", "10", "<p>100 units shipped.</p>", "100 units shipped.", "100 units shipped."),
  said("Stock\nStockholm is out.", "Stock", "<p>Stockholm is out.</p>", "Stockholm is out.", "Stockholm is out."),
  said("UK\nUK orders ship today.", "UK", "<p>UK orders ship today.</p>", "UK orders ship today.", "UK orders ship today."),
  code("```sh\nsh report.sh\n```", CODE("sh", "sh report.sh"), "sh report.sh"),
  code("```js\njson.items.map(item => item.id)\n```", CODE("js", "json.items.map(item =&gt; item.id)"), "json.items.map(item => item.id)"),
  code("```python\npython_version = 3\n```", CODE("python", "python_version = 3"), "python_version = 3"),
  code("```sql\nSELECT 10;\n```", CODE("sql", "SELECT 10;"), "SELECT 10;"),
  code("```bash\nbash report.sh\n```", CODE("bash", "bash report.sh"), "bash report.sh"),
  code("```text\ntext message\n```", CODE("text", "text message"), "text message"),
];
/** The card's file as the extension writes it. */
export const cardFile = (one: Said): string => file(one.title, one.words, one.asked);
