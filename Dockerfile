# builder
FROM alpine:latest AS builder
WORKDIR /app
RUN apk add --no-cache nodejs pnpm
COPY package*.json ./
RUN pnpm i

# generar
FROM alpine:latest
WORKDIR /generar
RUN apk add --no-cache nodejs pnpm
COPY --from=builder /app ./
COPY lib ./lib
COPY configs ./configs
EXPOSE 3000
CMD ["pnpm", "start"]
