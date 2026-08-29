# ---- Build stage ----
FROM node:22-bookworm-slim AS build
WORKDIR /app

# Install deps (sharp ships prebuilt binaries for linux/glibc).
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

# ---- Runtime stage ----
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Copy the built server, production node_modules, and runtime scripts.
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/scripts ./scripts

# Data (collections, cache, backups, staging) lives on a mounted volume.
# Create it so a non-root container user can write even before the mount.
RUN mkdir -p /app/data && chown -R node:node /app
VOLUME ["/app/data"]

# Run as the built-in unprivileged "node" user (uid/gid 1000). Override at
# runtime with `user:` in compose if your host's docker user differs.
USER node

EXPOSE 3000

# Lightweight healthcheck: the gate page should always respond.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/gate').then(r=>process.exit(r.ok||r.status===303?0:1)).catch(()=>process.exit(1))"

CMD ["node", "build"]
