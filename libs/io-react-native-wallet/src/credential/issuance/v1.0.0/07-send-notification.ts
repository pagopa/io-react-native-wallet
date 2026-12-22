import type { IssuanceApi } from "../api";

import { UnimplementedFeatureError } from "../../../utils/errors";

export const sendNotification: IssuanceApi["sendNotification"] = () => {
  throw new UnimplementedFeatureError("sendNotification", "1.0.0");
};
