FROM node:24-alpine AS ui
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
COPY index.html vite.config.js ./
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY backend/package*.json ./backend/
RUN npm ci --prefix backend --omit=dev
COPY backend/src ./backend/src
COPY data ./data
COPY docs/R1/data/sample/negative/T04-a-bad-ticket-ref ./docs/R1/data/sample/negative/T04-a-bad-ticket-ref
COPY --from=ui /app/dist ./dist
ENV HOST=0.0.0.0
EXPOSE 3000
CMD ["node","backend/src/server.js"]
