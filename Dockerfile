# syntax=docker/dockerfile:1
# Ảnh chạy cả ứng dụng trong Docker. Dùng: docker compose --profile app up -d --build
# Node 24 vì các script trong scripts/*.mjs import thẳng tệp .ts (cần Node tự bỏ kiểu).

FROM node:24-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Cài thư viện theo đúng package-lock.json; lớp này chỉ dựng lại khi đổi thư viện.
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM base AS runner
ENV NODE_ENV=production \
    TZ=Asia/Ho_Chi_Minh \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app ./
USER node
EXPOSE 3000
# Mỗi lần khởi động: chạy migration còn thiếu, tạo chủ xưởng đầu tiên nếu chưa có ai, rồi bật máy chủ.
CMD ["sh", "-c", "node scripts/migrate.mjs && node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/admin.mjs init && exec node_modules/.bin/next start"]
