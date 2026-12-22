package com.pagopa.expointegrity

import expo.modules.kotlin.exception.CodedException

/*
 * Exceptions which reject the promises of the module. Each one passes its code explicitly, as the code
 * inferred by Expo from the class name would add the `ERR_` prefix, while the JS API exposes the codes
 * of IntegrityErrorCodes. The message explains the error and, when the error is caused by another one,
 * it includes the message of the cause, which is also kept as the cause of the exception.
 */

/**
 * Builds the message of an exception, appending the message of its cause when available.
 * @param description the description of the error.
 * @param cause the error which caused the exception, if any.
 * @return the message of the exception.
 */
private fun messageOf(
  description: String,
  cause: Throwable?,
): String = cause?.message?.let { "$description: $it" } ?: description

internal class ReactContextUnavailableException(
  code: String,
) : CodedException(code, "The React context is unavailable", null)

internal class WrongGoogleCloudProjectNumberFormatException :
  CodedException(
    "WRONG_GOOGLE_CLOUD_PROJECT_NUMBER_FORMAT",
    "The Google Cloud project number must contain only digits",
    null,
  )

internal class PrepareFailedException(
  cause: Throwable,
) : CodedException("PREPARE_FAILED", messageOf("Unable to prepare the integrity token provider", cause), cause)

internal class PrepareNotCalledException :
  CodedException(
    "PREPARE_NOT_CALLED",
    "The integrity token provider is not ready, prepareIntegrityToken must be called first",
    null,
  )

internal class RequestTokenFailedException(
  cause: Throwable,
) : CodedException("REQUEST_TOKEN_FAILED", messageOf("Unable to request the integrity token", cause), cause)

internal class UnsupportedDeviceException :
  CodedException("UNSUPPORTED_DEVICE", "Key attestation requires Android 7.0 (API 24) or later", null)

internal class KeystoreNotInitializedException(
  cause: Throwable,
) : CodedException("KEYSTORE_NOT_INITIALIZED", messageOf("Unable to load the Android keystore", cause), cause)

internal class KeyAlreadyExistsException(
  alias: String,
) : CodedException("KEY_ALREADY_EXISTS", "A key with the alias $alias already exists", null)

internal class KeyIsNotHardwareBackedException :
  CodedException("KEY_IS_NOT_HARDWARE_BACKED", "The generated key is not stored in the secure hardware", null)

internal class RequestAttestationFailedException(
  cause: Throwable,
) : CodedException("REQUEST_ATTESTATION_FAILED", messageOf("Unable to generate the key attestation", cause), cause)

internal class HardwareAttestationNotSupportedException :
  CodedException(
    "HARDWARE_ATTESTATION_NOT_SUPPORTED",
    "Hardware key attestation requires a device launched with Android 8.0 (API 26) or later",
    null,
  )

internal class AttestationAssertionFailedException(
  cause: Throwable,
) : CodedException("ATTESTATION_ASSERTION_FAILED", messageOf("Unable to generate the fresh key attestation", cause), cause)