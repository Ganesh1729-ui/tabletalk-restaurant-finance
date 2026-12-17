import { memo, type ReactNode } from "react";
import { marked, type MarkedToken, type Token } from "marked";

function externalUrl(href: string) {
  if (!/^https?:\/\//i.test(href)) return;
  try {
    const url = new URL(href);
    if (!url.username && !url.password) return url.href;
  } catch {
    // Keep the link text when the destination is malformed.
  }
}

// Marked supplies the built-in tokens only. Let React escape all text,
// including raw HTML, and never load remote images from a model response.
function render(tokens: Token[]): ReactNode {
  return (tokens as MarkedToken[]).map((token, key) => {
    switch (token.type) {
      case "space":
      case "def":
        return null;
      case "paragraph":
        return <p key={key}>{render(token.tokens)}</p>;
      case "heading": {
        const Heading = token.depth <= 3 ? "h3" : "h4";
        return <Heading key={key}>{render(token.tokens)}</Heading>;
      }
      case "list": {
        const items = render(token.items);
        return token.ordered ? (
          <ol key={key} start={token.start === "" ? 1 : token.start}>
            {items}
          </ol>
        ) : (
          <ul key={key}>{items}</ul>
        );
      }
      case "list_item":
        return <li key={key}>{render(token.tokens)}</li>;
      case "checkbox":
        return (
          <span
            key={key}
            role="img"
            aria-label={token.checked ? "Complete" : "Incomplete"}
          >
            {token.checked ? "☑" : "☐"}{" "}
          </span>
        );
      case "strong":
        return <strong key={key}>{render(token.tokens)}</strong>;
      case "em":
        return <em key={key}>{render(token.tokens)}</em>;
      case "del":
        return <del key={key}>{render(token.tokens)}</del>;
      case "blockquote":
        return <blockquote key={key}>{render(token.tokens)}</blockquote>;
      case "codespan":
        return <code key={key}>{token.text}</code>;
      case "code":
        return (
          <pre key={key} tabIndex={0}>
            <code>{token.text}</code>
          </pre>
        );
      case "br":
        return <br key={key} />;
      case "hr":
        return <hr key={key} />;
      case "link": {
        const href = externalUrl(token.href);
        return href ? (
          <a key={key} href={href} target="_blank" rel="noopener noreferrer">
            {token.text.trim() ? render(token.tokens) : href}
          </a>
        ) : (
          render(token.tokens)
        );
      }
      case "table":
        return (
          <div
            key={key}
            className="message-table"
            role="region"
            aria-label="Answer table"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  {token.header.map((cell, i) => (
                    <th
                      key={i}
                      scope="col"
                      style={{ textAlign: cell.align ?? "start" }}
                    >
                      {render(cell.tokens)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {token.rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) => (
                      <td key={j} style={{ textAlign: cell.align ?? "start" }}>
                        {render(cell.tokens)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case "text":
        return token.tokens ? render(token.tokens) : token.text;
      case "image":
      case "escape":
      case "html":
        return token.text;
    }
  });
}

export const MessageText = memo(function MessageText({
  text,
}: {
  text: string;
}) {
  try {
    const tokens = marked.lexer(text, { gfm: true, breaks: true });
    return <div className="message-text">{render(tokens)}</div>;
  } catch {
    return (
      <div className="message-text" style={{ whiteSpace: "pre-wrap" }}>
        {text}
      </div>
    );
  }
});
