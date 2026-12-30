# Komoda's own voice, for Cloudflare. The voice itself comes from a released image of Komoda, so nothing is downloaded or built here.
ARG KOMODA=ghcr.io/wiz1991/dresser:0.21.0
FROM --platform=linux/amd64 ${KOMODA} AS komoda

FROM --platform=linux/amd64 node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 MODELS_DIR=/app/models ORT_DISABLE_TELEMETRY=1
COPY --from=komoda /app/models/supertonic ./models/supertonic
COPY --from=komoda /app/node_modules/onnxruntime-node ./node_modules/onnxruntime-node
COPY --from=komoda /app/node_modules/onnxruntime-common ./node_modules/onnxruntime-common
COPY --from=komoda /app/package.json ./package.json
COPY --from=komoda /app/server/paths.ts ./server/paths.ts
COPY --from=komoda /app/server/features/assistant/reading-voice ./server/features/assistant/reading-voice
COPY bindings/wire.ts ./cloudflare/bindings/wire.ts
COPY voice/speak.ts ./cloudflare/voice/speak.ts
USER node
EXPOSE 8080
CMD ["node", "cloudflare/voice/speak.ts"]
