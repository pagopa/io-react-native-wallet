import ExpoModulesCore
import Foundation
import Security

struct X509Options: Record {
  @Field(.required) var connectTimeout: Int = 0
  @Field(.required) var readTimeout: Int = 0
  @Field(.required) var requireCrl: Bool = false
}

private func result(_ status: String, _ message: String = "") -> [String: String] {
  ["validationStatus": status, "errorMessage": message]
}

private func decodeCertificate(_ value: String) -> SecCertificate? {
  guard let data = Data(base64Encoded: value, options: .ignoreUnknownCharacters) else { return nil }
  return SecCertificateCreateWithData(nil, data as CFData)
}

func verifyCertificateChain(
  _ chain: [String], anchor: String, options: X509Options
) async -> [String: String] {
  guard let root = decodeCertificate(anchor) else {
    return result("INVALID_TRUST_ANCHOR", "Cannot decode trust anchor")
  }
  let certificates = chain.compactMap(decodeCertificate)
  guard !certificates.isEmpty, certificates.count == chain.count else {
    return result("INVALID_CHAIN_PATH", "Empty or malformed certificate chain")
  }
  var reference: SecTrust?
  guard SecTrustCreateWithCertificates(
    certificates as CFArray, SecPolicyCreateBasicX509(), &reference
  ) == errSecSuccess, let trust = reference else {
    return result("VALIDATION_ERROR", "Cannot create certificate trust")
  }
  guard SecTrustSetAnchorCertificates(trust, [root] as CFArray) == errSecSuccess,
        SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess,
        SecTrustSetNetworkFetchAllowed(trust, false) == errSecSuccess else {
    return result("INVALID_TRUST_ANCHOR", "Cannot configure the trust anchor")
  }
  var error: CFError?
  guard SecTrustEvaluateWithError(trust, &error) else {
    let status: String
    switch error.map(CFErrorGetCode) {
    case Int(errSecCertificateExpired): status = "CERTIFICATE_EXPIRED"
    case Int(errSecCertificateNotValidYet): status = "CERTIFICATE_NOT_YET_VALID"
    case Int(errSecCertificateRevoked): status = "CERTIFICATE_REVOKED"
    case Int(errSecNotTrusted), Int(errSecTrustSettingDeny): status = "INVALID_TRUST_ANCHOR"
    default: status = "INVALID_CHAIN_PATH"
    }
    return result(status, (error as Error?)?.localizedDescription ?? "Certificate validation failed")
  }

  // Check the path selected by SecTrust, not unverified certificates supplied by the caller.
  guard let path = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
        let last = path.last, CFEqual(last, root) else {
    return result("INVALID_TRUST_ANCHOR", "Chain does not terminate at the supplied anchor")
  }
  let configuration = URLSessionConfiguration.ephemeral
  configuration.timeoutIntervalForRequest = Double(options.readTimeout) / 1000
  configuration.timeoutIntervalForResource = (Double(options.connectTimeout) + Double(options.readTimeout)) / 1000
  let session = URLSession(configuration: configuration)
  defer { session.finishTasksAndInvalidate() }

  var foundCrl = false
  for index in 0..<max(1, path.count - 1) {
    let cert = SecCertificateCopyData(path[index]) as Data
    let urls = HardwareCryptoCRLURLs(cert)
    guard !urls.isEmpty else { continue }
    foundCrl = true
    let issuer = SecCertificateCopyData(path.count == 1 ? root : path[index + 1]) as Data
    let status = await checkRevocation(cert, issuer: issuer, urls: urls, session: session)
    if status == "CERTIFICATE_REVOKED" || (options.requireCrl && status != "VALID") {
      return result(status, "CRL check failed for certificate at index \(index): \(status)")
    }
  }
  if !foundCrl && options.requireCrl {
    return result("CRL_REQUIRED_BUT_MISSING_CDP", "No CRL distribution point in the chain")
  }
  return result("VALID")
}

private func checkRevocation(
  _ cert: Data, issuer: Data, urls: [URL], session: URLSession
) async -> String {
  var status = "CRL_FETCH_FAILED"
  for url in urls {
    guard let (data, response) = try? await session.data(from: url),
          (response as? HTTPURLResponse)?.statusCode == 200 else {
      status = "CRL_FETCH_FAILED"
      continue
    }
    status = HardwareCryptoCRLStatus(cert, issuer, data)
    if status == "VALID" || status == "CERTIFICATE_REVOKED" { break }
  }
  return status
}
