// Licence decision (Requirement 14). Pure.

export interface LicenceInfo {
  active?: boolean;
  isActive?: boolean;
}

export interface LicenceState {
  licensed: boolean;
  environment: string;
}

/**
 * Non-production environments (development, staging) are always licensed, so judges on the staging link get the
 * full app. In production the app is read-only unless the licence is active (Requirement 14.3), including when no
 * licence object is present, so set `licensing.enabled: true` before any production install.
 */
export function decideLicence(environmentType: string | undefined, license: LicenceInfo | undefined): LicenceState {
  const environment = (environmentType ?? 'UNKNOWN').toUpperCase();
  if (environment !== 'PRODUCTION') return { licensed: true, environment };
  return { licensed: license?.isActive === true || license?.active === true, environment };
}
