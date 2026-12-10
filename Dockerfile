FROM node:22-alpine AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production \
    TZ=America/Argentina/Buenos_Aires \
    DB_FILE=/data/finanzas.db \
    PORT=3000
RUN apk add --no-cache tzdata
WORKDIR /app
COPY backend/package*.json backend/
RUN npm --prefix backend ci --omit=dev
COPY backend/src backend/src
COPY --from=web /app/frontend/dist frontend/dist
VOLUME /data
EXPOSE 3000
CMD ["node", "--no-warnings=ExperimentalWarning", "backend/src/server.js"]
