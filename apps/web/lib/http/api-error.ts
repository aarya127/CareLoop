export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The signed-in user has not connected a Google account yet. */
export class GoogleNotConnectedError extends Error {
  constructor() {
    super('No Google connection for user');
    this.name = 'GoogleNotConnectedError';
  }
}
