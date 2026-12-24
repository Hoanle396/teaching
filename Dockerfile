# Trang web: build Next.js rồi chỉ mang phần cần chạy sang ảnh cuối, kèm Python để kiểm tra đáp án.
FROM node:22-bookworm-slim AS build
WORKDIR /src
RUN npm install -g pnpm@10.28.2
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Địa chỉ của container giọng nói, được ghi vào bản build để /voice đi qua cùng cổng web.
ENV VOICE_ORIGIN=http://voice:8765
RUN pnpm build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY voice-server/mathtool.py voice-server/mathtool.py
RUN python3 -m venv voice-server/.venv && voice-server/.venv/bin/pip install --no-cache-dir "sympy>=1.14,<2"
COPY --from=build /src/.next/standalone ./
COPY --from=build /src/.next/static ./.next/static
COPY --from=build /src/public ./public
RUN mkdir -p data && chown node:node data
USER node
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 DATA_DIR=/app/data
EXPOSE 3000
CMD ["node", "server.js"]
