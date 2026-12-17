import ExpoModulesCore
import Foundation
import JOSESwift

/// Expo module exposing the native JOSE operations (backed by JOSESwift) used by the JS layer.
/// The promises are rejected with the exceptions of ExpoJwtExceptions.swift, whose code is one of:
/// VERIFY_FAILED, THUMBPRINT_FAILED, UNPACK_SIGNATURE_FAILED or ENCRYPTION_FAILED.
public class ExpoJwtModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoJwt")

    /// Verifies the signature of a compact JWS with the given public JWK (EC or RSA).
    /// Resolves with true when the signature is valid, false otherwise; rejects with VERIFY_FAILED.
    AsyncFunction("verify") { (token: String, jwk: [String: Any], promise: Promise) in
      do {
        let jws = try JWS(compactSerialization: token)
        let publicKeyJson = try JSONSerialization.data(withJSONObject: jwk, options: [])
        guard let algorithm = jws.header.algorithm else {
          promise.reject(VerifyFailedException().causedBy(JwtError.invalidAlgorithm))
          return
        }
        let publicKey: SecKey = self.isECKey(jwk)
          ? try ECPublicKey(data: publicKeyJson).converted(to: SecKey.self)
          : try RSAPublicKey(data: publicKeyJson).converted(to: SecKey.self)
        guard let verifier = Verifier(signatureAlgorithm: algorithm, key: publicKey) else {
          promise.reject(VerifyFailedException().causedBy(JwtError.verifierUnavailable))
          return
        }
        _ = try jws.validate(using: verifier)
        promise.resolve(true)
      } catch JOSESwiftError.verifyingFailed {
        promise.resolve(false)
      } catch {
        promise.reject(VerifyFailedException().causedBy(error))
      }
    }

    /// Transcodes a base64 encoded ASN.1/DER ECDSA signature into the concatenated R + S format
    /// required by JWS, returned as base64. Rejects with UNPACK_SIGNATURE_FAILED.
    AsyncFunction("unpackBerEncodedASN1") { (signature: String, coordinateOctetLength: Int, promise: Promise) in
      do {
        guard let signatureData = Data(base64Encoded: signature) else {
          promise.reject(UnpackSignatureFailedException().causedBy(JwtError.invalidBase64Signature))
          return
        }
        let ecSignatureTLV = [UInt8](signatureData)
        let ecSignature = try ecSignatureTLV.read(.sequence)
        let varlenR = try Data(ecSignature.read(.integer))
        let varlenS = try Data(ecSignature.skip(.integer).read(.integer))
        let fixlenR = try Asn1IntegerConversion.toRaw(varlenR, of: coordinateOctetLength)
        let fixlenS = try Asn1IntegerConversion.toRaw(varlenS, of: coordinateOctetLength)
        let sign: Data = fixlenR + fixlenS
        promise.resolve(sign.base64EncodedString())
      } catch {
        promise.reject(UnpackSignatureFailedException().causedBy(error))
      }
    }

    /// Computes the RFC 7638 SHA-256 thumbprint of the given public JWK (EC or RSA).
    /// Rejects with THUMBPRINT_FAILED.
    AsyncFunction("thumbprint") { (jwk: [String: Any], promise: Promise) in
      do {
        let publicKeyJson = try JSONSerialization.data(withJSONObject: jwk, options: [])
        let thumbprint = self.isECKey(jwk)
          ? try ECPublicKey(data: publicKeyJson).thumbprint()
          : try RSAPublicKey(data: publicKeyJson).thumbprint()
        promise.resolve(thumbprint)
      } catch {
        promise.reject(ThumbprintFailedException().causedBy(error))
      }
    }

    /// Encrypts the plaintext as a compact JWE using the given header and public JWK (EC or RSA).
    /// Rejects with ENCRYPTION_FAILED.
    AsyncFunction("enc") { (plaintext: String, header: [String: Any], jwk: [String: Any], promise: Promise) in
      do {
        let publicKeyJson = try JSONSerialization.data(withJSONObject: jwk, options: [])
        guard let message = plaintext.data(using: .utf8) else {
          promise.reject(EncryptionFailedException().causedBy(JwtError.invalidPlaintext))
          return
        }
        let jweHeader = try JWEHeader(parameters: header)
        let payload = Payload(message)
        let keyManagementAlgorithm = try self.getKeyManagementAlgorithm(header)
        let contentEncryptionAlgorithm = try self.getContentEncryptionAlgorithm(header)

        let encrypter: Encrypter?
        if self.isECKey(jwk) {
          let ecPublicKey = try ECPublicKey(data: publicKeyJson)
          encrypter = Encrypter(
            keyManagementAlgorithm: keyManagementAlgorithm,
            contentEncryptionAlgorithm: contentEncryptionAlgorithm,
            encryptionKey: ecPublicKey
          )
        } else {
          let publicKey = try RSAPublicKey(data: publicKeyJson).converted(to: SecKey.self)
          encrypter = Encrypter(
            keyManagementAlgorithm: keyManagementAlgorithm,
            contentEncryptionAlgorithm: contentEncryptionAlgorithm,
            encryptionKey: publicKey
          )
        }
        guard let encrypter else {
          promise.reject(EncryptionFailedException().causedBy(JwtError.incompatibleKey))
          return
        }
        let jwe = try JWE(header: jweHeader, payload: payload, encrypter: encrypter)
        promise.resolve(jwe.compactSerializedString)
      } catch {
        promise.reject(EncryptionFailedException().causedBy(error))
      }
    }
  }

  private func isECKey(_ jwk: [String: Any]) -> Bool {
    return (jwk["kty"] as? String) == "EC"
  }

  private func getKeyManagementAlgorithm(_ header: [String: Any]) throws -> KeyManagementAlgorithm {
    switch header["alg"] as? String {
    case "RSA-OAEP":
      return .RSAOAEP
    case "RSA-OAEP-256":
      return .RSAOAEP256
    case "ECDH-ES":
      return .ECDH_ES
    default:
      throw JwtError.unsupportedAlg
    }
  }

  private func getContentEncryptionAlgorithm(_ header: [String: Any]) throws -> ContentEncryptionAlgorithm {
    switch header["enc"] as? String {
    case "A128CBC-HS256":
      return .A128CBCHS256
    case "A256CBC-HS512":
      return .A256CBCHS512
    case "A256GCM":
      return .A256GCM
    case "A128GCM":
      return .A128GCM
    default:
      throw JwtError.unsupportedEnc
    }
  }
}

