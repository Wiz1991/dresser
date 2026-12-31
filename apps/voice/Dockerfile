FROM --platform=linux/amd64 node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 ORT_DISABLE_TELEMETRY=1
COPY fetch-model.ts ./
RUN node fetch-model.ts
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-package-lock --no-audit --no-fund && \
  rm -rf /root/.npm node_modules/onnxruntime-node/bin/napi-v*/darwin node_modules/onnxruntime-node/bin/napi-v*/win32 node_modules/onnxruntime-node/bin/napi-v*/linux/arm64
COPY speak.ts voice-model.ts ./
USER node
EXPOSE 8080
CMD ["node", "speak.ts"]
