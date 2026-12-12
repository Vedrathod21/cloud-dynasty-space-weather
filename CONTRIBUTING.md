# Contributing Guidelines

Thank you for your interest in contributing to **Cloud Dynasty — Space Weather Intelligence**!

## How to Contribute

1. Fork the repository.
2. Clone your fork:
   ```bash
   git clone https://github.com/<your-username>/cloud-dynasty-space-weather.git
   ```
3. Create a new branch:
   ```bash
   git checkout -b feat/your-feature-name
   ```
4. Make your changes.
5. Test your changes:
   ```bash
   npm run lint
   npm test
   npm run build
   ```
6. Commit your changes with a clear, descriptive message.
7. Open a Pull Request explaining what changed and why.

## Code Guidelines

- Write clean and readable code.
- Follow existing coding conventions (TypeScript strict types, ESM `.js` relative import specifiers on the server, Tailwind CSS v4 styling).
- Add comments where necessary to explain non-obvious scientific, security, or architectural invariants.
- Never hardcode API keys or bypass provenance tags (`OBSERVED`, `FORECAST`, `STALE`, `SAMPLE`, `UNAVAILABLE`).
- Update documentation (`README.md`, `FAQ.md`, or `docs/`) when needed.
- Test before submitting changes (`npm run lint` and `npm test`; and `pytest` if editing `backend-fastapi/`).

## Reporting Issues

Use GitHub Issues to report bugs or suggest features. For bug reports, please use the template at [.github/ISSUE_TEMPLATE/bug_report.md](./.github/ISSUE_TEMPLATE/bug_report.md).

Thank you for helping improve this project!
