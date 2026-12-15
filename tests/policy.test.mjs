// Rules R1–R6 of the Review Desk: each passes a good card and flags a bad one, and the
// same card always gets the same verdict and hash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ReleasePolicy } from "../policy.js";

class PolicyTest {
  static GOOD = "Dark mode ships | Claim: one switch in settings | Source: none";

  static async ids(card) {
    const result = await ReleasePolicy.review(card);
    return result.findings.map((finding) => finding.id);
  }

  static async testGoodCardPasses() {
    const result = await ReleasePolicy.review(PolicyTest.GOOD);
    assert.equal(result.verdict, "pass");
    assert.deepEqual(result.findings, []);
    assert.equal(result.contract, "opc-release-review/1");
    assert.equal(result.policy_version, ReleasePolicy.VERSION);
    assert.match(result.card_sha256, /^[0-9a-f]{64}$/);
  }

  static async testMissingPartsAreR1() {
    assert.deepEqual(await PolicyTest.ids("Dark mode ships"), ["R1", "R1"]);
    // "faster" is a comparison without a link, so the card also gets R3.
    assert.deepEqual(await PolicyTest.ids("Claim: faster | Source: none"), ["R1", "R3"]);
    assert.deepEqual(await PolicyTest.ids("Claim: one switch | Source: none"), ["R1"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: one switch | Source:"), ["R1"]);
  }

  static async testLongCardIsR2() {
    const card = `Dark mode ships | Claim: ${"one switch in settings ".repeat(4).trim()} | Source: none`;
    assert.ok(card.length > ReleasePolicy.MAX_CARD && card.length <= ReleasePolicy.MAX_INPUT);
    assert.deepEqual(await PolicyTest.ids(card), ["R2"]);
  }

  static async testTooLongCardIsRefused() {
    await assert.rejects(ReleasePolicy.review("x".repeat(ReleasePolicy.MAX_INPUT + 1)), RangeError);
    await assert.rejects(ReleasePolicy.review("   "), RangeError);
  }

  static async testMeasuredClaimNeedsLinkR3() {
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: pages load 2x faster | Source: none"), ["R3"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: 40% less glare | Source: trust me"), ["R3"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: pages load 2x faster | Source: fleet.whyiyhw.com/b1"), []);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: the best theme | Source: https://example.com/bench"), []);
    // "#1" after a space: a word boundary before "#" once kept it from ever matching.
    assert.deepEqual(await PolicyTest.ids("Editor update | Claim: the #1 editor | Source: none"), ["R3"]);
    assert.deepEqual(await PolicyTest.ids("Editor update | Claim: the #1 editor | Source: fleet.whyiyhw.com/b1"), []);
  }

  static async testPromisesAreR4() {
    assert.deepEqual(await PolicyTest.ids("Guaranteed uptime | Claim: one switch | Source: none"), ["R4"]);
    // "100%" is a number too, so a card without a link also gets R3.
    assert.deepEqual((await PolicyTest.ids("Dark mode ships | Claim: 100% accessible | Source: none")).sort(), ["R3", "R4"]);
  }

