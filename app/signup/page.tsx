import { redirect } from "next/navigation";

/** Old address: accounts now use /signin. */
export default async function SignupPage(props: PageProps<"/signup">) {
  const { snapshot } = await props.searchParams;
  const id = typeof snapshot === "string" && /^[0-9a-f-]{36}$/i.test(snapshot) ? snapshot : null;
  redirect(id ? `/signin?next=${encodeURIComponent(`/snapshot/${id}/facts`)}` : "/signin");
}
