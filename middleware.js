export function getIdentity(context) {
  let tokenUser = String(context.req.headers.authorization).replace(
    "Bearer ",
    ""
  );
  tokenUser = tokenUser.replace(/"/g, "");

  if (tokenUser && tokenUser !== "undefined") {
    return common.getUserId(tokenUser);
  }

  return null;
}
