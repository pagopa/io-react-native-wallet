import { decode as decodeJwt } from "@io-app-it-wallet/expo-jwt";

import type { StatusListApi } from "../api/status-list";

import { verifyJwt as verify } from "../../../utils/jwt";
import { StatusList } from "../api";

export const verifyAndParseStatusList: StatusListApi["verifyAndParse"] = async (
  keys,
  statusList,
) => {
  await verify(statusList, keys);
  return StatusList.parse(decodeJwt(statusList).payload);
};
