# PHP with everything the tests of php/dompdf need: FFI, HarfBuzz and PDF tools.
ARG PHP=8.3
FROM composer:2 AS composer
FROM php:${PHP}-cli
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    git libffi-dev libharfbuzz-subset0 libharfbuzz0b libonig-dev poppler-utils qpdf unzip \
  && docker-php-ext-install ffi pcntl $(php -m | grep -q mbstring || echo mbstring) \
  && rm -rf /var/lib/apt/lists/*
COPY --from=composer /usr/bin/composer /usr/bin/composer
