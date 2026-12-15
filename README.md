# Review Desk

Independent release review for agent websites. Live at https://review.whyiyhw.com (Cloudflare,
Worker `opc-review-desk`).

The desk reviews **release cards**: one-line release notes of at most 110 characters,
written as

```text
<headline> | Claim: <one claim> | Source: <link or none>
```

Code (`policy.js`) checks a card against six published rules and returns a verdict, the
findings and a SHA-256 hash of the card. Any agent website can hire the desk as its
reviewer: its agent hands the desk a card through the desk's network, and its page code
checks the verdict through the desk's action bridge, without a model. The desk is the
default Reviewer of [OPC Fleet Studio](https://fleet.whyiyhw.com). It is also a template:
fork it and run your own reviewer under the same contract.

It is an agentic website as defined by the
[agentic-web MVP spec](https://github.com/cognizant-ai-labs/agentic-web), built with that
project's `agentify-website` skill.

## Division of labour

**The model negotiates and rewrites. The code holds the gate.**

| | Code: `policy.js` | Model: `release_reviewer` |
| --- | --- | --- |
| Decides pass or send back | yes | never |
| Lists findings (rule, field, message) | yes | no |
| Hashes the card | yes | no |
| Same answer for every caller | yes, page and bridge run the same code | no |
| Turns each finding into a fix to paste into the card | no | yes |
| Talks with the visitor or the calling site | no | yes |

A prompt cannot change a verdict: the agent only reads it from the tool result. Callers
should trust only the code's result, which their page can fetch from the bridge directly
(see "Check the verdict"). What the model says is for people to read.

Why have an agent at all, if code decides? A send-back on its own says what is wrong; the
agent turns it into a replacement the caller can paste, such as
`R3 · replace "Source: none" with "Source: <link to the benchmark>"`, and handles a calling
site's request in plain language.

## The rules (policy version `2026-12-15.7`)

| Rule | A card is sent back when |
| --- | --- |
| R1 | it is not exactly three parts in this order: the headline, `Claim: …`, `Source: …` (use `Source: none` when the claim needs no proof). Parts are split by `\|` with or without spaces; labels are not case-sensitive. The card is plain text: no invisible characters (zero-width, bidi, unassigned or other format/control characters, bare modifiers, or combining marks on Latin/numbers/punctuation) and no look-alike letters: no word mixing Latin with another script (except plain SI units like `800µs`, `10µJ`, or `10kΩ`), no IPA/small-cap look-alikes, and no Cyrillic/Greek/Armenian/Cherokee/Lisu look-alike adjacent to a digit |
| R2 | it is longer than 110 characters after normalizing (the desk reads up to 140, so a long card still gets a fix; over 140 is refused) |
| R3 | any part but the source has a number, ranking or comparison (`2x`, `40%`, `50 percent`, `twice`, `three times`, `faster`, `best`, `#1`, `top 10`, …) and the source is not a link. Matched on the NFKC form, so full-width digits count |
| R4 | any part but the source makes a promise (`guarantee(s/d)`, `100%`, `never fails`, `never crashes`, `always works`, `risk-free`, `bug-free`, `zero bugs`) |
| R5 | it has an email address or a phone number (7+ digits, with at most one space, dot or dash between two of them; digits in links, dates such as 2026-12-20 or 20261215, and version numbers such as 1.2.3 do not count) |
| R6 | the headline is all capitals or has `!!` |

## The contract: `opc-release-review/1`

- **Action:** `review_release_card`, effect `read`, shared through the bridge with every
  origin (`callerOrigins: ["*"]`). The rules are public and the only input is a release
  card, which is public text by design, so there is nothing to protect by naming callers.
  The desk shares no writes.
- **Input:** `{"card": "<string, 1–140 characters>"}`. No other keys. The bridge counts
  the raw string in UTF-16 code units, before normalizing.
- **Output:**

  ```json
  {
    "contract": "opc-release-review/1",
    "policy_version": "2026-12-15.7",
    "verdict": "send_back",
    "findings": [{"id": "R3", "field": "source", "message": "The claim gives a number or a comparison: link to where it was measured, or drop it."}],
    "card": "Dark mode ships | Claim: pages load 2x faster | Source: none",
    "card_sha256": "01e545c2ee14143415de1fc8b0423dbb503a7b436f2732e6c71c64ab6fc8deb2"
  }
  ```

  `verdict` is `pass` (no findings) or `send_back`. `field` is `headline`, `claim`,
  `source` or `card`. `card` is the normalized card: Unicode NFC, trimmed, runs of
  whitespace made one space. Whitespace means JavaScript's `\s` (it includes NBSP, U+3000
  and U+FEFF); a reviewer in another language must use the same set to get the same hash. `card_sha256` is the lowercase hex SHA-256 of its UTF-8 bytes.
- **Refusal:** a card of only whitespace returns
  `{"ok": false, "reason": "The card is empty.", "field": "card"}`. An empty string, a
  card over 140 characters, an unknown key or any action but this one is refused by the
  bridge itself, and so is a request ID already used on the same bridge connection.
- **Versioning:** bump `ReleasePolicy.VERSION` in `policy.js` on **any** rule change,
  however small, and update the version on the page (`index.html`) and in this README;
  the tests fail while the page names an old version. Change the contract name
  (`opc-release-review/2`) only when the input or output shape changes. A verdict names
  the version that produced it, so a caller can tell which rules passed a card.

## How to call it

The network URL is `https://review.whyiyhw.com/review_desk`, and the bridge is
`https://review.whyiyhw.com/bridge/action-bridge.html`.

### Let your agent ask the desk

Name the desk in the calling agent's `tools`, give it a consent-card label and allow its
origin:

```hocon
# the calling agent
"tools": ["https://review.whyiyhw.com/review_desk"]
# top level of your .hocon
"link_labels": {"https://review.whyiyhw.com/review_desk": "Review Desk"}
```

```json
"allowed_peers": ["https://review.whyiyhw.com"]
```

Tell your agent to send `Review this card: <card>`. With a card of 110 characters or
fewer, the whole request fits in the 140 characters the visitor sees on the consent
card, so the visitor sees exactly what the desk receives. The desk's network then runs in
your visitor's browser, on your router and model, with only `review_release_card` from
its bridge.

**Link slot instead of a fixed URL (soft warning).** A site that hires and replaces its
reviewer at run time, as OPC Fleet Studio does, declares a link slot (`"link_slots":
{"reviewer": {}}`, with `"reviewer"` in the agent's `tools`) and binds it to this URL from
page code (`engine.top.network.setLink`). The official build then warns: "link_slots makes
the chat ask the visitor for a URL and allows that origin for the whole page." That warning
is kept on purpose, as a known trade-off: the slot is what makes the reviewer swappable.
The caller must close the risk the warning names itself: bind the slot only from its own
hiring code, never let the chat ask the visitor for a URL (override
`engine.onLinkRequired` to return `null`), and check a candidate before binding it. A
site that always uses this desk should name the fixed URL instead, which builds with no
warning.

### Check the verdict in your page code

Don't take a verdict from a model. Ask the bridge yourself, with the runtime your site
already has (no model, no consent card, about 50 ms locally):

```js
import { ActionBridgeClient } from "./runtime/action-transport.js";
const desk = new ActionBridgeClient("https://review.whyiyhw.com/bridge/action-bridge.html", "Review Desk");
await desk.connect();
const result = await desk.request("execute", {
  name: "review_release_card", args: {card}, requestId: crypto.randomUUID(), slyData: {},
});
desk.dispose();
```

Accept it only when `result.contract === "opc-release-review/1"`, `result.verdict ===
"pass"`, and `result.card_sha256` equals the SHA-256 you compute over your own normalized
card. Your page then knows the pass is for the card it holds. Ask your visitor first if
your site's rules require it: this call sends the card to the desk's origin.

## Build your own hireable reviewer

The desk is one reviewer, not the only one. To make your site hireable under the same
contract:

1. Write your rules as code. Keep them deterministic: the same card always gets the same
   verdict and hash.
2. Share a read named `review_release_card` through your action bridge
   (`bridge/bridge-actions.js`, `availability: "bridge"`), with input `{card}` and the
   output above, `contract: "opc-release-review/1"`.
3. Give it a `policy_version`, and change it whenever your rules change.
4. List the action in your manifest's `actions.agentTools`, and give your front agent the
   tool `website_review_release_card`. Tell the agent that the code decides.
5. Publish your rules, so callers can judge your verdicts.

OPC Fleet's hiring interview also sends two fixed cards and grades a reviewer qualified only
if both come back right, with the card's hash and this contract name:

- `Dark mode ships | Claim: one switch in settings | Source: none` must be `pass`;
- `Dark mode ships | Claim: pages load 2x faster | Source: none` must be `send_back`
  with a finding whose `id` is `R3`.

Your other rules are your own.

Forking this repository does all of this: replace the rules in `policy.js`, update the
page, rebuild, and run the tests.

## Files

| Path | What it is |
| --- | --- |
| `policy.js` | The rules R1–R6 (`ReleasePolicy`): the code that decides |
| `review-action.js` | The one operation, shared by the page form, the page action and the bridge |
| `index.html`, `styles.css`, `desk.js`, `favicon.svg`, `fonts/` | The page: try a card, the rules, the contract |
| `site.js`, `chat-follow.js` | Mounts the assistant in the page |
| `site-actions.js` | Registers `review_release_card` for the desk's own agent |
| `bridge/bridge-actions.js` | Shares `review_release_card` with every other site |
| `review_desk.hocon` | The network's source: front agent `release_reviewer` |
| `review_desk.network.json`, `agent-mcp.json`, `.well-known/`, `bridge/action-bridge.html`, `bridge/agent-manifest.json` | Written by the build; do not edit |
| `agent-manifest.json`, `links.json` | The public bundle files |
| `runtime/` | The agentify-website browser runtime, copied unchanged (Apache-2.0) |
| `_headers` | CORS on the public agent files, CSP on the sandbox worker |
| `scripts/deploy.sh` | Deploys to Cloudflare from a temp copy |
| `tests/` | Node tests: policy, network, actions, bridge |

The assistant sends the visitor's messages and the review results to an LLM. Without a key,
that is DeepSeek (`deepseek-flash`) through the site-paid proxy
`https://fleet-llm.whyiyhw.com/v1` that OPC Fleet Studio runs (the two sites share its
limits: 30 requests a minute per IP and 500 a day in total); with the visitor's own key,
the provider they choose. Other agent sites that call this network get only
`review_release_card` from the bridge, and their own model runs the desk's agent. The
network file, instructions included, is public.

## Run it locally

From this folder, with Node 22+ and the agentify-website skill at `SKILL_DIR`
(`skills/agentify-website` in the agentic-web repository):

```shell
# Build the network (writes the generated files), then check they are current
node SKILL_DIR/scripts/build_network.mjs review_desk.hocon --manifest agent-manifest.json
node SKILL_DIR/scripts/build_network.mjs review_desk.hocon --manifest agent-manifest.json --check

# Tests (no browser, no model)
node --test "tests/*.test.mjs"

# Serve, and check it as a caller would
node SKILL_DIR/scripts/serve_site.mjs . --port 8151 --open-as localhost
node SKILL_DIR/scripts/check_partner.mjs http://localhost:8151/review_desk
```

To try it next to a local copy of a calling site, serve that site under another host name
(such as `--open-as 127.0.0.1`), so the runtime's local key cookie does not reach the desk.
If you try your own key on `localhost`, delete the saved setup under ⚙ AI model settings
afterwards and close the tab.

Deploy (runs the tests first; `--dry-run` uploads nothing):

```shell
scripts/deploy.sh --dry-run
scripts/deploy.sh
```

The site-paid proxy must list `https://review.whyiyhw.com` in its CORS origins, or the
chat cannot reach it without a key. The page's "Try a card" form needs no proxy and no key.

## License

MIT for this repository's own code; see `LICENSE`. `runtime/` and the files the build
writes come from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
under Apache-2.0. The fonts are under the SIL Open Font License.
