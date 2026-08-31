"use server";

import { redirect } from "next/navigation";
import { setAdminCookie, clearAdminCookie } from "@/lib/admin-auth";

export async function loginAction(_prev: { error?: string } | null, formData: FormData) {
  const password = formData.get("password") as string;
  const expected = process.env.ADMIN_PASSWORD ?? "";

  if (!expected) {
    return { error: "ADMIN_PASSWORD is not configured on the server." };
  }
  if (password !== expected) {
    return { error: "Incorrect password." };
  }

  await setAdminCookie();
  redirect("/admin");
}

export async function logoutAction() {
  await clearAdminCookie();
  redirect("/admin/login");
}
