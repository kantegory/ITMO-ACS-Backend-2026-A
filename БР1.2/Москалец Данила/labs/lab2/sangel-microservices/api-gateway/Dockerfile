FROM node:22-alpine

WORKDIR /app

WORKDIR /app/api-gateway
COPY api-gateway/package*.json ./
RUN npm ci
COPY api-gateway/tsconfig.json api-gateway/openapi.yaml ./
COPY api-gateway/src/ src/
RUN npm run build && npm prune --omit=dev

USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
