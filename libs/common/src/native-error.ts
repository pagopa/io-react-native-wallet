/**
 * An error reported by a native module and identified by its rejection code.
 * @typeParam Code The string literal union of codes supported by that module.
 */
export interface NativeError<Code extends string> extends Error {
  code: Code;
}

/** Match only errors carrying one of the module's own rejection codes. */
export function nativeErrorGuard<Code extends string>(codes: readonly Code[]) {
  const knownCodes: ReadonlySet<string> = new Set(codes);
  return (error: unknown): error is NativeError<Code> =>
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    knownCodes.has(error.code);
}
