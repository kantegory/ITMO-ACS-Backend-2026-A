FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json
USER node

FROM runtime AS auth
CMD ["node", "dist/services/auth/index.js"]

FROM runtime AS restaurants
CMD ["node", "dist/services/restaurants/index.js"]

FROM runtime AS tables
CMD ["node", "dist/services/tables/index.js"]

FROM runtime AS reservations
CMD ["node", "dist/services/reservations/index.js"]

FROM runtime AS notifications
CMD ["node", "dist/services/notifications/index.js"]

FROM runtime AS gateway
COPY --chown=node:node docs ./docs
CMD ["node", "dist/gateway/index.js"]
