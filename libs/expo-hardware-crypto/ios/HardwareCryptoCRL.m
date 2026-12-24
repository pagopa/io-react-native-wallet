#import "HardwareCryptoCRL.h"
#import <openssl/x509.h>
#import <openssl/x509v3.h>

static X509 *decodeCertificate(NSData *data) {
  const unsigned char *bytes = data.bytes;
  return d2i_X509(NULL, &bytes, data.length);
}

NSArray<NSURL *> *HardwareCryptoCRLURLs(NSData *certificate) {
  X509 *cert = decodeCertificate(certificate);
  if (!cert) return @[];
  CRL_DIST_POINTS *points = X509_get_ext_d2i(cert, NID_crl_distribution_points, NULL, NULL);
  X509_free(cert);
  if (!points) return @[];

  NSMutableOrderedSet<NSURL *> *urls = [NSMutableOrderedSet orderedSet];
  for (int i = 0; i < sk_DIST_POINT_num(points); i++) {
    DIST_POINT_NAME *point = sk_DIST_POINT_value(points, i)->distpoint;
    if (!point || point->type != 0) continue;
    GENERAL_NAMES *names = point->name.fullname;
    for (int j = 0; j < sk_GENERAL_NAME_num(names); j++) {
      GENERAL_NAME *name = sk_GENERAL_NAME_value(names, j);
      if (name->type != GEN_URI) continue;
      ASN1_IA5STRING *uri = name->d.uniformResourceIdentifier;
      NSString *text = [[NSString alloc] initWithBytes:ASN1_STRING_get0_data(uri)
                                                length:ASN1_STRING_length(uri)
                                              encoding:NSASCIIStringEncoding];
      NSURL *url = text ? [NSURL URLWithString:text] : nil;
      if ([url.scheme.lowercaseString isEqualToString:@"https"] ||
          [url.scheme.lowercaseString isEqualToString:@"http"]) {
        [urls addObject:url];
      }
    }
  }
  CRL_DIST_POINTS_free(points);
  return urls.array;
}

NSString *HardwareCryptoCRLStatus(NSData *certificate, NSData *issuer, NSData *data) {
  const unsigned char *bytes = data.bytes;
  X509_CRL *crl = d2i_X509_CRL(NULL, &bytes, data.length);
  if (!crl) return @"CRL_PARSE_FAILED";

  X509 *cert = decodeCertificate(certificate);
  X509 *ca = decodeCertificate(issuer);
  EVP_PKEY *key = ca ? X509_get0_pubkey(ca) : NULL;
  const ASN1_TIME *start = X509_CRL_get0_lastUpdate(crl);
  const ASN1_TIME *end = X509_CRL_get0_nextUpdate(crl);
  NSString *status;
  if (!cert || !key || X509_NAME_cmp(X509_CRL_get_issuer(crl), X509_get_issuer_name(cert)) != 0 ||
      X509_CRL_verify(crl, key) != 1) {
    status = @"CRL_SIGNATURE_INVALID";
  } else if (!start || !end || X509_cmp_current_time(start) >= 0 || X509_cmp_current_time(end) <= 0) {
    status = @"CRL_EXPIRED";
  } else {
    X509_REVOKED *entry = NULL;
    status = X509_CRL_get0_by_cert(crl, &entry, cert) == 1 ? @"CERTIFICATE_REVOKED" : @"VALID";
  }
  X509_free(ca);
  X509_free(cert);
  X509_CRL_free(crl);
  return status;
}
