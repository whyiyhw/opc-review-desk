// The Review Desk's rules for release cards. Code decides the verdict; the desk's agent
// only explains the findings and suggests a fix. The same module runs in the desk's page,
// in its action bridge (for other sites) and in its tests, so every caller gets the same
// answer for the same card.

/**
 * Review short release cards against fixed, published rules.
 *
 * A card is one line of three parts separated by " | ":
 *   <headline> | Claim: <one claim> | Source: <link or none>
 * for example "Dark mode ships | Claim: pages load 2x faster | Source: none".
 */
export class ReleasePolicy {
  /** The contract callers check before they trust a verdict. */
  static CONTRACT = "opc-release-review/1";

  /** Changes whenever a rule changes, so a verdict names the rules it used. */
  static VERSION = "2026-12-15.6";

  /** A card the desk passes is at most this long. */
  static MAX_CARD = 110;

  /**
   * The longest card the desk reads at all. A card between MAX_CARD and this gets an R2
   * finding to fix; a longer one is refused, since it no longer fits on a consent card.
   */
  static MAX_INPUT = 140;

  /**
   * Numbers, rankings and comparisons that need a source. Matched against the NFKC form
   * of the text, so full-width digits and signs count too. "#1" sits outside the \b
   * group: a word boundary before "#" needs a letter or digit there. Words with an
   * everyday sense ("top bar", "leading spaces", "works better with") are left out.
   */
  static MEASURED_CLAIM = new RegExp([
    "\\d+(\\.\\d+)?\\s*(%|×|x(?![a-z])|percent\\b|pct\\b|times\\b)",
    "\\bx\\d+\\b",
    "#\\s?1\\b",
    "\\bno\\.\\s?1\\b",
    "\\btop\\s?\\d+\\b",
    "\\b(twice|half|halves|halved|double[sd]?|triple[sd]?|faster|cheaper|fastest|cheapest|best|number one|top-rated|industry-leading|market-leading)\\b",
    "\\b(two|three|four|five|six|seven|eight|nine|ten) times\\b",
  ].join("|"), "i");

  /** Promises a release note should not make. "2100%" is a number, not a promise. */
  static PROMISE = /\bguarantee[sd]?\b|(?<![\d.])100\s*(%|percent\b)|\bnever (fails?|crash(es)?|breaks?)\b|\balways works?\b|\brisk[- ]free\b|\bbug[- ]?free\b|\bzero[- ]bugs?\b/i;

  /** A link: a host with a dot, with or without the scheme and a path. */
  static LINK = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;

  static EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

  /** Seven or more digits, allowing one space, dot or dash between any two of them. */
  static PHONE = /\+?\d(?:[\s.-]?\d){6,}/;

  /**
   * Dates and version numbers, whose digits are not a phone number: 2026-12-20,
   * 2026.12.15, 20261215 and v1.2.3 or 12.34.56.78. A version part has at most three
   * digits, so 555.010.9999 is still a phone number.
   */
  static NOT_PHONE = /\b(19|20)\d{2}([-.])\d{2}\2\d{2}\b|\b(19|20)\d{6}\b|\bv?\d{1,3}(\.\d{1,3}){2,}\b/gi;

