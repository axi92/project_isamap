FROM node:26.15.1-trixie-slim AS builder
WORKDIR /workspace/ui

ARG COMMIT_SHA
ENV COMMIT_SHA=$COMMIT_SHA

COPY ui/package*.json ./
COPY ui/tsconfig*.json ui/vite.config.* ui/postcss.config.* ui/tailwind.config.* ./
COPY ui/src ./src
COPY ui/public ./public
COPY ui/patches ./patches
COPY ui/index.html ./index.html
# Vite reads this during the build; VITE_* values become part of the public bundle.
COPY ui/.env ./.env
COPY shared /workspace/shared

RUN npm ci
RUN npm run postinstall
RUN npm run build

FROM caddy:2.11.9
WORKDIR /app
ARG COMMIT_SHA
ENV COMMIT_SHA=$COMMIT_SHA
COPY ui/Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /workspace/ui/dist ./

EXPOSE 8080
CMD ["/usr/bin/caddy", "run", "--config", "/etc/caddy/Caddyfile"]
