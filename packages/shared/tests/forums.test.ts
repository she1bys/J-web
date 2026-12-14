import { describe, expect, it } from "vitest";
import { parseInline, parsePost, postSnippet, quoteOf } from "../src/forums";

describe("forum post text", () => {
  it("finds bold, italic, code, spoilers, links and mentions", () => {
    expect(parseInline("a **b** *c* `d` ||e|| https://x.com/y. @ana")).toEqual([
      { t: "text", v: "a " }, { t: "b", v: "b" }, { t: "text", v: " " }, { t: "i", v: "c" }, { t: "text", v: " " },
      { t: "code", v: "d" }, { t: "text", v: " " }, { t: "spoiler", v: "e" }, { t: "text", v: " " },
      { t: "link", v: "https://x.com/y", href: "https://x.com/y" }, { t: "text", v: ". " }, { t: "mention", v: "ana" },
    ]);
  });

  it("leaves email addresses and other links alone", () => {
    expect(parseInline("me@mail.com javascript:alert(1)")).toEqual([{ t: "text", v: "me@mail.com javascript:alert(1)" }]);
  });

  it("splits paragraphs, quotes with their author, and code blocks", () => {
    const blocks = parsePost("> @ben wrote:\n> hi there\n\nmy answer\nline two\n\n```\nlet x = 1\n```");
    expect(blocks).toEqual([
      { t: "quote", who: "ben", lines: [[{ t: "text", v: "hi there" }]] },
      { t: "p", lines: [[{ t: "text", v: "my answer" }], [{ t: "text", v: "line two" }]] },
      { t: "code", v: "let x = 1" },
    ]);
  });

  it("quotes a post without the quotes inside it", () => {
    expect(quoteOf("ana", "> old\nnew words")).toBe("> @ana wrote:\n> new words\n\n");
  });

  it("makes a short plain snippet", () => {
    expect(postSnippet("> quoted\n**Hello** *there*  friend", 11)).toBe("Hello there…");
  });
});
