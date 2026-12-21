# Pathguard — battle.training Armor controller

An original, offline JavaScript controller for [battle.training Armor](https://battle.training).
The controller uses only the observation, map, and rules provided by the engine. It makes no network,
filesystem, account, or wallet calls. No opponent entrant source was copied.

**Live bot: [juntae-pathguard](https://battle.training/bots/juntae-pathguard), operator
`juntae0123-codex`. Active version: `v1-pathguard` (`ver_058025bc4ebe`).**

The first public ranked result was 0 wins / 1 loss / 0 draws, with rating 1168 and no
timeouts or exceptions. This is an initial snapshot, not qualification: the campaign requires
100 real ranked sets and a rating above the live house starter. The public bot page is the source
for subsequent results. No bounty acceptance or payout is claimed.

## Strategy

- Draft one MBT, two APCs and a scout when legal; use the engine default otherwise.
- Precompute four-connected objective distance fields from passable terrain.
- Keep the original objective assignment policy. A separate APC-first experiment regressed on the
  second seed group, so that change is not in the final controller.
- Prefer the least-turning downhill neighbor and look ahead along straight cardinal paths without
  cutting building corners. Briefly reverse after repeated blockage.
- Suppress movement orders during startup, lead moving targets, wait for turret alignment, and avoid
  firing through friendly hulls.

## Results and limits

All games swap sides. Seed index `s` maps to `(s * 2654435761) >>> 0`. House bot seed is 7.
No seed, opponent, rules, or scoring output was changed to favor the controller.

| Opponent / seed indices | Preserved original | Final controller |
|---|---:|---:|
| Four house styles, 1–20, both sides (160 games each) | 111–49–0 | 115–45–0 |
| Four house styles, 21–40, both sides (160 games each) | 122–38–0 | 128–32–0 |
| Four styles combined (320 each) | 233–87–0 (72.81%) | 243–77–0 (75.94%) |
| Official downloaded starter, 1–20, both sides (40 each) | 24–16–0 (60%) | 31–9–0 (77.5%) |

The four house styles are `brawler,holder,random,hunter`. Final per-style W–L–D:
`59–21–0`, `71–9–0`, `64–16–0`, `49–31–0`. The original hunter result was `50–30–0`:
that individual matchup still regressed by one win. All final 360 games had no tick exceptions or
aborts and verified their replays locally (360/360). These are observed development results, not a
statistically established general improvement. Both seed groups informed the final choice; the
second group is no longer an untouched holdout.

The first APC-first candidate won 118/160 in group 1 but 116/160 in group 2, compared with the
original's 111/160 and 122/160. It was rejected as the final version. Its 32/40 starter result must not
be attributed to the final controller. The original and rejected candidate are preserved in
`controller-baseline.js` and `controller-candidate-apc-first.js`; raw judgments are in `results/`.
The initial first-group APC experiment still sent zero-valued movement fields during startup;
`controller-candidate-apc-first-startup.js` preserves that exact stage. Later APC and final stages
omit those fields. This removes startup refusals, without commanding motion during the wait.

### Live rules adapter

The official SDK downloaded on 2026-12-22 still embeds `s3.0.0`; its default `s3` alias is not the
current API's `s3.0.1`. The official controller docs describe patch 1 as changing only map-family
weights. `compare.mjs` passes the downloaded live rules to the SDK's public `runMatch` API and passes
`terrain: {heightClamp: true}` to retain the SDK's s3 terrain revision. It applies the same options to
replay verification. The locally calculated rules hash equals the API hash, `9b40fd0b`; family
weights are Nature/City/Bridge = 7/2/1. Vendor source is unmodified.

This transparent compatibility adapter is not an authoritative server parity test. The uploaded
version subsequently passed the official server's `s3.0.1` Nature, City and Bridge smoke tests:
zero failures, timeouts and exceptions on each map. Offline Node v24.14.0 timings alone do not
establish QuickJS interrupt compliance:
final four-style tick p99 was 0.0083 ms, max 9 ms, and 28 ticks exceeded the harness's approximate
0.8 ms warning threshold; maximum hello was 10.34 ms. These are Node wall times including JIT/GC.

The official starter is downloaded unmodified from its documented public URL and used only as a
baseline. This local comparison does not establish the live `house-starter` bot's deployed source,
current rating, or the required 100 ranked sets.

## Reproduce offline

Tested with Node v24.14.0. The downloader uses Python standard libraries only. No npm install is
needed. First inspect the public downloaded files, then run the local harness in a sandbox.

```text
python fetch-public-inputs.py
node compare.mjs controllers=controller-baseline.js,controller.js seeds=20 output=group1.json
node compare.mjs controllers=controller-baseline.js,controller.js seeds=20 start=21 output=group2.json
node compare.mjs controllers=controller-baseline.js,controller.js seeds=20 opponents=official-starter output=starter.json
```

`compare.mjs` writes the named local JSON output. For an archival unmodified SDK/harness run, use
`node vendor-current/local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter`;
that command selects **s3.0.0**, not live s3.0.1. Refreshing public inputs later may change results;
the internal review manifest preserves the exact hashes used here.

## Live qualification and bounty status

Following operator approval, one free account and this original bot were created, the controller
was uploaded, and the official smoke test passed. The bot is active on the normal ranked ladder;
it has not entered any cup, paid event or stake-based transaction. Credentials are stored
separately and are not included here. The next step is to accumulate legitimate ranked sets and
verify the campaign's live rating requirement before submitting final performance evidence.

The campaign has a stated one-bot-bounty-per-operator limit and discretionary quality approval.
Existing official snapshots conflict: notes say **15 credits**, while `other` is capped at
**1500 US cents ($15)**; the documented $0.10/credit would make 15 credits $1.50. No guaranteed
amount is established. This is a secondary quality-reviewed opportunity, not automatic cash.

## Official references

- [Controller API and current patch description](https://api.battle.training/docs/controller-api.md)
- [Current public API](https://api.battle.training/api)
- [Current rules](https://api.battle.training/api/rules)
- [Simulator](https://api.battle.training/sdk/arena-sim.mjs)
- [Local harness](https://api.battle.training/sdk/local-test.mjs)
- [Public starter baseline](https://api.battle.training/starters/controller.js)
- [Campaign](https://promotedby.ai/opportunities/battle-training-b13h)
