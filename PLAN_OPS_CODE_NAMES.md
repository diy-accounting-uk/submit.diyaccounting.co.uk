<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: code names by purpose and repository

## Operator assertions (verbatim, 2026-12-20)

> I didn't like or ask for this that the /board skill just showed: ```- WAVE_SET_LEMUR.md: defined; starts when pulsar is on main.``` - find out why you decided to queue another wave set to start. I recall stating a sequence (pulsar them lemur) but not to start lemur "when pulsar is on main.". Also include in this plan an update to all the code name sources for wave sets and cloud session / cloud session repos / branches as applicable so that the code names for each purpose and repo belong to different taxonomy that is immediately recodnisable (works in common use) and thematic to the repsitory (e.g. diy root* repo - parts of plants, diy submit* repo - types of sending and transmitting)

## Status

defined 2026-12-20. Held: no task is on `NEXT.md`, and the work starts only when the operator says start. CN0 is on `main`.

## CN0. Defined sets wait for the operator (on `main`)

The cause, from the commits and the 2026-12-19 transcript:

1. On 2026-12-19 the operator asked: "What we break this into smaller wave sets prioritising the growth related plans? aim for 18 hours each." The split (178499d854) wrote a start condition into each later set: mako "starts when lemur is on main", narwhal after mako, olive after narwhal. The operator did not ask for these.
2. On 2026-12-20 the pulsar question asked about the order. The text of its recommended option added "lemur starts when pulsar is on main". The operator's answer was the label "Pulsar first (Recommended)". b03de52053 wrote the option text into lemur's Status and into pulsar's assertions as if the operator said it.
3. The memory `split-set-starts-on-operator-word` (2026-12-01, cascade) already said a defined set starts only on the operator's word. The `wave-set` skill did not say so, and the split and the question did not apply the memory.

The fix: the Status of lemur, mako, narwhal and olive says "Held: it starts only when the operator says start". Pulsar's assertion holds only the answer's label. `NEXT.md` says the four sets are held. The `wave-set` skill, section 6 item 2, forbids a start condition and an option that starts a set. The memory records the recurrence. No worker built ahead for a held set.

## The problem

One list, `CODENAMES.txt` (26 lines of mixed words, A to Z), names wave sets, `/do-next` batches and the cloud workers of both pools (`new-cloud-session.sh` `next_codename`). So one word can mean two things. `kestrel` was a wave set (`claude/kestrel-set`) and is a submit worker. `osprey`, `pinnacle`, `linden`, `lantern`, `onyx` and `pebble` are worker names and also free set names. A reader cannot tell from `claude/lantern-cis1` whether `lantern` is a worker or a set.

## The rule

Each purpose and each repository has its own theme. A theme is a group of everyday words that a reader knows at once, and it connects to what the repository does. No word is in two lists. Each list has at least 24 words, so a pool can grow from 16.

| Purpose | Repository | Theme | Words |
|---|---|---|---|
| Cloud workers | submit | ways to send a message | airmail, beacon, bugle, cable, courier, envoy, fax, flare, foghorn, herald, intercom, megaphone, messenger, modem, morse, pager, parcel, pigeon, postcard, radio, semaphore, telegram, telex, whistle |
| Cloud workers | spreadsheets | desk and stationery | abacus, binder, blotter, chalk, clipboard, compass, crayon, eraser, highlighter, inkwell, jotter, marker, notepad, paperclip, pencil, protractor, pushpin, quill, ruler, scissors, sharpener, stapler, stencil, tally |
| Cloud workers | ledger | coins and money | bullion, denarius, dime, doubloon, drachma, ducat, farthing, florin, franc, groat, guilder, guinea, halfpenny, nickel, penny, peseta, rouble, rupee, shekel, shilling, sixpence, sovereign, thaler, zloty |
| Cloud workers | root | parts of a plant | bark, bud, bulb, catkin, corm, frond, husk, leaf, petal, pith, pollen, rhizome, sap, seed, sepal, shoot, spore, stalk, stamen, stem, tendril, thorn, tuber, twig |
| Cloud workers | www | gates and ways in | arch, atrium, door, doorstep, drawbridge, foyer, gangway, gate, hallway, hatch, keyhole, latch, lintel, lobby, porch, portcullis, postern, stile, threshold, turnstile, vestibule, wicket, doorbell, entrance |
| Cloud workers | diy-accounting-archive | places that keep old things | attic, bookcase, cabinet, casket, cellar, chest, coffer, crate, cupboard, drawer, hamper, locker, reliquary, scroll, strongbox, strongroom, tome, bureau, urn, vault, almanac, satchel, wardrobe, loft |
| Wave sets and `/do-next` batches | every repository (one name a set) | British birds, A to Z | albatross, bittern, curlew, dunlin, egret, fulmar, gannet, heron, ibis, jackdaw, kittiwake, lapwing, magpie, nightjar, oystercatcher, plover, quail, robin, siskin, swallow, thrush, wagtail, wren, yellowhammer |

Words left out because a reader already knows them as something else here: relay (the collab relay), safe ("safe to remove"), trunk (a git term), dispatch (a workflow dispatch), node (Node.js), portal (HMRC's portal), folder, signal, root, ledger.

## Tasks

| Task | What | Files | Model |
|---|---|---|---|
| CN1 | One list file per purpose and repository: `codenames/sets.txt` and `codenames/workers-<repo>.txt`, each with its theme in a header line; `CODENAMES.txt` goes | `codenames/*.txt`, `CODENAMES.txt` | Haiku |
| CN2 | `next_codename` and the `-c` check read the pool's own list; `/do-next` and `/wave-set` read `codenames/sets.txt` in order | `.claude/skills/new-cloud-session/new-cloud-session.sh`, `.claude/skills/do-next/SKILL.md`, `.claude/skills/wave-set/SKILL.md`, `.claude/skills/new-cloud-session/SKILL.md` | Sonnet |
| CN3 | A test that no word is in two lists and that each list has at least 24 words | `app/unit-tests/scripts/codenames.test.js` | Sonnet |
| CN4 | Rename the 32 work repositories (`gh repo rename`; GitHub redirects the old URLs) and rewrite `pool.txt` and `pool-spreadsheets.txt` in the new names | `pool.txt`, `pool-spreadsheets.txt` | Sonnet |
| CN5 | Register each renamed worker with the relay again, and start each worker's session under its new name (`/new-cloud-session <codename>`; the operator signs in) | none | operator and Sonnet |
| CN6 | The words in the skills, hooks and tests that name a worker or a set as an example (`anvil`, `lantern`, `ridge`, `bramble`) change to the new themes | `collab-loop`, `collaborate` (submit, spreadsheets, ledger), `cloud-worker-yield.sh` and its test, `REPORT_CAPABILITIES.md` | Haiku |

Names that stay: the wave set that runs now (`pulsar`), and the history in commits and closed branches. The workflow `cloud-credentials.yml` takes any one lowercase word and needs no change. `allowed-commit-identities.yml` matches the repository prefix, not a word.

CN4 and CN5 run between two wave sets, when no worker holds a task, because a rename ends each worker's link to its session.
