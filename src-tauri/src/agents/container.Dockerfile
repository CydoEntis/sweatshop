# The box a Docker-sandboxed agent runs in: both agents' programs and the tools they reach for.
# Sweatshop builds it as sweatshop-agent:<N>; change N in container.rs when this file changes.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      git ca-certificates curl ripgrep jq unzip python3 python3-pip build-essential \
 && rm -rf /var/lib/apt/lists/*

RUN npm install -g @anthropic-ai/claude-code @openai/codex && npm cache clean --force

# The project is mounted from the computer, owned by someone the box doesn't know.
RUN git config --system safe.directory '*'

# Whoever the box runs as needs a home it can write to; the agents' logins are mounted in it.
RUN mkdir -p /home/agent && chmod 1777 /home/agent
ENV HOME=/home/agent \
    CLAUDE_CONFIG_DIR=/home/agent/.claude \
    DISABLE_AUTOUPDATER=1 \
    IS_SANDBOX=1
