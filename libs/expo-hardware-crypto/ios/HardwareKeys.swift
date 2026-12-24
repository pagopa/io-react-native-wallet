import ExpoModulesCore
import Foundation
import Security

enum HardwareKeys {
  private static func query(_ tag: String) -> [CFString: Any] {
    [
      kSecClass: kSecClassKey,
      kSecAttrKeyClass: kSecAttrKeyClassPrivate,
      kSecAttrKeyType: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrTokenID: kSecAttrTokenIDSecureEnclave,
      kSecAttrApplicationTag: Data(tag.utf8)
    ]
  }

  static func generate(_ tag: String) throws -> [String: String] {
    let status = SecItemCopyMatching(query(tag) as CFDictionary, nil)
    guard status == errSecItemNotFound else {
      if status == errSecSuccess {
        throw failure("KEY_ALREADY_EXISTS", "A key with this tag already exists")
      }
      throw failure("KEYCHAIN_LOAD_FAILED", "Key lookup failed: \(status)")
    }
    var error: Unmanaged<CFError>?
    guard let access = SecAccessControlCreateWithFlags(
      nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, .privateKeyUsage, &error
    ) else {
      throw failure("WRONG_KEY_CONFIGURATION", "Cannot create access control")
        .causedBy(error?.takeRetainedValue())
    }
    let attributes: [CFString: Any] = [
      kSecAttrKeyType: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrKeySizeInBits: 256,
      kSecAttrTokenID: kSecAttrTokenIDSecureEnclave,
      kSecPrivateKeyAttrs: [
        kSecAttrIsPermanent: true,
        kSecAttrApplicationTag: Data(tag.utf8),
        kSecAttrAccessControl: access
      ] as [CFString: Any]
    ]
    guard let key = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else {
      throw failure("GENERATION_KEY_FAILED", "Cannot generate a Secure Enclave key")
        .causedBy(error?.takeRetainedValue())
    }
    do {
      return try publicJwk(key)
    } catch {
      try delete(tag)
      throw error
    }
  }

  static func privateKey(_ tag: String) throws -> SecKey {
    var lookup = query(tag)
    lookup[kSecReturnRef] = true
    var item: CFTypeRef?
    let status = SecItemCopyMatching(lookup as CFDictionary, &item)
    guard status == errSecSuccess, let item, CFGetTypeID(item) == SecKeyGetTypeID() else {
      throw failure("PUBLIC_KEY_NOT_FOUND", "Cannot load the key: \(status)")
    }
    return item as! SecKey
  }

  static func publicJwk(_ key: SecKey) throws -> [String: String] {
    guard let publicKey = SecKeyCopyPublicKey(key),
          let bytes = SecKeyCopyExternalRepresentation(publicKey, nil) as Data?,
          bytes.count == 65, bytes.first == 0x04 else {
      throw failure("WRONG_KEY_CONFIGURATION", "Expected an uncompressed P-256 point")
    }
    func coordinate(_ range: Range<Int>) -> String {
      bytes.subdata(in: range).base64EncodedString()
        .replacingOccurrences(of: "+", with: "-")
        .replacingOccurrences(of: "/", with: "_")
        .replacingOccurrences(of: "=", with: "")
    }
    return ["kty": "EC", "crv": "P-256", "x": coordinate(1..<33), "y": coordinate(33..<65)]
  }

  static func sign(_ message: String, tag: String) throws -> String {
    var error: Unmanaged<CFError>?
    guard let signature = SecKeyCreateSignature(
      try privateKey(tag), .ecdsaSignatureMessageX962SHA256, Data(message.utf8) as CFData, &error
    ) as Data? else {
      throw failure("UNABLE_TO_SIGN", "Cannot sign with the Secure Enclave key")
        .causedBy(error?.takeRetainedValue())
    }
    return signature.base64EncodedString()
  }

  static func delete(_ tag: String) throws {
    let status = SecItemDelete(query(tag) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else {
      throw failure("PUBLIC_KEY_DELETION_ERROR", "Cannot delete the key: \(status)")
    }
  }

  private static func failure(_ code: String, _ message: String) -> Exception {
    Exception(name: "HardwareCryptoException", description: message, code: code)
  }
}
