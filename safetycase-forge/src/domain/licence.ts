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
 * full app. In production, a missing licence object means licensing is off or the app is free, so the app works.
 * A licence object that is not active makes the app read-only.
 */
export function decideLicence(environmentType: string | undefined, license: LicenceInfo | undefined): LicenceState {
  const environment = (environmentType ?? 'UNKNOWN').toUpperCase();
  if (environment !== 'PRODUCTION') return { licensed: true, environment };
  if (!license) return { licensed: true, environment };
  return { licensed: license.isActive === true || license.active === true, environment };
}
