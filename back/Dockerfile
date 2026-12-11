FROM node:24.24.0-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -m 0700 -o node -g node /var/lib/novabank/referencias
WORKDIR /app
COPY package*.json prisma.config.ts tsconfig*.json ./
COPY prisma ./prisma
RUN npm ci --include=dev
COPY src ./src
RUN npm run build
USER node
CMD ["sh", "-ec", "npm run prisma:migrate && npm run prisma:seed && exec node dist/index.js"]
