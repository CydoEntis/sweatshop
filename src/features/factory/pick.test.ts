import { describe, expect, it } from "vitest";
import type { ListedTicket } from "../../shared/api";
import { handInAct, readsHere } from "./pick";

const ticket = (source: string, key: string): ListedTicket => ({
  source,
  key,
  title: "Export",
  status: null,
  priority: null,
  labels: [],
  assignees: [],
  author: null,
  comments: null,
  updated: null,
  url: "https://x/1",
});

describe("handing in a listed ticket", () => {
  it("sends GitHub issues and files by id", () => {
    expect(handInAct("/r", ticket("github", "93"))).toEqual({ do: "handIn", repo: "/r", text: "#93" });
    expect(handInAct("/r", ticket("files", "login-bug"))).toEqual({ do: "handIn", repo: "/r", text: "login-bug" });
  });

  it("sends Linear and Plane tickets with the text already read", () => {
    expect(handInAct("/r", ticket("linear", "ENG-4"), "# Export")).toEqual({
      do: "handIn",
      repo: "/r",
      text: "",
      ticket: { source: "linear", key: "ENG-4", url: "https://x/1", title: "Export", text: "# Export" },
    });
  });

  it("reads a ticket here when it isn't from the repo's own tracker", () => {
    expect(readsHere(ticket("github", "93"), "github")).toBe(false);
    expect(readsHere(ticket("github", "93"), "linear")).toBe(true);
    expect(readsHere(ticket("linear", "ENG-4"), "linear")).toBe(true);
    expect(readsHere(ticket("files", "login-bug"), "github")).toBe(false);
  });

  it("reads a GitHub issue here when it's from another repo than the factory's", () => {
    expect(readsHere(ticket("github", "93"), "github", false)).toBe(true);
    expect(readsHere(ticket("files", "login-bug"), "files", false)).toBe(false);
  });
});
