import "server-only";

import { customerClosurePath, customerClosureView } from "@paysplit/contracts/customer-settings";
import { configurationRequest } from "./configuration-api";

export const closureApi = {
  status: () => configurationRequest(customerClosurePath, customerClosureView, "GET"),
  close: (currentPassword: string) => configurationRequest(customerClosurePath, customerClosureView, "POST", { currentPassword }),
};