  static async testPersonalDataIsR5() {
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: ask me@example.com | Source: none"), ["R5"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: call +1 555 010 9999 | Source: none"), ["R5"]);
    // Digits inside a link are not a phone number.
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: 2x faster | Source: https://x.dev/run/12345678"), []);
    // A link without the scheme is a link too, as R3 accepts it for a source.
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: 2x faster | Source: x.dev/run/12345678"), []);
    // A date is not a phone number, but a phone number dressed as a path still is.
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: lands 2026-12-20 | Source: none"), []);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: call 555.010.9999/x | Source: none"), ["R5"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: call 555.010.999 | Source: none"), ["R5"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: call 415\u2011555\u20110199 | Source: none"), ["R5"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: mail https://a.co/ceo@acme.com | Source: none"), ["R5"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: call https://a.co/+1-415-555-0199 | Source: none"), ["R5"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: see https://medium.com/@alice.smith/post | Source: none"), []);
  }

  static async testEveryPartIsRead() {
    // Text outside the claim, or a second claim, cannot slip a number or a promise past the rules.
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: one switch | Source: none | Guaranteed 10x faster, #1"), ["R1", "R3", "R4"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: one switch | Claim: 2x faster | Source: none"), ["R1", "R3"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships 2x faster | Claim: one switch | Source: none"), ["R3"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Source: none | Claim: one switch"), ["R1"]);
  }

  static async testLooseSeparatorsAndLabels() {
    for (const card of ["Dark mode ships|Claim: one switch|Source: none", "Dark mode ships | CLAIM : one switch | Source: none", "Dark mode ships ｜ Claim: one switch ｜ Source: none"]) {
      assert.deepEqual(await PolicyTest.ids(card), [], card);
    }
  }

  static async testMoreMeasuredClaims() {
    for (const claim of ["50 percent less memory", "40 pct smaller", "three times as fast", "twice as fast", "halves load time", "50％ less", "the #１ editor", "top 10 editor", "No. 1 editor"]) {
      assert.deepEqual(await PolicyTest.ids(`Editor update | Claim: ${claim} | Source: none`), ["R3"], claim);
    }
    // Everyday senses of these words are not claims.
    for (const claim of ["results from the top bar", "leading spaces are trimmed", "works better with screen readers"]) {
      assert.deepEqual(await PolicyTest.ids(`Editor update | Claim: ${claim} | Source: none`), [], claim);
    }
  }

  static async testMorePromisesAndNumbers() {
    assert.deepEqual(await PolicyTest.ids("Uptime update | Claim: guarantees uptime | Source: none"), ["R4"]);
    assert.deepEqual(await PolicyTest.ids("Build update | Claim: bug-free builds | Source: none"), ["R4"]);
    assert.deepEqual(await PolicyTest.ids("Growth update | Claim: 2100% more users | Source: https://x.dev/a"), []);
    for (const card of ["Release 2026.12.15 | Claim: one switch | Source: none", "Release v2026.12.15 | Claim: one switch | Source: none", "Release 20261215 | Claim: one switch | Source: none", "Version update | Claim: ver 12.34.56.78 | Source: none"]) {
      assert.deepEqual(await PolicyTest.ids(card), [], card);
    }
    assert.deepEqual(await PolicyTest.ids("Uptime update | Claim: risk\u2011free and bug\u2011free | Source: none"), ["R4"]);
    assert.deepEqual(await PolicyTest.ids("Rank update | Claim: \u2116 1 editor | Source: none"), ["R3"]);
    assert.deepEqual(await PolicyTest.ids("Rank update | Claim: loads 2x faster | Source: 1.2"), ["R3"]);
    assert.deepEqual(await PolicyTest.ids("Call update | Claim: call 5550100 | Source: none"), ["R5"]);
  }

  static async testLookAlikeTextIsR1() {
    // A zero-width space inside a word, and Cyrillic letters inside Latin words.
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: guaran\u200bteed zero bu\u200bgs | Source: none"), ["R1"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships | Claim: 2\u0445 f\u0430ster | Source: none"), ["R1", "R3"]);
    // Default-ignorable marks, and look-alikes from other scripts.
    assert.deepEqual(await PolicyTest.ids("Uptime | Claim: guaran\u034Fteed uptime | Source: none"), ["R1", "R4"]);
    assert.deepEqual(await PolicyTest.ids("Speed | Claim: pages load 2\uFE0Fx fa\u180Bster | Source: none"), ["R1", "R3"]);
    assert.deepEqual(await PolicyTest.ids("Uptime | Claim: g\u057Daranteed uptime | Source: none"), ["R1", "R4"]);
    assert.deepEqual(await PolicyTest.ids("Speed | Claim: pages load 2\u0445 | Source: none"), ["R1", "R3"]);
    // Round-2 verifier #29 bypasses: unassigned ExtPict (\p{Cn}), 1-Latin mixed words,
    // spaced/leading look-alikes next to digits, combining marks on punctuation, bare modifiers,
    // and all-Cyrillic/all-Greek/emoji-interleaved spoofs.
    for (const bad of [
      "Uptime | Claim: guaran\u{1F02C}teed | Source: none",
      "Speed | Claim: 2\u{1F02C}x speed | Source: none",
      "Contact | Claim: foo\u{1F02C}@bar.com | Source: none",
      "Uptime | Claim: guaran\u{1FAFF}teed | Source: none",
      "Uptime | Claim: guaran\u2764\uFE0Fteed | Source: none",
      "Top | Claim: n\u043E. 1 app | Source: none",
      "Speed | Claim: 2 \u0445 speed | Source: none",
      "Speed | Claim: \u04452 speed | Source: none",
      "Top | Claim: #\u03011 choice | Source: none",
      "Mail | Claim: reach a@\u0301b.com today | Source: none",
      "Uptime | Claim: guaran\u{1F3FD}teed | Source: none",
      "Rank | Claim: \u0422\u041E\u0420 1 app | Source: none",
      "Rank | Claim: \u039D\u039F. 1 app | Source: none",
      "Promo | Claim: \u0412\u0415\u0405\u0422 tool | Source: none",
      // Round-3 verifier & Web Gemini red-team bypasses: keycaps, IPA/small-caps, Cherokee, Lisu,
      // missing Cyrillic/Greek, combining marks on Cyrillic/circled digits, hyphenated digit+lookalike.
      "Dark mode | Claim: 1\uFE0F\u20E30\uFE0F\u20E30\uFE0F\u20E3% uptime, 2\uFE0F\u20E3x, call 5\uFE0F\u20E355-0199 | Source: none",
      "Rank | Claim: Top 1\uFE0F\u20E3 app | Source: none",
      "Rank | Claim: #\uFE0F\u20E31 app | Source: none",
      "Speed | Claim: 2\uFE0F\u20E3x speed | Source: none",
      "Dark mode | Claim: \u0261uaranteed 2\uAB53 f\u0251ster | Source: none",
      "Speed | Claim: fa\uA731ter and be\uA731t | Source: none",
      "Speed | Claim: \u03A4\u051C\u04C0\u03F9\u0415 as fast | Source: none",
      "Speed | Claim: \u04BB\u0430\u04CF\u03BD\u0435\u0501 load time | Source: none",
      "Mail | Claim: ask \u0445@\u0445.\u03F2\u043E | Source: none",
      "Promo | Claim: \u13F4\u13AC\u13DA\u13A2 tool | Source: none",
      "Promo | Claim: \uA4D0\uA4F0\uA4E2\uA4D4 tool | Source: none",
      "Speed | Claim: 2\uA4EB speed | Source: none",
      "Promo | Claim: \u0412\u0415\u0301\u0405\u0422 tool | Source: none",
      "Rank | Claim: \u0422\u041E\u0323\u0420 1 app | Source: none",
      "Promo | Claim: \u2460\u030100% uptime | Source: https://x.dev/a",
      "Speed | Claim: 2-\u0445 speed | Source: none",
    ]) {
      const ids = await PolicyTest.ids(bad);
      assert.ok(ids.length > 0, `expected send_back for ${JSON.stringify(bad)}`);
    }
    // Units (even with non-numeric source context), emoji (including skin-tone ZWJ, keycaps, flags) and composed accents are plain text.
    for (const claim of [
      "800\u00B5s cold start",
      "uses 10\u00B5J per wake",
      "a 10k\u03A9 resistor",
      "a 10\u03A9 load",
      "\u{1F469}\u200D\u{1F4BB} for coders",
      "\u{1F469}\u{1F3FD}\u200D\u{1F4BB} for coders",
      "step 1\uFE0F\u20E3 ready",
      "step 1\u20E3 ready",
      "\u{1F44D}\u{1F3FD} from users",
      "\u{1F1FA}\u{1F1F8} launch",
      "\u{1F3F3}\uFE0F\u200D\u{1F308} theme",
      "\u2764\uFE0F from users",
      "cafe\u0301 menu",
    ]) {
      assert.deepEqual(await PolicyTest.ids(`Update | Claim: ${claim} | Source: https://x.dev/a`), [], claim);
    }
    assert.deepEqual(await PolicyTest.ids("Board rev | Claim: pull-up is 10k\u2126 now | Source: none"), []);
    // A whole word in another alphabet is plain text.
    assert.deepEqual(await PolicyTest.ids("Тёмная тема | Claim: one switch | Source: none"), []);
    assert.deepEqual(await PolicyTest.ids("深色模式上线 | Claim: 设置里一个开关 | Source: none"), []);
    assert.deepEqual(await PolicyTest.ids("Νέα έκδοση | Claim: ένας διακόπτης | Source: none"), []);
  }

  static async testShoutingHeadlineIsR6() {
    assert.deepEqual(await PolicyTest.ids("DARK MODE SHIPS | Claim: one switch | Source: none"), ["R6"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships!! | Claim: one switch | Source: none"), ["R6"]);
    assert.deepEqual(await PolicyTest.ids("\uFF28\uFF35\uFF27\uFF25 \uFF2C\uFF21\uFF35\uFF2E\uFF23\uFF28\uFF01\uFF01 | Claim: new theme | Source: none"), ["R6"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships\u203C | Claim: one switch | Source: none"), ["R6"]);
    assert.deepEqual(await PolicyTest.ids("Dark mode ships\u203C\uFE0F | Claim: one switch | Source: none"), ["R6"]);
    assert.deepEqual(await PolicyTest.ids("\u{1D412}\u{1D407}\u{1D408}\u{1D40F}\u{1D412} \u{1D40D}\u{1D40E}\u{1D416} | Claim: one switch | Source: none"), ["R6"]);
    assert.deepEqual(await PolicyTest.ids("\u0405\u041D\u0406\u0420\u0405 \u041D\u041E\u051C | Claim: one switch | Source: none"), ["R6"]);
  }

  static async testSameCardSameAnswer() {
    const first = await ReleasePolicy.review(PolicyTest.GOOD);
    const spaced = await ReleasePolicy.review(`  ${PolicyTest.GOOD.replace(/ \| /g, "  |  ").replace("  |  ", " | ").replace("  |  ", " | ")}  `);
    const again = await ReleasePolicy.review(PolicyTest.GOOD);
    assert.equal(again.card_sha256, first.card_sha256);
    assert.equal(again.verdict, first.verdict);
    // Extra spaces at the ends are trimmed before hashing.
    assert.equal(spaced.card_sha256, first.card_sha256);
  }

  static async testHashMatchesWebCrypto() {
    const result = await ReleasePolicy.review(PolicyTest.GOOD);
    const bytes = new TextEncoder().encode(ReleasePolicy.normalize(PolicyTest.GOOD));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    assert.equal(result.card_sha256, hex);
  }
}

test("a good card passes", PolicyTest.testGoodCardPasses);
test("missing parts are R1", PolicyTest.testMissingPartsAreR1);
test("a card over 110 characters is R2", PolicyTest.testLongCardIsR2);
test("an empty card or one over 140 characters is refused", PolicyTest.testTooLongCardIsRefused);
test("a number or comparison needs a link (R3)", PolicyTest.testMeasuredClaimNeedsLinkR3);
test("promises are R4", PolicyTest.testPromisesAreR4);
test("personal data is R5", PolicyTest.testPersonalDataIsR5);
test("a shouting headline is R6", PolicyTest.testShoutingHeadlineIsR6);
test("invisible characters and mixed alphabets inside a word are R1", PolicyTest.testLookAlikeTextIsR1);
test("every part of the card is read, and the order is checked", PolicyTest.testEveryPartIsRead);
test("separators and labels may be written loosely", PolicyTest.testLooseSeparatorsAndLabels);
test("more ways of writing a number or a ranking are R3", PolicyTest.testMoreMeasuredClaims);
test("more promises are R4; dates and versions are not phone numbers", PolicyTest.testMorePromisesAndNumbers);
test("the same card gets the same verdict and hash", PolicyTest.testSameCardSameAnswer);
test("the hash is SHA-256 of the normalized card", PolicyTest.testHashMatchesWebCrypto);
