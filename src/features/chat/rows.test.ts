import { describe, expect, it } from "vitest";
import type { Message, Project } from "../../shared/types";
import { sameRow } from "./rows";

const message = (id: string) => ({ id, kind: "sys", text: id }) as unknown as Message;
const project = (over: Partial<Project> = {}) =>
  ({ provider: "claude", folder: "/work/app", depts: false, machine: undefined, messages: [], ...over }) as unknown as Project;
const row = (m: Message, p: Project, extra: Record<string, unknown> = {}) => ({ m, last: false, project: p, accent: "#f90", heat: 0, ...extra });

describe("sameRow", () => {
  it("keeps an old message when only the project's message list changed", () => {
    const m = message("a");
    const before = project({ messages: [m] });
    const after = project({ messages: [m, message("b")] });
    expect(sameRow(row(m, before), row(m, after))).toBe(true);
  });

  it("redraws a message that changed, and the one that stopped or became the last", () => {
    const m = message("a");
    expect(sameRow(row(m, project()), row({ ...m } as Message, project()))).toBe(false);
    expect(sameRow({ ...row(m, project()), last: true }, row(m, project()))).toBe(false);
  });

  it("redraws when a setting a message reads changed", () => {
    const m = message("a");
    expect(sameRow(row(m, project()), row(m, project({ folder: "/work/other" })))).toBe(false);
    expect(sameRow(row(m, project()), row(m, project({ provider: "codex" } as Partial<Project>)))).toBe(false);
    expect(sameRow(row(m, project()), row(m, project({ depts: true })))).toBe(false);
  });

  it("redraws when anything else the row was given changed", () => {
    const m = message("a");
    const p = project();
    expect(sameRow(row(m, p), row(m, p, { heat: 2 }))).toBe(false);
    expect(sameRow(row(m, p, { onQuote: () => {} }), row(m, p, { onQuote: () => {} }))).toBe(false);
    const stable = () => {};
    expect(sameRow(row(m, p, { onQuote: stable }), row(m, p, { onQuote: stable }))).toBe(true);
  });
});