// Converting integers to and from DER encoded ASN.1 as described here:
// https://docs.microsoft.com/en-us/windows/desktop/seccertenroll/about-integer
// This conversion is required because the Secure Enclave only supports generating ASN.1 encoded signatures,
// while the JWS Standard requires raw signatures, where the R and S are unsigned integers with a fixed length:
// https://github.com/airsidemobile/JOSESwift/pull/156#discussion_r292370209
// https://tools.ietf.org/html/rfc7515#appendix-A.3.1
internal struct Asn1IntegerConversion {
  /// Thrown when an ASN.1 integer does not fit the fixed length.
  /// It is only chained as the cause of UnpackSignatureFailedException, never used to reject a promise.
  private final class InvalidIntegerException: GenericException<(actual: Int, expected: Int)> {
    override var reason: String {
      "The ASN.1 integer is \(param.actual) bytes long, expected at most \(param.expected)"
    }
  }

  static func toRaw(_ data: Data, of fixedLength: Int) throws -> Data {
    let varLength = data.count
    // A DER integer is one byte longer than the coordinate only when a 0x00 sign byte is prepended.
    if varLength > fixedLength + 1 || (varLength == fixedLength + 1 && data.first != 0) {
      throw InvalidIntegerException((actual: varLength, expected: fixedLength))
    }
    if varLength == fixedLength + 1 {
      return data.dropFirst()
    }
    if varLength == fixedLength {
      return data
    }
    // pad to fixed length using 0x00 bytes
    return Data(count: fixedLength - varLength) + data
  }
}
