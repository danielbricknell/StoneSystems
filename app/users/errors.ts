export const USER_ERRORS: Record<string, string> = {
  email: "Not saved. Someone else already uses that email address.",
  self: "Not saved. You can't deactivate yourself or change your own permissions; ask another administrator.",
  visits: "Not deactivated. They still have upcoming visits: give those to someone else on the Schedule first.",
  clock: "Not deactivated. They're clocked in right now; they need to clock out first.",
};
