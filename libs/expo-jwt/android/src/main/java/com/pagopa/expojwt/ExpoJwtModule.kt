package com.pagopa.expojwt

import android.util.Base64
import com.nimbusds.jose.JOSEObject
import com.nimbusds.jose.JWEEncrypter
import com.nimbusds.jose.JWEHeader
import com.nimbusds.jose.JWEObject
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.Payload
import com.nimbusds.jose.crypto.ECDHEncrypter
import com.nimbusds.jose.crypto.ECDSAVerifier
import com.nimbusds.jose.crypto.RSAEncrypter
import com.nimbusds.jose.crypto.RSASSAVerifier
import com.nimbusds.jose.crypto.bc.BouncyCastleProviderSingleton
import com.nimbusds.jose.crypto.impl.ECDSA.transcodeSignatureToConcat
import com.nimbusds.jose.jwk.ECKey
import com.nimbusds.jose.jwk.JWK
import com.nimbusds.jose.jwk.RSAKey
import com.nimbusds.jose.util.JSONObjectUtils
import com.nimbusds.jose.util.StandardCharset
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.text.ParseException

/**
 * Expo module exposing the native JOSE operations (backed by nimbus-jose-jwt) used by the JS layer.
 * The promises are rejected with the exceptions of ExpoJwtExceptions.kt, whose code is one of:
 * VERIFY_FAILED, THUMBPRINT_FAILED, UNPACK_SIGNATURE_FAILED or ENCRYPTION_FAILED.
 */
class ExpoJwtModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("ExpoJwt")

      /**
       * Verifies the signature of a compact JWS with the given public JWK (EC or RSA).
       * Resolves with true when the signature is valid, false otherwise; rejects with VERIFY_FAILED.
       */
      AsyncFunction("verify") { token: String, jwk: Map<String, Any?>, promise: Promise ->
        try {
          val parts = JOSEObject.split(token)
          if (parts.size != 3) {
            throw ParseException("Unexpected number of Base64URL parts, must be three", 0)
          }

          val headerString = parts[0]
          val headerJson = JSONObjectUtils.parse(headerString.decodeToString(), -1)
          val header = JWSHeader.parse(headerJson, headerString)
          val payload = Payload(parts[1])
          val signature = parts[2]

          val signingInput = header.toBase64URL().toString() + '.' + payload.toBase64URL().toString()
          val signingInputByteArray = signingInput.toByteArray(StandardCharset.UTF_8)
          val jwkJson = JSONObject(jwk)

          val isValid =
            if (isECKey(jwkJson)) {
              val verifier = ECDSAVerifier(ECKey.parse(jwkJson.toString()))
              verifier.jcaContext.provider = BouncyCastleProviderSingleton.getInstance()
              verifier.verify(header, signingInputByteArray, signature)
            } else {
              val verifier = RSASSAVerifier(RSAKey.parse(jwkJson.toString()))
              verifier.jcaContext.provider = BouncyCastleProviderSingleton.getInstance()
              verifier.verify(header, signingInputByteArray, signature)
            }
          promise.resolve(isValid)
        } catch (ex: Exception) {
          promise.reject(VerifyFailedException(ex))
        }
      }

      /**
       * Computes the RFC 7638 SHA-256 thumbprint of the given public JWK (EC or RSA).
       * Rejects with THUMBPRINT_FAILED.
       */
      AsyncFunction("thumbprint") { jwk: Map<String, Any?>, promise: Promise ->
        try {
          val jwkJson = JSONObject(jwk)
          val thumbprint =
            if (isECKey(jwkJson)) {
              ECKey.parse(jwkJson.toString()).computeThumbprint().toString()
            } else {
              RSAKey.parse(jwkJson.toString()).computeThumbprint().toString()
            }
          if (thumbprint != "") {
            promise.resolve(thumbprint)
          } else {
            promise.reject(ThumbprintFailedException(null))
          }
        } catch (ex: Exception) {
          promise.reject(ThumbprintFailedException(ex))
        }
      }

      /**
       * Transcodes a base64 encoded ASN.1/DER ECDSA signature into the concatenated R + S format
       * required by JWS, returned as base64. Rejects with UNPACK_SIGNATURE_FAILED.
       */
      AsyncFunction("unpackBerEncodedASN1") { asn1Signature: String, coordinateOctetLength: Int, promise: Promise ->
        try {
          val decodedBytes = Base64.decode(asn1Signature, Base64.DEFAULT)
          val transcoded = transcodeSignatureToConcat(decodedBytes, coordinateOctetLength)
          promise.resolve(Base64.encodeToString(transcoded, Base64.DEFAULT))
        } catch (ex: Exception) {
          promise.reject(UnpackSignatureFailedException(ex))
        }
      }

      /**
       * Encrypts the plaintext as a compact JWE using the given header and public JWK (EC or RSA).
       * Rejects with ENCRYPTION_FAILED.
       */
      AsyncFunction("enc") { plaintext: String, header: Map<String, Any?>, jwk: Map<String, Any?>, promise: Promise ->
        try {
          val internalHeader = JWEHeader.parse(JSONObject(header).toString())
          val encrypter: JWEEncrypter =
            when (val publicKey = JWK.parse(JSONObject(jwk).toString())) {
              is ECKey -> ECDHEncrypter(publicKey)
              is RSAKey -> RSAEncrypter(publicKey)
              else -> throw IllegalArgumentException("Unsupported key type for encryption")
            }

          val jweObject = JWEObject(internalHeader, Payload(plaintext))
          jweObject.encrypt(encrypter)
          promise.resolve(jweObject.serialize())
        } catch (ex: Exception) {
          promise.reject(EncryptionFailedException(ex))
        }
      }
    }

  private fun isECKey(jwk: JSONObject): Boolean = jwk.optString("kty") == "EC"
}
