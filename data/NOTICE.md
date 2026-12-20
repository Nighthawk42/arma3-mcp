# Data licensing

The code in this repository is MIT (see `../LICENSE`). **The data in this
directory is not**, and cannot be relicensed by us — we do not hold the rights
to it. This file records what applies to each source, and why the repository is
laid out the way it is.

## `corpus.json` — Bohemia Interactive Community Wiki

Derived from <https://community.bistudio.com> via the MediaWiki API.

The wiki declares no licence through the API (`rightsinfo` is empty), so the
governing text is its own disclaimer at
[Meta:General disclaimer](https://community.bistudio.com/wiki/Meta:General_disclaimer):

> Content stored on this site contains information that is the protected
> Intellectual Property of Bohemia Interactive and other users. Your usage of
> any content stored, distributed, documented, or referenced through this site
> may only be for your **personal, non-commercial entertainment use only**. You
> may integrate content from this site in whole or in part into works you create
> or derive, **as long as your content and any derived or included works remain
> licensed non-commercial**.

Two consequences:

1. Including this corpus is **explicitly permitted** — the disclaimer allows
   integration into derived works.
2. Those derived works **must remain non-commercial**. MIT permits commercial
   use without restriction, so the corpus cannot be MIT. That is why licensing
   here is split by component rather than applied to the whole repository.

Every tool response links back to its source wiki page.

## `classnames/` — shared classname list

A reference list of config classes for Arma 3, its creator DLC, CUP, RHS and
CBA: each class's name, parent, numeric scope and in-game display name. Lists
like this are common in the Arma community, and the repository owner chose to
include one so scripts can refer to these classes.

It contains no models, descriptions or other config values. The names and the
content they refer to belong to Bohemia Interactive and the respective mod
teams. Nothing here grants any right to them, and this is not covered by the
MIT licence. No mod team has endorsed it.

## Full class scan — **not distributed**

`classes.json`, `classes-curated.json.gz` and `classes-dump.json` are produced
by `npm run scan` and `npm run dump` from an Arma installation on the machine running it. **They are deliberately not
committed and not published**, because the mods they are derived from carry
licences that do not permit us to redistribute derived data:

| Source | Licence | Redistribution of derived data |
| --- | --- | --- |
| Arma base game data | Arma Public License family — non-commercial, Arma-only | restricted |
| RHS (AFRF/GREF/SAF/USAF) | **CC BY-NC-ND 3.0** | **No Derivatives — prohibited** |
| CUP | CUP-L v1.0 | restricted |
| CBA_A3 | GPL | copyleft |
| ACE3 | GPL | copyleft |
| Zeus Enhanced | GPLv3 | copyleft |

RHS is the decisive one. The full scan is a transformation of their
material, and it carries thousands of their authored `displayName` strings —
"T-72B (obr. 1984g.)" and so on. Bare identifiers might be defensible as
uncopyrightable facts; several thousand authored display strings are not.
NoDerivatives leaves no room for shipping that. `classnames/` is a limited
exception made by the repository owner, not a change to this reading.

Scanning your own installation for your own use is a different thing entirely,
and is what the tooling is built for:

```bash
npm run scan -- "C:/Program Files (x86)/Steam/steamapps/common/Arma 3"
npm run index
```

Until you do, the class tools use `classnames/`.

## Summary

| Component | Licence |
| --- | --- |
| `src/`, `scripts/`, `tests/` | MIT |
| `data/corpus.json` | Bohemia Interactive wiki terms — non-commercial, attributed |
| `data/classnames/` | see above; not MIT |
| `data/classes*.json` | not distributed; generated locally from your own install |
