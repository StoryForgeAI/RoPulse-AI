import { redirect } from "next/navigation";

export default function ThumbnailPage() {
  redirect("/dashboard?tab=thumbnail");
}
