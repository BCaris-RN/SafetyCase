// Errors the UI can show as they are. Resolvers turn these into { ok: false, error }.

export class AppError extends Error {
  constructor(
    public readonly code: 'FORBIDDEN' | 'INVALID' | 'NOT_FOUND' | 'UNLICENSED' | 'CONFLICT' | 'PHI_WARNING' | 'JIRA',
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const forbidden = (message: string) => new AppError('FORBIDDEN', message);
export const invalid = (message: string, details?: unknown) => new AppError('INVALID', message, details);
export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} was not found.`);
export const unlicensed = () =>
  new AppError('UNLICENSED', 'SafetyCase is read-only because this site has no active licence. Your data is kept.');
