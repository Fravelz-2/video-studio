import type { Metadata } from "next";
import { PhotoShell } from "@/components/photo/PhotoShell";

export const metadata: Metadata = {
  title: "Photo",
  robots: { index: false, follow: false },
};

export default function PhotoPage() {
  return <PhotoShell />;
}
