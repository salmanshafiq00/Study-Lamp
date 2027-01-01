# Run from the repo root AFTER copying in the new docs. Review with `git status` before committing.
$ErrorActionPreference = "Stop"
if (-not (Test-Path "docs/APP_STANDARDS.md")) { throw "Copy docs/APP_STANDARDS.md in first." }

# Keeps the old roadmaps reachable: git show docs-archive:docs/<file>
git tag docs-archive
if ($LASTEXITCODE -ne 0) { throw "Could not create tag docs-archive. Nothing was removed." }

$keep = "APP_STANDARDS.md","STUDY_LAMP_PLAN.md","deploy.md","security.md","google-workspace.md","firestore-budget.md","keyboard-shortcuts.md"
git -c core.quotepath=false ls-files docs | Where-Object { $keep -notcontains (Split-Path $_ -Leaf) } | ForEach-Object { git rm -q -- "$_" }
git rm -q -- .github/instructions.md CHANGES.md
Write-Host "Done. Also change 'docs/ui-guidelines.md' to 'docs/APP_STANDARDS.md' in src/app/globals.css."
