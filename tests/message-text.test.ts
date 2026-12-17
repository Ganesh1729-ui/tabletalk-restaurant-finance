import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MessageText } from "../src/MessageText.tsx";

function render(text: string) {
  return renderToStaticMarkup(createElement(MessageText, { text }));
}

test("messages retain line breaks, emphasis, lists and code", () => {
  const html = render(
    [
      "Hi!\nHere are **two** ideas.",
      "### Grow orders",
      "3. Promote *lunch*.\n4. Track `orders`.\n   - Compare weekly.",
      "```html\n<div>Example</div>\n```",
    ].join("\n\n"),
  );
  assert.match(html, /Hi!<br\/>Here are <strong>two<\/strong>/);
  assert.match(html, /<h3>Grow orders<\/h3>/);
  assert.match(html, /<ol start="3"><li>Promote <em>lunch<\/em>/);
  assert.match(html, /Track <code>orders<\/code>\.<ul><li>Compare weekly\./);
  assert.match(html, /<code>&lt;div&gt;Example&lt;\/div&gt;<\/code>/);
});

test("tables have column headers and a focusable scrolling region", () => {
  const html = render(
    "| Metric | Value |\n| --- | ---: |\n| Revenue | **₹150** |",
  );
  assert.match(html, /role="region" aria-label="Answer table" tabindex="0"/i);
  assert.match(html, /<th scope="col"[^>]*>Metric<\/th>/);
  assert.match(
    html,
    /<td style="text-align:right"><strong>₹150<\/strong><\/td>/,
  );
});

test("model text cannot inject HTML, load images or create non-web links", () => {
  const html = render(
    [
      "<script>alert(1)</script>",
      "<img src=x onerror=alert(1)>",
      "![logo](https://example.com/tracker.png)",
      "[js](javascript:alert(1)) [data](data:text/html,a) [local](/api) [bad](https://)",
      "[Good](https://example.com/a) [HTTP](http://example.com/b)",
    ].join("\n\n"),
  );
  assert.doesNotMatch(html, /<script|<img|tracker\.png|javascript:|data:text/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /js data local bad/);
  assert.equal(html.match(/<a /g)?.length, 2);
  assert.match(
    html,
    /href="https:\/\/example.com\/a" target="_blank" rel="noopener noreferrer"/,
  );
});
