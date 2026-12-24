/** A failure the panel can explain: `code` and `reason` are stable, `message` is for logs and agents. */
export class DigestError extends Error {
  constructor(code, message, { reason, status } = {}) {
    super(message);
    this.name = 'DigestError';
    this.code = code;
    this.reason = reason;
    this.status = status;
  }
}
