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
 * Must match `app.licensing.enabled` in manifest.yml; tests/manifest.test.ts fails the build if they differ.
 * Off for Codegeist: Forge installation links come from the production environment, and an app with licensing
 * enabled can't be shared by link. Turn both on together for the Marketplace submission (Requirement 14.1).
 */
export const LICENSING_ENABLED = false;

/**
 * Non-production environments (development, staging) are always licensed. In production:
 * - with licensing off, the app is free and fully usable (Requirement 14.3);
 * - with licensing on, it is read-only unless the licence is active, including when no licence object is present.
 */
export function decideLicence(
  environmentType: string | undefined,
  license: LicenceInfo | undefined,
  licensingEnabled: boolean = LICENSING_ENABLED,
): LicenceState {
  const environment = (environmentType ?? 'UNKNOWN').toUpperCase();
  if (environment !== 'PRODUCTION') return { licensed: true, environment };
  if (!licensingEnabled) return { licensed: true, environment };
  return { licensed: license?.isActive === true || license?.active === true, environment };
}