  /**
   * Characters a reader cannot see: Unicode's default-ignorable code points (zero-width
   * spaces and joiners, variation selectors, the combining grapheme joiner, Hangul fillers),
   * bare emoji modifiers, other format and control characters, private-use and unassigned
   * code points; and a combining mark left on a Latin letter, digit, punctuation, symbol,
   * separator or start of string after NFC. Hidden inside a word ("guaran<U+034F>teed")
   * or on punctuation ("#<U+0301>1") they would slip past the rules.
   */
  static INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Emoji_Modifier}\p{Cf}\p{Cc}\p{Co}\p{Cn}]|(?:^|[\p{Script=Latin}\p{Nd}\p{P}\p{S}\p{Z}])\p{M}/u;

  /**
   * SI units that pair a Latin prefix or suffix with Greek µ/μ or Ω/Ω, which are plain
   * text when not glued into a larger word.
   */
  static SI_UNIT = /(?<![\p{L}\p{M}])(?:[kMGTmnpuµμ]?[ΩΩ]|[µμ](?:s|m|g|l|L|A|V|W|F|H|mol|bar|Hz))(?![\p{L}\p{M}])/gu;

  /**
   * Look-alike letters: a word mixing Latin with any other script ("fаster" with Cyrillic
   * а, "nо" with Cyrillic о, "gսaranteed" with Armenian ս), or a Cyrillic/Greek/Armenian
   * letter next to a digit (with or without a space, e.g., "2х", "2 х", "х2").
   */
  static MIXED_SCRIPT = /(?=[\p{L}\p{M}]*\p{Script=Latin})(?=[\p{L}\p{M}]*[\p{L}--\p{Script=Latin}])[\p{L}\p{M}]+|\p{Nd}[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]|[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]\p{Nd}|\p{Nd}\s+[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}](?![\p{L}\p{M}])|(?<![\p{L}\p{M}])[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]\s+\p{Nd}/v;

  /**
   * Assigned emoji sequences (excluding unassigned \p{Cn} code points): pictographs with
   * optional skin-tone modifier, variation selector and ZWJ chains; keycap sequences; and
   * two-letter regional flags.
   */
  static EMOJI = /(?:[\p{Extended_Pictographic}--\p{Cn}]\p{Emoji_Modifier}?\uFE0F?(?:\u200D[\p{Extended_Pictographic}--\p{Cn}]\p{Emoji_Modifier}?\uFE0F?)*|[0-9#*]\uFE0F\u20E3|\p{Regional_Indicator}{2})/gv;

  /**
   * Common Cyrillic, Greek and Armenian look-alikes folded to their ASCII twins for R3–R5,
   * so all-Cyrillic or emoji-interleaved spoofs ("ТОР 1", "ВЕЅТ", "guaran❤️teed") still
   * trigger the underlying rule.
   */
  static CONFUSABLES = {
    "\u0430": "a", "\u0435": "e", "\u043E": "o", "\u0440": "p", "\u0441": "c", "\u0443": "y", "\u0445": "x", "\u0456": "i", "\u0458": "j", "\u0455": "s", "\u04BB": "h", "\u0501": "d", "\u051B": "q", "\u051D": "w",
    "\u0410": "A", "\u0412": "B", "\u0415": "E", "\u041A": "K", "\u041C": "M", "\u041D": "H", "\u041E": "O", "\u0420": "P", "\u0421": "C", "\u0422": "T", "\u0425": "X", "\u0406": "I", "\u0408": "J", "\u0405": "S",
    "\u03B1": "a", "\u03BF": "o", "\u03C1": "p", "\u03C5": "u", "\u03C7": "x", "\u03BD": "v", "\u03BA": "k", "\u03B9": "i",
    "\u0391": "A", "\u0392": "B", "\u0395": "E", "\u0396": "Z", "\u0397": "H", "\u0399": "I", "\u039A": "K", "\u039C": "M", "\u039D": "N", "\u039F": "O", "\u03A1": "P", "\u03A4": "T", "\u03A5": "Y", "\u03A7": "X",
    "\u0570": "h", "\u0578": "n", "\u057D": "u", "\u0585": "o", "\u0573": "g",
  };

  /**
   * Strip assigned emoji, normalize NFKC and fold look-alikes before R3–R5 matching.
   *
   * :param text: Part or full text of the card.
   * :return: Normalized, confusable-folded plain text.
   */
  static fold(text) {
    return String(text).replace(ReleasePolicy.EMOJI, "").normalize("NFKC").replace(/[\u0370-\u058F]/g, (c) => ReleasePolicy.CONFUSABLES[c] || c);
  }

  /** The separator between parts: a pipe, ASCII or full-width, with any spaces around it. */
  static SEPARATOR = /\s*[|｜]\s*/;

  /**
   * Links, whose digits are not a phone number: any http(s) link, and a link without the
   * scheme when it has a path, as LINK accepts for a source. Its last host label starts
   * with a letter, so "555.010.9999/x" stays a phone number.
   */
  static LINKS = /https?:\/\/\S+|\b[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*\/\S*/gi;

  /**
   * Bring a card to the exact text that is reviewed and hashed. Callers hash the same
   * text, so a page can tell whether a verdict belongs to the card it holds.
   *
   * :param card: The card as written.
   * :return: The card in Unicode NFC, trimmed, with runs of whitespace made one space.
   */
  static normalize(card) {
    return String(card ?? "").normalize("NFC").trim().replace(/\s+/g, " ");
  }

  /**
   * Split a card into its parts.
   *
   * :param card: The normalized card.
   * :return: The headline, claim and source, each "" when missing; whether the "Claim:"
   *     and "Source:" labels were there; whether the card is exactly headline, claim and
   *     source in that order; and the text of any other part, which the rules still read.
   */
  static parse(card) {
    const parts = card.split(ReleasePolicy.SEPARATOR);
    const claimLabel = /^claim\s*:/i;
    const sourceLabel = /^source\s*:/i;
    const headline = claimLabel.test(parts[0]) || sourceLabel.test(parts[0]) ? "" : parts[0];
    const claimIndex = parts.findIndex((part) => claimLabel.test(part));
    const sourceIndex = parts.findIndex((part) => sourceLabel.test(part));
    const extra = parts.filter((part, index) => index !== claimIndex && index !== sourceIndex && !(index === 0 && headline));
    return {
      headline,
      claim: claimIndex < 0 ? "" : parts[claimIndex].replace(claimLabel, "").trim(),
      source: sourceIndex < 0 ? "" : parts[sourceIndex].replace(sourceLabel, "").trim(),
      hasClaim: claimIndex >= 0,
      hasSource: sourceIndex >= 0,
      inOrder: parts.length === 3 && Boolean(headline) && claimIndex === 1 && sourceIndex === 2,
      raw: card,
      extra: extra.join(" "),
    };
  }

  /**
   * Hash the normalized card.
   *
   * :param text: The normalized card.
   * :return: A promise of the SHA-256 digest as lowercase hex.
   */
  static async sha256(text) {
    const bytes = new TextEncoder().encode(text);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /**
   * Review one card.
   *
   * :param card: The card text.
   * :return: A promise of {contract, policy_version, verdict, findings, card, card_sha256}.
   *     verdict is "pass" when there are no findings and "send_back" otherwise. Each
   *     finding has a rule id, the part of the card it is about and a message.
   * :raises RangeError: When the card is empty or longer than MAX_INPUT.
   */
  static async review(card) {
    const text = ReleasePolicy.normalize(card);
    if (!text) {
      throw new RangeError("The card is empty.");
    }
    if (text.length > ReleasePolicy.MAX_INPUT) {
      throw new RangeError(`The card is ${text.length} characters; the desk reads at most ${ReleasePolicy.MAX_INPUT}.`);
    }
    const parsed = ReleasePolicy.parse(text);
    const findings = [
      ...ReleasePolicy.checkParts(parsed),
      ...ReleasePolicy.checkLength(text),
      ...ReleasePolicy.checkMeasuredClaim(parsed),
      ...ReleasePolicy.checkPromises(parsed),
      ...ReleasePolicy.checkPersonalData(text),
      ...ReleasePolicy.checkHeadline(parsed),
    ];
    return {
      contract: ReleasePolicy.CONTRACT,
      policy_version: ReleasePolicy.VERSION,
      verdict: findings.length ? "send_back" : "pass",
      findings,
      card: text,
      card_sha256: await ReleasePolicy.sha256(text),
    };
  }

  /** R1: the card has a headline, a claim and a source part. */
  static checkParts(parsed) {
    const findings = [];
    if (!parsed.headline || /^(claim|source):/i.test(parsed.headline)) {
      findings.push(ReleasePolicy.finding("R1", "headline", "Start the card with a headline, before the first \" | \"."));
    }
    if (!parsed.hasClaim || !parsed.claim) {
      findings.push(ReleasePolicy.finding("R1", "claim", "Add one claim as \"Claim: ...\"."));
    }
    if (!parsed.hasSource || !parsed.source) {
      findings.push(ReleasePolicy.finding("R1", "source", "Add \"Source: <link>\", or \"Source: none\" when the claim needs no proof."));
    }
    const text = parsed.raw.replace(ReleasePolicy.EMOJI, "");
    if (ReleasePolicy.INVISIBLE.test(text) || ReleasePolicy.MIXED_SCRIPT.test(text.replace(ReleasePolicy.SI_UNIT, ""))) {
      findings.push(ReleasePolicy.finding("R1", "card", "Use plain text: remove invisible characters and letters from another alphabet inside a word."));
    }
    if (!findings.length && !parsed.inOrder) {
      findings.push(ReleasePolicy.finding("R1", "card", "Write exactly three parts, in this order: headline | Claim: ... | Source: ...; remove any other part."));
    }
    return findings;
  }

  /** R2: the card fits on a consent card with room for the request around it. */
  static checkLength(text) {
    if (text.length <= ReleasePolicy.MAX_CARD) {
      return [];
    }
    return [ReleasePolicy.finding("R2", "card", `Shorten the card to ${ReleasePolicy.MAX_CARD} characters or fewer; it is ${text.length}.`)];
  }

  /** R3: a number or a comparison, in any part but the source, comes with a link to its proof. */
  static checkMeasuredClaim(parsed) {
    const text = ReleasePolicy.fold([parsed.headline, parsed.claim, parsed.extra].join(" | "));
    if (!ReleasePolicy.MEASURED_CLAIM.test(text)) {
      return [];
    }
    if (ReleasePolicy.LINK.test(parsed.source)) {
      return [];
    }
    return [ReleasePolicy.finding("R3", "source", "The claim gives a number or a comparison: link to where it was measured, or drop it.")];
  }

  /** R4: no promises the product cannot keep. */
  static checkPromises(parsed) {
    const findings = [];
    for (const [field, value] of [["headline", parsed.headline], ["claim", parsed.claim], ["card", parsed.extra]]) {
      if (ReleasePolicy.PROMISE.test(ReleasePolicy.fold(value))) {
        findings.push(ReleasePolicy.finding("R4", field, "Remove the promise (such as \"guaranteed\" or \"100%\"); say what was tested instead."));
      }
    }
    return findings;
  }

  /** R5: no email addresses or phone numbers on a public card. */
  static checkPersonalData(text) {
    const plain = ReleasePolicy.fold(text);
    const withoutLinks = plain.replace(/https?:\/\/\S+/gi, "");
    const digitsLeft = plain.replace(ReleasePolicy.LINKS, "").replace(ReleasePolicy.NOT_PHONE, "");
    if (ReleasePolicy.EMAIL.test(withoutLinks) || ReleasePolicy.PHONE.test(digitsLeft)) {
      return [ReleasePolicy.finding("R5", "card", "Remove the email address or phone number: release cards are public.")];
    }
    return [];
  }

  /** R6: a headline that informs rather than shouts. */
  static checkHeadline(parsed) {
    const letters = parsed.headline.replace(/[^A-Za-z]/g, "");
    const shouting = letters.length >= 4 && letters === letters.toUpperCase();
    if (shouting || /!{2,}/.test(parsed.headline)) {
      return [ReleasePolicy.finding("R6", "headline", "Write the headline in sentence case, without \"!!\".")];
    }
    return [];
  }

  static finding(id, field, message) {
    return { id, field, message };
  }
}
