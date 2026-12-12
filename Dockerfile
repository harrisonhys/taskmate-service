# syntax=docker/dockerfile:1
# BUN_IMAGE dan RUNNER_IMAGE wajib diberikan saat build (tag + digest hasil pemilihan CI).
ARG BUN_IMAGE
ARG RUNNER_IMAGE

FROM ${BUN_IMAGE} AS build
WORKDIR /build
# bun.lock* mencakup bun.lock (Bun >= 1.2) maupun bun.lockb (Bun 1.1.x).
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile
COPY tsconfig.json ./
COPY openapi.yaml ./
COPY src ./src
RUN bun build --compile --minify --target=bun-linux-x64-baseline src/cli.ts --outfile /out/taskmate
RUN mkdir -p /out/data /out/backups && chown 65532:65532 /out/data /out/backups

FROM ${RUNNER_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/data/taskmate.sqlite BACKUP_DIR=/backups
COPY --from=build --chown=65532:65532 /out/taskmate /app/taskmate
COPY --from=build --chown=65532:65532 /out/data /data
COPY --from=build --chown=65532:65532 /out/backups /backups
USER 65532:65532
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["/app/taskmate", "healthcheck"]
ENTRYPOINT ["/app/taskmate"]
CMD ["serve"]
