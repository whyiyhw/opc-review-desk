// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant,
// or another site's page code, calls this site, the bridge loads it in a hidden frame on
// this site's origin, which has no page. Only the names in the manifest's
// "actions.agentTools" reach a partner's agents.
//
// It imports only the review operation, which needs no page: the same code the desk's own
// page and its website action run, so a caller gets the verdict the page would give.
import { ReviewAction } from "../review-action.js";

/**
 * Shares the desk's one read, review_release_card, with every agent site.
 *
 * A caller's agent, or a caller's page code (to check a verdict without a model), calls it
 * from the caller's page. It runs here, in a hidden frame on this site's origin. The desk
 * shares no writes: it stores, edits and publishes nothing.
 */
class BridgeActions {
  /**
   * Every site on the web. The review is shared with all of them because:
   * - the rules are public (policy.js, this site's page and README), so a verdict reveals
   *   nothing that is not already published;
   * - the only input is a release card, which is public text by design (it is shown to the
   *   visitor on the caller's consent card), and rule R5 flags personal data in it;
   * - the action is a read: it keeps nothing and changes nothing on this site;
   * - any site that wants to hire the desk as its Reviewer must be able to call it
   *   without asking first, as the open contract opc-release-review/1 promises.
   * Writes never use this list; the desk has none.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared read with the bridge's registry.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.reviewCardAction());
  }

  /**
   * Describe the shared review read. It has the page action's name, input and
   * description, so the network's instructions fit both.
   *
   * :return: The action definition.
   */
  static reviewCardAction() {
    return {
      // Literal, not ReviewAction.NAME: static indexers (e.g. Rayo) read this module as
      // source text and only recognise a quoted action name followed by its effect.
      // The test suite checks it still equals ReviewAction.NAME.
      name: "review_release_card",
      description: ReviewAction.DESCRIPTION,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: ReviewAction.INPUT_SCHEMA,
      execute: BridgeActions.reviewCard,
    };
  }

  /**
   * Review a card for a calling site.
   *
   * :param args: The validated arguments, with card.
   * :return: A promise of the same result the page's action gives.
   */
  static reviewCard(args) {
    return ReviewAction.run(args);
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
