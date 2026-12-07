# Evidence index

Release, audit and review evidence is produced under the git-ignored `dist/` and then archived; the repository
records where it is and what its bytes are. This file and [`evidence-index.sha256`](evidence-index.sha256) are the
index. Git history is the archive of everything that was committed; this index covers what never was.

## Where the evidence is

The archive root is `~/arbigamefi-archive/` on the Owner's workstation. Each dated folder holds tarballs whose member
paths keep their repository prefix (`dist/`, `deployments/`, `broadcast/`), a per-member manifest
(`*MANIFEST.sha256`) and, where useful, a list of top-level paths (`*PATHS.txt`). `evidence-index.sha256` lists the
SHA-256 of every file under the archive root.

**Durable copy: pending.** The root exists only on that workstation's disk. The Owner copies the whole root to
storage of their choice and records the date and location here; until then a disk failure loses the unpublished
evidence. Some members must stay private: `deployments.tar.gz` contains `deployments/base-sepolia-v16.env`,
`deploy-copy-1b7419bca.tar.gz` contains `deploy-params.env`, and logs from before 2026-09-27 may contain RPC keys.
Store and share the archives accordingly.

| Folder                         | Contents                                                                                                                                                                                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-10-11-superseded/`       | Material moved out of `dist/`, `deployments/` and `broadcast/` after the 1b7419bca deployment: 68 top-level paths, 8,621 files and 5 symlinks (`README.md`, `PATHS.txt`)                                                                                                                |
| `2026-10-11-clean-slate/`      | The clean slate of launch candidate §4: all git refs (`all-refs-2026-10-11.bundle`, 25 refs, complete history), the remaining `dist/` (2,545 files), `deployments/` (28 files), the isolated deploy copy of 1b7419bca (3,605 files) and the uncommitted worktree changes (`worktrees/`) |
| `2026-10-11-post-clean-slate/` | Evidence made after the clean slate: the launch candidate plan review, the B0 design reviews and the external pre-review package (117 files)                                                                                                                                            |
| `2026-10-12-freeze/`           | The launch candidate's freeze run on `1a5e9df00` with certificate v5 (`dist/freeze-2026-10-12/`, the 249 files of its seal; the matrix's isolated build output is left out)                                                                                                      |
| `2026-10-12-certificate-v5-review/` | Freeze delta 1 (`dist/freeze-2026-10-12-delta-1/`, commit `56527403e`) and the certificate v5 review package (`dist/certificate-v5-review-2026-10-12/` and its tarball), 36 files |
| `2026-10-14-audit-delivery/` | Freeze delta 2 (`dist/freeze-2026-10-12-delta-2/`, commits `0be336e40`–`fcbb2ad61`), the source audit package of `fcbb2ad61` and the launch candidate's external audit delivery (`dist/external-audit-delivery-2026-10-14/` and its tarball), 41 files |
| `2026-10-14-mainnet-certificate-inputs/` | The Base mainnet inputs for the first-callback certificate: provider and USDC readings, the code comparison with Base Sepolia, the token bound repriced on the mainnet runtimes and a draft domain file (`dist/mainnet-certificate-inputs-2026-10-14/`), 36 files |
| `2026-10-14-audit-addendum-1/` | Freeze delta 3 (`dist/freeze-2026-10-12-delta-3/`, commits `15470d28c`–`39da7a67a`: off-chain code, workflows and documents only), the source audit package of `39da7a67a` and external audit addendum 1 (`dist/external-audit-addendum-1-2026-10-14/` and its tarball), 30 files |
| `2026-10-14-denim-baseline/` | The Base Denim check on Base Sepolia before the activation (`dist/denim-activation-check-2026-10-14/`, `script/ops/denim-activation-check.sh` at `f7e3f4823`): two-second blocks, a 1.2B block gas limit, the provider and USDC as certified, the direct-wrapper fork test at block 48106654, 5 files |
| `2026-10-15-audit-addendum-1-r2/` | Freeze delta 4 (`dist/freeze-2026-10-12-delta-4/`, commits `c434b8cfe`–`55eca2cee`), the three independent reviews of addendum 1 (`dist/addendum-1-reviews-2026-10-14/`), the source audit package of `55eca2cee`, external audit addendum 1 revision 2 (`dist/external-audit-addendum-1-r2-2026-10-15/` and its tarball), its cover note and the two re-review requests, 105 files |
| `2026-10-15-ops-tools-reviews/` | The four independent reviews of the operator tools, the Denim activation check and the deploy rehearsal (`dist/ops-tools-reviews-2026-10-15/`, targets `01f6073d6`, `44e80b235`, `2e4d5082a`, `57de1332d`), and the four review requests, 1172 files |
| `2026-10-15-certificate-v5-review-send/` | What goes to the certificate reviewer: the certificate v5 review package, the four reused evidence archives, the certificate and domain file as reviewed and the cover note (`dist/certificate-v5-review-send-2026-10-15/` and its tarball), and the cover note with the tarball's digest, 12 files |
| `2026-10-15-certificate-v5-independent-review/` | The independent review of certificate v5, ACCEPT (`dist/independent-review-certificate-v5-2026-10-15/`, the reviewer's folder unchanged), and the reviewer's delivery archive with its two records (`dist/independent-review-certificate-v5-2026-10-15-delivery/`), 195 files |
| `2026-10-15-audit-addendum-2/` | Freeze delta 5 (`dist/freeze-2026-10-12-delta-5/`, commits `01f6073d6`–`78276b1bf`), the source audit package of `78276b1bf`, external audit addendum 2 (`dist/external-audit-addendum-2-2026-10-15/` and its tarball) and its cover note, 27 files |
| `2026-10-15-addenda-incremental-review/` | The independent incremental review of addenda 1 revision 2 and 2, RECOMMEND_ACCEPT, which also reviewed the CERTIFIED switch (`dist/independent-review-addenda-1r2-2-2026-10-15/`, the reviewer's folder unchanged), the reviewer's archive with its delivery record (`dist/independent-review-addenda-1r2-2-2026-10-15-delivery/`), and the cover note for sending both addenda together with the review's two corrections, 66 files |
| `2026-10-22-denim-activation/` | The Base Denim check on Base Sepolia after the activation (`dist/denim-activation-check-20261022T044603Z/`, `script/ops/denim-activation-check.sh` at `20525ca83`): 4.75 blocks a second, a 120M block gas limit, BaseTime live and its tx[1] deposit, `pending` a sealed block whose number and hash are on the canonical chain (not a concurrently read latest block; review r3 E-1), the provider and USDC as certified, the direct-wrapper fork test at block 48612482, 6 files |
| `2026-10-22-base-sepolia-day0/` | Day 0 of the Base Sepolia deployment (`dist/base-sepolia-deployment-2026-10-22/`, commit `3cb42dbaf`): preflight, broadcast (16 transactions), source verification (17 contracts), the Safe's timelock files, the K0-4 install record and `DAY0.json`, 47 files |
| `2026-10-25-base-sepolia-day3/` | Day 3 of the Base Sepolia deployment (`dist/base-sepolia-deployment-2026-10-25/`, `EVIDENCE.sha256` `75759687…`, 37 files; `dist/production-rebuild-2026-10-25/`, `EVIDENCE.sha256` `4726abe5…`, 14 files): the wiring executed (block 50003250), the release signed (digest `0x85fc6ac6…`) and published as `v1.6.0-base-sepolia-3cb42dbaf`, the images (run 40185344627), the Release Gate `release-ready` (run 40194852031, deployed tree), the production host rebuilt, the activation scheduled (ready 2026-10-28 12:08 UTC), and the A13 live runs of the governance replay, the keeper and K0-4 |
| `2026-10-25-predeploy-tooling-reviews/` | The three independent reviews of the pre-deployment tooling (`dist/predeploy-tooling-reviews-2026-10-25/`, the reviewer's folders, tarballs and delivery records unchanged, with the three review requests): round 1 REWORK (target `0b16d8a0a`, manifest `2586afcb…`), round 2 REWORK (target `efea21b51`, manifest `c3407dad…`), round 3 RECOMMEND_ACCEPT (target `89a6a197f`, manifest `bb454368…`); the witness logs hold synthetic PUBLIC canaries only, 933 files |
| `2026-10-28-base-sepolia-activation-acceptance/` | The activation and the acceptance runs around it, 104 files in four folders:<br>- `dist/acceptance-lp-2026-10-25/` (`EVIDENCE.sha256` `b21c94b1…`, 30 files): LP deposits, cooldown, NFT transfer, operator refusal and matured withdrawals, plus the 10 USDC top-up, wallets A and B<br>- `dist/acceptance-governance-tests-2026-10-25/` (`cb1a243f…`, 19 files): governance tests A, B and C. The Safe scheduled them, the guardian cancelled A and C, the deployer executed B (`EdgeChangeQueued`), the Safe cancelled it (`EdgeChangeCancelled`), with K0-4's reports<br>- `dist/base-sepolia-activation-2026-10-28/` (`cde68fc4…`, 6 files): the activation executed in block 51,342,686, pool 1 active, K0-4's notice<br>- `dist/acceptance-betting-2026-10-28/` (`2100f15c…`, 45 files): two live bets with the two-position limit, settlement by the normal callback after a Chainlink delay, the keeper sending no transaction; per-game maximum stakes and fault paths F1–F5 on a fork, F5 with the released keeper image |
| `2026-11-01-base-sepolia-governance-72h/` | The 72-hour governance acceptance on the Base Sepolia release, 26 files in `dist/acceptance-governance-72h-2026-10-29/` (`EVIDENCE.sha256` `c91d9e97…`): schedules U, G and D, the Safe's cancellation of D, the Safe's pause, execution of U and G, a fork rehearsal, K0-4 logs, and the EIP-7702 delegations of three multisig signers with their revocation |
| `2026-11-02-base-sepolia-lp-betting/` | The LP acceptance items that need betting open, on the Base Sepolia release, 43 files in `dist/acceptance-lp-betting-2026-11-01/` (`EVIDENCE.sha256` `3d8229b1…`): a partial fill while capital is locked, game capital and maximum bet refresh after the withdrawal, a mature zero-value NFT closed without cash, a fork rehearsal and the keeper LP ledger |
| `2026-11-03-base-sepolia-app/` | Application acceptance of the web on the Base Sepolia release, 6 files in `dist/acceptance-app-2026-11-03/` (`EVIDENCE.sha256` `a9ec6632…`): the receipt with and without the bet index, the browser index and the operations page, and three findings |
| `2026-11-03-base-sepolia-app-recheck/` | Recheck of the three application findings after the fix, 12 files in `dist/acceptance-app-recheck-2026-11-03/` (`EVIDENCE.sha256` `a561163b…`): the signed checkpoint refresh and the repackaged bundle `v1.6.0-base-sepolia-191df9646` (SHA-256 `f318b660…`), the image build, the production redeploy, the receipt without the bet index and the browser index on the operations page |
| `2026-11-03-base-sepolia-lp-topup/` | Operational top-up, not an acceptance test: wallet A adds 100 USDC to the Base Sepolia Vault for later testing, 7 files in `dist/lp-topup-a-100usdc-2026-11-03/` (`EVIDENCE.sha256` `9a58563e…`): approve and `addDeposit` receipts (block 53,905,998, NFT 1099511627782, withdrawable after 2026-11-04 10:51 UTC), readback L = Vault cash = G = 106.700268 with `accountingValid`, and the production keeper's LP ledger row |
| `2026-11-03-base-sepolia-void-disable/` | Fork run of the void window and game disable on the Base Sepolia release (local anvil fork, nothing sent to the chain; the unbookable settlement made by replacing the Coin Toss module's code on the fork), 14 files in `dist/acceptance-void-disable-2026-11-03/` (`EVIDENCE.sha256` `04c39bd6…`): D game disable (17 PASS), V void window with the Bank paused (35 PASS), K the production keeper image `bc32fb63…` voiding an eligible bet on its own (7 PASS, one transaction) |
| `2026-11-08-app-p2-p3-rework/` | Implementer remediation of application review A1-R1 (P2, existing browsers) and A2 (P3, small batch configuration), fixed target `8a9566443`; `dist/app-review-rework-r3-2026-11-08/` (seal `2d7dbdc4…`, 31 entries), incremental review request and send package (SHA-256 `9203afc7…`): original reviewer upgrade witness 8/8, related tests 42/42, old-code regression 13 expected failures; isolated frontend unit 1,622 passed/52 skipped, typecheck and production build passed. Pending independent review; not deployed. Restore 35/35. |
| `2026-11-08-mainnet-certificate-and-app-a3/` | Pending mainnet first-callback certificate at computed code `5cc1199bd`, review target `2fc1325c7`: root seal `60a4d942…` (268 entries), inner certificate `17c8ab97…` (80), explicit carry of byte-identical accepted module terms, mainnet token inputs, 137 strict fork cases, direct-wrapper 4/4, USDC void 2/2, certificate tools 25/25 and M4/P5/oracle/domain regressions 31/31; mainnet send package `bc84d971…`. Also A3 web remediation at `b0f260b47`, implementation seal `3ad5d081…` (94), request and send package `9f76b998…`. Restore 370/370. The mainnet domain stays pending; neither packet is a deployment approval. |
| `2026-11-08-app-a3-independent-reviews/` | Original independent reviews R3/R4: `8a9566443` REWORK (74 entries, manifest `b74d1dff…`, A1-R1/A2 closed, A3 found), `b0f260b47` ACCEPT (88 entries, manifest `6d8f903b…`, A3 closed with complete-RPC-log premise). Delivered unchanged under `dist/independent-review-app-r3-r4-2026-11-08/` (seal `01411240…`), restore 166/166. Production was not redeployed. |
| `2026-11-08-mainnet-certificate-acceptance/` | Original independent mainnet certificate ACCEPT at `2fc1325c7`, received unchanged as `dist/independent-review-mainnet-certificate-2026-11-08/` (57 entries, manifest `80f57ca4…`). Acceptance increment evidence `dist/mainnet-certificate-acceptance-2026-11-08/` (18 entries, seal `3e55e5f8…`): domain now records CERTIFIED with computation and review seals, all certified parameters unchanged, MN-1/MN-2 prose/comment corrections, pr/nightly domain/runtime 15/15 each, certificate tools 25/25, expected rejection of pending status and a modified manifest. Restore 77/77. Status/reference/errata increment submitted separately for independent review; no deployment approval. |
| `2026-11-08-mainnet-deployment-preparation/` | Original independent acceptance of certified mainnet domain increment `13bda9c6e`, 53 entries, manifest `b2693872…`; received unchanged. Owner mainnet deployment authorization and read-only preparation at mainnet block 54,591,839, certified token/provider pins matched; public parameter template changes only chain/token from Sepolia, economics unchanged. Preparation seal `6588c9d5…` (10 entries). Existing guardian address has no mainnet code; mainnet roles and written external-audit scope evidence pending. No full preflight, signing or broadcast. Restore 65/65. |
| `2026-11-08-base-mainnet-deployment-receipts/` | Base mainnet deployment source `579058d3f`: Owner attempt 3 through Alchemy OPS created 16 transactions, nonce 0–15, blocks 54,734,291–54,734,378; all receipts independently read from Infura and status=1, exact planned creation code/addresses, 17 runtime hashes and Bank/Vault/USDC bindings matched. Infura and Alchemy finalized heads cover all receipts; actual total fee 0.000136214102260205 ETH matches balance delta. 17/17 Basescan source verifications. Both earlier Infura TLS failures retained as pre-submission/no-gas attempts; local forks are not counted as mainnet transactions. Seal `2f2ce745…` (172 entries), restore 173/173. Read-only rehearsal and 22-call Safe wiring file prepared; mainnet K0-4, wiring schedule, activation and launch acceptance remain pending. |
| `2026-11-08-mainnet-k04-install/` | Base mainnet K0-4 installed as a separate systemd service/timer with Infura OPS through the redacting wrapper; no production keeper key access. All 11 public file hashes matched, dry run passed without state/notifications, first arming run and the next automatic timer run succeeded, cursor advanced to 54,750,556 with zero failures and no standing conditions; Sepolia monitor remained healthy. Ops arming delivery accepted, public bot posting permission checked by read-only API. Signed mainnet release verification remains off until the post-wiring signed record/checkpoint exist. Original sealed 22-call wiring Safe JSON unchanged and eth_call scheduling simulation passed at block 54,748,878; no signing/broadcast. Seal `f54b2880…` (30 entries), restore 31/31. |
| `2026-11-08-mainnet-wiring-schedule/` | Base mainnet governance Safe wiring schedule: receipt status=1, block 54,751,573, 2026-11-08 20:24:50 Beijing; operation `0x18f3ba5b…bad08a` Waiting, ready **2026-11-11 20:24:50 Beijing / 12:24:50 UTC** (`1794399890`), exactly 259200 seconds. Infura/Alchemy state reads agree; Safe ExecutionSuccess and all 22 CallScheduled events match the sealed plan. Forwarded execution confirmed; the initial checker's failed direct-entry assumption and corrected receipt-based check are both retained. K0-4 announced to ops/public at 20:27:29 Beijing, admission review passed, state committed beyond the schedule block, no failures/standing conditions. Read-only; no signing/broadcast or host changes. Seal `01ddd894…` (20 entries), restore 21/21. |
| `2026-11-08-mainnet-wiring-execution-prep/` | Owner execution packet for mainnet wiring ready 2026-11-11 20:24:50 Beijing. Default read-only check, explicit execution flag, fixed 22-call payload, hash persisted and recovered signer/chain/nonce/target/value/gas/data checked before one publish; hash-only recovery saves new readbacks separately. Reuses cast 1.8.5 and reviewed domain/multisig checks unchanged. Mainnet read-only check passed (Waiting, nonce 16); latest local-fork validation 8/8, full 22-call execution ended Done with pool 1 registered/inactive and activation unset. Earlier run retained, counts not added. Owner keystore/sign/publish branch and real mainnet broadcast not run; no host changes. Seal `906827c5…` (50 entries), restore 51/51. |
| `2026-11-09-testnet-open/` | Owner-signed Sepolia checkpoint refresh at block 56,195,471, bundle `v1.6.0-base-sepolia-0c3800a96-open-20261109` (SHA-256 `c3829699…`); image workflow 42509294409 succeeded, both immutable images passed the existing release guard and replaced web/keeper only. Testnet betting and LP deposits enabled, live pages/settled receipt reload and public health passed. Replayed current-source old-DB room/portfolio matrix 6/6 (old baseline 0/6), upgrade 8/8 and retry/concurrency 8/8 in isolated synthetic probes. PostgreSQL/Caddy and both K0-4 timers preserved; mainnet wiring still Waiting, activation Unset, no mainnet embedded manifest. Evidence `dist/testnet-open-2026-11-09/`, seal `bafe3877…` (95 entries), restore 96/96. Implementation/deployment evidence, no agent wallet transaction or new independent review. |
| `2026-11-12-mainnet-wiring-execution/` | Owner executed the Base mainnet wiring at 01:28:37 Beijing in block 56,138,708, tx `0x742d217d…bc7c1`. Infura and Alchemy returned matching successful receipts and logs, and their finalized block 56,139,835 covers the receipt. All 22 CallExecuted events match the sealed batch. Wiring Done, pool 1 registered and inactive, activation Unset. K0-4 logged ops and public announcements, the public post matches the receipt, and the monitor committed cursor 56,139,026 with zero failures. Evidence `dist/mainnet-wiring-execution-2026-11-12/`, seal `19c5191a…` (23 entries), restore 24/24. [Public announcement](https://t.me/arbigamefiops/26) |
| `2026-12-06-base-mainnet-keeper-acceptance/` | Mainnet keeper catch-up and dual-network stability on the closed release. Ten samples from 10:24:49 to 10:54:59 UTC cover 1,810 seconds. Governance, payables and Vault reached finalized block 66,815,217. Betting and LP deposits on 8453 stayed closed. Seal `ba1628fcba8a2af3d6480d13c91d6b68458dba83c2356e111a0f6dcb4f935750`, restore 16/16. |
| `2026-12-06-base-dual-keeper-domain-cutover/` | Sepolia keeper HTTP split and apex cutover to Base 8453. Equal 15-minute windows recorded 14→3 mainnet and 20→0 Sepolia HTTP 429 entries. One later mainnet entry and the 12:29 UTC health readback are recorded separately. Includes both rollback commands, chain and receipt probes, and verification of both closed mainnet gates. Seal `416255b6af3cc1a16337c5ed3ba286b0bbb5158cd321e1b4c10e428a65e6b06b`, restore 54/54. |
| `2026-12-06-base-mainnet-keeper-publicnode/` | Base 8453 keeper HTTP switched to PublicNode for reads and transaction submission. After catch-up, 148 paired samples covered 1,805 seconds. Both networks reported valid pool accounting and advancing durable cursors, with zero observed HTTP 429 or 402. Both mainnet gates verified closed. Includes the pre-switch errors and checked rollback inputs. Seal `9a251de738df6c82480c7234b8e9fd63680083f8b6679d2d6bc6cd8553b726d1`, restore 45/45. |

## Verify

All archive files against the index, from the archive root:

```sh
cd ~/arbigamefi-archive
shasum -a 256 -c /path/to/repository/docs/release/evidence-index.sha256
```

Every member of one archive, after extracting it into a new, empty directory:

```sh
mkdir /tmp/restore-dist && cd /tmp/restore-dist
tar -xzf ~/arbigamefi-archive/2026-10-11-clean-slate/dist.tar.gz
shasum -a 256 -c ~/arbigamefi-archive/2026-10-11-clean-slate/dist.MANIFEST.sha256
```

The superseded manifest also records its 5 symlinks as `link  <path> -> <target>` lines, which `shasum` reports as
5 improperly formatted lines; the symlinks point at absolute paths of the original workstation. Extract one item
only with `tar -xzf <archive> <member path>`. The bundle: `git bundle verify <bundle>` inside any clone, then
`git clone <bundle>` or `git fetch <bundle> 'refs/*:refs/archived/*'`.

### Restore drill, 2026-10-11

| Archive                                                                     | Method                                                                                                | Result                                 |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------- |
| all 21 files under the root                                                 | `shasum -a 256 -c evidence-index.sha256`                                                              | 21 OK                                  |
| `2026-10-11-superseded/superseded-2026-10-11.tar.gz`                        | extracted into a new directory, `shasum -c`                                                           | 8,621 OK; 5 symlink lines, as expected |
| `2026-10-11-clean-slate/dist.tar.gz`                                        | extracted into a new directory, `shasum -c`                                                           | 2,545 OK                               |
| `2026-10-11-post-clean-slate/dist.tar.gz`                                   | extracted into a new directory, `shasum -c`                                                           | 117 OK                                 |
| `2026-10-12-freeze/dist.tar.gz` (2026-10-12)                                | extracted into a new directory, `shasum -c`                                                           | 249 OK                                 |
| `2026-10-12-certificate-v5-review/dist.tar.gz` (2026-10-12)                 | extracted into a new directory, `shasum -c`                                                           | 36 OK                                  |
| `2026-10-14-audit-delivery/dist.tar.gz` (2026-10-14) | extracted into a new directory, `shasum -c` | 41 OK |
| `2026-10-14-mainnet-certificate-inputs/dist.tar.gz` (2026-10-14) | extracted into a new directory, `shasum -c` | 36 OK |
| `2026-10-14-audit-addendum-1/dist.tar.gz` (2026-10-14) | extracted into a new directory, `shasum -c` | 30 OK |
| `2026-10-14-denim-baseline/dist.tar.gz` (2026-10-14) | extracted into a new directory, `shasum -c` | 5 OK |
| `2026-10-15-audit-addendum-1-r2/dist.tar.gz` (2026-10-15) | extracted into a new directory, `shasum -c` | 105 OK |
| `2026-10-15-ops-tools-reviews/dist.tar.gz` (2026-10-15) | extracted into a new directory, `shasum -c` | 1172 OK |
| `2026-10-15-certificate-v5-review-send/dist.tar.gz` (2026-10-15) | extracted into a new directory, `shasum -c` | 12 OK |
| `2026-10-15-certificate-v5-independent-review/dist.tar.gz` (2026-10-15) | extracted into a new directory, `shasum -c` | 195 OK |
| `2026-10-15-audit-addendum-2/dist.tar.gz` (2026-10-15) | extracted into a new directory, `shasum -c` | 27 OK |
| `2026-10-15-addenda-incremental-review/dist.tar.gz` (2026-10-15) | extracted into a new directory, `shasum -c` | 66 OK |
| `2026-10-22-denim-activation/dist.tar.gz` (2026-10-22) | extracted into a new directory, `shasum -c` | 6 OK |
| `2026-10-22-base-sepolia-day0/dist.tar.gz` (2026-10-22) | extracted into a new directory, `shasum -c` | 47 OK |
| `2026-10-11-clean-slate/deployments.tar.gz`, `deploy-copy-1b7419bca.tar.gz` | members hashed in memory against their manifests, never written to disk (they hold environment files) | 28 and 3,605 equal, none unlisted      |
| `2026-10-11-clean-slate/all-refs-2026-10-11.bundle`                         | `git bundle verify`                                                                                   | complete history, 25 refs              |

## Sealed evidence

The seal of each evidence directory is a manifest inside it; its own SHA-256 is what reports cite. Relative paths
are archive member paths.

| Evidence                                        | Archive                        | Seal                                                                  | SHA-256                                                            |
| ----------------------------------------------- | ------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Independent audit of 1b7419bca                  | clean-slate `dist.tar.gz`      | `dist/independent-audit-2026-10-10/MANIFEST.sha256`                   | `864b383f17af6755ecbb0aeef9888443b6109c80f0e6fbaf978f8153abc886a4` |
| Fix review 1                                    | clean-slate `dist.tar.gz`      | `dist/independent-audit-2026-10-10/fix-review/MANIFEST.sha256`        | `fceaf5fe5fe270ac3993667ee858a208bc27c456a1478f6d263de1c84629050f` |
| Fix review 2                                    | clean-slate `dist.tar.gz`      | `dist/independent-audit-2026-10-10/fix-review-2/MANIFEST.sha256`      | `c9f4f4d19433b017510fe2724f874f46cb7d045b8f84470d8715887048da447d` |
| Fix review 3                                    | clean-slate `dist.tar.gz`      | `dist/independent-audit-2026-10-10/fix-review-3/MANIFEST.sha256`      | `ea540b0823d08ae88072101f23264c83ff12d1f262a21b1ab2609f010e8039a6` |
| External audit delivery r2                      | clean-slate `dist.tar.gz`      | `dist/external-audit-delivery-2026-10-10-r2.tar.gz`                   | `7cdf82498b4fbc5c9d3c6dfd9d56afaa305851c69b28d60c1e8246a033f46d43` |
| Architecture decision freeze                    | clean-slate `dist.tar.gz`      | `dist/architecture-decision-freeze-2026-10-08/MANIFEST.sha256`        | `59bf47f203f250b5a2f301eacfe81a3c9dc8d7f2d08c2b077fda6a76a0b1da8a` |
| Freeze v9 (252 frozen files)                    | clean-slate `dist.tar.gz`      | `dist/freeze-2026-10-08/FREEZE_MANIFEST-v9.sha256`                    | `c29bd4332802bf52937ccdaac47ba7345bc6a1853670b729221a007bf9e5ca6e` |
| Freeze v9 commit record                         | clean-slate `dist.tar.gz`      | `dist/freeze-2026-10-08/EVIDENCE-v9-commit.sha256`                    | `784a1bf6784cadfc6c0c3164706eab73af2d21bc7d1844eb2bc7b2172346fa82` |
| Certificate v4 review                           | clean-slate `dist.tar.gz`      | `dist/independent-review-certificate-v4-2026-10-08/MANIFEST.sha256`   | `d6c1619c1ea0d3414c5609ee34cc5520d8c89740b52b1c54115b73372784eb85` |
| Certificate v4 landing and errata               | clean-slate `dist.tar.gz`      | `dist/landing-2026-10-08/EVIDENCE-r3.sha256`                          | `0a00c87e440f0efb96d7d5ba9cd592f2065a13ec461def2eeb1e42b0d14ec76e` |
| Fresh Base Sepolia preflight r2                 | clean-slate `dist.tar.gz`      | `dist/fresh-deploy-preflight-2026-10-10-r2/EVIDENCE.sha256`           | `9997c01666ae53d1f3811a74d3a1624069a38232b619375471a160f7b17f2ba6` |
| 1b7419bca deployment and acceptance (abandoned) | clean-slate `dist.tar.gz`      | `dist/deploy-1b7419bca-2026-10-10/EVIDENCE-post-acceptance.sha256`    | `0f5c75e016ee87b5acd43d1fb2cc21298c48608bc23fa7eb48a6275bb32fb6d0` |
| Retirement of the 2026-10-02 deployment         | clean-slate `dist.tar.gz`      | `dist/retire-2026-10-02-deployment/EVIDENCE-post-execution.sha256`    | `7ef08b92e7d4a8024d2a3631df2f69570ebfcbd4d63413ac858a0f18876d9310` |
| Launch candidate plan review                    | post-clean-slate `dist.tar.gz` | `dist/independent-review-launch-candidate-2026-10-11/MANIFEST.sha256` | `6dfae1498f63077da0923ef04407148c38fb569d6b3021745819219a6dfdbaa5` |
| B0 design review                                | post-clean-slate `dist.tar.gz` | `dist/independent-review-b0-2026-10-11/MANIFEST.sha256`               | `71de1eb573020ab674bbd30aaac3d89bf0f7dea46472583c00ef59fdd1ae7ac1` |
| B0 design review r2                             | post-clean-slate `dist.tar.gz` | `dist/independent-review-b0-2026-10-11/r2/MANIFEST.sha256`            | `6c9ffcee957885c20881eae03b9427b51bafa8d6a83073079554f24caf691c6d` |
| External pre-review package (B0)                | post-clean-slate `dist.tar.gz` | `dist/external-prereview-b0-2026-10-11.tar.gz`                        | `850d34d7bfe4a58df9c898986f44c9fef72b4053a63c526a21648e8ffc33218f` |
| Freeze run of the launch candidate (`1a5e9df00`) | 2026-10-12-freeze `dist.tar.gz` | `dist/freeze-2026-10-12/EVIDENCE.sha256`                              | `9290496745124977e01669ae90e7b78b64e618631a7478861dbda2e12d0bf4f2` |
| Certificate v5                                  | 2026-10-12-freeze `dist.tar.gz` | `dist/freeze-2026-10-12/certificate/MANIFEST.sha256`                  | `5726389a84ea2348d3801328914e2cbf85354314bde83466cbce9d078f79f674` |
| Freeze delta 1 (`56527403e`)                    | 2026-10-12-certificate-v5-review `dist.tar.gz` | `dist/freeze-2026-10-12-delta-1/EVIDENCE.sha256`        | `476b63d8234af1a1a2b251e54d83b69b1a5e54e5d1c3cd4473fdb91cf4aa773c` |
| Certificate v5 review package                   | 2026-10-12-certificate-v5-review `dist.tar.gz` | `dist/certificate-v5-review-2026-10-12.tar.gz`          | `267e4de506e2e116dfbff1f884d9d2e840e2016199d791d46f50779ad2ef7c4b` |
| Freeze delta 2 (`fcbb2ad61`) | 2026-10-14-audit-delivery `dist.tar.gz` | `dist/freeze-2026-10-12-delta-2/EVIDENCE.sha256` | `d9bde3251031555d3d9cae02bd8a62e42599aabcc261b09baa8ed5aed8458fbf` |
| External audit delivery (launch candidate) | 2026-10-14-audit-delivery `dist.tar.gz` | `dist/external-audit-delivery-2026-10-14.tar.gz` | `774a0d0027b8da3021321817e8bd63d20733d2ac730c0959f3d05363108fc7d4` |
| Base mainnet certificate inputs | 2026-10-14-mainnet-certificate-inputs `dist.tar.gz` | `dist/mainnet-certificate-inputs-2026-10-14/EVIDENCE.sha256` | `e6d56207415da3f1a8e1a8de765e742b89ca5bf6dba541f305b95444a82b272f` |
| Freeze delta 3 (`39da7a67a`) | 2026-10-14-audit-addendum-1 `dist.tar.gz` | `dist/freeze-2026-10-12-delta-3/EVIDENCE.sha256` | `eeb7f844d40cc442c2c8b453d09c7c9375881baecfbb5a1eb326137e2d84e8c7` |
| External audit addendum 1 (not sent; superseded by revision 2) | 2026-10-14-audit-addendum-1 `dist.tar.gz` | `dist/external-audit-addendum-1-2026-10-14.tar.gz` | `751a948a6bac4ef94b57db4c580a59133da5fc018ddc76afeed74ea97179a376` |
| Denim check before the activation (Base Sepolia) | 2026-10-14-denim-baseline `dist.tar.gz` | `dist/denim-activation-check-2026-10-14/EVIDENCE.sha256` | `70e6104edb70834a255d0d38de4e6039c162a70d29ba4a45e6f24bed436e7c77` |
| Freeze delta 4 (`55eca2cee`) | 2026-10-15-audit-addendum-1-r2 `dist.tar.gz` | `dist/freeze-2026-10-12-delta-4/EVIDENCE.sha256` | `c6f79d74b348483418273f12186328faf76f554aaa8ebdbd54c9c102594d4bb5` |
| Independent reviews of addendum 1 (three rounds) | 2026-10-15-audit-addendum-1-r2 `dist.tar.gz` | `dist/addendum-1-reviews-2026-10-14/MANIFEST.sha256` | `8ac9e2fbc542846d04cdab403d654b1bb7eda03ecdc7c240834e515d614f735d` |
| External audit addendum 1, revision 2 | 2026-10-15-audit-addendum-1-r2 `dist.tar.gz` | `dist/external-audit-addendum-1-r2-2026-10-15.tar.gz` | `1d277ad0c3322fa2c68c7edc104fbb7646bef96db5a6503b8f2769da02f1d1b6` |
| Independent reviews of the operator tools (four rounds) | 2026-10-15-ops-tools-reviews `dist.tar.gz` | `dist/ops-tools-reviews-2026-10-15/MANIFEST.sha256` | `be0da2be0a8675a5551ba0633503c3148793a74db17a07914b30142ddf8c7f05` |
| Certificate v5 review, as sent | 2026-10-15-certificate-v5-review-send `dist.tar.gz` | `dist/certificate-v5-review-send-2026-10-15.tar.gz` | `c2541c0ed81990ae5ff5bbc9e98275230cd82fa83ed84f6a26b39251e928c7a3` |
| Certificate v5 independent review (ACCEPT) | 2026-10-15-certificate-v5-independent-review `dist.tar.gz` | `dist/independent-review-certificate-v5-2026-10-15/MANIFEST.sha256` | `2a7b8591b72147b1a45e8769e79b8bc5cc1cef758ee3e66f10d99d3c90266441` |
| Freeze delta 5 (`78276b1bf`) | 2026-10-15-audit-addendum-2 `dist.tar.gz` | `dist/freeze-2026-10-12-delta-5/EVIDENCE.sha256` | `280da78a0d8bbb31a14f6aa6ca932cab058357995a5e4d11adbc7682511f32d6` |
| External audit addendum 2 | 2026-10-15-audit-addendum-2 `dist.tar.gz` | `dist/external-audit-addendum-2-2026-10-15.tar.gz` | `814574e260ee60de4bc1618554c6116b5e77e2e1755bbc55ae5e960533adb29c` |
| Independent incremental review of addenda 1 r2 and 2 (RECOMMEND_ACCEPT) | 2026-10-15-addenda-incremental-review `dist.tar.gz` | `dist/independent-review-addenda-1r2-2-2026-10-15/MANIFEST.sha256` | `1bb55c98a7f4b82b0b2d0bb9ec3bc3df03ce6cdaf8904e880e34166b9b2647ec` |
| Denim check after the activation (Base Sepolia) | 2026-10-22-denim-activation `dist.tar.gz` | `dist/denim-activation-check-20261022T044603Z/EVIDENCE.sha256` | `09c18d4bfdad7f908d7b7450db63316bf18c91d3ff1a37405c396025d133c20e` |
| Base Sepolia deployment, day 0 | 2026-10-22-base-sepolia-day0 `dist.tar.gz` | `dist/base-sepolia-deployment-2026-10-22/EVIDENCE.sha256` | `46cedfb8966a4d6124e35fa69564e77e96a2d7c4c99b4accece271dd5f6edae8` |

Certificate v5 reproduces with `python3 script/certificate/certify.py <new directory>` on a checkout of `1a5e9df00`
(`docs/audit/first-callback-gas-certificate-2026-10-07.md`, section 8). Certificate v4 reproduces from these archives
with `python3 script/certificate/reproduce_first_callback_v4.py` on a
checkout of commit `4a5762aa3`, the last one with the v4 contracts (see the certificate's section 8).

## Deleted GitHub releases and tags

Deleted on 2026-10-11 (launch candidate §4, item 6). The assets are members of the clean-slate `dist.tar.gz`.

| Tag                             | Commit                                     | Asset                                                               | SHA-256                                                            |
| ------------------------------- | ------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `base-sepolia-v16-20261002`     | `5efbb07cd991b61b8074be7d1a3803b5dba46392` | `dist/ssot-release-chain-84532-47577983-0x7e7c13d4.tar.gz`          | `b04832d239610b7fa6eedfecffea91ae473684d4e6358e8c0fb70563080e8499` |
| `v1.6.0-base-sepolia-1b7419bca` | `1b7419bca85c3f1397f42da489be5d53b7ef282a` | `dist/ssot-release-v1.6.0-base-sepolia-1b7419bca-0x7b7764be.tar.gz` | `e3432dcbea16a0bb2dce10a6097f82f72c882f46c632c8a8eb08ab76e8763016` |
| `v1.6.0-base-sepolia-3e36a4bfc` | `3e36a4bfc390a2a3ab0051e17f74903149914a8c` | `dist/ssot-release-v1.6.0-base-sepolia-3e36a4bfc-0x7b7764be.tar.gz` | `9744d9284f9f8df755c102577c6892b08a60719fb6066e34324844aa60502db8` |

The commits remain in the repository history and in the bundle. The 16 deleted local branches and the stash are in
the bundle as well. So is `k0-4/config-drift-alerts` (head `15761dbc8d10f029d1c45ec6c8871709bd4d9724`, one commit, not in
`master`), deleted locally and on GitHub on 2026-10-14 after A11 rebuilt the monitor on `master`.

## Freeze procedure

These rules govern the launch candidate's freeze, certificate v5 and every later freeze (freeze sign-off FZ-9,
review S-11, fix review 3 W-1(3)).

1. A freeze names a commit, its tree, a manifest of every frozen file with its SHA-256, the toolchain in
   `deps.lock`, and each gate run (CI run IDs, local logs) with the counts it reported.
2. A sealed evidence directory is never changed. A correction or a rerun goes into a new directory that names the
   one it supersedes.
3. Changing a frozen file after a gate ran on it needs a freeze delta: the diff, or the copy as frozen, of each
   changed file; the new manifest; and, for every gate whose result is carried over, why the change cannot affect
   it. Results from before and after a delta are never added together.
4. A delta that changes only workflow files names, for each file, the run that executed it after the change. Local
   gates do not read workflows, so they are no evidence for such a delta.
5. Within a day of being sealed, new evidence is archived into a new dated folder under the archive root (a tarball
   with its repository prefix, a per-member manifest, and a restore check), its files are added to
   `evidence-index.sha256`, and a row is added here. The Owner then refreshes the durable copy.

`script/release/run_freeze.sh` performs rule 1 for the local gates on a clean worktree: it records the commit, its
tree and a manifest of every tracked file, checks the manifest between groups of stages, runs the regression,
nightly, tree, admission, certificate-tool and ops gates, the fork gates (the 137-case callback matrix, the void
branch with the pinned USDC, the direct wrapper) and computes the first-callback certificate on the same tree
(`script/certificate/certify.py`). It runs through `script/tools/with-ops-rpc.sh alchemy base-sepolia` and removes the
endpoint from every log it writes. The GitHub runs at the same commit are recorded next to its output.
