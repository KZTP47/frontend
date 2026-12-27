# Steg 1: Bygg React/TypeScript-appen till färdiga filer i mappen dist/.
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_RESOURCE_API=http://localhost:8081
ARG VITE_BOOKING_API=http://localhost:8082
ENV VITE_RESOURCE_API=$VITE_RESOURCE_API
ENV VITE_BOOKING_API=$VITE_BOOKING_API
RUN npm run build

# Steg 2: typ en mini Nginx-webbserver som inte kör som root (syftet är DevSecOps) och visar dist/ på port 8080.
FROM nginxinc/nginx-unprivileged:alpine
USER root
RUN apk upgrade --no-cache brotli-libs
USER 101
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080