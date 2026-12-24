import ExpoModulesCore
import Foundation

public class ExpoHardwareCryptoModule: Module {
  private let keyQueue = DispatchQueue(label: "com.pagopa.expohardwarecrypto.keys")

  public func definition() -> ModuleDefinition {
    Name("ExpoHardwareCrypto")

    AsyncFunction("generate") { (tag: String) in
      try HardwareKeys.generate(tag)
    }.runOnQueue(keyQueue)

    AsyncFunction("getPublicKeyFixed") { (tag: String) in
      try HardwareKeys.publicJwk(HardwareKeys.privateKey(tag))
    }.runOnQueue(keyQueue)

    AsyncFunction("sign") { (message: String, tag: String) in
      try HardwareKeys.sign(message, tag: tag)
    }.runOnQueue(keyQueue)

    AsyncFunction("deleteKey") { (tag: String) in
      try HardwareKeys.delete(tag)
    }.runOnQueue(keyQueue)

    AsyncFunction("verifyCertificateChain") {
      (chain: [String], anchor: String, options: X509Options) async -> [String: String] in
      await verifyCertificateChain(chain, anchor: anchor, options: options)
    }
  }
}
