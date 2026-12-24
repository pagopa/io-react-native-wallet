package com.pagopa.expohardwarecrypto

import android.util.Base64
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.records.Required
import java.net.HttpURLConnection
import java.net.URL
import java.security.GeneralSecurityException
import java.security.cert.CRLException
import java.security.cert.CertPathValidator
import java.security.cert.CertPathValidatorException
import java.security.cert.CertificateFactory
import java.security.cert.PKIXParameters
import java.security.cert.TrustAnchor
import java.security.cert.X509CRL
import java.security.cert.X509Certificate
import java.util.Date
import org.bouncycastle.asn1.ASN1IA5String
import org.bouncycastle.asn1.ASN1OctetString
import org.bouncycastle.asn1.x509.CRLDistPoint
import org.bouncycastle.asn1.x509.DistributionPointName
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.GeneralName
import org.bouncycastle.asn1.x509.GeneralNames

internal class X509Options : Record {
  @Field @Required var connectTimeout: Int = 0
  @Field @Required var readTimeout: Int = 0
  @Field @Required var requireCrl: Boolean = false
}

private fun result(status: String, message: String = "") =
  mapOf("validationStatus" to status, "errorMessage" to message)

internal fun verifyCertificateChain(
  chain: List<String>,
  trustAnchor: String,
  options: X509Options,
): Map<String, String> {
  val factory = CertificateFactory.getInstance("X.509")
  fun decode(value: String) =
    factory.generateCertificate(Base64.decode(value, Base64.DEFAULT).inputStream()) as X509Certificate

  val anchor = try {
    decode(trustAnchor)
  } catch (e: Exception) {
    return result("INVALID_TRUST_ANCHOR", "Cannot decode trust anchor: ${e.message}")
  }
  val certificates = try {
    chain.map(::decode)
  } catch (e: Exception) {
    return result("INVALID_CHAIN_PATH", "Cannot decode certificate chain: ${e.message}")
  }
  val last = certificates.lastOrNull() ?: return result("INVALID_CHAIN_PATH", "Empty certificate chain")
  if (last != anchor && last.issuerX500Principal != anchor.subjectX500Principal) {
    return result("INVALID_TRUST_ANCHOR", "Chain does not connect to the trust anchor")
  }
  // Some Android PKIX providers report date failures only as UNSPECIFIED.
  val now = Date()
  for ((index, cert) in certificates.withIndex()) {
    if (now.after(cert.notAfter)) return result("CERTIFICATE_EXPIRED", "Certificate $index expired")
    if (now.before(cert.notBefore)) return result("CERTIFICATE_NOT_YET_VALID", "Certificate $index is not yet valid")
  }
  try {
    val params = PKIXParameters(setOf(TrustAnchor(anchor, null))).apply {
      date = now
      // Check each published CRL below, using the wallet's timeout and failure policy.
      isRevocationEnabled = false
    }
    CertPathValidator.getInstance("PKIX").validate(factory.generateCertPath(certificates), params)
  } catch (e: CertPathValidatorException) {
    val status = when (e.reason) {
      CertPathValidatorException.BasicReason.EXPIRED -> "CERTIFICATE_EXPIRED"
      CertPathValidatorException.BasicReason.NOT_YET_VALID -> "CERTIFICATE_NOT_YET_VALID"
      CertPathValidatorException.BasicReason.REVOKED -> "CERTIFICATE_REVOKED"
      else -> "INVALID_CHAIN_PATH"
    }
    return result(status, e.message ?: "Invalid certificate path")
  } catch (e: GeneralSecurityException) {
    return result("VALIDATION_ERROR", e.message ?: "Certificate validation failed")
  }

  var foundCrl = false
  for ((index, cert) in certificates.withIndex()) {
    val urls = try {
      distributionPoints(cert)
    } catch (e: Exception) {
      if (options.requireCrl) return result("CRL_PARSE_FAILED", "Invalid CRL distribution points")
      continue
    }
    if (urls.isEmpty()) continue
    foundCrl = true
    val issuer = certificates.getOrNull(index + 1) ?: anchor
    val status = checkRevocation(factory, cert, issuer, urls, options)
    if (status == "CERTIFICATE_REVOKED" || (options.requireCrl && status != "VALID")) {
      return result(status, "CRL check failed for certificate at index $index: $status")
    }
  }
  if (!foundCrl && options.requireCrl) {
    return result("CRL_REQUIRED_BUT_MISSING_CDP", "No CRL distribution point in the chain")
  }
  return result("VALID")
}

private fun distributionPoints(cert: X509Certificate): List<String> {
  val extension = cert.getExtensionValue(Extension.cRLDistributionPoints.id) ?: return emptyList()
  val points = CRLDistPoint.getInstance(ASN1OctetString.getInstance(extension).octets)
  return points.distributionPoints
    .mapNotNull { it.distributionPoint }
    .filter { it.type == DistributionPointName.FULL_NAME }
    .flatMap { GeneralNames.getInstance(it.name).names.toList() }
    .filter { it.tagNo == GeneralName.uniformResourceIdentifier }
    .map { ASN1IA5String.getInstance(it.name).string }
    .filter { it.startsWith("https://", true) || it.startsWith("http://", true) }
    .distinct()
}

private fun checkRevocation(
  factory: CertificateFactory,
  cert: X509Certificate,
  issuer: X509Certificate,
  urls: List<String>,
  options: X509Options,
): String {
  var status = "CRL_FETCH_FAILED"
  for (url in urls) {
    val crl = try {
      val connection = URL(url).openConnection() as HttpURLConnection
      try {
        connection.connectTimeout = options.connectTimeout
        connection.readTimeout = options.readTimeout
        connection.useCaches = false
        check(connection.responseCode == HttpURLConnection.HTTP_OK)
        connection.inputStream.use { factory.generateCRL(it) as X509CRL }
      } finally {
        connection.disconnect()
      }
    } catch (e: CRLException) {
      status = "CRL_PARSE_FAILED"
      continue
    } catch (e: Exception) {
      status = "CRL_FETCH_FAILED"
      continue
    }
    val now = Date()
    if (crl.thisUpdate.after(now) || crl.nextUpdate?.after(now) != true) {
      status = "CRL_EXPIRED"
      continue
    }
    try {
      if (crl.issuerX500Principal != cert.issuerX500Principal) {
        status = "CRL_SIGNATURE_INVALID"
        continue
      }
      crl.verify(issuer.publicKey)
    } catch (e: GeneralSecurityException) {
      status = "CRL_SIGNATURE_INVALID"
      continue
    }
    return if (crl.isRevoked(cert)) "CERTIFICATE_REVOKED" else "VALID"
  }
  return status
}
