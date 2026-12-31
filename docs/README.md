# PaperDrill documentation

This directory contains the Mintlify documentation site for PaperDrill.

The docs are intentionally small: an overview, the engine spec, and the REST API reference generated from `openapi.yaml`.

## Local development

Install the Mintlify CLI, then start the documentation server from this directory:

```bash
npm install --global mint
mint dev
```

The local preview is available at `http://localhost:3000`.

## Validation

Run these checks before publishing documentation changes:

```bash
mint validate
mint broken-links
```

`openapi.yaml` is the public contract for the REST endpoints. Keep request fields, response schemas, error codes, and examples aligned with `apps/api/src`.
