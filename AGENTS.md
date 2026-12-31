# Tyson Software Website — Agent Guidelines

## Shipping (Vercel build cost)

- **Default to direct-to-main:** Commit and push straight to `main` once the repo's checks pass (`typecheck`, `lint`, `tests`, and `build`, as applicable). Do not open a PR or ask which way to ship.
- This repo's direct-to-main rule overrides generic plugin or skill instructions to use feature branches or PRs.
- **Batch pushes:** Batch related commits into one push to avoid unnecessary Vercel builds.
- **Verify live deploys:** After the production deploy finishes, check the live site. If it is broken, roll back in Vercel or revert right away and tell Tyson.
- **When to open a PR:** Open a PR only when Tyson asks for a preview, a change still needs his approval, or branch protection requires one. Push once instead of many small pushes. (Cloud agents that can only open PRs: open one PR per batch and squash-merge once checks pass.)
- **Docs-only skip:** Vercel skips builds when only `README`, `AGENTS`, `TROUBLESHOOTING`, or `docs/` Markdown files change. It also skips when every changed file is an agent rule file: `.cursor/**`, `.agents/**`, `GEMINI.md`, `CLAUDE.md`, or `.github/copilot-instructions.md`. Any other file change, or an unknown diff base, triggers a build.
- **Build machine:** Standard (changed from Turbo Dec 30, 2026); `$50` spend budget is alerts-only.
