#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

NSArray<NSURL *> *HardwareCryptoCRLURLs(NSData *certificate);
NSString *HardwareCryptoCRLStatus(NSData *certificate, NSData *issuer, NSData *crl);

NS_ASSUME_NONNULL_END
