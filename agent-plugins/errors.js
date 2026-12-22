/** A refusal whose code and message may reach the panel. */
export class AgentPluginError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
