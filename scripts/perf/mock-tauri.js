// Runs in the page before the app. Expects window.__FIX__ = { saves, floor, bots, ... } (see shot.mjs).
(() => {
  const F = window.__FIX__;
  const saves = { ...F.saves };
  const callbacks = new Map();
  let nextId = 1;
  const calls = (window.__CALLS__ = []);

  const lineView = () => ({
    line: {
      intake: { kind: "builtIn", name: "intake" }, spec: { kind: "builtIn", name: "spec" }, build: { kind: "builtIn", name: "build" },
      review: [{ name: "code", when: null, pick: { kind: "builtIn", name: "review-code" } }, { name: "ui", when: "ui", pick: { kind: "builtIn", name: "review-ui" } }],
      approve: { kind: "builtIn", name: "approve" },
    },
    builtIn: ["intake", "spec", "build", "review-code", "review-ui", "review-security", "approve"].map((name) => ({ name, instructions: `Built-in instructions for ${name}.` })),
    repoAgents: ["code-reviewer", "ui-reviewer"],
  });

  const ticketsFor = (spot, query) => {
    let list = [];
    if (spot.tracker === "linear") {
      list = F.linearTickets.filter((t) => !spot.team || t._team === spot.team);
    } else if (spot.tracker === "github") list = F.ghIssues;
    if (query.mine) list = list.filter((t) => t.assignees.includes("Dev User") || t.assignees.includes("dev-user"));
    if (query.search) list = list.filter((t) => t.title.toLowerCase().includes(query.search.toLowerCase()));
    if (query.label) list = list.filter((t) => t.labels.some((l) => l.name === query.label));
    return { tickets: list.map(({ _team, ...t }) => t), more: false };
  };

  const handlers = {
    saves_load: () => saves,
    saves_write: ({ name, text }) => void (saves[name] = text),
    saves_clear: () => void Object.keys(saves).forEach((k) => delete saves[k]),
    accounts: () => ({
      claude: { installed: true, version: "2.1.140 (Claude Code)", signedIn: true, who: "dev@example.com", detail: null },
      codex: { installed: true, version: "codex-cli 0.58.0", signedIn: true, who: "dev@example.com", detail: null },
      github: { installed: true, version: "gh 2.62.0", signedIn: true, who: "dev-user", detail: null },
    }),
    github_account: () => ({ installed: true, login: "dev-user", problem: null }),
    github_repos: () => ({ state: "ok", repos: F.ghRepos }),
    tracker_keys: () => ["linear"],
    tracker_key_save: () => "Dev User (dev@example.com)",
    tracker_key_remove: () => null,
    tracker_linear_teams: () => F.teams,
    tracker_plane_projects: () => [],
    tracker_tickets: ({ spot, query }) => ticketsFor(spot, query ?? {}),
    tracker_ticket_text: ({ key }) => `# ${key}\n\nTicket body text for ${key}.`,
    factory_floor: () => F.floor,
    factory_file: ({ name }) => `# ${name}\n\nThe agent read the ticket, sized the change as small, and found no protected paths touched.\n\n- Touches 3 files\n- Risk: low`,
    factory_act: () => ({ ok: true }),
    factory_line: () => lineView(),
    factory_line_save: () => null,
    factory_parse: () => [],
    factory_setup: () => null,
    factory_remove: () => null,
    factory_suggest: () => ({ checks: ["pnpm typecheck", "pnpm test"], prepare: ["pnpm install"], base: "main" }),
    factory_tracker_check: () => true,
    factory_tickets_try: () => ({ count: 12, more: false }),
    factory_repo_web: ({ repo }) => `https://github.com/example/${String(repo).split("/").pop()}`,
    factory_ticket_labels: () => [{ name: "bug", color: "#EB5757" }, { name: "feature", color: "#4CB782" }, { name: "perf", color: "#F2994A" }],
    git_info: ({ folder }) => ({ isRepo: !String(folder).includes(".sweatshop"), branch: "dev", branches: ["main", "dev", "fix/barge-in"] }),
    git_prepare: ({ prepare }) => ({ folder: prepare.folder, note: "" }),
    git_checkpoint: () => "ccc333",
    git_changed: () => ({ top: "/home/dev/code/voice-runtime", more: false, after: "bbb222", files: [{ path: "src/runtime/bargeIn.ts", gone: false, added: 6, removed: 2 }] }),
    git_file_diff: () => ({ text: "@@ -1,3 +1,4 @@\n-old\n+new\n context\n", binary: false, cut: false }),
    git_clone: ({ source }) => ({ path: `/home/dev/code/${String(source).split("/").pop()}`, already: false }),
    claude_models: () => [
      { id: "opus", name: "Opus", desc: "Most capable", older: false, efforts: ["low", "medium", "high", "xhigh", "max"] },
      { id: "sonnet", name: "Sonnet", desc: "Everyday work", older: false, efforts: ["low", "medium", "high"] },
      { id: "haiku", name: "Haiku", desc: "Fastest", older: false, efforts: [] },
    ],
    codex_models: () => [{ id: "gpt-5", name: "GPT-5", desc: "Default", isDefault: true, older: false, efforts: ["low", "medium", "high"] }],
    claude_commands: () => ["compact", "context", "usage", "init", "recap", "security-review"],
    codex_skills: () => [],
    machine_check: () => ({ reachable: true, detail: null, claude: "2.1.140", codex: null, git: "2.47.0" }),
    ssh_hosts: () => [],
    remote_dirs: () => ({ path: "/home/dev", home: "/home/dev", isRepo: false, dirs: ["code"] }),
    scratch_dir: () => "/tmp/sweatshop-scratch",
    bot_home: ({ id }) => `/home/dev/.sweatshop/bots/${id}`,
    send_files: () => [],
    sandbox_support: () => ({ available: true, why: null }),
    container_status: () => ({ engine: null, running: false, image: false, why: "Docker isn't installed." }),
    pull_requests: () => ({ repo: "example/voice-runtime", pulls: F.pulls, more: false }),
    pull_detail: () => ({ body: "Adds a fallback.", files: [{ path: "src/tts.ts", additions: 40, deletions: 3 }], failing: [] }),
    update_check: () => null,
    read_logs: () => "",
    log_problem: () => null,
    agent_run: () => new Promise(() => {}),
    agent_watch: () => "unknown",
    stop_job: () => false,
    image_preview: () => "",
    open_web: () => null,
    open_share: () => null,
  };

  const plugins = {
    "plugin:event|listen": () => nextId++,
    "plugin:event|unlisten": () => null,
    "plugin:event|emit": () => null,
    "plugin:notification|is_permission_granted": () => true,
    "plugin:notification|request_permission": () => "granted",
    "plugin:window|is_maximized": () => false,
    "plugin:window|is_fullscreen": () => false,
    "plugin:window|is_focused": () => true,
    "plugin:window|inner_size": () => ({ width: innerWidth, height: innerHeight }),
    "plugin:dialog|open": () => null,
  };

  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" }, windows: [{ label: "main" }], webviews: [{ windowLabel: "main", label: "main" }] },
    transformCallback(cb, once) {
      const id = nextId++;
      callbacks.set(id, (...a) => { if (once) callbacks.delete(id); return cb?.(...a); });
      window[`_${id}`] = callbacks.get(id);
      return id;
    },
    unregisterCallback: (id) => callbacks.delete(id),
    convertFileSrc: (p, protocol = "asset") => `${protocol}://localhost/${encodeURIComponent(p)}`,
    invoke: async (cmd, args = {}) => {
      calls.push(cmd);
      if (cmd in handlers) return handlers[cmd](args);
      if (cmd in plugins) return plugins[cmd](args);
      if (cmd.startsWith("plugin:")) return null;
      console.warn("[mock] unknown command:", cmd);
      return null;
    },
  };
})();
