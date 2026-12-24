# Hosted automation retirement

## Scope and evidence

The tracked `.github/workflows/check.yml` was the only hosted workflow in this checkout. It was removed
from the working tree. Its `Check` workflow ran on pull requests, pushes to main and `v*.*.*` tag pushes.
The check job installed dependencies and ran local quality commands; tag pushes also checked the version.
The publish job built archives, pushed to `release-artifacts` and created or uploaded GitHub Release assets.
It had write permission for repository contents. There were no schedule or manual dispatch triggers.

No tracked GitLab CI definition, included CI file, other hosted runner definition, or source-level
cross-project trigger or webhook was found. The former GitLab references in contributor guidance did not
identify an executable local pipeline. GitLab can use an external configuration or Auto DevOps without a
local file. Hosted settings, inherited policies, runner assignments, webhooks, schedules, variables,
trigger tokens, mirrors and active jobs were not inspected. Their state is unknown.

Local checks and producers remain available. The current release path uses workstation-kit for isolated
builds and exact-set review and publication to Marvin's private store, followed by managed host-local
updates and rollback. Neither `make publish` nor a hosted release is publication authority.

## Operator review before synchronization

These actions require separate operator authorization. No hosted settings were changed during DEV work.
Review each repository and its mirrors independently. Record settings and owners without copying secrets.
If an integration or required check has an unknown owner or still serves the current architecture, stop
and resolve it before changing that setting.

1. On GitHub, open repository Settings > Rules > Rulesets and Settings > Branches. Inspect applicable
   branch and tag rules, required status checks and required workflows. The retired workflow is `Check`,
   with backend job `check` or frontend job `Check`, and `Publish release`. Actual required check
   contexts and app identities must be read from the rules. Preserve review, push and tag protection.
   If a rule requires the retired job, arrange an explicitly approved replacement enforcement or policy
   reconciliation before disabling Actions. Stop if the protected workflow cannot be retired safely.
2. Open Settings > Actions > General > Actions permissions. For a repository with no other required
   Actions, select Disable actions and save. Organization policy may require an administrator. This
   blocks workflows on old tags and branches as well. If other workflows are required, review them first
   and disable only the obsolete workflow under Actions > Check > ... > Disable workflow. Verify the
   scope and keep the repository-wide option under review for old revisions. Inspect Actions for pending
   runs and handle any cancellation separately.
3. On GitHub, inspect Settings > Webhooks and Settings > Integrations > GitHub Apps (and organization
   integrations where applicable). Inspect Actions > Runners and organization runner assignments.
   Classify endpoints, event subscriptions and owners. Retire only confirmed obsolete integrations or
   runner assignments through their owners after separate approval. Review Settings > Secrets and
   variables > Actions by name and scope only. Do not reveal or delete values in this review.
4. On GitLab, inspect Settings > CI/CD, including General pipelines and any custom CI/CD configuration
   path, Auto DevOps, Pipeline triggers, Runners, and Variables. Inspect Build > Pipeline schedules for
   refs, owners and active schedules. Edit a confirmed obsolete schedule and clear Active after approval.
   Inventory trigger tokens by description and owner without copying tokens. In Settings > CI/CD >
   Pipeline triggers, use Delete only for a confirmed obsolete token after separate revocation approval.
   Review project, group and
   instance variables by name and scope, and obtain separate authorization for any removal.
5. Inspect GitLab Settings > Webhooks and Settings > Integrations, plus inherited group integrations
   and Settings > Repository > Mirroring repositories. Preserve source synchronization and any
   integration used by the current architecture. Retire only proven obsolete endpoints or assignments
   with separate authorization. Project runner assignments are under Settings > CI/CD > Runners.
   Do not disable a shared runner globally.
6. In GitLab Settings > Merge requests > Merge checks, inspect Pipelines must succeed and any inherited
   external status checks. A required pipeline can block merging when no pipeline exists. Obtain an
   approved policy reconciliation that preserves the intended protection before disabling CI/CD.
   If no required GitLab automation remains, use Settings > General > Visibility, project features,
   permissions > CI/CD off > Save changes. This hides existing pipelines and CI/CD settings. Review
   schedules, triggers and variables first. If Auto DevOps or a custom external configuration is used,
   identify its owner and disable the obsolete source with authorization. Stop if required external
   pipelines or integrations would be affected.

## Prepared releases and synchronization

Shade 1.16.0 local prepared source identities at audit time were

- Backend `b2e0a123dd133e0d12cd4ac28bf7c7c475a5c034`
- Frontend `c3e8beb227fc2761b92d10f8ece2db3fd480e2a3`

Both local branches were one commit ahead of their recorded origin/main, with no local `v1.16.0` tag.
Remote refs and tag availability were not checked. No candidate commit or tag was changed. The prepared
commits still contain the old workflow. Pushing a tag pointing at either commit could run its hosted
workflow even after a later cleanup commit removes the file from main.

1. Review the cleanup diff and local qualification. Preserve the prepared commits and exact approved
   artifacts. Do not rebuild or retag the candidate as a side effect of cleanup.
2. With separate authorization, reconcile required checks and disable applicable hosted automation
   before any synchronization. Verify GitHub Actions and GitLab project settings, external configuration,
   schedules and webhook owners. Stop if hosted settings cannot be verified.
3. Commit cleanup separately on top of the prepared source using the approved Git workflow. Do not amend
   the prepared commits. Review the resulting diff and preserve protected branch and tag policies.
4. With separate authorization, synchronize the cleanup commits through the protected workflow. Check
   hosted job history for unexpected runs. Verify the intended remote source and tag availability and
   exact reviewed identities before any separately authorized tag synchronization. The release tag must
   still identify the reviewed prepared commit, not the cleanup commit. Never force-update
   existing tags. The release executor must still use the approved exact set and its normal gates.
5. Keep Harmony 1.2.0, Marvin's qualified Nexus deployment and standalone v2 work outside this cleanup.
   Apply the same hosted-settings review to any other repository before synchronizing its prepared tags.

## Local qualification

Backend `make check` passed and `make test` passed with 909 tests and 8 skipped. Live metadata was disabled.
Frontend `make check` passed in an isolated copy with two Vitest workers and a loopback-only browser
server. Its normal build and bundle check passed. No release archives were built or published.
The prepared source identities above remained unchanged. Hosted settings and live deployment were not
verified.

## References

- [GitHub Actions repository settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
- [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- [GitLab pipeline settings](https://docs.gitlab.com/ci/pipelines/settings/)
- [GitLab schedules](https://docs.gitlab.com/ci/pipelines/schedules/)
- [GitLab triggers](https://docs.gitlab.com/ci/triggers/)
- [GitLab runners](https://docs.gitlab.com/ci/runners/runners_scope/)
- [GitLab webhooks](https://docs.gitlab.com/user/project/integrations/webhooks/)
- [GitLab variables](https://docs.gitlab.com/ci/variables/)
- [GitLab merge checks](https://docs.gitlab.com/user/project/merge_requests/auto_merge/)
