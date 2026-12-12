import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { hoverOnly } from "../vite/hoverOnly";

const norm = (s: string) => s.replace(/\s+/g, " ").replace(/([{}]) ?/g, "$1 ").trim();
const run = async (css: string) => norm((await postcss([hoverOnly()]).process(css, { from: undefined })).css);

describe("hoverOnly", () => {
  it("moves hover selectors under (hover: hover), leaving the rest", async () => {
    expect(await run(".a:hover, .a:focus-visible { color: red }"))
      .toBe(norm("@media (hover: hover) { .a:hover { color: red } } .a:focus-visible { color: red }"));
  });
  it("moves a hover-only rule whole", async () => {
    expect(await run(".b:hover { color: red } .c { color: blue }"))
      .toBe(norm("@media (hover: hover) { .b:hover { color: red } } .c { color: blue }"));
  });
  it("works inside another media query and leaves hover media alone", async () => {
    expect(await run("@media (max-width: 9px) { .d:hover { x: 1 } } @media (hover: hover) { .e:hover { x: 2 } }"))
      .toBe(norm("@media (max-width: 9px) { @media (hover: hover) { .d:hover { x: 1 } } } @media (hover: hover) { .e:hover { x: 2 } }"));
  });
  it("keeps commas inside :has() together", async () => {
    expect(await run(".f:has(.g:focus, .g:hover) { x: 1 }"))
      .toBe(norm("@media (hover: hover) { .f:has(.g:focus, .g:hover) { x: 1 } }"));
  });
});
