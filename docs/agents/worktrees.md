# Worktree layout

A git worktree whose `node_modules` is a SYMLINK to the main checkout's install is not a
working environment: Next dev/build fails there (turbopack path-resolution), even when the
main checkout is fine. The symlink tests against the old toolchain and breaks the build.

The fix:

1. `rm` the symlinked `node_modules` dirs in the worktree (a plain `rm` removes only the
   symlink, not the target).
2. Run a fresh `npm ci` inside the worktree.

Fresh install is the fix. NEVER `npm ci` / `npm install` in the main checkout — it belongs
to the user, and npm follows the symlink into the main checkout. Never symlink
`node_modules` again. `.env.local` is SYMLINKED to the main checkout (never copied).

The default symlinked-worktree layout is only safe for unit-test layer verification when
the worktree branch's dependency set matches the main checkout's lockfile — verify versions
before relying on it.
