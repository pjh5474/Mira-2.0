# Prebuilt Writer/Revision and Judge images (owner decision 2026-12-03). The same toolchain the managed runtime setup installs
# (src/runtime/setup.ts), baked once, so a fresh per-run container starts ready. Build on Linux x86-64 from the context that
# `npm run image:prepare` writes (runs/agent-image/context): see docs/development.md, "Prebuilt agent images".
#   --target writer   all task Skills (Writer and Revision runs)
#   --target judge    the document-review task Skill only (a Judge never contains the Writer's task Skills)
# No credentials or case data: the context holds only package lists, the SDK daemon, task Skills and a manifest.
FROM debian:trixie-slim@sha256:ab3b3c8c5159eebfca4376430132d53c4d425f869c765ecbe47177a030da575d AS base
ARG NODE_VERSION=24.22.1
ARG NODE_SHA256=6c172a9ab6718f7b801fb5a7bd486af2ee5e32758086a04b84fcce2aa77095e6
ARG CLAUDE_CODE_VERSION=2.1.289
ARG DOCX_NPM=9.16.1
ARG DOCUMENT_SKILLS_COMMIT=e4bb5d960d87126ff3b3a8af1a104b7db67560ba
ENV DEBIAN_FRONTEND=noninteractive
COPY apt.txt pip.txt xlsx-skill-fix.py /opt/mira-build/
# System packages (setup step "apt") plus what the managed base provides: curl/xz for Node, git (SDK base step).
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl xz-utils $(cat /opt/mira-build/apt.txt) \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*
# Node.js, checksum-pinned.
RUN curl -fsSLo /tmp/node.tar.xz "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
    && echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c - \
    && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner \
    && rm /tmp/node.tar.xz && node --version
# Python document libraries (setup step "pip"), the docx npm package ("npm-docx") and the pinned Claude Code CLI (the preset's install step).
RUN pip3 install --break-system-packages --no-cache-dir $(cat /opt/mira-build/pip.txt) \
    && npm install --global --no-fund --no-audit "docx@${DOCX_NPM}" "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
    && npm ls -g docx && claude --version
# The agent user and workspace (SDK base step), and the pinned document Skills in the agent home (setup step "skills").
RUN useradd --create-home --uid 10001 --shell /bin/sh agent \
    && mkdir -p /workspace /opt/harness && chown 10001:10001 /workspace \
    && su agent -s /bin/sh -c 'set -e; d=$(mktemp -d); git clone --quiet https://github.com/anthropics/skills "$d/s"; \
         git -C "$d/s" checkout --quiet '"${DOCUMENT_SKILLS_COMMIT}"'; mkdir -p ~/.claude/skills; \
         for s in docx pdf xlsx; do cp -r "$d/s/skills/$s" ~/.claude/skills/; done; rm -rf "$d"; \
         python3 -I /opt/mira-build/xlsx-skill-fix.py'
# Build-time toolchain probe: a missing package, font, library or Skill fails the build, not a deployed run.
RUN python3 -I -c "import docx, lxml, openpyxl, fitz, PIL, pypdf, pdfplumber, defusedxml, pdf2image" \
    && soffice --version && pdftoppm -v && pandoc --version >/dev/null && qpdf --version >/dev/null \
    && fc-list | grep -qi nanum && fc-list | grep -qi "noto.*cjk" && fc-match Calibri | grep -qi carlito \
    && for s in docx pdf xlsx; do test -f "/home/agent/.claude/skills/$s/SKILL.md" || exit 1; done \
    && test "$(stat -c %u /home/agent/.claude/skills/docx)" = 10001
# The SDK's bundled daemon is the entrypoint; it runs the CLI as the agent user, as on the managed route.
COPY daemon.mjs /opt/harness/daemon.mjs
ENV CF_HARNESS_USER=10001:10001
ENTRYPOINT ["node", "/opt/harness/daemon.mjs"]

FROM base AS writer
COPY --chown=10001:10001 skills/writer/ /home/agent/.claude/skills/
COPY manifest-writer.json /opt/mira-image.json
RUN for s in custom-document-task document-edit-smoke document-review document-revision protocol-deviation-report; do test -f "/home/agent/.claude/skills/$s/SKILL.md" || exit 1; done \
    && echo "prebuilt-writer" > /opt/mira-setup-id && chmod 644 /opt/mira-setup-id /opt/mira-image.json

FROM base AS judge
COPY --chown=10001:10001 skills/judge/ /home/agent/.claude/skills/
COPY manifest-judge.json /opt/mira-image.json
# Role isolation at build time: the review Skill is present and no Writer task Skill is.
RUN test -f /home/agent/.claude/skills/document-review/SKILL.md \
    && for s in custom-document-task document-edit-smoke document-revision protocol-deviation-report; do test ! -e "/home/agent/.claude/skills/$s" || exit 1; done \
    && echo "prebuilt-judge" > /opt/mira-setup-id && chmod 644 /opt/mira-setup-id /opt/mira-image.json
