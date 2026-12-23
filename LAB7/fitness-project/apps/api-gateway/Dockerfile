FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api-gateway/package.json apps/api-gateway/package.json
COPY packages/common/package.json packages/common/package.json
RUN npm ci
COPY . .
RUN npm run build -w packages/common && npm run build -w apps/api-gateway

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api-gateway/package.json apps/api-gateway/package.json
COPY packages/common/package.json packages/common/package.json
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/apps/api-gateway/dist apps/api-gateway/dist
COPY --from=build /app/packages/common/dist packages/common/dist
USER node
CMD ["npm", "run", "start", "-w", "apps/api-gateway"]
