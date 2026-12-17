"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { setAdminCookie, clearAdminCookie, requireAdmin } from "@/lib/admin-auth";
import { setBeta, setFeature, setPerfMode } from "@/lib/features";
import { BETA_TOOLS, FEATURES } from "@/lib/feature-list";
import { analyticsPasswordSet, passwordMatches } from "@/lib/analytics-auth";
import { clientKey, failDelay, minutes, passwordByClient } from "@/lib/attempt-limit";

export async function loginAction(_prev: { error?: string } | null, formData: FormData) {
  if (!analyticsPasswordSet()) {
    return { error: "ADMIN_PASSWORD is not configured on the server." };
  }
  // Same limit and constant-time check as the analytics login; wrong passwords on either page count together.
  const client = await clientKey();
  const wait = passwordByClient.blockedFor(client);
  if (wait) {
    return { error: `Too many wrong attempts. Try again in ${minutes(wait)} minutes.` };
  }
  if (!passwordMatches(String(formData.get("password") ?? ""))) {
    passwordByClient.fail(client);
    await failDelay();
    return { error: "Incorrect password." };
  }
  passwordByClient.clear(client);

  await setAdminCookie();
  redirect("/admin");
}

export async function logoutAction() {
  await clearAdminCookie();
  redirect("/admin/login");
}

/** Switch a calculator on or off. Re-checks the admin cookie: server actions are public endpoints. */
export async function setFeatureAction(formData: FormData) {
  await requireAdmin();
  const key = formData.get("key");
  const enabled = formData.get("enabled") === "true";
  const feature = FEATURES.find((f) => f.key === key);
  if (!feature) return;
  await setFeature(feature.key, enabled);
  // Nav, home page and every gated route read the flags in the root layout.
  revalidatePath("/", "layout");
}

/** Mark a calculator as beta, or remove the mark. Re-checks the admin cookie: server actions are public endpoints. */
export async function setBetaAction(formData: FormData) {
  await requireAdmin();
  const key = formData.get("key");
  const beta = formData.get("beta") === "true";
  const tool = BETA_TOOLS.find((t) => t.key === key);
  if (!tool) return;
  await setBeta(tool.key, beta);
  revalidatePath("/", "layout");
}

/** Choose how throughput estimates are scaled across every calculator. */
export async function setPerfModeAction(formData: FormData) {
  await requireAdmin();
  const mode = formData.get("mode");
  if (mode !== "as-is" && mode !== "policy") return;
  await setPerfMode(mode);
  revalidatePath("/", "layout");
}
