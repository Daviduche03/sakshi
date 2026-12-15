FROM node:22-alpine
WORKDIR /app

COPY api/package.json api/package-lock.json ./
RUN npm install --no-audit --no-fund

COPY api/tsconfig.json api/drizzle.config.ts ./
COPY api/src ./src
COPY api/scripts ./scripts
COPY api/drizzle ./drizzle

EXPOSE 3001
CMD ["sh", "-c", "npx tsx src/core/db/migrate.ts && npx tsx src/main.ts"]
