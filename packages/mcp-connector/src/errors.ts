/** A refusal: the token is admitted but the person, or what they asked for, is not. It is a 403 and its message says what is missing. */
export class Forbidden extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Forbidden";
  }
}

/** The token is missing, unreadable, expired, or not issued for this address alone. It is a 401. */
export class Unauthenticated extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Unauthenticated";
  }
}
