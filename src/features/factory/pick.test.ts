import { describe, expect, it } from "vitest";
import type { ListedTicket } from "../../shared/api";
import { handInAct } from "./pick";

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
});
