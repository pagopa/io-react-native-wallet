import ExpoModulesCore

// Exceptions which reject the promises of the module. Each one overrides its code, as the code inferred
// by Expo from the class name would add the `ERR_` prefix, while the JS API exposes the codes of
// IntegrityErrorCodes. The reason explains the error, and the error which caused it, if any, is chained
// with `causedBy` so that its description is appended to the message.

internal final class UnsupportedServiceException: Exception {
  override var code: String {
    "UNSUPPORTED_SERVICE"
  }

  override var reason: String {
    "The App Attest service is not supported on this device"
  }
}

internal final class GenerationKeyFailedException: Exception {
  override var code: String {
    "GENERATION_KEY_FAILED"
  }

  override var reason: String {
    "Unable to generate the App Attest key"
  }
}

internal final class AttestationErrorException: Exception {
  override var code: String {
    "ATTESTATION_ERROR"
  }

  override var reason: String {
    "Unable to attest the App Attest key"
  }
}

internal final class GenerationAssertionFailedException: Exception {
  override var code: String {
    "GENERATION_ASSERTION_FAILED"
  }

  override var reason: String {
    "Unable to generate the App Attest assertion"
  }
}