// The Review Desk's page: the "Try a card" form and its verdict panel. The form runs the
// same review the assistant's website action and the action bridge run (review-action.js),
// in the browser, with no model.
import { ReleasePolicy } from "./policy.js";
import { ReviewAction } from "./review-action.js";

/**
 * Runs the page's card form.
 *
 * One instance, Desk.page, exists per page. review() is the page's one operation; it
 * changes nothing but the verdict panel. Focus moves stay in the form's own handlers.
 */
export class Desk {
  /** Example cards for the form's buttons, each showing one kind of answer. */
  static EXAMPLES = {
    pass: "Dark mode ships | Claim: one switch in settings | Source: none",
    source: "Dark mode ships | Claim: pages load 2x faster | Source: none",
    many: "GUARANTEED UPTIME!! | Claim: never fails, mail ops@example.com | Source: none",
    parts: "Offline mode is here",
  };

  /** Plain names for the card's parts, as findings name them. */
  static FIELDS = {
    headline: "headline",
    claim: "claim",
    source: "source",
    card: "whole card",
  };

  /** The page object, created when the page loads. */
  static page = null;

  /**
   * Find the page's elements and keep them.
   *
   * :param doc: The page's document.
   */
  constructor(doc) {
    this.doc = doc;
    this.form = doc.getElementById("card-form");
    this.input = doc.getElementById("card-input");
    this.count = doc.getElementById("card-count");
    this.empty = doc.getElementById("verdict-empty");
    this.result = doc.getElementById("verdict-result");
    this.badge = doc.getElementById("verdict-badge");
    this.findings = doc.getElementById("verdict-findings");
    this.card = doc.getElementById("verdict-card");
    this.hash = doc.getElementById("verdict-hash");
    this.version = doc.getElementById("verdict-version");
    this.error = doc.getElementById("verdict-error");
    this.last = null;
  }

  /**
   * Create the page object, wire the form and show the published contract and version.
   *
   * :return: The page object.
   */
  static start() {
    const page = new Desk(document);
    Desk.page = page;
    page.form.addEventListener("submit", Desk.onSubmit);
    page.input.addEventListener("input", Desk.onInput);
    for (const button of document.querySelectorAll("[data-example]")) {
      button.addEventListener("click", Desk.onExample);
    }
    // The page's text names the contract and version; the code is the source of truth.
    for (const element of document.querySelectorAll("[data-contract]")) {
      element.textContent = ReleasePolicy.CONTRACT;
    }
    for (const element of document.querySelectorAll("[data-policy-version]")) {
      element.textContent = ReleasePolicy.VERSION;
    }
    page.showCount();
    return page;
  }

  /**
   * Review a card and show the result in the verdict panel.
   *
   * :param card: The card text.
   * :return: A promise of the review result, or {ok: false, reason, field}.
   */
  async review(card) {
    const result = await ReviewAction.run({ card });
    this.last = result;
    this.render(result);
    return result;
  }

  /**
   * Show the number of characters the desk will count, against the 110 limit.
   */
  showCount() {
    const length = ReleasePolicy.normalize(this.input.value).length;
    this.count.textContent = `${length} / ${ReleasePolicy.MAX_CARD}`;
    this.count.classList.toggle("over", length > ReleasePolicy.MAX_CARD);
  }

  /**
   * Draw a review result, or the desk's refusal, in the verdict panel.
   *
   * :param result: The result from review().
   */
  render(result) {
    this.empty.hidden = true;
    if (result.ok === false) {
      this.result.hidden = true;
      this.error.hidden = false;
      this.error.textContent = result.reason;
      return;
    }
    this.error.hidden = true;
    this.result.hidden = false;
    const passed = result.verdict === "pass";
    this.badge.className = `verdict-badge ${passed ? "pass" : "send-back"}`;
    this.badge.textContent = passed
      ? "Pass · no findings"
      : `Send back · ${result.findings.length} ${result.findings.length === 1 ? "finding" : "findings"}`;
    this.findings.replaceChildren();
    for (const finding of result.findings) {
      const item = this.doc.createElement("li");
      const id = this.doc.createElement("span");
      id.className = "rule-id";
      id.textContent = finding.id;
      const field = this.doc.createElement("strong");
      field.textContent = Desk.FIELDS[finding.field] || finding.field;
      const message = this.doc.createElement("span");
      message.textContent = ` ${finding.message}`;
      item.append(id, field, message);
      this.findings.append(item);
    }
    this.findings.hidden = !result.findings.length;
    this.card.textContent = result.card;
    this.hash.textContent = result.card_sha256;
    this.version.textContent = `${result.contract} · ${result.policy_version}`;
  }

  /**
   * Review the form's card when the visitor submits it.
   *
   * :param event: The submit event.
   */
  static async onSubmit(event) {
    event.preventDefault();
    await Desk.page.review(Desk.page.input.value);
  }

  /**
   * Update the character count as the visitor types.
   */
  static onInput() {
    Desk.page.showCount();
  }

  /**
   * Put an example card in the form and review it.
   *
   * :param event: The click on an example button.
   */
  static async onExample(event) {
    const page = Desk.page;
    page.input.value = Desk.EXAMPLES[event.currentTarget.dataset.example];
    page.showCount();
    await page.review(page.input.value);
  }
}

// Start only in a browser. Node tests import this file to check the examples.
if (typeof window !== "undefined") {
  const page = Desk.start();
  // Show the first example's verdict at once, so the panel is never blank.
  await page.review(page.input.value);
}
