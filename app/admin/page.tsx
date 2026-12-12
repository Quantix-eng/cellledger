import type { Metadata } from "next";
import { Planned } from "@/components/ui/Planned";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default function Admin() {
  return (
    <Planned title="Admin">
      <p>Review detections one by one. An e-mail to the authors is sent only after a person has reviewed the case and clicked send.</p>
    </Planned>
  );
}
