# Node 22 LTS build stage (matches backend/Dockerfile).
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci && npm cache clean --force
COPY . ./

# Optional build-time browser API override (VITE_API_URL).
# Leave EMPTY (default) to use relative /api through Nginx reverse proxy — recommended
# because one image then works on localhost, LAN, Docker Compose, and Render unchanged.
ARG VITE_API_URL=""
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginx:stable-alpine

# Template is stored outside /etc/nginx/templates so only our explicit envsubst runs.
COPY nginx.conf /etc/nginx/kwetu.conf.template
COPY docker-entrypoint.d/40-kwetu-proxy.sh /docker-entrypoint.d/40-kwetu-proxy.sh
COPY --from=build /app/dist /usr/share/nginx/html

RUN chmod +x /docker-entrypoint.d/40-kwetu-proxy.sh

# Defaults for local / bare docker run (Compose and Render override via environment).
ENV PORT=80
ENV BACKEND_INTERNAL_URL=http://backend:5000

EXPOSE 80
