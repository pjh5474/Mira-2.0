# Credential remediation and evaluation environment: owner checklist

**Status (2026-12-10): open.** Commit `80d225c` (2026-12-04 09:04 +09:00) added `runs/.admin-token`, `runs/.studio-token` and a 272-file headless Edge profile (`runs/company-knowledge/build/edge-profile/`). It is on `origin/main`, `origin/develop`, `origin/slice-2` and `origin/ui-ux`. Only paths and refs were inspected; no value or session content was read. Whether any session in the profile was live or used is unknown. This checklist is P1 and P2 of the [live evaluation plan](../experiments/native-foundation-live-eval-plan.md#prerequisites-status).

Throughout: never paste values into a chat, a ticket, shell arguments or logs. Record only *what* was done, *where*, and *when*.

## 1. Revoke and rotate (owner, Cloudflare dashboard and other providers)

Do these for **each** Cloudflare account the profile could have reached: the personal account (`mira-dev`) and the company account (`mira-company-dev`, `mira-company-test`).

| # | Action | Where |
| --- | --- | --- |
| 1.1 | Change the account password and confirm two-factor authentication is on. | My Profile → Authentication |
| 1.2 | Revoke every session except the current one. | My Profile → **Sessions** → Revoke |
| 1.3 | Review API tokens. **Roll** any token whose secret may have been stored on that machine or in that profile; delete unused tokens. Change the Global API Key if it was ever used. | My Profile → **API Tokens** (Roll; API Keys → Change) |
| 1.4 | Review the audit log from 2026-12-04 onward: token creation, Worker deployments and secret changes, AI Gateway and BYOK changes, Access policy changes, members. | Account → **Audit Logs** |
| 1.5 | `mira-dev` bearers: either **retire `mira-dev`** (delete or disable the Worker, if it is no longer needed: simplest and complete), or set fresh distinct `MIRA_API_TOKEN` and `MIRA_STUDIO_TOKEN`. A secret change deploys a new Worker version; keep the older versions out of rollback. | Workers & Pages → mira-dev → Settings → Variables and Secrets |
| 1.6 | Access: for each application, **Revoke existing tokens**; revoke the owner's user sessions. Then sign out of the identity provider everywhere, so that it cannot silently issue new Access sessions. | Zero Trust → Access controls → Applications; Team & Resources → Users → Revoke |
| 1.7 | AI Gateway provider keys (BYOK). If the profile had a dashboard session for the company account, roll the provider API key at the provider and update the BYOK alias. Otherwise attest in writing that the profile never had access to that account. | Provider console; AI Gateway → Provider keys |
| 1.8 | Other services that browser profile was signed in to (for example GitHub, model-provider consoles, email): sign out of all sessions at each service and rotate any key that was visible there. Only the owner can list these without opening the profile; do not open or import the repository copy. | Each service's security or sessions page |

## 2. Verify that exposed credentials no longer work

- **Bearers (if `mira-dev` is kept).** Each old value must return **401** on its own route, and the replacement must succeed. The old values are still in the local files, which are untracked now (see §4). Run this from the repository root without printing anything but the status:

  ```
  node -e "const t=require('fs').readFileSync('runs/.admin-token','utf8').trim();fetch(process.argv[1]+'/api/admin/original-reader-preflight',{headers:{authorization:'Bearer '+t}}).then(r=>console.log('admin old bearer:',r.status))" https://<mira-dev host>
  node -e "const t=require('fs').readFileSync('runs/.studio-token','utf8').trim();fetch(process.argv[1]+'/api/studio/status',{headers:{authorization:'Bearer '+t}}).then(r=>console.log('studio old bearer:',r.status))" https://<mira-dev host>
  ```

  Expect `401` for both. If `mira-dev` was deleted, expect a connection or 404 failure instead, and record that.
- **Dashboard sessions.** After 1.2, My Profile → Sessions lists only the current session. Record the count and time.
- **API tokens.** After rolling, the token list shows the new "last rolled" time. For a rolled token used by a tool, one read-only call with the new value succeeds. Never test an old value against the Cloudflare API from a script that logs headers.
- **Access.** A protected route opened in a **fresh** browser profile asks for sign-in. In the Access authentication logs, nothing after the revocation time comes from an unrecognized device or address.
- **Record:** a short note with each check, its result (status only) and the time. Add it to the [limitations entry](../limitations.md#development-credential-and-browser-profile-exposure).

## 3. An evaluation environment unaffected by the exposure

An environment counts as unaffected when every check below holds after §1:
- Its Worker secrets were set after the rotation, or never shared a value with the exposed files.
- Its AI Gateway token and BYOK provider key were rolled in 1.3 and 1.7, or the owner attests the profile never reached them.
- Its Access application has had its tokens revoked (1.6).

**Recommended: `mira-company-test`.** It is a separate Worker with its own R2 bucket and Durable Objects. It shares the company account and Access team with `company-dev`, which is why 1.x covers the company account.

**Second guard on spend.** On the evaluation gateway, add an **AI Gateway spend limit**, for example $0.50 per day, blocking. It is eventually consistent, so it backs up Mira's in-code ceilings ($0.10 per request, $0.30 per cohort); it does not replace them.

*Update (2026-12-10):* AI Gateway [Policies](https://developers.cloudflare.com/ai-gateway/features/policies/) replaced Spend Limits on 2026-12-04 ([changelog](https://developers.cloudflare.com/changelog/post/2026-12-04-policies/)). Existing spend-limit rules keep working, and the Spend limits page now carries a deprecation banner. A Policies budget is a `limit` with `amount` in USD and `period: daily`; daily windows reset at 00:00 UTC. For the whole gateway, use the actor `company:all` and resource `{}`. Going over the budget returns `429`. A budget can be exceeded slightly, and changes take up to 15 minutes to apply. **Owner decision:** use whichever blocking budget control the `mira-test-gateway` dashboard offers. It is not a deployment blocker. The in-code ceilings stay the primary enforcement, and the $0.30 cohort ceiling is unchanged.

**Local `wrangler dev` is not a substitute.** On native Windows, `wrangler dev` refuses containers ([development notes](../development.md)), so the Reader would not run. A WSL distribution would make it possible, but installing one needs owner approval.

## 4. Repository cleanup and the history decision

- **Done locally, not pushed:** commit `7af6810` removes the two bearer files and the 272 profile files from the index, and ignores the exact paths. The local copies remain on disk, and the scripts that read them keep working.
- **Hazard:** checking out an older branch or commit that still tracks these paths (for example `main`) rewrites them, and switching back to `develop` **deletes the local copies**. Move legitimate local credentials and the profile outside the repository first. After rotation the old bearer values are useless anyway; delete them once §2 is recorded.
- **History (separate decision).** Untracking does not remove the earlier objects from GitHub, existing clones or forks. Options:
  - Accept the history once rotation and revocation are verified (the exposed values are then dead).
  - Rewrite history (`git filter-repo` on all branches), force-push, ask forks and clones to re-clone, and ask GitHub Support to purge cached views.

  Rotation comes first in both cases. Rewriting needs explicit approval. [GitHub guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

## 5. Minimum changes for the live evaluation (after §1–§3)

On `mira-company-test` only, with a separate deployment authorization:
1. **Deploy** local `develop`: the outgoing commits plus the evidence, retrieval and cleanup commits. The deployed Worker currently predates N1. Images are unchanged: the Reader digest is the `company-dev` one, and the Writer and Judge are not used.
2. **Variables** (as in the [plan's configuration](../experiments/native-foundation-live-eval-plan.md#configuration-non-production-only)):
   - `MIRA_THINK_ENABLED`, `MIRA_THINK_WORKSPACE_ENABLED` and `MIRA_THINK_ORIGINALS_ENABLED` set to `true`;
   - the Think execution policy;
   - `MIRA_THINK_MODEL` set to `openai/gpt-6-luna`;
   - `MIRA_THINK_EXPERIMENT_ID` set to `nf-live-1`;
   - `MIRA_THINK_SPECIALIST_ENABLED` set to `true` only for the specialist arm;
   - `MIRA_PAID_EXECUTION` stays `false`.
3. **Secrets** (names only; values set by the owner after rotation): `CLOUDFLARE_ACCOUNT_ID`, `AI_GATEWAY_ID`, `AI_GATEWAY_TOKEN`, `MIRA_THINK_BYOK_ALIAS`, `MIRA_API_TOKEN` and `MIRA_STUDIO_TOKEN`. Use fresh values.
4. **Gateway spend limit** as in §3.
5. **Synthetic inputs only**, then restore every variable and record the restored configuration.
