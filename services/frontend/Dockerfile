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


# Development proxy (`make dev`): forwards to the Vite dev server, so it needs
# no built frontend. Keeping it separate means `make dev` never runs the
# production build, and a type error doesn't stop the dev stack from starting.
FROM caddy:2-alpine AS proxy-dev


# Production proxy: Caddy serves the built frontend as static files and
# routes /api and /uploads to the backend (see services/proxy/Caddyfile).
FROM caddy:2-alpine AS proxy

COPY --from=build /app/dist /srv
