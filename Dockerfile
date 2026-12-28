FROM mrcreativ3001/moonlight-web-stream:latest

# Replace static web bundle with our prebuilt custom v3.1.1 webpack bundle (./dist)
# This avoids compiling Rust/WASM on the Coolify server (~5s build, minimal RAM).
# When editing files under web/, rebuild locally with: npx webpack --mode=production
USER root
RUN rm -rf /moonlight-web/static/*
COPY --chown=moonlight:moonlight ./dist/ /moonlight-web/static/
USER moonlight
