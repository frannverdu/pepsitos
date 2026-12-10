# Un solo servicio: el backend sirve la API y la app compilada.
FROM node:22-bookworm-slim AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_PRIMEUI_LICENSE
ENV VITE_PRIMEUI_LICENSE=$VITE_PRIMEUI_LICENSE
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production TZ=America/Argentina/Buenos_Aires PORT=3000
WORKDIR /app/backend
COPY backend/package*.json ./
COPY backend/prisma ./prisma
# prisma está en dependencies: `npm start` corre las migraciones al arrancar.
RUN npm ci --omit=dev && npx prisma generate
COPY backend/src ./src
COPY --from=web /app/frontend/dist /app/frontend/dist
EXPOSE 3000
CMD ["npm", "start"]
