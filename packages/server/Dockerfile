# Build from the repository root after `pnpm build`:
#   docker build -f packages/server/Dockerfile -t jukto-server .
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
COPY LICENSE packages/core/THIRD_PARTY_NOTICES.md ./
COPY packages/core/package.json node_modules/@jukto/core/
COPY packages/core/dist node_modules/@jukto/core/dist
COPY packages/server/package.json ./
COPY packages/server/dist dist
# npm is not needed to run and only adds things to keep up to date.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
  /usr/local/bin/yarn /usr/local/bin/yarnpkg
# Inside a container every address is another machine, so this needs
# JUKTO_TOKEN, or JUKTO_ALLOW_WITHOUT_TOKEN=1 on a private network.
ENV NODE_ENV=production JUKTO_HOST=0.0.0.0 JUKTO_PORT=8787
EXPOSE 8787
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.JUKTO_PORT}/healthz`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/cli.js"]
