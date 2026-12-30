# The web app as a production build (compose.yaml).
FROM node:24-alpine AS build
WORKDIR /srv/web
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The build writes the /api proxy target into the output (next.config.ts).
ARG BACKEND_URL=http://api:8000
ENV BACKEND_URL=$BACKEND_URL
RUN npm run build

FROM node:24-alpine
WORKDIR /srv/web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /srv/web/.next/standalone ./
COPY --from=build /srv/web/.next/static .next/static
USER node
CMD ["node", "server.js"]
