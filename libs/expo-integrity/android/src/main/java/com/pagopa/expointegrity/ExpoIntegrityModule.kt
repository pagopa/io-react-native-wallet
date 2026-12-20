package com.pagopa.expointegrity

import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import androidx.annotation.RequiresApi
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
import java.util.UUID
import kotlinx.coroutines.launch

/**
 * Expo module for Google Play Integrity API and key attestation.
 * The promises are rejected with the exceptions of ExpoIntegrityExceptions.kt.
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
          promise.reject(ReactContextUnavailableException("UNSUPPORTED_DEVICE"))
        } else {
          promise.resolve(isPlayServicesAvailable(context))
        }
      }

      /**
       * Resolves the promise with the hardware attestation capabilities of the device:
       * - sdkInt: the API level of the running OS;
       * - firstApiLevel: the API level the device has been launched with, see [getFirstApiLevel];
       * - isHardwareAttestationSupported: true if the device has been launched with Android 8.0 (API 26)
       *   or later, when hardware key attestation became mandatory, see [isHardwareAttestationSupported];
       * - hasStrongBox: true if the device has a StrongBox keystore;
       * - hasAttestKey: true if the device supports app attest keys (Android 12, API 31, or later);
       * - isPlayServicesAvailable: the same result of isPlayServicesAvailable.
       * It is not a security check: it lets the app choose which integrity proofs it can produce. Only an
       * attestation pinned to an app attest key can replace Play Integrity, thus a device without Google
       * Play Services needs both isHardwareAttestationSupported and hasAttestKey.
       * The promise is rejected with UNSUPPORTED_DEVICE when the React context is unavailable.
       */
      AsyncFunction("getHardwareAttestationCapabilities") { promise: Promise ->
        val context = appContext.reactContext
        if (context == null) {
          promise.reject(ReactContextUnavailableException("UNSUPPORTED_DEVICE"))
        } else {
          val firstApiLevel = getFirstApiLevel()
          promise.resolve(
            mapOf(
              "sdkInt" to Build.VERSION.SDK_INT,
              "firstApiLevel" to firstApiLevel,
              "isHardwareAttestationSupported" to isHardwareAttestationSupported(firstApiLevel),
              "hasStrongBox" to hasStrongBox(context),
              "hasAttestKey" to hasAttestKey(context),
              "isPlayServicesAvailable" to isPlayServicesAvailable(context),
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
            promise.reject(WrongGoogleCloudProjectNumberFormatException())
          context == null -> promise.reject(ReactContextUnavailableException("PREPARE_FAILED"))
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
                  promise.reject(PrepareFailedException(it))
                }
            } catch (e: Exception) {
              promise.reject(PrepareFailedException(e))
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
          promise.reject(PrepareNotCalledException())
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
                promise.reject(RequestTokenFailedException(it))
              }
          } catch (e: Exception) {
            promise.reject(RequestTokenFailedException(e))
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
       * When useAttestKey is true and the device supports app attest keys (Android 12, API 31, or later),
       * the key pair is attested by an app attest key generated along with it, see
       * [generateKeyWithAttestKey]. The chain then starts with the certificate of the key pair, followed by
       * the chain of the attest key. If the attest key can't be generated, the key pair is generated without
       * it: the backend can't pin the device, thus it keeps requiring Play Integrity for the assertions.
       * useAttestKey is optional and false by default.
       * The key generation blocks, so it runs in the background coroutine scope of the app context
       * (Dispatchers.IO) instead of the queue shared by the async functions of all the Expo modules.
       * The scope is tied to the app lifecycle, as it is cancelled when the app context is destroyed.
       */
      AsyncFunction("getAttestation") { challenge: String, keyAlias: String, useAttestKey: Boolean?, promise: Promise ->
        val context = appContext.reactContext
        if (context == null) {
          promise.reject(ReactContextUnavailableException("REQUEST_ATTESTATION_FAILED"))
        } else {
          appContext.backgroundCoroutineScope.launch {
            try {
              if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
                promise.reject(UnsupportedDeviceException())
                return@launch
              }
              val keyStore =
                try {
                  KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
                } catch (e: Exception) {
                  promise.reject(KeystoreNotInitializedException(e))
                  return@launch
                }
              if (keyStore.containsAlias(keyAlias)) {
                promise.reject(KeyAlreadyExistsException(keyAlias))
                return@launch
              }
              val strongBox = hasStrongBox(context)
              val (keyPair, attestKeyAlias) =
                if (useAttestKey == true && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && hasAttestKey(context)) {
                  generateKeyWithAttestKeyOrWithout(keyAlias, challenge.toByteArray(), strongBox, keyStore)
                } else {
                  generateKeyWithFallback(keyAlias, challenge.toByteArray(), strongBox, keyStore) to null
                }
              if (!isHardwareBacked(keyPair.private)) {
                promise.reject(KeyIsNotHardwareBackedException())
                return@launch
              }
              promise.resolve(encodeCertificateChain(getAttestationChain(keyStore, keyAlias, attestKeyAlias)))
            } catch (e: Exception) {
              promise.reject(RequestAttestationFailedException(e))
            }
          }
        }
      }

      /**
       * Generates a fresh [Key Attestation](https://developer.android.com/privacy-and-security/security-key-attestation)
       * to be sent along with each integrity assertion, together with the Play Integrity token when available.
       * It lets the backend verify the current state of the device, e.g. a locked bootloader running the stock
       * OS or an OS whose verified boot key is in a trusted list, also when Play Integrity is not available or
       * fails.
       * A temporary key pair is generated with the challenge in its attestation, its certificate chain is
       * returned and the key pair is deleted. When keyAlias has been generated by getAttestation with an attest
       * key, the temporary key pair is attested by that attest key, so that the backend can recognize the
       * attestation as coming from the registered device by its pinned public key.
       * The key pair is generated in StrongBox when available and in the TEE otherwise, as in getAttestation.
       * The promise is resolved with the chain, in the same format of getAttestation, or rejected when:
       * - The device doesn't support hardware key attestation, see getHardwareAttestationCapabilities
       *   (HARDWARE_ATTESTATION_NOT_SUPPORTED);
       * - The keystore can't be initialized (KEYSTORE_NOT_INITIALIZED);
       * - The generated key pair is not hardware backed (KEY_IS_NOT_HARDWARE_BACKED);
       * - The challenge exceeds the size of 128 bytes, the React context is unavailable or the key attestation
       *   generation fails (ATTESTATION_ASSERTION_FAILED).
       * The challenge is e.g. the SHA-256 hex digest of the client data, also used as Play Integrity request
       * hash. keyAlias is optional: without it, or without its attest key, the attestation is not pinned to
       * the registered device.
       * The key generation runs in the background coroutine scope of the app context, as in getAttestation.
       */
      AsyncFunction("getAttestationAssertion") { challenge: String, keyAlias: String?, promise: Promise ->
        val context = appContext.reactContext
        if (context == null) {
          promise.reject(ReactContextUnavailableException("ATTESTATION_ASSERTION_FAILED"))
        } else {
          appContext.backgroundCoroutineScope.launch {
            if (!isHardwareAttestationSupported(getFirstApiLevel())) {
              promise.reject(HardwareAttestationNotSupportedException())
              return@launch
            }
            val keyStore =
              try {
                KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
              } catch (e: Exception) {
                promise.reject(KeystoreNotInitializedException(e))
                return@launch
              }
            val assertionKeyAlias = ASSERTION_KEY_ALIAS_PREFIX + UUID.randomUUID()
            try {
              val attestKeyAlias =
                keyAlias
                  ?.let { attestKeyAliasOf(it) }
                  ?.takeIf { hasAttestKey(context) && keyStore.containsAlias(it) }
              val keyPair =
                generateKeyWithFallback(
                  assertionKeyAlias,
                  challenge.toByteArray(),
                  hasStrongBox(context),
                  keyStore,
                  attestKeyAlias,
                )
              if (!isHardwareBacked(keyPair.private)) {
                promise.reject(KeyIsNotHardwareBackedException())
                return@launch
              }
              promise.resolve(
                encodeCertificateChain(getAttestationChain(keyStore, assertionKeyAlias, attestKeyAlias)),
              )
            } catch (e: Exception) {
              promise.reject(AttestationAssertionFailedException(e))
            } finally {
              deleteKeyQuietly(keyStore, assertionKeyAlias)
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
   * When the key pair is attested by an existing attest key, the StrongBox generation also fails if the
   * attest key is in the TEE, as both keys must have the same security level: the TEE is then used.
   * @param alias the key alias to generate.
   * @param challenge the challenge included in the attestation of the key pair.
   * @param strongBox indicates whether or not the device has StrongBox.
   * @param keyStore the keystore which stores the key pair.
   * @param attestKeyAlias the alias of an existing attest key which attests the key pair, if any.
   * @returns the generated key pair.
   */
  private fun generateKeyWithFallback(
    alias: String,
    challenge: ByteArray,
    strongBox: Boolean,
    keyStore: KeyStore,
    attestKeyAlias: String? = null,
  ): KeyPair {
    if (!strongBox) {
      return generateKey(alias, challenge, false, attestKeyAlias)
    }

    try {
      val keyPair = generateKey(alias, challenge, true, attestKeyAlias)
      if (isCertificateChainValid(getAttestationChain(keyStore, alias, attestKeyAlias))) {
        return keyPair
      }
      Log.w(TAG, "StrongBox key attestation certificate chain is invalid, retrying with TEE")
    } catch (e: Exception) {
      Log.w(TAG, "StrongBox key generation failed, retrying with TEE", e)
    }

    deleteKeyQuietly(keyStore, alias)
    return generateKey(alias, challenge, false, attestKeyAlias)
  }

  /**
   * Generates a key pair attested by an app attest key, see [generateKeyWithAttestKey]. If the attest key
   * can't be generated or used, as some devices declare the feature without a working implementation,
   * both keys are deleted and the key pair is generated without attest key, see [generateKeyWithFallback].
   * @param alias the key alias to generate.
   * @param challenge the challenge included in the attestation of the key pair.
   * @param strongBox indicates whether or not the device has StrongBox.
   * @param keyStore the keystore which stores the key pair.
   * @returns the generated key pair and the alias of its attest key, null when it has been generated without.
   */
  @RequiresApi(Build.VERSION_CODES.S)
  private fun generateKeyWithAttestKeyOrWithout(
    alias: String,
    challenge: ByteArray,
    strongBox: Boolean,
    keyStore: KeyStore,
  ): Pair<KeyPair, String?> {
    val attestKeyAlias = attestKeyAliasOf(alias)
    return try {
      generateKeyWithAttestKey(alias, attestKeyAlias, challenge, strongBox, keyStore) to attestKeyAlias
    } catch (e: Exception) {
      Log.w(TAG, "Attest key generation failed, generating the key without attest key", e)
      deleteKeyQuietly(keyStore, alias)
      deleteKeyQuietly(keyStore, attestKeyAlias)
      generateKeyWithFallback(alias, challenge, strongBox, keyStore) to null
    }
  }

  /**
   * Generates an app attest key and a key pair attested by it, both with the same security level.
   * The attest key lets the backend pin its public key when the key pair is registered, and recognize the
   * fresh attestations signed by it as coming from the same device, as the attest key never leaves its
   * secure hardware.
   * As in [generateKeyWithFallback], both keys are generated in StrongBox first, and again in the TEE when
   * the StrongBox generation fails or its certificate chain is not valid.
   * @param alias the key alias to generate.
   * @param attestKeyAlias the alias of the attest key to generate.
   * @param challenge the challenge included in the attestation of both keys.
   * @param strongBox indicates whether or not the device has StrongBox.
   * @param keyStore the keystore which stores the keys.
   * @returns the generated key pair.
   */
  @RequiresApi(Build.VERSION_CODES.S)
  private fun generateKeyWithAttestKey(
    alias: String,
    attestKeyAlias: String,
    challenge: ByteArray,
    strongBox: Boolean,
    keyStore: KeyStore,
  ): KeyPair {
    val generate = { strongBoxBacked: Boolean ->
      deleteKeyQuietly(keyStore, attestKeyAlias)
      generateKey(attestKeyAlias, challenge, strongBoxBacked, purposes = KeyProperties.PURPOSE_ATTEST_KEY)
      generateKey(alias, challenge, strongBoxBacked, attestKeyAlias)
    }
    if (!strongBox) {
      return generate(false)
    }

    try {
      val keyPair = generate(true)
      if (isCertificateChainValid(getAttestationChain(keyStore, alias, attestKeyAlias))) {
        return keyPair
      }
      Log.w(TAG, "StrongBox key attestation certificate chain is invalid, retrying with TEE")
    } catch (e: Exception) {
      Log.w(TAG, "StrongBox key generation failed, retrying with TEE", e)
    }

    deleteKeyQuietly(keyStore, alias)
    return generate(false)
  }

  /**
   * Gets the certificate chain of a key pair, from its certificate to the root. When the key pair is
   * attested by an attest key, the chain is the certificate of the key pair followed by the chain of the
   * attest key, the same format of the GrapheneOS Auditor app.
   * @param keyStore the keystore which stores the keys.
   * @param alias the alias of the key pair.
   * @param attestKeyAlias the alias of the attest key which attests the key pair, if any.
   * @return the certificate chain.
   */
  private fun getAttestationChain(
    keyStore: KeyStore,
    alias: String,
    attestKeyAlias: String?,
  ): Array<Certificate> =
    if (attestKeyAlias != null) {
      arrayOf(keyStore.getCertificate(alias)) + keyStore.getCertificateChain(attestKeyAlias)
    } else {
      keyStore.getCertificateChain(alias)
    }

  /**
   * Encodes a certificate chain as the base64 encoding of the comma separated list of the base64
   * encoded certificates.
   * @param chain the certificate chain.
   * @return the encoded certificate chain.
   */
  private fun encodeCertificateChain(chain: Array<Certificate>): String {
    val certificates =
      chain.joinToString(",") {
        Base64.encodeToString(it.encoded, Base64.DEFAULT)
      }
    return Base64.encodeToString(certificates.toByteArray(), Base64.DEFAULT)
  }

  /**
   * Gets the alias of the app attest key of a key pair.
   * @param alias the alias of the key pair.
   * @return the alias of its attest key.
   */
  private fun attestKeyAliasOf(alias: String) = alias + ATTEST_KEY_ALIAS_SUFFIX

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
      Log.w(TAG, "Invalid key attestation certificate chain", e)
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
      Log.w(TAG, "Unable to delete the key pair $alias", e)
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
   * @param attestKeyAlias the alias of an attest key (Android 12, API 31, or later) which signs the
   *   attestation certificate instead of the attestation key of the device. It must have the same security
   *   level of the key pair.
   * @param purposes the purposes of the key pair: [KeyProperties.PURPOSE_SIGN] by default, or
   *   [KeyProperties.PURPOSE_ATTEST_KEY] for an attest key.
   * @returns the generated key pair.
   */
  private fun generateKey(
    alias: String,
    challenge: ByteArray,
    strongBox: Boolean,
    attestKeyAlias: String? = null,
    purposes: Int = KeyProperties.PURPOSE_SIGN,
  ): KeyPair {
    val builder =
      KeyGenParameterSpec
        .Builder(alias, purposes)
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
        .setDigests(KeyProperties.DIGEST_SHA256)
        .setKeySize(256)
        .setAttestationChallenge(challenge)
    if (attestKeyAlias != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setAttestKeyAlias(attestKeyAlias)
    }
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

  /**
   * Checks whether or not Google Play Services is available, see isPlayServicesAvailable.
   * @param context the context of the app.
   * @returns true if the status is SUCCESS, SERVICE_UPDATING or SERVICE_VERSION_UPDATE_REQUIRED.
   */
  private fun isPlayServicesAvailable(context: Context): Boolean =
    GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) in
      listOf(
        ConnectionResult.SUCCESS,
        ConnectionResult.SERVICE_UPDATING,
        ConnectionResult.SERVICE_VERSION_UPDATE_REQUIRED,
      )

  /**
   * Checks whether or not the device has a StrongBox keystore.
   * @param context the context of the app.
   */
  private fun hasStrongBox(context: Context) =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
      context.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)

  /**
   * Checks whether or not the device supports app attest keys (Android 12, API 31, or later).
   * @param context the context of the app.
   */
  private fun hasAttestKey(context: Context) =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
      context.packageManager.hasSystemFeature(PackageManager.FEATURE_KEYSTORE_APP_ATTEST_KEY)

  /**
   * Gets the API level the device has been launched with, from the `ro.product.first_api_level` system
   * property, as done by the GrapheneOS Auditor app: `Build.VERSION.DEVICE_INITIAL_SDK_INT` is a system
   * API, not available in the public SDK. When the property is not set, the device has been launched with
   * the running OS version, thus [Build.VERSION.SDK_INT] is returned, also when the property can't be read.
   * @return the API level the device has been launched with.
   */
  private fun getFirstApiLevel(): Int {
    val firstApiLevel = readSystemProperty(FIRST_API_LEVEL_PROPERTY)?.toIntOrNull() ?: 0
    return if (firstApiLevel > 0) firstApiLevel else Build.VERSION.SDK_INT
  }

  /**
   * Reads a system property through reflection, on a best effort basis.
   * @param name the name of the system property.
   * @return the value of the property, or null if it can't be read.
   */
  @SuppressLint("PrivateApi")
  private fun readSystemProperty(name: String): String? =
    try {
      Class.forName("android.os.SystemProperties").getMethod("get", String::class.java).invoke(null, name) as? String
    } catch (_: Exception) {
      null
    }

  /**
   * Checks whether or not the device supports hardware key attestation, which is mandatory for the devices
   * launched with Android 8.0 (API 26) or later. The devices launched with older versions are not
   * considered reliable, even after an update. The running OS version is not checked, as the minimum SDK
   * version of the module is already 26.
   * @param firstApiLevel the API level the device has been launched with, see [getFirstApiLevel].
   * @return true if hardware key attestation is supported, false otherwise.
   */
  private fun isHardwareAttestationSupported(firstApiLevel: Int) = firstApiLevel > Build.VERSION_CODES.N_MR1

  private companion object {
    const val TAG = "ExpoIntegrity"
    const val FIRST_API_LEVEL_PROPERTY = "ro.product.first_api_level"
    const val ATTEST_KEY_ALIAS_SUFFIX = "_attest_key"
    const val ASSERTION_KEY_ALIAS_PREFIX = "expo_integrity_assertion_"
  }
}