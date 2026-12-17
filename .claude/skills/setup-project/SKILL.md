---
name: setup-project
description: Adopt a project's existing structure. Detects the codebases (for example api/, frontend/, ai/), their stacks, commands, migrations and typical files, then writes PROJECT.md so the other skills know where and how to work. Run once after adding the brain, again when the structure changes, and automatically whenever PROJECT.md still has TODOs.
---

# setup-project

Paths are from the project root. This skill reads code and writes only `PROJECT.md` (plus `work/` scaffolding if missing).

## Steps

1. **Read the rules.** `brain/policies/guardrails.md` and the area map in `brain/engineering/README.md` (the kinds: backend, frontend, ai, database, devops).
2. **Detect.** Run `node brain/scripts/detect-project.mjs --json`. It lists each codebase with area, path, kind, stack, version, commands, migrations, whether it has its own git repo, and up to 3 candidate files per topic. Treat every value as a guess.
3. **Verify each codebase.** Open its manifest (`package.json`, `composer.json`, `pyproject.toml`, ...), its README and its top-level folders.
   - Correct `kind` and `stack`; take the version from the manifest or lockfile.
   - Check every command exists (script names, binaries in dev dependencies). Do **not** run install, build, test or migration commands here.
   - Name the area after the folder (`api`, `frontend`, `ai`). For a single-codebase project, use the kind (`backend`).
   - Missed a codebase (unusual layout)? Add it by hand. Folders that are only docs, scripts or fixtures are not codebases.
4. **Pick reference-pattern files.** For each codebase and topic, open the candidates and choose the one that is typical, recent, tested and closest to `brain/engineering/`. If none is good, leave the topic out rather than pointing at a bad example.
5. **Find conflicts with the brain.** Note where the codebase consistently does something else (for example 400 for validation errors, a different state library, no repository layer). Add each as an Overrides row marked `<!-- TODO: confirm -->`. Do not "fix" the code.
6. **List protected paths.** Every migrations or schema path from step 2, `**/.env*`, and infrastructure files that hold secrets.
7. **Write `PROJECT.md`.**
   - Missing: copy `brain/project-template/PROJECT.md` first.
   - Existing: fill only `TODO` cells and add missing rows. Never delete or rewrite what a human wrote; if you disagree, add a note under Overrides.
   - Fill Codebases, Commands, Reference-pattern files and Protected paths. Leave Overview and Environments as `TODO` unless the README states them.
8. **Check the scaffolding.** `work/tickets/`, `work/inbox/`, `work/specs/` exist; `node brain/scripts/build-tracker.mjs` succeeds; `.claude/skills/` has the brain skills (else run `bash brain/scripts/link-skills.sh`).
9. **Report.** The Codebases table, which commands are unverified, the Overrides you proposed, and the questions only a human can answer. Ask the human to review `PROJECT.md`: every later ticket relies on it.

## Never

- Change application code, install dependencies, or run migrations.
- Read or copy values from `.env*` or other secret files; listing their paths is enough.
- Commit to `main` ([brain/policies/guardrails.md](../../policies/guardrails.md)).
