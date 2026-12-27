# Stage 1: Build custom frontend (TypeScript + CSS + WASM bindings + Webpack bundle)
FROM node:26-bookworm AS web-builder

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    curl \
    ca-certificates \
    build-essential \
    clang \
    llvm \
    lld \
    cmake \
    pkg-config \
    libssl-dev \
    && rm -rf /var/lib/apt/lists/*

# Install Rust toolchain matching rust-toolchain.toml + wasm32 target + wasm-bindgen-cli
ENV RUSTUP_HOME=/usr/local/rustup \
    CARGO_HOME=/usr/local/cargo \
    PATH=/usr/local/cargo/bin:$PATH

COPY rust-toolchain.toml ./
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain none --profile minimal \
    && rustup show active-toolchain \
    && curl -L --proto '=https' --tlsv1.2 -sSf https://raw.githubusercontent.com/cargo-bins/cargo-binstall/main/install-from-binstall-release.sh | bash \
    && cargo binstall --no-confirm --force --locked wasm-bindgen-cli@0.2.128

# Install npm dependencies first for better layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy Rust sources & configs and generate TS + WASM bindings first (cached across web-only edits)
COPY Cargo.toml Cargo.lock Cargo.wasm.toml ubrn.config.yaml ./
COPY src ./src
RUN mkdir -p web && npm run prebuild

# Copy Web sources and build the production webpack bundle into /build/dist
COPY tsconfig.json webpack.config.js ./
COPY web ./web
RUN npx webpack --mode=production

# Stage 2: Official upstream runtime image with our custom frontend overlay
FROM mrcreativ3001/moonlight-web-stream:latest

USER root
RUN rm -rf /moonlight-web/static/*
COPY --from=web-builder --chown=moonlight:moonlight /build/dist/ /moonlight-web/static/
USER moonlight