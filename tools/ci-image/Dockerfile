# Pinned toolchain for rendering, extraction, validity and PHP tests.
# Rebuild on purpose and re-approve goldens when a tool version changes.
FROM ubuntu:24.10
ENV DEBIAN_FRONTEND=noninteractive JUKTO_ALL_TOOLS=1
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git unzip xz-utils \
      poppler-utils qpdf mupdf-tools \
      libharfbuzz0b libharfbuzz-subset0 libharfbuzz-bin \
      php8.3-cli php8.3-mbstring php8.3-xml php8.3-gd php8.3-curl php8.3-zip \
      composer \
  && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL -o /tmp/node.tar.xz https://nodejs.org/dist/v24.11.0/node-v24.11.0-linux-x64.tar.xz \
  && echo "46da9a098973ab7ba4fca76945581ecb2eaf468de347173897044382f10e0a0a  /tmp/node.tar.xz" | sha256sum -c - \
  && tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 \
  && rm /tmp/node.tar.xz
WORKDIR /work
