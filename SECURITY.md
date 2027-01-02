# Security Policy

## Supported versions

Security fixes are applied to the latest code on `main`. If you self-host PaperDrill, keep your deployment up to date with `main` and set a strong, random `GUEST_SECRET` in production.

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Email **security@paperdrill.dev** with:

- A description of the vulnerability and its impact
- Steps to reproduce or a proof of concept
- Affected components (`packages/engine`, `apps/api`, `apps/web`, or deployment configuration)

We will acknowledge your report within 72 hours and work with you to verify and fix the issue. Once a fix is available, we will coordinate disclosure with you.

Note that PaperDrill is a trading simulator that uses simulated funds only — issues that only affect simulated trading outcomes (such as self-trading or strategy profitability) are generally not considered security vulnerabilities unless they impact other users' sessions, balances integrity, or service availability.

## Thank you

We appreciate responsible disclosure and your help keeping PaperDrill and its users safe.
