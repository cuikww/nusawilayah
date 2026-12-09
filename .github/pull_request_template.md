## What and why

<!-- What does this change, and why? Link the issue if there is one: "Closes #123". -->

## Checklist

- [ ] `pnpm build && pnpm test && pnpm typecheck` pass locally
- [ ] Tests added or updated for new behaviour
- [ ] Changeset added (`pnpm changeset`) if a published package changes
- [ ] Address parser: accuracy not lower than `bench/baseline.json`, or the change in numbers is explained below
- [ ] UI: keyboard and axe tests still pass
- [ ] No personal data (real customer addresses, phone numbers) in code, tests or bench files
