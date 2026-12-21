import type { IntegrityContext } from "../../utils/integrity";

export interface WalletInstanceApi {
  /**
   * Create a new Wallet Instance.
   */
  createWalletInstance(context: {
    appFetch?: typeof fetch;
    integrityContext: IntegrityContext;
    isRenewal?: boolean;
    walletProviderBaseUrl: string;
  }): Promise<string>;

  /**
   * Get the status of the current Wallet Instance.
   * @returns Details on the status of the current Wallet Instance
   */
  getCurrentWalletInstanceStatus(context: {
    appFetch?: typeof fetch;
    walletProviderBaseUrl: string;
  }): Promise<WalletInstanceMetadata>;

  /**
   * Get the status of a Wallet Instance by ID.
   * @param context.id The Wallet Instance ID. It matches the hardware key tag used for creation.
   * @returns Details on the status of the Wallet Instance, including its status list index and ID if available.
   */
  getWalletInstanceStatus(context: {
    appFetch?: typeof fetch;
    id: string;
    walletProviderBaseUrl: string;
  }): Promise<WalletInstanceMetadataWithStatus>;

  /**
   * Revoke a Wallet Instance by ID.
   * @param context.id The Wallet Instance ID. It matches the hardware key tag used for creation.
   */
  revokeWalletInstance(context: {
    appFetch?: typeof fetch;
    id: string;
    walletProviderBaseUrl: string;
  }): Promise<void>;
}

export interface WalletInstanceMetadata {
  id: string;
  is_revoked: boolean;
  revocation_reason?:
    | "CERTIFICATE_REVOKED_BY_ISSUER"
    | "NEW_WALLET_INSTANCE_CREATED"
    | "REVOKED_BY_USER"
    | "WALLET_INSTANCE_RENEWAL";
}

export interface WalletInstanceMetadataWithStatus
  extends WalletInstanceMetadata {
  status?: {
    index: number;
    status_list_id: string;
  };
}

/** @deprecated Use {@link WalletInstanceMetadata} instead. */
export type WalletInstanceStatus = WalletInstanceMetadata;
