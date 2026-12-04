import CryptoKit
import DeviceCheck
import ExpoModulesCore

/// An Expo module to interact with the DeviceCheck and CryptoKit frameworks to ensure the integrity of the device and app.
/// The promises are rejected with an error code, the error description being the message:
/// - UNSUPPORTED_SERVICE: The DeviceCheck App Attestation Service is not supported.
/// - GENERATION_KEY_FAILED: The hardware key generation failed.
/// - ATTESTATION_ERROR: The attestation request failed.
/// - GENERATION_ASSERTION_FAILED: The assertion generation failed.
public class ExpoIntegrityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoIntegrity")

    /// Determines if the DeviceCheck App Attestation Service is available on the device.
    /// - Parameters:
    ///   - promise: The promise resolved with true, or rejected with UNSUPPORTED_SERVICE.
    AsyncFunction("isAttestationServiceAvailable") { (promise: Promise) in
      guard DCAppAttestService.shared.isSupported else {
        promise.reject("UNSUPPORTED_SERVICE", "UNSUPPORTED_SERVICE")
        return
      }
      promise.resolve(true)
    }

    /// Generates a hardware key using the DeviceCheck App Attestation Service.
    /// - Parameters:
    ///   - promise: The promise resolved with the hardware key tag, or rejected with UNSUPPORTED_SERVICE
    ///     or GENERATION_KEY_FAILED.
    AsyncFunction("generateHardwareKey") { (promise: Promise) in
      guard DCAppAttestService.shared.isSupported else {
        promise.reject("UNSUPPORTED_SERVICE", "UNSUPPORTED_SERVICE")
        return
      }
      DCAppAttestService.shared.generateKey { key, error in
        guard let key = key, error == nil else {
          promise.reject("GENERATION_KEY_FAILED", error?.localizedDescription ?? "GENERATION_KEY_FAILED")
          return
        }
        promise.resolve(key)
      }
    }

    /// Requests an attestation of the hardware key for a given challenge.
    /// The client data hash of the attestation is the SHA-256 digest of the UTF-8 encoded challenge.
    /// - Parameters:
    ///   - challenge: A string representing the challenge for which the attestation is requested.
    ///   - key: A string representing the hardware key tag to be attested.
    ///   - promise: The promise resolved with the base64 encoded attestation, or rejected with
    ///     UNSUPPORTED_SERVICE or ATTESTATION_ERROR.
    AsyncFunction("getAttestation") { (challenge: String, key: String, promise: Promise) in
      guard DCAppAttestService.shared.isSupported else {
        promise.reject("UNSUPPORTED_SERVICE", "UNSUPPORTED_SERVICE")
        return
      }
      let hash = Data(SHA256.hash(data: Data(challenge.utf8)))
      DCAppAttestService.shared.attestKey(key, clientDataHash: hash) { attestation, error in
        guard let attestation = attestation, error == nil else {
          promise.reject("ATTESTATION_ERROR", error?.localizedDescription ?? "ATTESTATION_ERROR")
          return
        }
        promise.resolve(attestation.base64EncodedString())
      }
    }

    /// Requests a hardware signature with assertion for a given clientData and hardware key tag.
    /// The client data hash of the assertion is the SHA-256 digest of the UTF-8 encoded clientData.
    /// - Parameters:
    ///   - clientData: A string representing the clientData (challenge + public JWK of the ephemeral key).
    ///   - key: A string representing the hardware key tag which signs the assertion.
    ///   - promise: The promise resolved with the assertion, or rejected with UNSUPPORTED_SERVICE or
    ///     GENERATION_ASSERTION_FAILED.
    ///
    /// The resolved value is the base64 encoded assertion returned by `DCAppAttestService`,
    /// which is a CBOR map with two byte strings:
    /// ```
    /// {
    ///   "signature": <bytes>,         // ASN.1 DER ECDSA signature
    ///   "authenticatorData": <bytes>  // rpIdHash (32) || flags (1) || signCount (4)
    /// }
    /// ```
    /// The assertion is returned as is and must be CBOR-decoded by the consumer.
    AsyncFunction("generateHardwareSignatureWithAssertion") { (clientData: String, key: String, promise: Promise) in
      guard DCAppAttestService.shared.isSupported else {
        promise.reject("UNSUPPORTED_SERVICE", "UNSUPPORTED_SERVICE")
        return
      }
      let hash = Data(SHA256.hash(data: Data(clientData.utf8)))
      DCAppAttestService.shared.generateAssertion(key, clientDataHash: hash) { assertion, error in
        guard let assertion = assertion, error == nil else {
          promise.reject("GENERATION_ASSERTION_FAILED", error?.localizedDescription ?? "GENERATION_ASSERTION_FAILED")
          return
        }
        promise.resolve(assertion.base64EncodedString())
      }
    }
  }
}
