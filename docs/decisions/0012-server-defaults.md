# The server is closed by default

## Context

The server parses fonts and text from the network.

## Decision

It listens on 127.0.0.1. Listening elsewhere needs a token, or an explicit `JUKTO_ALLOW_WITHOUT_TOKEN=1`. Requests with an `Origin` header are refused, so no web page can use a server that runs on a visitor's machine. Fonts live in memory only, with limits on their size, number and total. All requests and answers together may hold 128 MB.

The rate of requests is limited by default only when the server is open to others without a token. Otherwise its clients are known, and the many PHP workers of one machine share an address: one long document makes thousands of requests.

Requests take whole lines instead of prepared runs, so clients need neither script tables nor bidi. It is published as an ES module only: it is a program, and nobody requires it.

## Alternatives

- Open on all interfaces with a warning: such servers end up on the internet.

## Cost

In a container the token has to be set. The error message says so.
