# Pure Serenity Therapy

Repo ini disediakan dengan agen autonomi Claude Code.

## Persediaan (sekali sahaja)
1. Pasang Claude GitHub App: https://github.com/apps/claude
2. Repo Settings → Secrets and variables → Actions → tambah `ANTHROPIC_API_KEY`.
3. Settings → Branches → protect `main` (wajib PR + semakan).

## Cara guna
- Buka issue guna templat "Tugasan untuk Claude", atau komen `@claude ...` pada issue/PR.
- PR baharu disemak automatik (`claude-review.yml`).
- Penyelenggaraan mingguan berjalan automatik (`claude-scheduled.yml`).
- Peraturan agen: lihat `CLAUDE.md`.
