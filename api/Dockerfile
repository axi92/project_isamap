FROM node:26.15.1-trixie-slim AS builder
WORKDIR /workspace/api

# Install API dependencies.
COPY api/package*.json ./
RUN npm ci

# Keep the repository layout so API path aliases can resolve ../shared.
COPY api/nest-cli.json api/tsconfig*.json ./
COPY api/src ./src
COPY shared /workspace/shared
RUN npm run build

# Remove dev dependencies from the runtime image.
RUN npm prune --omit=dev

FROM node:26.15.1-trixie-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /workspace/api/dist ./dist
COPY --from=builder /workspace/api/node_modules ./node_modules
COPY --from=builder /workspace/api/package.json ./package.json

EXPOSE 3000
CMD ["node", "dist/src/main.js"]
