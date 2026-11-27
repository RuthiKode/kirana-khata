# Kirana Khata uses only Node's built-in modules: no install step, no native builds.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/app/data
COPY package.json server.js ./
COPY src ./src
COPY public ./public
COPY data/seed.json ./data/seed.json
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "server.js"]
