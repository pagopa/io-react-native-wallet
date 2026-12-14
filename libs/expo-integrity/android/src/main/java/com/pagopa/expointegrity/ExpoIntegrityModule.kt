package com.pagopa.expointegrity

import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.cert.Certificate
import java.security.spec.ECGenParameterSpec
import kotlinx.coroutines.launch

/**
 * Expo module for Google Play Integrity API and key attestation.
 * @property tokenProvider the token integrity provider which should be initialized by calling prepareIntegrityToken
 */
class ExpoIntegrityModule : Module() {
  private var tokenProvider: StandardIntegrityManager.StandardIntegrityTokenProvider? = null

  override fun definition() =
    ModuleDefinition {
      Name("ExpoIntegrity")

      /**
       * Resolves the promise with a boolean value indicating whether or not Google Play Services is
       * available on the device.
       * isGooglePlayServicesAvailable returns a status code indicating whether there was an error.
       * Can be one of the following in [com.google.android.gms.common.ConnectionResult]:
       * SUCCESS: 0,
       * SERVICE_MISSING: 1,
       * SERVICE_UPDATING: 18,
       * SERVICE_VERSION_UPDATE_REQUIRED: 2,
       * SERVICE_DISABLED: 3,
       * SERVICE_INVALID: 9.
       * We map SUCCESS, SERVICE_UPDATING, SERVICE_VERSION_UPDATE_REQUIRED (0, 18, 2) to true.
       * SERVICE_MISSING, SERVICE_DISABLED and SERVICE_INVALID (1, 3, 9) to false.
       * The promise is rejected with UNSUPPORTED_DEVICE when the React context is unavailable.
       * [Source](https://developers.google.com/android/reference/com/google/android/gms/common/GoogleApiAvailability#isGooglePlayServicesAvailable(android.content.Context))
       */
      AsyncFunction("isPlayServicesAvailable") { promise: Promise ->
        val context = appContext.reactContext
        if (context == null) {
          promise.reject("UNSUPPORTED_DEVICE", "React context is unavailable", null)
        } else {
          val status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
          promise.resolve(
            status in
              listOf(
                ConnectionResult.SUCCESS,
                ConnectionResult.SERVICE_UPDATING,
                ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED,
              ),
          )
        }
      }

      /**
       * Preparation step for a [Play Integrity standard API request](https://developer.android.com/google/play/integrity/standard).
       * It prepares the integrity token provider before obtaining the integrity verdict.
       * It should be called well before the moment an integrity verdict is needed, for example
       * when starting the application. It can also be called time to time to refresh it.
       * The promise is resolved with an empty payload on success, otherwise it gets rejected when:
       * - The provided cloud project number format is incorrect (WRONG_GOOGLE_CLOUD_PROJECT_NUMBER_FORMAT);
       * - The preparation fails or the React context is unavailable (PREPARE_FAILED).
       * The cloud project number is a Google Cloud project number which is supposed to be composed only
       * by numbers (Long).
       */
      AsyncFunction("prepareIntegrityToken") { projectNumber: String, promise: Promise ->
        val number = projectNumber.toLongOrNull()
        val context = appContext.reactContext
        when {
          number == null ->
            promise.reject(
              "WRONG_GOOGLE_CLOUD_PROJECT_NUMBER_FORMAT",
              "WRONG_GOOGLE_CLOUD_PROJECT_NUMBER_FORMAT",
              null,
            )
          context == null -> promise.reject("PREPARE_FAILED", "React context is unavailable", null)
          else ->
            try {
              val manager = IntegrityManagerFactory.createStandard(context)
              val request =
                StandardIntegrityManager.PrepareIntegrityTokenRequest
                  .builder()
                  .setCloudProjectNumber(number)
                  .build()
              manager
                .prepareIntegrityToken(request)
                .addOnSuccessListener {
                  tokenProvider = it
                  promise.resolve()
                }.addOnFailureListener {
                  promise.reject("PREPARE_FAILED", it.message ?: "PREPARE_FAILED", it)
                }
            } catch (e: Exception) {
              promise.reject("PREPARE_FAILED", e.message ?: "PREPARE_FAILED", e)
            }
        }
      }

      /**
       * Integrity token request step for a [Play Integrity standard API request](https://developer.android.com/google/play/integrity/standard).
       * It requests an integrity token which is then attached to the request to be protected.
       * It should be called AFTER prepareIntegrityToken has been called and resolved successfully.
       * The promise is resolved with the token as payload or rejected when:
       * - The prepareIntegrityToken function hasn't been called previously (PREPARE_NOT_CALLED);
       * - The integrity token request fails (REQUEST_TOKEN_FAILED).
       * The request hash is a digest of all relevant request parameters (e.g. SHA256) from the user action
       * or server request that is happening. The max size of this field is 500 bytes. Do not put sensitive
       * information as plain text in this field.
       */
      AsyncFunction("requestIntegrityToken") { requestHash: String?, promise: Promise ->
        val provider = tokenProvider
        if (provider == null) {
          promise.reject("PREPARE_NOT_CALLED", "PREPARE_NOT_CALLED", null)
        } else {
          try {
            val request =
              StandardIntegrityManager.StandardIntegrityTokenRequest
                .builder()
                .setRequestHash(requestHash)
                .build()
            provider
              .request(request)
              .addOnSuccessListener { promise.resolve(it.token()) }
              .addOnFailureListener {
                promise.reject("REQUEST_TOKEN_FAILED", it.message ?: "REQUEST_TOKEN_FAILED", it)
              }
          } catch (e: Exception) {
            promise.reject("REQUEST_TOKEN_FAILED", e.message ?: "REQUEST_TOKEN_FAILED", e)
          }
        }
      }

      /**
       * Generates a [Key Attestation](https://developer.android.com/privacy-and-security/security-key-attestation).
       * During key attestation, a key pair is generated along with its certificate chain,
       * which can be used to verify the properties of that key pair.
       * If the device supports hardware-level key attestation,
       * the root certificate of the chain is signed using an attestation root key
       * protected by the device's hardware-backed keystore.
       * The key pair is generated with the provided key alias and the challenge, which has a max size of
       * 128 bytes, see [generateKeyWithFallback].
       * The promise is resolved with the base64 encoded, comma separated list of the base64 encoded
       * certificates of the chain, or rejected when:
       * - The device doesn't support key attestation (UNSUPPORTED_DEVICE);
       * - The keystore can't be initialized (KEYSTORE_NOT_INITIALIZED);
       * - A key with the same alias already exists (KEY_ALREADY_EXISTS);
       * - The generated key pair is not hardware backed (KEY_IS_NOT_HARDWARE_BACKED);
       * - The challenge exceeds the size of 128 bytes or the key attestation generation fails
       *   (REQUEST_ATTESTATION_FAILED).
       * The key generation blocks, so it runs in the background coroutine scope of the app context
       * (Dispatchers.IO) instead of the queue shared by the async functions of all the Expo modules.
       * The scope is tied to the app lifecycle, as it is cancelled when the app context is destroyed.
       */
      AsyncFunction("getAttestation") { challenge: String, keyAlias: String, promise: Promise ->
        val context = appContext.reactContext
        if (context == null) {
          promise.reject("REQUEST_ATTESTATION_FAILED", "React context is unavailable", null)
        } else {
          appContext.backgroundCoroutineScope.launch {
            try {
              if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
                promise.reject("UNSUPPORTED_DEVICE", "UNSUPPORTED_DEVICE", null)
                return@launch
              }
              val keyStore =
                try {
                  KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
                } catch (e: Exception) {
                  promise.reject("KEYSTORE_NOT_INITIALIZED", e.message ?: "KEYSTORE_NOT_INITIALIZED", e)
                  return@launch
                }
              if (keyStore.containsAlias(keyAlias)) {
                promise.reject("KEY_ALREADY_EXISTS", "KEY_ALREADY_EXISTS", null)
                return@launch
              }
              val strongBox =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
                  context.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)
              val keyPair =
                generateKeyWithFallback(
                  keyAlias,
                  challenge.toByteArray(),
                  strongBox,
                  keyStore,
                )
              if (!isHardwareBacked(keyPair.private)) {
                promise.reject("KEY_IS_NOT_HARDWARE_BACKED", "KEY_IS_NOT_HARDWARE_BACKED", null)
                return@launch
              }
              val chain = keyStore.getCertificateChain(keyAlias)
              val certificates =
                chain.joinToString(",") {
                  Base64.encodeToString(it.encoded, Base64.DEFAULT)
                }
              promise.resolve(Base64.encodeToString(certificates.toByteArray(), Base64.DEFAULT))
            } catch (e: Exception) {
              promise.reject("REQUEST_ATTESTATION_FAILED", e.message ?: "REQUEST_ATTESTATION_FAILED", e)
            }
          }
        }
      }
    }

  /**
   * Generates an attestation key pair, see [generateKey].
   * If StrongBox is available the key pair is generated in StrongBox first. The function retries using TEE when:
   * - the StrongBox generation fails;
   * - the StrongBox key attestation certificate chain is not valid, see [isCertificateChainValid].
   *   A chain with less than two certificates is considered not valid as well.
   * Some StrongBox implementations return a chain whose leaf certificate is not signed by the
   * remotely provisioned attestation key of the chain, which the backend rightly rejects. As the
   * keystore keeps assigning the same attestation key to the app until it expires, retrying with
   * StrongBox would return the same invalid chain, while TEE uses its own attestation keys.
   * @param alias the key alias to generate.
   * @param challenge the challenge included in the attestation of the key pair.
   * @param strongBox indicates whether or not the device has StrongBox.
   * @param keyStore the keystore which stores the key pair.
   * @returns the generated key pair.
   */
  private fun generateKeyWithFallback(
    alias: String,
    challenge: ByteArray,
    strongBox: Boolean,
    keyStore: KeyStore,
  ): KeyPair {
    if (!strongBox) {
      return generateKey(alias, challenge, false)
    }

    try {
      val keyPair = generateKey(alias, challenge, true)
      if (isCertificateChainValid(keyStore.getCertificateChain(alias))) {
        return keyPair
      }
      Log.w("ExpoIntegrity", "StrongBox key attestation certificate chain is invalid, retrying with TEE")
    } catch (e: Exception) {
      Log.w("ExpoIntegrity", "StrongBox key generation failed, retrying with TEE", e)
    }

    deleteKeyQuietly(keyStore, alias)
    return generateKey(alias, challenge, false)
  }

  /**
   * Checks the internal consistency of a key attestation certificate chain: each certificate must be
   * signed by the public key of the next one. The trust in the root is evaluated by the backend.
   * @param chain the certificate chain, from the attested key to the root.
   * @return true if the chain has at least two certificates, each signed by the next one, false otherwise.
   */
  private fun isCertificateChainValid(chain: Array<Certificate>?): Boolean {
    if (chain == null || chain.size < 2) {
      return false
    }
    return try {
      for (i in 0 until chain.lastIndex) {
        chain[i].verify(chain[i + 1].publicKey)
      }
      true
    } catch (e: Exception) {
      Log.w("ExpoIntegrity", "Invalid key attestation certificate chain", e)
      false
    }
  }

  /**
   * Deletes a key pair from the keystore ignoring any error.
   * @param keyStore the keystore which stores the key pair.
   * @param alias the alias of the key pair to delete.
   */
  private fun deleteKeyQuietly(
    keyStore: KeyStore,
    alias: String,
  ) {
    try {
      keyStore.deleteEntry(alias)
    } catch (e: Exception) {
      Log.w("ExpoIntegrity", "Unable to delete the key pair $alias", e)
    }
  }

  /**
   * Generates an attestation key pair in the Android keystore.
   * The public key certificate of the key pair contains an extension that describes the details of
   * the key's configuration and authorizations, including the [challenge] value.
   * If the key is in secure hardware, and if the secure hardware supports attestation,
   * the certificate will be signed by a chain of certificates rooted at a trustworthy CA key.
   * Otherwise the chain will be rooted at an untrusted certificate.
   * The setUnlockedDeviceRequired access policy is currently not used due to a bug in Android 14 and
   * below which prevents the key to be accessed in some scenarios like unlocking with face recognition.
   * More [here](https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec.Builder#setUnlockedDeviceRequired(boolean)).
   * @param alias the key alias to generate.
   * @param challenge the challenge included in the attestation of the key pair.
   * @param strongBox indicates whether or not the key pair will be stored using StrongBox.
   * @returns the generated key pair.
   */
  private fun generateKey(
    alias: String,
    challenge: ByteArray,
    strongBox: Boolean,
  ): KeyPair {
    val builder =
      KeyGenParameterSpec
        .Builder(alias, KeyProperties.PURPOSE_SIGN)
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
        .setDigests(KeyProperties.DIGEST_SHA256)
        .setKeySize(256)
        .setAttestationChallenge(challenge)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && strongBox) {
      builder.setIsStrongBoxBacked(true)
    }
    val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
    generator.initialize(builder.build())
    return generator.generateKeyPair()
  }

  /**
   * Checks whether or not a [PrivateKey] is hardware backed (TEE/StrongBox) or not.
   * @param key the [PrivateKey] to be checked.
   * @returns true if the key is hardware backed according to its [security level](https://developer.android.com/reference/android/security/keystore/KeyProperties)
   * with a fallback to the [isInsideSecureHardware](https://developer.android.com/reference/android/security/keystore/KeyInfo#isInsideSecureHardware())
   * for version codes older than [Build.VERSION_CODES.S].
   * False otherwise.
   */
  private fun isHardwareBacked(key: PrivateKey): Boolean {
    val factory = KeyFactory.getInstance(key.algorithm, "AndroidKeyStore")
    val info = factory.getKeySpec(key, KeyInfo::class.java)
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      info.securityLevel in
        listOf(
          KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT,
          KeyProperties.SECURITY_LEVEL_STRONGBOX,
          KeyProperties.SECURITY_LEVEL_UNKNOWN_SECURE,
        )
    } else {
      @Suppress("DEPRECATION")
      info.isInsideSecureHardware
    }
  }
}
