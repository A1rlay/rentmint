<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Task cards

Work under `docs/spec/` is built one card at a time from `docs/spec/tasks/`. When you were given a card ID:

- Write only the files in the card's Files table. Existing code outside them stays as it is.
- TypeScript strict. No `any`, no `@ts-ignore`, no `!` assertions. Type-only imports use `import type`.
- User-facing text is es-MX and comes word for word from the card. Money goes through `formatMXN`.
- Colors only through tokens and the `rm-` classes of `app/globals.css`. No raw hex in components.
- Other agents may be working in the same folder. Stage only the files you wrote, by path. Never `git add -A`, and never touch files you did not write.
- Checks: `yarn -s tsc --noEmit`, `yarn -s eslint <files you wrote>`, `yarn -s vitest run <test files>`.
- A dev server may be running on port 3100. Do not start or stop servers, and do not run `next build`.
