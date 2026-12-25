import { renderToStaticMarkup } from "react-dom/server";
import { MessageExtras } from "@/components/search/message-extras";

const renderCitation = (url: unknown, title?: unknown) =>
  renderToStaticMarkup(
    <MessageExtras
      message={{
        role: "assistant",
        content: "answer",
        annotations: [{ type: "url_citation", url_citation: { url, title } }],
      }}
    />,
  );

describe("MessageExtras citations", () => {
  it.each(["https://example.com/page", "http://example.com/page"])("links %s", (url) => {
    expect(renderCitation(url, "Source")).toContain(`href="${url}"`);
  });

  it.each(["javascript:alert(1)", "data:text/html,hello", "/relative", "example.com"])(
    "shows %s as plain text",
    (url) => {
      const html = renderCitation(url);

      expect(html).not.toContain("<a");
      expect(html).toContain(url);
    },
  );

  it("ignores a url or title that is not a string", () => {
    expect(renderCitation({ a: 1 })).not.toContain("<li");
    expect(renderCitation("https://example.com/page", { a: 1 })).toContain(">https://example.com/page</a>");
  });

  it("keeps the title and url of a citation it does not link", () => {
    const html = renderCitation("javascript:alert(1)", "Source");

    expect(html).not.toContain("<a");
    expect(html).toContain("Source");
    expect(html).toContain('title="javascript:alert(1)"');
  });
});
