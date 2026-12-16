// Checks what the Review Desk shares with other agent sites through its action bridge:
// one read, review_release_card, with every origin, and nothing else. It also checks that a
// calling site gets exactly the answer the desk's own page gets for the same card.
// No browser, no model: the bridge's own filter is replayed on the real registry.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { ReleasePolicy } from "../policy.js";

const BASE = "http://localhost:8080";
const NETWORK_NAME = "review_desk";
const ACTION = "review_release_card";

/**
 * Bridge checks for the Review Desk.
 */
class BridgeTest {
  /** Cards that hit every rule, both verdicts and the refusal. */
  static CARDS = [
    "Dark mode ships | Claim: one switch in settings | Source: none",
    "Dark mode ships | Claim: pages load 2x faster | Source: none",
    "Dark mode ships | Claim: pages load 2x faster | Source: fleet.whyiyhw.com/b1",
    "GUARANTEED UPTIME!! | Claim: never fails, mail ops@example.com | Source: none",
    "Offline mode is here",
    "Editor update | Claim: the #1 editor | Source: none",
    `Dark mode ships | Claim: ${"one switch in settings ".repeat(4).trim()} | Source: none`,
    "  Dark  mode ships |  Claim: one switch in settings | Source: none  ",
    "Café menu ships | Claim: one switch in settings | Source: none",
    "   ",
  ];

  /**
   * Register one actions module in a fresh registry.
   *
   * :param url: The module's URL, relative to this file.
   * :return: The registry, and the definitions as the module gave them.
   */
  static async registryFor(url) {
    const module = await import(new URL(url, import.meta.url).href);
    const registry = new ActionRegistry();
    const definitions = [];
    await module.registerActions({
      register(definition) {
        definitions.push(definition);
        registry.register({ base: BASE, network: NETWORK_NAME }, definition);
      },
    });
    return { registry, definitions };
  }

  /**
   * The actions the bridge shows a caller from an origin, as runtime/action-transport.js
   * (serveActionBridge) picks them: not local-only, and the caller or "*" in callerOrigins.
   *
   * :param registry: The bridge's registry.
   * :param caller: The calling page's origin.
   * :return: The entries the caller may use.
   */
  static allowedFor(registry, caller) {
    return [...registry.entries.values()].filter((entry) => entry.availability !== "local-only"
      && (entry.callerOrigins.includes(caller) || entry.callerOrigins.includes("*")));
  }

  /**
   * Run the page's action through the registry, as the page's agent does.
   *
   * :param registry: The page's registry.
   * :param card: The card.
   * :return: The action's result.
   */
  static async runOnPage(registry, card) {
    const [entry] = registry.catalog({ base: BASE, network: NETWORK_NAME });
    const plan = registry.prepare({ kind: "action", action: entry.ref, arguments: { card } });
    const receipts = await registry.execute(plan, async () => true, "test-page");
    assert.equal(receipts[0].status, "succeeded");
    return receipts[0].result;
  }

  /**
   * The build's bridge manifest loads bridge-actions.js, so the bridge shares actions.
   */
  static async testBridgeManifestNamesTheModule() {
    const bridge = JSON.parse(await readFile(new URL("../bridge/agent-manifest.json", import.meta.url), "utf8"));
    assert.equal(bridge.actions.module, "./bridge-actions.js");
    const html = await readFile(new URL("../bridge/action-bridge.html", import.meta.url), "utf8");
    assert.ok(html.includes("../runtime/action-bridge.js"));
  }

