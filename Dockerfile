# LocalBit over stdio (bin/localbit-stdio.mjs): answers MCP from the data bundled in this repository - no network, no keys.
# The live service is Streamable HTTP at https://localbit.adamson-cf.workers.dev/mcp ; this image is for local clients and checks.
FROM node:22-slim
WORKDIR /app
COPY . .
RUN node bench/embed.mjs
CMD ["node", "bin/localbit-stdio.mjs"]
