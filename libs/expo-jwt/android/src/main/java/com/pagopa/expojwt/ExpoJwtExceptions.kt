package com.pagopa.expojwt

import expo.modules.kotlin.exception.CodedException

/*
 * Exceptions which reject the promises of the module. Each one passes its code explicitly, as the code
 * inferred by Expo from the class name would add the `ERR_` prefix, while the JS API exposes the codes
 * of ExpoJwtErrorCodes. The message explains the error and includes the message of its cause, which is
 * also kept as the cause of the exception.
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

internal class VerifyFailedException(
  cause: Throwable,
) : CodedException("VERIFY_FAILED", messageOf("Unable to verify the JWS signature", cause), cause)

internal class ThumbprintFailedException(
  cause: Throwable?,
) : CodedException("THUMBPRINT_FAILED", messageOf("Unable to compute the JWK thumbprint", cause), cause)

internal class UnpackSignatureFailedException(
  cause: Throwable,
) : CodedException(
    "UNPACK_SIGNATURE_FAILED",
    messageOf("Unable to transcode the ASN.1/DER signature", cause),
    cause,
  )

internal class EncryptionFailedException(
  cause: Throwable,
) : CodedException("ENCRYPTION_FAILED", messageOf("Unable to encrypt the JWE", cause), cause)
