# Reels tools

Scripts that make the Instagram Reels for @mech.dost: AI pictures and clips (Higgsfield), Hindi voices (Sarvam), real
screens of mechdost.com, words, music and the final 1080 × 1920 video. They are not part of the website build.

## Keys

This repository is **public**. Copy `.env.example` to `.env.reels` in this folder and fill it in. Git ignores
`.env.reels` (`.env.*` in the root `.gitignore`) and the pre-commit hook refuses it. Each key goes only to its own
service and the scripts never print it.

## Where the files live

Pictures, clips, music and finished videos stay outside git, in `~/Downloads/mechdost/new-reels/source/ads` (set
`REELS_DIR` for another folder). Finished Reels go to `~/Downloads/mechdost/final` with a cover and a caption file.

## Steps

| Step                                           | Command                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| Four pictures of one story                     | `bash stills.sh <ad> "<opening scene>" "<keep>" "<b>" "<c>" "<d>"`  |
| Picture to a 5 s clip                          | `bash clip.sh <ad> <a, b or d> "<movement>"`                        |
| Real website steps (cart only, never an order) | `node record-site.cjs <ad> "<search>" "<product name>" <slug>`      |
| Hindi voices from `<ad>/script.json`           | `python3 tts.py all <ad>`                                           |
| Talking clips (lip sync) from the voices       | `python3 lipsync.py <ad>`                                           |
| Words, music and timing                        | add an entry to `config.js`                                         |
| Unpack the clips, then render                  | `bash unpack.sh <ad>`, then `AD=<ad> node make.cjs video <out.mp4>` |
| Cover, sound and picture checks                | `bash check.sh <ad> <final name> <L> <scratch folder>`              |

`hf.py` asks for the price before every paid request and stops at `CAP`, the owner's total limit (`spend.json` in the
media folder is the ledger). A picture or clip that exists is not paid for again unless you pass `--again`. Sarvam has no
limit here: it costs about ₹3 per 1,000 characters from the account's own credit.

If a download is cut off, `python3 hf.py fetch <name> <request id>` gets a paid result again without paying twice. For
talking Reels, `python3 mouth.py <ad>` shows when the mouth speaks; put those seconds in `fit` in `config.js`.

## Rules

- Show only products that are in stock with a price on mechdost.com, and record the site again when a price changes.
- Zoom into cars, doors, glass, mirrors and hands in every AI clip before handing a video over.
- Turn on Instagram's AI label. Claim rules: `docs/research/instagram-marketing-2026-12.md`.
- Music and voices need a licence that allows business use; keep a copy of it with the music.
