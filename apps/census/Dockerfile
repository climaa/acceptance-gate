# The audit container's image: what `census:measure --level 2` runs an audited
# repository in (lib/audit-container.ts, scripts/measure/audit-container.mjs).
# Every level-2 run builds it, from this repository's root, before it starts:
#
#   docker build --file apps/census/Dockerfile \
#     --build-arg BASE=sandcastle:<directory> --build-arg FALLOW_VERSION=<pin> \
#     --tag census-audit:local .
#
# On Sandcastle's image (`.sandcastle/Dockerfile`: Node at `.nvmrc`'s version,
# git, pnpm and tini), plus census installed for Linux and the fallow census pins
# (FALLOW_VERSION in scripts/measure/fallow.mjs), so the measure phase, which has
# no network, needs none. The host's node_modules holds its own platform's
# binaries and is never mounted. Dockerfile.dockerignore, beside this file, keeps every
# node_modules, the git directory, every .env and the boards out of the context.
ARG BASE
FROM ${BASE}

ARG FALLOW_VERSION
USER root
RUN test -n "$FALLOW_VERSION" \
  && npm install --global "fallow@${FALLOW_VERSION}" \
  && fallow --version

# The phases' mount points, owned by the image's user (UID 1000) so the run's
# volume, created from this directory, is writable without root; and the marker
# that tells census it runs inside this image (lib/audit-container.ts).
RUN mkdir -p /audit/work /audit/out \
  && chown 1000:1000 /audit/work /audit/out \
  && touch /etc/census-audit-image

COPY --chown=1000:1000 . /opt/census
USER agent
WORKDIR /opt/census
# census and the workspace packages it imports, nothing else. Their build scripts
# are skipped: census runs its TypeScript through Node, and builds nothing.
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@gate/census..."

# Sandcastle's entrypoint sleeps; a phase runs its own command, under tini.
ENTRYPOINT ["/usr/bin/tini", "-s", "--"]
CMD []
