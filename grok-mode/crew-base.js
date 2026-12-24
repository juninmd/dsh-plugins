/** What agents and groups share: the error type and text cleaning. */

export class CrewError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function clean(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/[ \t]+/g, ' ').trim().slice(0, max);
}
