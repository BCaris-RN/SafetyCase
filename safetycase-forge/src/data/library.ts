import type { LibraryEntry } from '../domain/types';
import raw from './hazard-library.json';

/** The bundled, read-only hazard library (Requirement 5). DRAFT until the founder's clinical review. */
export const LIBRARY: readonly LibraryEntry[] = Object.freeze((raw as { entries: LibraryEntry[] }).entries);
export const LIBRARY_STATUS: string = (raw as { status: string }).status;
