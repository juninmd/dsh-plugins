/** A refusal whose code and message may reach the panel. */
export class McpConnectError extends Error {
  constructor(code, message, { reason } = {}) {
    super(message);
    this.code = code;
    if (reason) this.reason = reason;
  }
}
