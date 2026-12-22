import { describe, expect, it } from "vitest";
import { NO_MODS, type Helper, type Order } from "../../shared/types";
import { crewWord, openSection, orderDetail, quoteOf } from "./chatText";

const order = (over: Partial<Order> = {}): Order => ({ kind: "order", id: "o", words: "fix", sent: "fix", added: [], level: 0, points: 0, mult: 1, mods: NO_MODS, model: "Opus", images: [], ...over });
const helper = (status: Helper["status"], look?: Helper["look"]): Helper =>
  ({ id: status, badge: "Kevin", boss: "Sal", task: "t", status, log: [], tools: 0, tokens: 0, prevTokens: 0, prevAt: 0, tokensAt: 0, startedAt: 0, look }) as Helper;

describe("the chat's words", () => {
  it("quotes every line, blank ones too", () => {
    expect(quoteOf("one\n\ntwo\n")).toBe("> one\n>\n> two");
  });

  it("tells an order's story", () => {
    expect(orderDetail(order())).toBe("Opus");
    expect(orderDetail(order({ mult: 3, mods: { ...NO_MODS, max: true, cook: true } }))).toBe("Opus · ×3 streak · asked for 16 employees · unsupervised");
  });

  it("names the crew and how it's doing", () => {
    expect(crewWord([helper("working"), helper("failed")])).toBe("2 employees · 1 working");
    expect(crewWord([helper("failed")])).toBe("1 employee · 1 failed");
    expect(crewWord([helper("done", { head: "Box", eyes: "", mouth: "", top: "", holding: "", paint: "", wear: "" })])).toBe("1 bot");
  });

  it("opens the changed files until the boss picks", () => {
    expect(openSection(undefined, 2)).toBe("files");
    expect(openSection(undefined, 0)).toBeUndefined();
    expect(openSection(null, 2)).toBeUndefined();
    expect(openSection("tools", 2)).toBe("tools");
  });
});
