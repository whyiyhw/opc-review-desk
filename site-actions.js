// Registers the Review Desk's operation with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// The rules live in policy.js; review-action.js wraps them once for the page's form, this
// module and the action bridge, so no rule is copied here.
import { ReviewAction } from "./review-action.js";

/**
 * Describes the desk's one operation as an action the desk's own agent can call on this
 * page. It is a read: it returns a verdict and changes nothing on the page.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.reviewCardAction());
  }

  /**
   * Describe the review read.
   *
   * :return: The action definition.
   */
  static reviewCardAction() {
    return {
      name: ReviewAction.NAME,
      description: ReviewAction.DESCRIPTION,
      effect: "read",
      inputSchema: ReviewAction.INPUT_SCHEMA,
      execute: ReviewAction.run,
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
