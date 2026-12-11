import { decode as decodeJwt } from "@pagopa/io-react-native-jwt";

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
