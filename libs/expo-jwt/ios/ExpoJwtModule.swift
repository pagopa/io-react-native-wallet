import ExpoModulesCore
import Foundation
import JOSESwift

/// Expo module exposing the native JOSE operations (backed by JOSESwift) used by the JS layer.
/// Every promise is rejected with the `ERROR` code and the underlying error description.
public class ExpoJwtModule: Module {
  private static let errorCode = "ERROR"

  enum HeaderError: Error {
    case invalidAlg(String)
    case invalidEnc(String)
  }

  public func definition() -> ModuleDefinition {
    Name("ExpoJwt")

    /// Verifies the signature of a compact JWS with the given public JWK (EC or RSA).
    /// Resolves with true when the signature is valid, false otherwise.
    AsyncFunction("verify") { (token: String, jwk: [String: Any], promise: Promise) in
      do {
        let jws = try JWS(compactSerialization: token)
        let publicKeyJson = try JSONSerialization.data(withJSONObject: jwk, options: [])
        guard let algorithm = jws.header.algorithm else {
          promise.reject(Self.errorCode, "Invalid algorithm")
          return
        }
        let publicKey: SecKey = self.isECKey(jwk)
          ? try ECPublicKey(data: publicKeyJson).converted(to: SecKey.self)
          : try RSAPublicKey(data: publicKeyJson).converted(to: SecKey.self)
        guard let verifier = Verifier(signatureAlgorithm: algorithm, key: publicKey) else {
          promise.reject(Self.errorCode, "Unable to create verifier")
          return
        }
        _ = try jws.validate(using: verifier)
        promise.resolve(true)
      } catch JOSESwiftError.verifyingFailed {
        promise.resolve(false)
      } catch {
        promise.reject(Self.errorCode, "\(error)")
      }
    }

    /// Transcodes a base64 encoded ASN.1/DER ECDSA signature into the concatenated R + S format
    /// required by JWS, returned as base64.
    AsyncFunction("unpackBerEncodedASN1") { (signature: String, coordinateOctetLength: Int, promise: Promise) in
      do {
        guard let signatureData = Data(base64Encoded: signature) else {
          promise.reject(Self.errorCode, "Invalid base64 signature")
          return
        }
        let ecSignatureTLV = [UInt8](signatureData)
        let ecSignature = try ecSignatureTLV.read(.sequence)
        let varlenR = try Data(ecSignature.read(.integer))
        let varlenS = try Data(ecSignature.skip(.integer).read(.integer))
        let fixlenR = Asn1IntegerConversion.toRaw(varlenR, of: coordinateOctetLength)
        let fixlenS = Asn1IntegerConversion.toRaw(varlenS, of: coordinateOctetLength)
        let sign: Data = fixlenR + fixlenS
        promise.resolve(sign.base64EncodedString())
      } catch {
        promise.reject(Self.errorCode, "\(error)")
      }
    }

    /// Computes the RFC 7638 SHA-256 thumbprint of the given public JWK (EC or RSA).
    AsyncFunction("thumbprint") { (jwk: [String: Any], promise: Promise) in
      do {
        let publicKeyJson = try JSONSerialization.data(withJSONObject: jwk, options: [])
        let thumbprint = self.isECKey(jwk)
          ? try ECPublicKey(data: publicKeyJson).thumbprint()
          : try RSAPublicKey(data: publicKeyJson).thumbprint()
        promise.resolve(thumbprint)
      } catch {
        promise.reject(Self.errorCode, "\(error)")
      }
    }

    /// Encrypts the plaintext as a compact JWE using the given header and public JWK (EC or RSA).
    AsyncFunction("enc") { (plaintext: String, header: [String: Any], jwk: [String: Any], promise: Promise) in
      do {
        let publicKeyJson = try JSONSerialization.data(withJSONObject: jwk, options: [])
        guard let message = plaintext.data(using: .utf8) else {
          promise.reject(Self.errorCode, "Invalid plaintext")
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
          promise.reject(Self.errorCode, "Error creating Encrypter, incompatible key")
          return
        }
        let jwe = try JWE(header: jweHeader, payload: payload, encrypter: encrypter)
        promise.resolve(jwe.compactSerializedString)
      } catch {
        promise.reject(Self.errorCode, "\(error)")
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
      throw HeaderError.invalidAlg("alg value not supported")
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
      throw HeaderError.invalidEnc("enc value not supported")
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
  static func toRaw(_ data: Data, of fixedLength: Int) -> Data {
    let varLength = data.count
    if varLength > fixedLength + 1 {
      fatalError("ASN.1 integer is \(varLength) bytes long when it should be < \(fixedLength + 1).")
    }
    if varLength == fixedLength + 1 {
      assert(data.first == 0)
      return data.dropFirst()
    }
    if varLength == fixedLength {
      return data
    }
    // pad to fixed length using 0x00 bytes
    return Data(count: fixedLength - varLength) + data
  }
}