  /**
   * The bridge shares exactly one action: review_release_card, a read, with every origin.
   * It has the page action's name, input and description, and no write is shared.
   */
  static async testBridgeSharesOneReadWithEveryOrigin() {
    const bridge = await BridgeTest.registryFor("../bridge/bridge-actions.js");
    const page = await BridgeTest.registryFor("../site-actions.js");
    assert.deepEqual(bridge.definitions.map((definition) => definition.name), [ACTION]);
    const [shared] = bridge.definitions;
    const [own] = page.definitions;
    assert.equal(shared.effect, "read");
    assert.equal(shared.availability, "bridge");
    assert.deepEqual(shared.callerOrigins, ["*"]);
    assert.equal(shared.confirmsInWindow, undefined);
    assert.equal(shared.name, own.name);
    assert.deepEqual(shared.inputSchema, own.inputSchema);
    assert.equal(shared.description, own.description);
    assert.ok(shared.description.includes("Changes nothing"));
    // Any caller sees it, and only it.
    for (const caller of ["https://fleet.whyiyhw.com", "http://127.0.0.1:8123", "https://unknown.example"]) {
      assert.deepEqual(BridgeTest.allowedFor(bridge.registry, caller).map((entry) => entry.name), [ACTION]);
    }
    // The page's own registration is local-only, so a bridge built from it would share nothing.
    assert.equal(own.availability, undefined);
    assert.deepEqual(BridgeTest.allowedFor(page.registry, "https://fleet.whyiyhw.com"), []);
    // The manifest offers it to the desk's agents.
    const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
    assert.deepEqual(manifest.actions.agentTools, [ACTION]);
  }

  /**
   * Static indexers (such as Rayo) read bridge-actions.js as text and match a quoted
   * `name` followed by `effect`, plus a `["*"]` constant referenced by callerOrigins.
   * The runtime value must stay ReviewAction.NAME, but the source must be readable.
   */
  static async testBridgeSourceIsStaticallyReadable() {
    const source = await readFile(new URL("../bridge/bridge-actions.js", import.meta.url), "utf8");
    const action = source.match(/name:\s*["']([A-Za-z0-9_]+)["'][\s\S]{0,1200}?effect:\s*["']([a-z]+)["']/);
    assert.ok(action, "no quoted name followed by effect in bridge-actions.js");
    assert.equal(action[1], ACTION);
    assert.equal(action[2], "read");
    assert.match(source, /EVERY_SITE\s*=\s*\[\s*["']\*["']\s*\]/);
    assert.match(source, /callerOrigins:\s*BridgeActions\.EVERY_SITE/);
    const bridge = await BridgeTest.registryFor("../bridge/bridge-actions.js");
    assert.equal(bridge.definitions[0].name, ACTION);
  }

  /**
   * The page action and the bridge action give identical results for the same card,
   * refusals included, and the same as ReleasePolicy.review.
   */
  static async testPageAndBridgeAgree() {
    const bridge = await BridgeTest.registryFor("../bridge/bridge-actions.js");
    const page = await BridgeTest.registryFor("../site-actions.js");
    const [shared] = BridgeTest.allowedFor(bridge.registry, "https://fleet.whyiyhw.com");
    for (const card of BridgeTest.CARDS) {
      // The bridge calls the entry's execute with the caller's request ID and origin.
      const fromBridge = await shared.execute({ card }, { requestId: "r1", callerOrigin: "https://fleet.whyiyhw.com", slyData: {} });
      const fromPage = await BridgeTest.runOnPage(page.registry, card);
      assert.deepEqual(fromBridge, fromPage, `The page and the bridge disagree on ${JSON.stringify(card)}.`);
      if (fromPage.ok === false) {
        assert.equal(fromPage.field, "card");
        await assert.rejects(ReleasePolicy.review(card), RangeError);
        continue;
      }
      assert.deepEqual(fromPage, await ReleasePolicy.review(card));
      assert.equal(fromPage.contract, ReleasePolicy.CONTRACT);
      assert.equal(fromPage.policy_version, ReleasePolicy.VERSION);
    }
  }
}

test("the bridge manifest loads bridge-actions.js", BridgeTest.testBridgeManifestNamesTheModule);
test("the bridge shares review_release_card with \"*\" only as a read", BridgeTest.testBridgeSharesOneReadWithEveryOrigin);
test("the bridge source is statically readable by indexers", BridgeTest.testBridgeSourceIsStaticallyReadable);
test("the page action and the bridge action return identical results", BridgeTest.testPageAndBridgeAgree);
