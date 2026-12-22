/** Stable, machine-readable reason for a {@link JuktoError}. */
export type JuktoErrorCode =
  | 'WASM_LOAD'
  | 'ENGINE'
  | 'DISPOSED'
  | 'BAD_OPTION'
  | 'TEXT_TOO_LONG'
  | 'FONT_UNKNOWN'
  | 'FONT_NAME_TAKEN'
  | 'FONT_TOO_LARGE'
  | 'FONT_INVALID'
  | 'FONT_UNSUPPORTED'
  | 'FONT_EMBEDDING_RESTRICTED'
  | 'SUBSET_FAILED';

/** Every error Jukto throws on purpose is one of these. */
export class JuktoError extends Error {
  override name = 'JuktoError';
  /** Why it failed. Codes stay the same between releases; messages may not. */
  readonly code: JuktoErrorCode;
  constructor(code: JuktoErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.code = code;
  }
}

/** A font could not be opened, or its licence does not allow embedding. */
export class JuktoFontError extends JuktoError {
  override name = 'JuktoFontError';
}
