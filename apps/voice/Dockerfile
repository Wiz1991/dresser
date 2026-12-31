# Komoda's own voice, for Cloudflare. The model and its engine come from a released image of Komoda, so nothing is downloaded or built here.
ARG KOMODA=ghcr.io/wiz1991/dresser:0.21.0
FROM --platform=linux/amd64 ${KOMODA} AS komoda

FROM --platform=linux/amd64 node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 MODELS_DIR=/app/models ORT_DISABLE_TELEMETRY=1
COPY --from=komoda /app/models/supertonic ./models/supertonic
COPY --from=komoda /app/node_modules/onnxruntime-node ./node_modules/onnxruntime-node
COPY --from=komoda /app/node_modules/onnxruntime-common ./node_modules/onnxruntime-common
RUN mkdir node_modules/@komoda && ln -s ../../apps/server node_modules/@komoda/server
COPY apps/server/package.json apps/server/paths.ts ./apps/server/
COPY apps/server/features/assistant/reading-voice ./apps/server/features/assistant/reading-voice
COPY apps/server/worker/bindings/wire.ts ./apps/server/worker/bindings/
COPY apps/voice/package.json apps/voice/speak.ts ./apps/voice/
USER node
EXPOSE 8080
CMD ["node", "apps/voice/speak.ts"]
