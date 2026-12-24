package com.pagopa.expohardwarecrypto

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import org.bouncycastle.util.BigIntegers

internal object HardwareKeys {
  private const val PROVIDER = "AndroidKeyStore"
  private val store by lazy { KeyStore.getInstance(PROVIDER).apply { load(null) } }

  // AndroidKeyStore replaces existing entries, so serialize the check and creation.
  @Synchronized
  fun generate(tag: String, strongBox: Boolean): Map<String, String> {
    if (store.containsAlias(tag)) {
      throw CodedException("KEY_ALREADY_EXISTS", "A key with this tag already exists", null)
    }
    return try {
      create(tag, strongBox)
    } catch (e: Exception) {
      // A failed hardware check can leave a software key behind.
      if (store.containsAlias(tag)) store.deleteEntry(tag)
      if (!strongBox) throw e
      generate(tag, false)
    }
  }

  private fun create(tag: String, strongBox: Boolean): Map<String, String> {
    val spec = KeyGenParameterSpec.Builder(tag, KeyProperties.PURPOSE_SIGN)
      .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
      .setDigests(KeyProperties.DIGEST_SHA256)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      spec.setIsStrongBoxBacked(strongBox)
    }
    val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER)
    generator.initialize(spec.build())
    generator.generateKeyPair()
    return publicJwk(tag)
  }

  private fun entry(tag: String): KeyStore.PrivateKeyEntry {
    val entry = store.getEntry(tag, null) as? KeyStore.PrivateKeyEntry
      ?: throw CodedException("PUBLIC_KEY_NOT_FOUND", "No key found for this tag", null)
    val key = entry.privateKey
    val info = KeyFactory.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER)
      .getKeySpec(key, KeyInfo::class.java)
    if (key.algorithm != KeyProperties.KEY_ALGORITHM_EC || info.keySize != 256) {
      throw CodedException("WRONG_KEY_CONFIGURATION", "Expected a P-256 key", null)
    }
    val hardwareBacked = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      info.securityLevel == KeyProperties.SECURITY_LEVEL_STRONGBOX ||
        info.securityLevel == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
        info.securityLevel == KeyProperties.SECURITY_LEVEL_UNKNOWN_SECURE
    } else {
      @Suppress("DEPRECATION")
      info.isInsideSecureHardware
    }
    if (!hardwareBacked) {
      throw CodedException("KEY_IS_NOT_HARDWARE_BACKED", "Key is not hardware-backed", null)
    }
    return entry
  }

  fun publicJwk(tag: String): Map<String, String> {
    val point = (entry(tag).certificate.publicKey as ECPublicKey).w
    return mapOf(
      "kty" to "EC",
      "crv" to "P-256",
      "x" to coordinate(point.affineX),
      "y" to coordinate(point.affineY),
    )
  }

  private fun coordinate(value: BigInteger): String = Base64.encodeToString(
    BigIntegers.asUnsignedByteArray(32, value),
    Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
  )

  fun sign(message: String, tag: String): String {
    val signature = Signature.getInstance("SHA256withECDSA")
    signature.initSign(entry(tag).privateKey)
    signature.update(message.toByteArray(Charsets.UTF_8))
    return Base64.encodeToString(signature.sign(), Base64.NO_WRAP)
  }

  @Synchronized
  fun delete(tag: String) {
    if (!store.containsAlias(tag)) return
    // Other modules share this keystore. Only delete supported hardware keys.
    entry(tag)
    store.deleteEntry(tag)
  }
}
