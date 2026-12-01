import { workspaceContext } from "../worker/context";
export function fileStore(): R2Bucket {
  const store = workspaceContext.getStore()?.files;
  if (!store) throw new Error("Cloud document storage is not configured.");
  return store;
}
