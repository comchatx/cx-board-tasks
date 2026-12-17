/** Answers as cx wrote them, the card file the extension writes for each, and its words as the chat's Markdown (markdown-it) draws them. */
const LINK = (href: string, words: string): string => `<a href="${href}" target="_blank" rel="noopener noreferrer">${words}</a>`;
const card = (title: string, answer: string, begins = true): string => `---\ntitle: ${JSON.stringify(title)}\n${begins ? "begins: true\n" : ""}---\n\n${answer}\n`;
export const JACK = "这款蓝色水壶在美国站有货，售价 $24.10。库存还剩 40 件，按现在的销量够卖一周。[查看美国站商品页](https://www.amazon.com/dp/B0EXAMPLE1)";
export const SAID: readonly { readonly answer: string; readonly card: string; readonly drawn: string }[] = [
  { answer: JACK, card: card("这款蓝色水壶在美国站有货，售价 $24.10。", JACK), drawn: `<p>这款蓝色水壶在美国站有货，售价 $24.10。库存还剩 40 件，按现在的销量够卖一周。${LINK("https://www.amazon.com/dp/B0EXAMPLE1", "查看美国站商品页")}</p>` },
  { answer: "Ready. Ship now.", card: card("Ready.", "Ready. Ship now."), drawn: "<p>Ready. Ship now.</p>" },
  { answer: "## Stock\n\n40 left.", card: card("Stock", "## Stock\n\n40 left."), drawn: "<h2>Stock</h2>\n<p>40 left.</p>\n" },
  { answer: "**Stock is low** for the `blue kettle`. Reorder.", card: card("Stock is low for the blue kettle.", "**Stock is low** for the `blue kettle`. Reorder."), drawn: "<p><strong>Stock is low</strong> for the <code>blue kettle</code>. Reorder.</p>" },
  { answer: "## 2024. Q4 figures\nSales rose.", card: card("Q4 figures", "## 2024. Q4 figures\nSales rose."), drawn: "<h2>2024. Q4 figures</h2>\n<p>Sales rose.</p>\n" },
  { answer: "# 2025. Sales are up.", card: card("Sales are up.", "# 2025. Sales are up."), drawn: "<h1>2025. Sales are up.</h1>\n" },
  { answer: "Here is the label. [SKU]: B012345678", card: card("Here is the label.", "Here is the label. [SKU]: B012345678"), drawn: "<p>Here is the label. [SKU]: B012345678</p>" },
  { answer: "See below. [Amazon]: https://example.org/deal", card: card("See below.", "See below. [Amazon]: https://example.org/deal"), drawn: `<p>See below. [Amazon]: ${LINK("https://example.org/deal", "https://example.org/deal")}</p>` },
  { answer: "[Open][ref]\n\n[ref]: https://example.org/item", card: card("[Open][ref]", "[Open][ref]\n\n[ref]: https://example.org/item"), drawn: `<p>${LINK("https://example.org/item", "Open")}</p>` },
  { answer: "See [the U.S. page](https://example.org/p) for it. It is $24.10.", card: card("See the U.S. page for it.", "See [the U.S. page](https://example.org/p) for it. It is $24.10."), drawn: `<p>See ${LINK("https://example.org/p", "the U.S. page")} for it. It is $24.10.</p>` },
  { answer: "10\n100 units shipped.", card: card("10", "10\n100 units shipped."), drawn: "<p>10\n100 units shipped.</p>" },
  { answer: "Stock\nStockholm is out.", card: card("Stock", "Stock\nStockholm is out."), drawn: "<p>Stock\nStockholm is out.</p>" },
  { answer: "UK\nUK orders ship today.", card: card("UK", "UK\nUK orders ship today."), drawn: "<p>UK\nUK orders ship today.</p>" },
];
/** Cards written before, which say no `begins`: as 0.10.0 left a first line that was its title, and as 0.9.2 left a one-line answer. */
export const OLD: Readonly<Record<string, { readonly card: string; readonly drawn?: string }>> = {
  "old-10.md": { card: "---\ntitle: \"10\"\n---\n\n100 units shipped.\n", drawn: "<p>100 units shipped.</p>" },
  "old-stock.md": { card: "---\ntitle: \"Stock\"\n---\n\nStockholm is out.\n", drawn: "<p>Stockholm is out.</p>" },
  "old-uk.md": { card: "---\ntitle: \"UK\"\n---\n\nUK orders ship today.\n", drawn: "<p>UK orders ship today.</p>" },
  "old-092.md": { card: `---\ntitle: ${JSON.stringify(JACK.replace(/\[([^\]]*)\]\([^)]*\)/, "$1"))}\n---\n` },
};
