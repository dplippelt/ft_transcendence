# Development server: runs Vite with hot reload on the bind-mounted source.
# Also used by the frontend test and check targets.
FROM node:22-alpine AS dev

WORKDIR /app

COPY app/package*.json ./

RUN npm install

EXPOSE ${FE_PORT}

CMD [ "npm", "run", "dev" ]


# Production build of the frontend.
FROM dev AS build

COPY app/ ./

RUN npm run build


# Production proxy: Caddy serves the built frontend as static files and
# routes /api and /uploads to the backend (see services/proxy/Caddyfile).
FROM caddy:2-alpine AS proxy

COPY --from=build /app/dist /srv
