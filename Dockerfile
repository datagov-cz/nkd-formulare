# Build stage -----------------------------------------------------------------
FROM node:26.15.0 AS build

WORKDIR /opt/dcat-ap-forms/
COPY ./package*.json ./
RUN npm ci

COPY ./ ./
RUN npm run build

# Runtime stage ---------------------------------------------------------------
FROM node:26.15.0-slim

ENV NODE_ENV=production

WORKDIR /opt/dcat-ap-forms/
COPY ./package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY ./configuration.js ./
COPY ./server/ ./server/
COPY --from=build /opt/dcat-ap-forms/dist/ ./dist/

# Files stay owned by root, the server only needs to read them.
USER node

# Run node directly, so it receives stop signals from the container runtime.
CMD ["node", "server/server.production.js"]
