# syntax=docker/dockerfile:1
ARG NODE_VERSION=22

# Pin npm to package.json#packageManager so the image builds with the same npm
# that generated the lockfile (and that CI uses). Inherited by every npm stage.
FROM node:${NODE_VERSION}-bookworm-slim AS node-base
WORKDIR /app
COPY package.json .npmrc ./
RUN NPM_VERSION="$(node -p "const pm=require('./package.json').packageManager||''; const m=/^npm@(.+)$/.exec(pm); if(!m){throw new Error('packageManager must be npm@<version>')}; m[1]")" \
    && npm install -g "npm@${NPM_VERSION}" \
    && test "$(npm --version)" = "${NPM_VERSION}"

FROM node-base AS deps
COPY package-lock.json ./
RUN npm ci

FROM node-base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY package-lock.json tsconfig.json ./
COPY src ./src
RUN npm run build
RUN npm prune --omit=dev

FROM gcr.io/distroless/nodejs22-debian12:nonroot AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    MCP_SHELL_BIND_HOST=0.0.0.0 \
    MCP_SHELL_PORT=8000
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
EXPOSE 8000
CMD ["dist/src/server.js"]
