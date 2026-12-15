FROM node:22-slim
WORKDIR /app

COPY api/package.json api/package-lock.json ./
RUN npm install --no-audit --no-fund

COPY api/tsconfig.json api/drizzle.config.ts ./
COPY api/src ./src
COPY api/scripts ./scripts
COPY api/index.ts ./index.ts
COPY api/drizzle ./drizzle

ENV SQLITE_PATH=/app/data/sakshi.db
EXPOSE 3001
CMD ["sh", "-c", "mkdir -p /app/data && npx tsx src/core/db/migrate.ts && npx tsx src/main.ts"]
