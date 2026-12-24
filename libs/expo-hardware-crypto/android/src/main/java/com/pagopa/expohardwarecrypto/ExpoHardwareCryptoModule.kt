package com.pagopa.expohardwarecrypto

import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class ExpoHardwareCryptoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExpoHardwareCrypto")

    AsyncFunction("generate") Coroutine { tag: String ->
      withContext(Dispatchers.IO) {
        val strongBox = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
          appContext.reactContext?.packageManager?.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE) == true
        HardwareKeys.generate(tag, strongBox)
      }
    }

    AsyncFunction("getPublicKeyFixed") Coroutine { tag: String ->
      withContext(Dispatchers.IO) { HardwareKeys.publicJwk(tag) }
    }

    AsyncFunction("sign") Coroutine { message: String, tag: String ->
      withContext(Dispatchers.IO) { HardwareKeys.sign(message, tag) }
    }

    AsyncFunction("deleteKey") Coroutine { tag: String ->
      withContext(Dispatchers.IO) { HardwareKeys.delete(tag) }
    }

    AsyncFunction("verifyCertificateChain") Coroutine { chain: List<String>, anchor: String, options: X509Options ->
      withContext(Dispatchers.IO) { verifyCertificateChain(chain, anchor, options) }
    }
  }
}
