// The one operation of the Review Desk: review a release card. The page's own form, the
// page's website action (site-actions.js) and the action bridge other sites call
// (bridge/bridge-actions.js) all run this, so every caller gets the same answer for the
// same card. It touches no page, so the bridge frame can load it too.
import { ReleasePolicy } from "./policy.js";

/**
 * Wraps ReleasePolicy.review as a site action: one name, one input schema, one
 * description, and a refusal returned as {ok: false, reason, field} instead of thrown.
 */
export class ReviewAction {
  /** The action's name, the same on the page and on the bridge. */
  static NAME = "review_release_card";

  /**
   * What the model reads to choose and call the tool. The page and the bridge share it,
   * so the network's instructions fit both.
   */
  static DESCRIPTION = "Review one release card with the desk's fixed rules R1-R6 (code, no model). "
    + "Pass the card exactly as written, as one line: \"<headline> | Claim: <one claim> | Source: <link or none>\". "
    + "Returns contract, policy_version, verdict (\"pass\" or \"send_back\"), findings (each with id, field and message), "
    + "the normalized card and card_sha256, or ok false with a reason. "
    + "Changes nothing: it stores, edits and publishes nothing. Call it once for each card you are asked to review.";

  /** The input: one card, up to the longest the desk reads at all. */
  static INPUT_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["card"],
    properties: {
      card: {
        type: "string",
        minLength: 1,
        maxLength: ReleasePolicy.MAX_INPUT,
        description: `The release card, word for word as the visitor or calling site gave it. Up to ${ReleasePolicy.MAX_INPUT} characters; over ${ReleasePolicy.MAX_CARD} gets an R2 finding.`,
      },
    },
  };

  /**
   * Review one card.
   *
   * :param args: The validated arguments, with card.
   * :return: A promise of ReleasePolicy.review's result, or {ok: false, reason, field}
   *     when the desk refuses the card (empty, or over MAX_INPUT after normalizing).
   * :raises Error: Only on an unexpected failure, such as no Web Crypto.
   */
  static async run(args) {
    try {
      return await ReleasePolicy.review(args?.card);
    } catch (error) {
      if (error instanceof RangeError) {
        return { ok: false, reason: error.message, field: "card" };
      }
      throw error;
    }
  }
}
