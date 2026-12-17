import ExpoModulesCore

// Exceptions which reject the promises of the module. Each one overrides its code, as the code inferred
// by Expo from the class name would add the `ERR_` prefix, while the JS API exposes the codes of
// JwtErrorCodes. The reason explains the error, and the error which caused it is chained with
// `causedBy` so that its description is appended to the message.

internal final class VerifyFailedException: Exception {
  override var code: String {
    "VERIFY_FAILED"
  }

  override var reason: String {
    "Unable to verify the JWS signature"
  }
}

internal final class ThumbprintFailedException: Exception {
  override var code: String {
    "THUMBPRINT_FAILED"
  }

  override var reason: String {
    "Unable to compute the JWK thumbprint"
  }
}

internal final class UnpackSignatureFailedException: Exception {
  override var code: String {
    "UNPACK_SIGNATURE_FAILED"
  }

  override var reason: String {
    "Unable to transcode the ASN.1/DER signature"
  }
}

internal final class EncryptionFailedException: Exception {
  override var code: String {
    "ENCRYPTION_FAILED"
  }

  override var reason: String {
    "Unable to encrypt the JWE"
  }
}

/// Errors raised by the module itself, chained as the cause of the exceptions above.
/// They conform to `LocalizedError` as Expo appends the `localizedDescription` of the cause to the message.
internal enum JwtError: LocalizedError {
  case invalidAlgorithm
  case verifierUnavailable
  case invalidBase64Signature
  case invalidPlaintext
  case unsupportedAlg
  case unsupportedEnc
  case incompatibleKey

  var errorDescription: String? {
    switch self {
    case .invalidAlgorithm: return "Invalid algorithm"
    case .verifierUnavailable: return "Unable to create verifier"
    case .invalidBase64Signature: return "Invalid base64 signature"
    case .invalidPlaintext: return "Invalid plaintext"
    case .unsupportedAlg: return "alg value not supported"
    case .unsupportedEnc: return "enc value not supported"
    case .incompatibleKey: return "Error creating Encrypter, incompatible key"
    }
  }
}
