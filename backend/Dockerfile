# Node 22 LTS (matches frontend/Dockerfile and engines in package.json).
FROM node:22-alpine

# su-exec lets the entrypoint fix named-volume ownership as root, run migrations as
# the unprivileged `node` user, and drop root before starting the HTTP server.
RUN apk add --no-cache su-exec

WORKDIR /app

# Install production dependencies first so the layer is cached.
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY migrations ./migrations
COPY seed ./seed
COPY scripts ./scripts
COPY docker-entrypoint.sh ./

# Pre-create upload dir owned by node (named volumes inherit this on first mount).
RUN chmod +x docker-entrypoint.sh \
  && mkdir -p /app/uploads \
  && chown -R node:node /app

ENV NODE_ENV=production
ENV PORT=5000
ENV UPLOADS_DIR=/app/uploads

EXPOSE 5000

# Entrypoint starts as root only to chown /app/uploads on pre-existing volumes,
# then executes migrations and the server as user `node` (uid 1000) via su-exec.
ENTRYPOINT ["./docker-entrypoint.sh"]
