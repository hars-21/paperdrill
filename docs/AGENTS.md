# PaperDrill documentation guidelines

## Project scope

- This directory is the source of truth for PaperDrill's public documentation.
- The site is built and hosted with Mintlify.
- Pages use MDX with YAML frontmatter. Site configuration lives in `docs.json`.
- Run `mint dev` from this directory to preview the site at `http://localhost:3000`.

## Purpose

- Keep docs simple: an overview, the engine spec, and the REST API reference generated from `openapi.yaml`.
- Do not add bot-building guides, API-key workflows, or step-by-step trading tutorials unless requested.

## Writing style

- Use active voice and address the reader as “you”.
- Keep sentences concise and headings in sentence case.
- Use “simulated funds,” not “fake money” or “real funds.”
- Format commands, paths, fields, and enum values as code.

## Accuracy

- Verify public REST routes against `apps/api/src/routes` before changing `openapi.yaml`.
- Verify engine behavior against `packages/engine/src` before changing `engine.mdx`.
- Represent prices, quantities, balances, and other decimal API values as strings.
- Never document internal admin endpoints, credentials, infrastructure secrets, or production topology.

## Links

- Use relative links for pages inside this documentation site.
- Use absolute `https://paperdrill.dev` links for the platform.
